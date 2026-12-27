# dsh-github-proxy

DeepSeek Harness bundle that sends GitHub-related HTTP(S) traffic through a user-configured HTTP/HTTPS proxy while keeping other hosts on a direct connection.

## Features

- GitHub requests from DSH and its `git`/`gh` child processes go through the configured proxy.
- Only GitHub domains are routed; other destinations stay direct.
- Supports HTTP and HTTPS upstream proxies, including Basic authentication in the URL.
- Includes a settings card with a connection test and a download speed test.

## Install

Install from the DSH plugin market (dshmarket) once listed, or add this repository in DSH's plugin installation flow:

`https://github.com/0999we/dsh-github-proxy`

The package declares a `dsh.bundle` manifest and ships both the Host and browser UI parts.

## Configure

Open **Settings → Plugins → Installed → GitHub 代理 → Settings** (or click the
configure control on its row) and set the proxy address:

- `http://127.0.0.1:7890`
- `http://user:password@127.0.0.1:7890`
- `https://proxy.example.com:8443`

The change takes effect immediately. Clear the field to disable the plugin's routing.

## 测试连接与测速

在 **GitHub 代理** 设置卡片中：

- **测试连接**：请求 `https://github.com/robots.txt`，显示状态码和延迟。
- **测试网络速度**：下载 GitHub 的 `gitignore` 示例压缩包，显示下载大小、耗时和速度。

两个测试都会经过上面配置的代理，并且需要先保存代理地址。未配置代理时按钮不可用。

## How it works

The plugin starts a loopback HTTP proxy that serves as DSH's process-wide proxy target. It forwards matching GitHub hostnames to the configured upstream proxy and connects every other host directly. This keeps non-GitHub model and API traffic off the upstream proxy while still letting DSH's in-process `fetch` and spawned `git`/`gh` processes share the same routing.

## Limitations

- SOCKS and PAC proxies are not supported. Only `http://` and `https://` upstream proxy URLs are accepted.
- GitHub SSH remotes (`git@github.com:...`) bypass the HTTP proxy; use HTTPS remotes.
- The proxy applies to DSH and its launched child processes. Configure other applications separately.

## Development

Run the unit tests from this directory:

```sh
npm test
```

## License

MIT
