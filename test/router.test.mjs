import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { once } from 'node:events'
import test from 'node:test'

import {
  createGithubProxyRouter,
  isGithubHostname,
  parseUpstreamProxy,
} from '../lib/proxy-router.js'

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server.address().port
}

async function close(server) {
  await new Promise((resolve) => server.close(() => resolve()))
}

function collect(response) {
  return new Promise((resolve, reject) => {
    let body = ''
    response.on('data', (chunk) => { body += chunk })
    response.on('end', () => resolve(body))
    response.on('error', reject)
  })
}

function proxyRequest(port, url) {
  return new Promise((resolve, reject) => {
    const request = http.request({
      host: '127.0.0.1',
      port,
      path: url,
      headers: { Host: new URL(url).host },
    }, async (response) => {
      try {
        resolve({ status: response.statusCode, body: await collect(response) })
      } catch (error) {
        reject(error)
      }
    })
    request.on('error', reject)
    request.end()
  })
}

function connect(port, target, payload) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1')
    let buffer = Buffer.alloc(0)
    let established = false
    const timer = setTimeout(() => {
      socket.destroy()
      reject(new Error('CONNECT test timed out'))
    }, 5_000)

    socket.on('connect', () => {
      socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`)
    })
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk])
      if (!established) {
        const index = buffer.indexOf('\r\n\r\n')
        if (index < 0) return
        const head = buffer.subarray(0, index).toString('latin1')
        const rest = buffer.subarray(index + 4)
        const status = Number(/^HTTP\/\d(?:\.\d)?\s+(\d{3})/.exec(head)?.[1] ?? 0)
        if (status !== 200) {
          clearTimeout(timer)
          socket.destroy()
          resolve({ status, head, body: rest.toString('latin1') })
          return
        }
        established = true
        socket.write(payload)
        buffer = rest
      }
    })
    socket.on('data', () => {
      if (established && buffer.includes(Buffer.from('PONG'))) {
        clearTimeout(timer)
        const result = buffer.toString('latin1')
        socket.destroy()
        resolve({ status: 200, body: result })
      }
    })
    socket.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
  })
}

test('recognises GitHub domains without matching lookalikes', () => {
  assert.equal(isGithubHostname('github.com'), true)
  assert.equal(isGithubHostname('api.github.com'), true)
  assert.equal(isGithubHostname('raw.githubusercontent.com'), true)
  assert.equal(isGithubHostname('github.com.evil.example'), false)
  assert.equal(isGithubHostname('notgithub.com'), false)
})

test('validates proxy addresses', () => {
  assert.deepEqual(parseUpstreamProxy('http://127.0.0.1:7890'), {
    protocol: 'http:',
    host: '127.0.0.1',
    port: 7890,
    auth: undefined,
    label: 'http://127.0.0.1:7890',
  })
  assert.equal(parseUpstreamProxy('http://user:pass@example.com:8080').auth, 'Basic dXNlcjpwYXNz')
  assert.throws(() => parseUpstreamProxy('socks5://127.0.0.1:1080'), /only http:\/\/ and https:\/\//)
  assert.throws(() => parseUpstreamProxy('http://127.0.0.1:7890/path'), /must not contain a path/)
})

test('passes non-GitHub HTTP requests directly and GitHub requests to the upstream proxy', async (t) => {
  const seen = []
  const upstream = http.createServer((request, response) => {
    seen.push({ url: request.url, auth: request.headers['proxy-authorization'] })
    response.end('from-upstream')
  })
  const upstreamPort = await listen(upstream)
  t.after(() => close(upstream))

  const target = http.createServer((request, response) => {
    response.end(`direct:${request.url}`)
  })
  const targetPort = await listen(target)
  t.after(() => close(target))

  const router = createGithubProxyRouter()
  router.setUpstream(parseUpstreamProxy(`http://user:pass@127.0.0.1:${upstreamPort}`))
  const { port } = await router.start()
  t.after(() => router.stop())

  const direct = await proxyRequest(port, `http://127.0.0.1:${targetPort}/hello?q=1`)
  assert.equal(direct.status, 200)
  assert.equal(direct.body, 'direct:/hello?q=1')
  assert.equal(seen.length, 0)

  const proxied = await proxyRequest(port, 'http://api.github.com/repos/example/project')
  assert.equal(proxied.status, 200)
  assert.equal(proxied.body, 'from-upstream')
  assert.deepEqual(seen, [{
    url: 'http://api.github.com/repos/example/project',
    auth: 'Basic dXNlcjpwYXNz',
  }])
})

test('tunnels GitHub CONNECT requests through the upstream proxy', async (t) => {
  const seen = []
  const upstream = net.createServer((socket) => {
    let buffer = ''
    let established = false
    socket.on('data', (chunk) => {
      buffer += chunk.toString('latin1')
      if (!established) {
        const index = buffer.indexOf('\r\n\r\n')
        if (index < 0) return
        seen.push(buffer.slice(0, index))
        buffer = buffer.slice(index + 4)
        established = true
        socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      }
      if (buffer.includes('PING')) {
        buffer = buffer.replace('PING', '')
        socket.end('PONG')
      }
    })
  })
  const upstreamPort = await listen(upstream)
  t.after(() => close(upstream))

  const router = createGithubProxyRouter()
  router.setUpstream(parseUpstreamProxy(`http://user:pass@127.0.0.1:${upstreamPort}`))
  const { port } = await router.start()
  t.after(() => router.stop())

  const result = await connect(port, 'github.com:443', 'PING')
  assert.equal(result.status, 200)
  assert.match(result.body, /PONG/)
  assert.match(seen[0], /^CONNECT github\.com:443 HTTP\/1\.1/)
  assert.match(seen[0], /Proxy-Authorization: Basic dXNlcjpwYXNz/)
})

test('passes non-GitHub CONNECT requests directly', async (t) => {
  const target = net.createServer((socket) => socket.on('data', () => socket.write('PONG')))
  const targetPort = await listen(target)
  t.after(() => close(target))

  const router = createGithubProxyRouter()
  const { port } = await router.start()
  t.after(() => router.stop())

  const result = await connect(port, `127.0.0.1:${targetPort}`, 'PING')
  assert.equal(result.status, 200)
  assert.match(result.body, /PONG/)
})
