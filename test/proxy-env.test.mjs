import assert from 'node:assert/strict'
import test from 'node:test'
import { createLocalProxyEnvironment } from '../lib/proxy-env.js'

test('local proxy environment uses the value objects expected by dsh-http-proxy', () => {
  const env = createLocalProxyEnvironment('http://127.0.0.1:43210')

  assert.equal(env.size, 3)
  assert.deepEqual(env.get('http_proxy'), { value: 'http://127.0.0.1:43210' })
  assert.deepEqual(env.get('https_proxy'), { value: 'http://127.0.0.1:43210' })
  assert.deepEqual(env.get('no_proxy'), { value: '' })
})
