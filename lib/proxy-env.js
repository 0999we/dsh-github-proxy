/**
 * Build the environment map expected by `@deepseek-ai/dsh-http-proxy`.
 * Each entry intentionally carries a `{ value }` object; the package reads
 * `env.get(name)?.value` rather than plain strings.
 */
export function createLocalProxyEnvironment(localProxy) {
  return new Map([
    ['http_proxy', { value: localProxy }],
    ['https_proxy', { value: localProxy }],
    ['no_proxy', { value: '' }],
  ])
}
