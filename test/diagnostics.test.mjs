import assert from 'node:assert/strict'
import test from 'node:test'
import {
  measureGithubDownload,
  testGithubConnection,
} from '../lib/github-diagnostics.js'

test('connection test reports the HTTP status and latency', async () => {
  let receivedUrl
  let receivedMethod
  const fetchImpl = async (url, init) => {
    receivedUrl = url
    receivedMethod = init.method
    await new Promise((resolve) => setTimeout(resolve, 5))
    return new Response(new Uint8Array(16), { status: 200 })
  }

  const result = await testGithubConnection({ fetchImpl })
  assert.equal(result.ok, true)
  assert.equal(result.status, 200)
  assert.equal(result.url, 'https://github.com/robots.txt')
  assert.equal(receivedUrl, 'https://github.com/robots.txt')
  assert.equal(receivedMethod, 'GET')
  assert.equal(typeof result.latencyMs, 'number')
  assert.ok(result.latencyMs >= 0)
})

test('connection test reports an HTTP error without throwing', async () => {
  const fetchImpl = async () => new Response('denied', { status: 403 })
  const result = await testGithubConnection({ fetchImpl })
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'HTTP_STATUS')
  assert.equal(result.status, 403)
})

test('connection test reports a timeout', async () => {
  const fetchImpl = (_url, init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => {
      const error = new Error('This operation was aborted')
      error.name = 'AbortError'
      reject(error)
    }, { once: true })
  })

  const result = await testGithubConnection({ fetchImpl, timeoutMs: 25 })
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'TIMEOUT')
})

test('connection test exposes upstream network failures', async () => {
  const cause = new Error('upstream proxy returned 405 for CONNECT')
  const fetchImpl = async () => {
    throw new TypeError('fetch failed', { cause })
  }
  const result = await testGithubConnection({ fetchImpl })
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'NETWORK')
  assert.match(result.error.message, /405/)
})

test('speed test measures downloaded bytes and throughput', async () => {
  const payload = new Uint8Array(2048)
  const fetchImpl = async () => {
    await new Promise((resolve) => setTimeout(resolve, 10))
    return new Response(payload, { status: 200 })
  }

  const result = await measureGithubDownload({ fetchImpl })
  assert.equal(result.ok, true)
  assert.equal(result.status, 200)
  assert.equal(result.bytes, payload.byteLength)
  assert.ok(result.elapsedMs >= 1)
  assert.ok(result.bytesPerSecond > 0)
  assert.ok(result.mbps > 0)
  assert.match(result.url, /github\.com/)
})
