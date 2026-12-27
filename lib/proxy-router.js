import net from 'node:net'
import tls from 'node:tls'

const CONNECT_TIMEOUT_MS = 30_000
const REQUEST_HEAD_TIMEOUT_MS = 30_000
const PROXY_HEAD_TIMEOUT_MS = 30_000
const MAX_HEAD_BYTES = 64 * 1024

export const GITHUB_DOMAIN_SUFFIXES = Object.freeze([
  'github.com',
  'githubusercontent.com',
  'githubassets.com',
  'github.io',
  'github.dev',
  'github.blog',
  'githubstatus.com',
  'ghcr.io',
])

export function isGithubHostname(hostname) {
  const host = String(hostname).toLowerCase().replace(/\.$/, '')
  return GITHUB_DOMAIN_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`),
  )
}

export function parseUpstreamProxy(raw) {
  const input = typeof raw === 'string' ? raw.trim() : ''
  if (input === '') throw new Error('proxy address is empty')

  let url
  try {
    url = new URL(input)
  } catch {
    throw new Error('proxy address is not a valid URL')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('only http:// and https:// proxies are supported')
  }
  if (url.hostname === '') throw new Error('proxy address has no hostname')
  if (url.pathname !== '/' && url.pathname !== '') {
    throw new Error('proxy address must not contain a path')
  }
  if (url.search !== '' || url.hash !== '') {
    throw new Error('proxy address must not contain a query or fragment')
  }

  const port = url.port === '' ? (url.protocol === 'https:' ? 443 : 80) : Number(url.port)
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('proxy address has an invalid port')
  }

  let auth
  if (url.username !== '' || url.password !== '') {
    try {
      const username = decodeURIComponent(url.username)
      const password = decodeURIComponent(url.password)
      auth = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`
    } catch {
      throw new Error('proxy credentials are not valid URL encoding')
    }
  }

  return {
    protocol: url.protocol,
    host: url.hostname.replace(/^\[|\]$/g, ''),
    port,
    auth,
    label: `${url.protocol}//${url.hostname}${url.port === '' ? '' : `:${url.port}`}`,
  }
}

function formatHost(host) {
  return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
}

function parseAuthority(authority) {
  const value = authority.trim()
  if (value === '') throw new Error('CONNECT target is empty')

  if (value.startsWith('[')) {
    const end = value.indexOf(']')
    if (end < 0) throw new Error('CONNECT target has an invalid IPv6 address')
    const host = value.slice(1, end)
    const suffix = value.slice(end + 1)
    if (suffix !== '' && !suffix.startsWith(':')) {
      throw new Error('CONNECT target has an invalid port')
    }
    return parseTarget(host, suffix === '' ? '443' : suffix.slice(1))
  }

  const firstColon = value.indexOf(':')
  const lastColon = value.lastIndexOf(':')
  if (firstColon !== lastColon) {
    throw new Error('CONNECT IPv6 targets must be enclosed in brackets')
  }
  if (firstColon === -1) return parseTarget(value, '443')
  return parseTarget(value.slice(0, firstColon), value.slice(firstColon + 1))
}

function parseTarget(host, portText) {
  if (host === '') throw new Error('CONNECT target has no hostname')
  const port = Number(portText)
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error('CONNECT target has an invalid port')
  }
  return { host, port }
}

function statusCodeOf(head) {
  const match = /^HTTP\/\d(?:\.\d)?\s+(\d{3})\b/.exec(head)
  return match === null ? 0 : Number(match[1])
}

function errorResponse(status, reason, detail) {
  const body = `${detail ?? reason}\n`
  return [
    `HTTP/1.1 ${status} ${reason}`,
    'Content-Type: text/plain; charset=utf-8',
    `Content-Length: ${Buffer.byteLength(body)}`,
    'Connection: close',
    '',
    body,
  ].join('\r\n')
}

export function createGithubProxyRouter(options = {}) {
  const matchesHost = options.matchesHost ?? isGithubHostname
  const log = typeof options.log === 'function' ? options.log : () => {}
  const sockets = new Set()
  let upstream
  let server
  let address
  let startPromise

  function track(socket) {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
    socket.on('error', () => {})
  }

  function writeError(client, status, reason, detail) {
    if (client.destroyed) return
    client.end(errorResponse(status, reason, detail))
  }

  async function openSocket(host, port, secure, servername) {
    const socket = secure
      ? tls.connect({
          host,
          port,
          servername: net.isIP(host) === 0 ? servername ?? host : undefined,
          rejectUnauthorized: true,
        })
      : net.connect({ host, port })
    track(socket)

    try {
      await awaitConnection(socket, secure ? 'secureConnect' : 'connect')
      return socket
    } catch (error) {
      socket.destroy()
      throw error
    }
  }

  function awaitConnection(socket, event) {
    return new Promise((resolve, reject) => {
      let done = false
      const timer = setTimeout(() => {
        if (done) return
        done = true
        cleanup()
        reject(new Error('connection timed out'))
      }, CONNECT_TIMEOUT_MS)

      const cleanup = () => {
        clearTimeout(timer)
        socket.off(event, onConnected)
        socket.off('error', onError)
      }
      const onConnected = () => {
        if (done) return
        done = true
        cleanup()
        resolve()
      }
      const onError = (error) => {
        if (done) return
        done = true
        cleanup()
        reject(error)
      }

      socket.once(event, onConnected)
      socket.once('error', onError)
    })
  }

  function readHttpHead(socket) {
    return new Promise((resolve, reject) => {
      let buffer = Buffer.alloc(0)
      let done = false

      const cleanup = () => {
        clearTimeout(timer)
        socket.off('data', onData)
        socket.off('error', onError)
        socket.off('close', onClose)
      }
      const finish = (value, error) => {
        if (done) return
        done = true
        cleanup()
        if (error !== undefined) reject(error)
        else resolve(value)
      }
      const onData = (chunk) => {
        buffer = Buffer.concat([buffer, chunk])
        const index = buffer.indexOf('\r\n\r\n')
        if (index >= 0) {
          socket.pause()
          finish({
            head: buffer.subarray(0, index).toString('latin1'),
            rest: buffer.subarray(index + 4),
          })
        } else if (buffer.length > MAX_HEAD_BYTES) {
          finish(undefined, new Error('proxy response headers are too large'))
        }
      }
      const onError = (error) => finish(undefined, error)
      const onClose = () => finish(undefined, new Error('proxy closed before sending a response'))
      const timer = setTimeout(
        () => finish(undefined, new Error('proxy response timed out')),
        PROXY_HEAD_TIMEOUT_MS,
      )

      socket.on('data', onData)
      socket.once('error', onError)
      socket.once('close', onClose)
    })
  }

  async function connectUpstream(proxy) {
    return openSocket(proxy.host, proxy.port, proxy.protocol === 'https:')
  }

  async function openProxyTunnel(proxy, host, port) {
    const socket = await connectUpstream(proxy)
    const authority = `${formatHost(host)}:${port}`
    const lines = [
      `CONNECT ${authority} HTTP/1.1`,
      `Host: ${authority}`,
    ]
    if (proxy.auth !== undefined) lines.push(`Proxy-Authorization: ${proxy.auth}`)
    lines.push('Proxy-Connection: keep-alive', '', '')

    try {
      socket.write(lines.join('\r\n'))
      const response = await readHttpHead(socket)
      const status = statusCodeOf(response.head)
      if (status !== 200) {
        const error = new Error(`upstream proxy returned ${status} for CONNECT`)
        error.upstreamResponse = response
        throw error
      }
      return { socket, rest: response.rest }
    } catch (error) {
      socket.destroy()
      throw error
    }
  }

  function relay(client, socket) {
    client.once('close', () => socket.destroy())
    client.pipe(socket)
    socket.pipe(client)
  }

  async function handleConnect(client, authority, rest) {
    let target
    try {
      target = parseAuthority(authority)
    } catch (error) {
      writeError(client, 400, 'Bad Request', error.message)
      return
    }

    try {
      let socket
      let targetRest
      if (matchesHost(target.host)) {
        if (upstream === undefined) throw new Error('no upstream proxy is configured')
        const tunnel = await openProxyTunnel(upstream, target.host, target.port)
        socket = tunnel.socket
        targetRest = tunnel.rest
      } else {
        socket = await openSocket(target.host, target.port, false)
      }

      if (client.destroyed) {
        socket.destroy()
        return
      }

      client.write('HTTP/1.1 200 Connection Established\r\nProxy-Agent: dsh-github-proxy\r\n\r\n')
      if (rest.length > 0) socket.write(rest)
      if (targetRest !== undefined && targetRest.length > 0) socket.unshift(targetRest)
      relay(client, socket)
    } catch (error) {
      if (error && error.upstreamResponse !== undefined) {
        const response = error.upstreamResponse
        if (client.destroyed) return
        client.write(`${response.head}\r\n\r\n`)
        if (response.rest.length > 0) client.write(response.rest)
        client.end()
        return
      }
      log(`CONNECT ${formatHost(target.host)}:${target.port} failed: ${error.message}`)
      writeError(client, 502, 'Bad Gateway', error.message)
    }
  }

  function rewriteRequestHead(method, url, headerLines, proxied, proxy) {
    const path = `${url.pathname === '' ? '/' : url.pathname}${url.search}`
    const target = proxied
      ? `${url.protocol}//${url.host}${path}`
      : path
    const headers = []
    for (const line of headerLines) {
      if (line === '') continue
      const colon = line.indexOf(':')
      if (colon <= 0) continue
      const headerName = line.slice(0, colon).trim().toLowerCase()
      if (
        headerName === 'connection'
        || headerName === 'proxy-connection'
        || headerName === 'proxy-authorization'
        || headerName === 'host'
      ) {
        continue
      }
      headers.push(line)
    }
    headers.push(`Host: ${url.host}`)
    if (proxied && proxy.auth !== undefined) {
      headers.push(`Proxy-Authorization: ${proxy.auth}`)
    }
    headers.push('Connection: close')
    return `${method} ${target} HTTP/1.1\r\n${headers.join('\r\n')}\r\n\r\n`
  }

  async function handleHttpRequest(client, method, target, headerLines, rest) {
    let url
    try {
      url = new URL(target)
    } catch {
      writeError(client, 400, 'Bad Request', 'request target is not an absolute URL')
      return
    }

    if (url.protocol !== 'http:') {
      writeError(client, 400, 'Bad Request', 'use CONNECT for HTTPS requests')
      return
    }
    if (url.hostname === '') {
      writeError(client, 400, 'Bad Request', 'request target has no hostname')
      return
    }

    const host = url.hostname.replace(/^\[|\]$/g, '')
    const port = url.port === '' ? 80 : Number(url.port)
    const proxied = matchesHost(host)

    try {
      if (proxied && upstream === undefined) {
        throw new Error('no upstream proxy is configured')
      }
      const socket = proxied
        ? await connectUpstream(upstream)
        : await openSocket(host, port, false)

      if (client.destroyed) {
        socket.destroy()
        return
      }

      socket.write(rewriteRequestHead(method, url, headerLines, proxied, upstream))
      if (rest.length > 0) socket.write(rest)
      relay(client, socket)
    } catch (error) {
      log(`HTTP ${host}:${port} failed: ${error.message}`)
      writeError(client, 502, 'Bad Gateway', error.message)
    }
  }

  async function handleRequest(client, head, rest) {
    const lines = head.split('\r\n')
    const requestLine = lines.shift() ?? ''
    const fields = requestLine.split(' ')
    if (fields.length < 2) {
      writeError(client, 400, 'Bad Request', 'malformed request line')
      return
    }
    const [method, target] = fields
    if (method.toUpperCase() === 'CONNECT') {
      await handleConnect(client, target, rest)
    } else {
      await handleHttpRequest(client, method, target, lines, rest)
    }
  }

  function handleClient(client) {
    track(client)
    let buffer = Buffer.alloc(0)
    const timer = setTimeout(() => client.destroy(), REQUEST_HEAD_TIMEOUT_MS)

    const cleanup = () => {
      clearTimeout(timer)
      client.off('data', onData)
      client.off('close', onClose)
    }
    const onClose = () => cleanup()
    const onData = (chunk) => {
      buffer = Buffer.concat([buffer, chunk])
      if (buffer.length > MAX_HEAD_BYTES) {
        cleanup()
        writeError(client, 431, 'Request Header Fields Too Large')
        return
      }
      const index = buffer.indexOf('\r\n\r\n')
      if (index < 0) return
      cleanup()
      client.pause()
      const head = buffer.subarray(0, index).toString('latin1')
      const rest = buffer.subarray(index + 4)
      handleRequest(client, head, rest).catch((error) => {
        log(`request failed: ${error.message}`)
        writeError(client, 502, 'Bad Gateway', error.message)
      })
    }

    client.on('data', onData)
    client.once('close', onClose)
  }

  return {
    async start() {
      if (server !== undefined) return { host: '127.0.0.1', port: address.port }
      if (startPromise !== undefined) return startPromise

      const promise = (async () => {
        const next = net.createServer(handleClient)
        next.on('error', (error) => log(`listener error: ${error.message}`))
        await new Promise((resolve, reject) => {
          const onError = (error) => reject(error)
          next.once('error', onError)
          next.listen(0, '127.0.0.1', () => {
            next.off('error', onError)
            resolve()
          })
        })
        server = next
        const bound = server.address()
        if (bound === null || typeof bound === 'string') {
          throw new Error('local proxy did not bind to a TCP port')
        }
        address = bound
        return { host: '127.0.0.1', port: address.port }
      })()

      startPromise = promise
      try {
        return await promise
      } finally {
        if (startPromise === promise) startPromise = undefined
      }
    },

    setUpstream(next) {
      upstream = next
    },

    async stop() {
      if (server === undefined) return
      const current = server
      server = undefined
      address = undefined
      for (const socket of sockets) socket.destroy()
      await new Promise((resolve) => current.close(() => resolve()))
    },
  }
}
