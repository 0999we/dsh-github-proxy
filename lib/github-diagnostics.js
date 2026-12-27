export const GITHUB_CONNECTION_TEST_URL = 'https://github.com/robots.txt'
export const GITHUB_SPEED_TEST_URL = 'https://github.com/github/gitignore/archive/refs/heads/main.zip'
export const CONNECTION_TEST_TIMEOUT_MS = 15_000
export const SPEED_TEST_TIMEOUT_MS = 60_000
const USER_AGENT = 'dsh-github-proxy/0.1.0'

function formatNetworkError(error) {
  const parts = []
  let current = error
  for (let depth = 0; current !== null && current !== undefined && depth < 6; depth += 1) {
    if (typeof current.message === 'string') {
      const message = current.message.trim()
      if (message !== '' && !parts.includes(message)) parts.push(message)
    }
    if (
      typeof current.code === 'string'
      && current.code !== ''
      && !parts.includes(current.code)
    ) {
      parts.push(current.code)
    }
    current = current.cause
  }
  return parts.join(' · ').replace(/(https?:\/\/)[^/@\s]+@/gi, '$1***@')
    || 'network request failed'
}

export async function readGitHubResource(url, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch
  const timeoutMs = options.timeoutMs ?? CONNECTION_TEST_TIMEOUT_MS
  if (typeof fetchImpl !== 'function') {
    return {
      ok: false,
      url,
      error: { code: 'UNAVAILABLE', message: 'fetch is not available' },
    }
  }

  const startedAt = performance.now()
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        accept: '*/*',
        'user-agent': USER_AGENT,
      },
    })
    const headersAt = performance.now()
    if (!response.ok) {
      try {
        await response.body?.cancel?.()
      } catch {
        // The HTTP error is the useful result here.
      }
      return {
        ok: false,
        url,
        status: response.status,
        latencyMs: Math.round(headersAt - startedAt),
        elapsedMs: Math.round(headersAt - startedAt),
        error: {
          code: 'HTTP_STATUS',
          status: response.status,
          message: `GitHub returned HTTP ${response.status}`,
        },
      }
    }

    const body = await response.arrayBuffer()
    const finishedAt = performance.now()
    return {
      ok: true,
      url,
      status: response.status,
      bytes: body.byteLength,
      latencyMs: Math.round(headersAt - startedAt),
      elapsedMs: Math.max(1, Math.round(finishedAt - startedAt)),
    }
  } catch (error) {
    return {
      ok: false,
      url,
      elapsedMs: Math.max(0, Math.round(performance.now() - startedAt)),
      error: timedOut
        ? { code: 'TIMEOUT', message: `Timed out after ${timeoutMs} ms` }
        : { code: 'NETWORK', message: formatNetworkError(error) },
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function testGithubConnection(options = {}) {
  const url = options.url ?? GITHUB_CONNECTION_TEST_URL
  const result = await readGitHubResource(url, {
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs ?? CONNECTION_TEST_TIMEOUT_MS,
  })
  if (!result.ok) return result
  return {
    ok: true,
    url,
    status: result.status,
    latencyMs: result.latencyMs,
    elapsedMs: result.elapsedMs,
  }
}

export async function measureGithubDownload(options = {}) {
  const url = options.url ?? GITHUB_SPEED_TEST_URL
  const result = await readGitHubResource(url, {
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs ?? SPEED_TEST_TIMEOUT_MS,
  })
  if (!result.ok) return result

  const seconds = result.elapsedMs / 1000
  const bytesPerSecond = result.bytes / seconds
  return {
    ok: true,
    url,
    status: result.status,
    bytes: result.bytes,
    latencyMs: result.latencyMs,
    elapsedMs: result.elapsedMs,
    bytesPerSecond: Math.round(bytesPerSecond),
    mbps: Math.round((bytesPerSecond * 8 / 1_000_000) * 100) / 100,
  }
}
