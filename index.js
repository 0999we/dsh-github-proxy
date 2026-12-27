import Schema from '@deepseek-ai/schemastery'
import { installProxyFromEnvironment } from '@deepseek-ai/dsh-http-proxy'
import { createGithubProxyRouter, parseUpstreamProxy } from './lib/proxy-router.js'
import { createLocalProxyEnvironment } from './lib/proxy-env.js'
import {
  measureGithubDownload,
  testGithubConnection,
} from './lib/github-diagnostics.js'

export const name = 'github-proxy'

export const Config = Schema.object({
  proxyUrl: Schema.string()
    .description('GitHub 使用的 HTTP/HTTPS 代理地址，例如 http://127.0.0.1:7890；留空关闭。')
    .volatile(),
}).loose()

function readField(field) {
  return typeof field?.get === 'function' ? field.get() : field
}

function sendJson(response, statusCode, payload) {
  if (response.writableEnded || response.destroyed) return
  const body = JSON.stringify(payload)
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  response.end(body)
}

export function apply(ctx, config) {
  let state
  let closed = false
  let queue = Promise.resolve()

  const log = (level, message) => {
    const logger = ctx.logger
    if (logger && typeof logger[level] === 'function') {
      logger[level](`[github-proxy] ${message}`)
    } else if (level === 'warn' || level === 'error') {
      console[level](`[github-proxy] ${message}`)
    }
  }

  async function disposeState(current) {
    try {
      await current.dispose()
    } catch (error) {
      log('warn', `could not restore the previous network policy: ${error.message}`)
    }
    try {
      await current.router.stop()
    } catch (error) {
      log('warn', `could not stop the local router: ${error.message}`)
    }
  }

  async function reconcile() {
    if (closed) return
    const raw = readField(config.proxyUrl)
    const value = typeof raw === 'string' ? raw.trim() : ''

    if (value === '') {
      if (state !== undefined) {
        const current = state
        state = undefined
        await disposeState(current)
        log('info', 'disabled')
      }
      return
    }

    let upstream
    try {
      upstream = parseUpstreamProxy(value)
    } catch (error) {
      log('warn', `configuration not applied: ${error.message}`)
      return
    }

    if (state !== undefined) {
      state.router.setUpstream(upstream)
      state.upstream = upstream
      log('info', `proxy updated to ${upstream.label}`)
      return
    }

    const router = createGithubProxyRouter({
      log: (message) => log('warn', message),
    })
    router.setUpstream(upstream)

    let dispose
    let address
    try {
      address = await router.start()
      const localProxy = `http://127.0.0.1:${address.port}`
      const env = createLocalProxyEnvironment(localProxy)
      dispose = await installProxyFromEnvironment(env, (message) => log('warn', message))
    } catch (error) {
      if (dispose !== undefined) {
        try {
          await dispose()
        } catch {
          // The startup failure is already being reported.
        }
      }
      try {
        await router.stop()
      } catch {
        // The startup failure is already being reported.
      }
      log('warn', `could not enable the proxy: ${error.message}`)
      return
    }

    if (closed) {
      try {
        await dispose()
      } finally {
        await router.stop().catch(() => {})
      }
      return
    }

    state = { router, dispose, upstream }
    log('info', `enabled: GitHub domains use ${upstream.label} via 127.0.0.1:${address.port}`)
  }

  const schedule = () => {
    queue = queue
      .then(reconcile)
      .catch((error) => log('warn', `unexpected failure: ${error.message}`))
  }

  async function runDiagnostic(kind, run) {
    await queue
    if (closed || state === undefined) {
      return {
        ok: false,
        kind,
        mode: 'none',
        error: {
          code: 'NOT_CONFIGURED',
          message: 'The proxy is not active.',
        },
      }
    }
    const proxy = state.upstream.label
    const result = await run()
    return { ...result, kind, mode: 'proxy', proxy }
  }

  function diagnosticHandler(kind, run) {
    return async (request, response) => {
      if (request.method !== 'POST') {
        sendJson(response, 405, {
          ok: false,
          kind,
          error: { code: 'METHOD_NOT_ALLOWED', message: 'POST is required.' },
        })
        return
      }
      try {
        sendJson(response, 200, await runDiagnostic(kind, run))
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        log('warn', `${kind} diagnostic failed: ${message}`)
        sendJson(response, 500, {
          ok: false,
          kind,
          error: { code: 'INTERNAL_ERROR', message },
        })
      }
    }
  }

  schedule()
  ctx.on('loader/volatile-update', schedule)

  ctx.inject(['webServer'], (hostCtx) => {
    hostCtx.effect(() => {
      const routes = [
        ['/dsh-github-proxy/test', 'test', testGithubConnection],
        ['/dsh-github-proxy/speed', 'speed', measureGithubDownload],
      ]
      const disposers = []
      try {
        for (const [path, kind, run] of routes) {
          disposers.push(hostCtx.webServer.register({
            kind: 'exact',
            path,
            handler: diagnosticHandler(kind, run),
          }))
        }
      } catch (error) {
        for (const dispose of disposers) {
          try {
            dispose()
          } catch {
            // Keep the original registration error.
          }
        }
        log('warn', `could not register diagnostic endpoints: ${error.message}`)
      }
      return () => {
        for (const dispose of disposers) {
          try {
            dispose()
          } catch {
            // The server may already be shutting down.
          }
        }
      }
    }, 'dsh-github-proxy: diagnostic endpoints')
  })

  ctx.effect(() => () => {
    closed = true
    return queue.then(async () => {
      if (state === undefined) return
      const current = state
      state = undefined
      await disposeState(current)
      log('info', 'stopped')
    })
  })
}
