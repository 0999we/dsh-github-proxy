window.__ModuleLoader__.load({
  id: 'dsh-github-proxy',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    const NS = 'githubProxy'
    const NAMESPACE = 'github-proxy'
    const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//

    const zh = {
      'settings.title': 'GitHub 代理',
      'settings.description': '只让 GitHub 相关域名走这个代理。应用内请求以及 git、gh 等子进程都会生效，其他网站保持直连。',
      'settings.addressLabel': '代理地址',
      'settings.placeholder': 'http://127.0.0.1:7890',
      'settings.hint': '支持 HTTP / HTTPS 代理。保存后立即生效；留空并保存，或点击“关闭代理”，即可恢复直连。',
      'settings.configured': '已配置',
      'settings.direct': '直连',
      'settings.save': '保存',
      'settings.saving': '保存中…',
      'settings.clear': '关闭代理',
      'settings.loading': '正在读取配置…',
      'settings.loadingShort': '读取中',
      'settings.unavailable': '当前 DSH 版本没有提供这个插件的配置表单。',
      'settings.unavailableShort': '不可用',
      'settings.readOnly': '当前配置为只读，暂时无法保存。',
      'settings.saved': '已保存。保存后立即生效。',
      'settings.cleared': '代理已关闭，GitHub 将直连。',
      'settings.saveFailed': '保存失败，请稍后重试。',
      'settings.invalidUrl': '代理地址格式不正确，请检查后重试。',
      'settings.unsupportedScheme': '只支持 http:// 或 https:// 代理地址。',
      'settings.missingHost': '代理地址缺少主机名。',
      'settings.pathNotAllowed': '代理地址只能包含协议、主机和端口。',
      'settings.queryNotAllowed': '代理地址不能包含查询参数或锚点。',
      'probe.test': '测试连接',
      'probe.testing': '测试中…',
      'probe.speed': '测速',
      'probe.speeding': '测速中…',
      'probe.testSuccess': '连接成功',
      'probe.speedSuccess': '测速完成',
      'probe.http': 'HTTP',
      'probe.latency': '延迟',
      'probe.ms': '毫秒',
      'probe.downloaded': '已下载',
      'probe.duration': '用时',
      'probe.secUnit': '秒',
      'probe.speedLabel': '平均速度',
      'probe.saveFirst': '有未保存的修改，请先保存再测试。',
      'probe.configureFirst': '填写并保存代理地址后，即可测试连接和测速。',
      'probe.notConfigured': '代理尚未生效，请先保存代理地址。',
      'probe.timeout': '请求超时，请检查代理网络。',
      'probe.httpStatus': 'GitHub 返回了 HTTP',
      'probe.network': '网络错误',
      'probe.unavailable': '当前环境不支持发起测试。',
      'probe.requestFailed': '无法连接插件测试接口，请刷新页面或重载插件。',
      'probe.failed': '测试失败',
    }

    const en = {
      'settings.title': 'GitHub proxy',
      'settings.description': 'Routes GitHub domains through this proxy for in-app requests and git/gh child processes. All other sites stay direct.',
      'settings.addressLabel': 'Proxy address',
      'settings.placeholder': 'http://127.0.0.1:7890',
      'settings.hint': 'HTTP / HTTPS proxies are supported. Changes apply immediately after saving. Clear the field or use Close proxy to restore direct connections.',
      'settings.configured': 'Configured',
      'settings.direct': 'Direct',
      'settings.save': 'Save',
      'settings.saving': 'Saving…',
      'settings.clear': 'Close proxy',
      'settings.loading': 'Reading configuration…',
      'settings.loadingShort': 'Loading',
      'settings.unavailable': 'This DSH version does not expose a configuration form for this plugin.',
      'settings.unavailableShort': 'Unavailable',
      'settings.readOnly': 'This configuration is read-only and cannot be saved.',
      'settings.saved': 'Saved. The change applies immediately.',
      'settings.cleared': 'Proxy disabled. GitHub connects directly.',
      'settings.saveFailed': 'Could not save the setting. Please try again.',
      'settings.invalidUrl': 'That does not look like a valid proxy URL.',
      'settings.unsupportedScheme': 'Only http:// and https:// proxy addresses are supported.',
      'settings.missingHost': 'The proxy address has no host.',
      'settings.pathNotAllowed': 'The proxy address can only contain a scheme, host, and port.',
      'settings.queryNotAllowed': 'The proxy address must not contain a query or fragment.',
      'probe.test': 'Test connection',
      'probe.testing': 'Testing…',
      'probe.speed': 'Speed test',
      'probe.speeding': 'Testing speed…',
      'probe.testSuccess': 'Connected',
      'probe.speedSuccess': 'Speed test complete',
      'probe.http': 'HTTP',
      'probe.latency': 'Latency',
      'probe.ms': 'ms',
      'probe.downloaded': 'Downloaded',
      'probe.duration': 'Took',
      'probe.secUnit': 's',
      'probe.speedLabel': 'Average speed',
      'probe.saveFirst': 'Save your changes before testing.',
      'probe.configureFirst': 'Save a proxy address to enable the connection and speed tests.',
      'probe.notConfigured': 'The proxy is not active. Save a proxy address first.',
      'probe.timeout': 'The request timed out. Check the proxy connection.',
      'probe.httpStatus': 'GitHub returned HTTP',
      'probe.network': 'Network error',
      'probe.unavailable': 'This environment does not support running tests.',
      'probe.requestFailed': 'Could not reach the plugin test endpoint. Refresh the page or reload the plugin.',
      'probe.failed': 'Test failed',
    }

    function normalizeProxy(input) {
      const raw = input.trim()
      if (raw === '') return { value: '' }
      const candidate = SCHEME.test(raw) ? raw : `http://${raw}`
      let url
      try {
        url = new URL(candidate)
      } catch {
        return { error: 'invalidUrl' }
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return { error: 'unsupportedScheme' }
      }
      if (url.hostname === '') return { error: 'missingHost' }
      if (url.pathname !== '/' && url.pathname !== '') {
        return { error: 'pathNotAllowed' }
      }
      if (url.search !== '' || url.hash !== '') {
        return { error: 'queryNotAllowed' }
      }
      return { value: candidate }
    }

    const border = '1px solid var(--dsw-alias-border-l2, #d9dee7)'
    const primaryText = 'var(--dsw-alias-label-primary, #1f2328)'
    const secondaryText = 'var(--dsw-alias-label-secondary, #5c6570)'
    const tertiaryText = 'var(--dsw-alias-label-tertiary, #8b93a1)'
    const brand = 'var(--dsw-alias-brand-primary, #4f6ef7)'

    function secondaryButtonStyle(disabled) {
      return {
        background: 'transparent',
        border,
        borderRadius: '8px',
        color: secondaryText,
        cursor: disabled ? 'default' : 'pointer',
        fontFamily: 'inherit',
        fontSize: '13px',
        fontWeight: 500,
        height: '32px',
        lineHeight: '20px',
        opacity: disabled ? 0.45 : 1,
        padding: '0 12px',
      }
    }

    function formatBytes(bytes) {
      const value = Number(bytes)
      if (!Number.isFinite(value) || value <= 0) return '0 B'
      if (value < 1024) return `${value} B`
      if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
      return `${(value / 1024 / 1024).toFixed(2)} MB`
    }

    function describeProbeError(error, t) {
      const code = error && typeof error === 'object' ? error.code : undefined
      const message = error && typeof error === 'object' && typeof error.message === 'string'
        ? error.message
        : ''
      if (code === 'NOT_CONFIGURED') return t('probe.notConfigured')
      if (code === 'TIMEOUT') return t('probe.timeout')
      if (code === 'HTTP_STATUS') {
        return `${t('probe.httpStatus')} ${error.status ?? ''}`.trim()
      }
      if (code === 'NETWORK') {
        return message ? `${t('probe.network')}: ${message}` : t('probe.network')
      }
      if (code === 'UNAVAILABLE') return t('probe.unavailable')
      if (code === 'REQUEST_FAILED') {
        return message ? `${t('probe.requestFailed')} (${message})` : t('probe.requestFailed')
      }
      if (code === 'INTERNAL_ERROR') {
        return message ? `${t('probe.failed')}: ${message}` : t('probe.failed')
      }
      return message || t('probe.failed')
    }

    function probeResultText(result, t) {
      if (result.kind === 'test') {
        if (result.ok === true) {
          return `${t('probe.testSuccess')} · ${t('probe.http')} ${result.status} · ${t('probe.latency')} ${result.latencyMs} ${t('probe.ms')}`
        }
        return `${t('probe.failed')}: ${describeProbeError(result.error, t)}`
      }
      if (result.ok === true) {
        const seconds = Number(result.elapsedMs) / 1000
        const mbps = Number(result.mbps)
        const speed = Number.isFinite(mbps) ? `${mbps.toFixed(2)} Mbps` : ''
        return `${t('probe.speedSuccess')} · ${t('probe.downloaded')} ${formatBytes(result.bytes)} · ${t('probe.duration')} ${seconds.toFixed(2)} ${t('probe.secUnit')} · ${t('probe.speedLabel')} ${speed}`
      }
      return `${t('probe.failed')}: ${describeProbeError(result.error, t)}`
    }

    async function requestProbe(endpoint) {
      const relative = `dsh-github-proxy/${endpoint}`
      let path = `/${relative}`
      if (typeof document !== 'undefined') {
        try {
          const url = new URL(relative, document.baseURI)
          path = url.pathname + url.search
        } catch {
          path = `/${relative}`
        }
      }

      let response
      try {
        response = await fetch(path, {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { accept: 'application/json' },
        })
      } catch (error) {
        return {
          ok: false,
          error: {
            code: 'REQUEST_FAILED',
            message: error instanceof Error ? error.message : String(error),
          },
        }
      }

      let data = null
      try {
        data = await response.json()
      } catch {
        data = null
      }
      if (data === null || typeof data !== 'object' || typeof data.ok !== 'boolean') {
        return {
          ok: false,
          error: { code: 'REQUEST_FAILED', message: `HTTP ${response.status}` },
        }
      }
      if (!response.ok) {
        return {
          ok: false,
          error: {
            code: data.error?.code ?? 'REQUEST_FAILED',
            status: data.error?.status ?? response.status,
            message: data.error?.message ?? `HTTP ${response.status}`,
          },
        }
      }
      return data
    }

    function pushIcon() {
      return h('span', {
        'aria-hidden': 'true',
        style: {
          alignItems: 'center',
          background: 'var(--dsw-alias-bg-layer-2, #f3f4f6)',
          border,
          borderRadius: '8px',
          color: brand,
          display: 'inline-flex',
          flexShrink: 0,
          height: '32px',
          justifyContent: 'center',
          width: '32px',
        },
      }, h('svg', {
        width: 18,
        height: 18,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      },
      h('circle', { cx: 5.5, cy: 12, r: 2.25 }),
      h('circle', { cx: 18.5, cy: 12, r: 2.25 }),
      h('path', { d: 'M7.75 12h8.5' }),
      h('path', { d: 'M13.75 9.5 16.25 12l-2.5 2.5' })))
    }

    function createSettingsView(form) {
      const subscribe = (listener) => form.subscribe(listener)
      const getSnapshot = () => form.getSnapshot()

      function Settings(props) {
        const t = props.t
        const inputId = React.useId()
        const snapshot = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
        const saved = typeof snapshot.value?.proxyUrl === 'string' ? snapshot.value.proxyUrl : ''
        const [draft, setDraft] = React.useState(null)
        const [saving, setSaving] = React.useState(false)
        const [message, setMessage] = React.useState(null)
        const [probing, setProbing] = React.useState(null)
        const [probeResult, setProbeResult] = React.useState(null)
        const probeRun = React.useRef(0)
        const value = draft === null ? saved : draft
        const ready = snapshot.status === 'ready'
        const editable = ready && snapshot.writable === true
        const changed = value.trim() !== saved.trim()
        const configured = saved.trim() !== ''
        const primaryDisabled = !editable || saving || !changed
        const clearDisabled = !editable || saving || !configured
        const probeDisabled = !ready || !configured || changed || saving || probing !== null

        const header = h('div', {
          style: {
            alignItems: 'center',
            display: 'flex',
            gap: '10px',
            justifyContent: 'space-between',
            minWidth: 0,
          },
        },
        h('div', {
          style: {
            alignItems: 'center',
            display: 'flex',
            gap: '10px',
            minWidth: 0,
          },
        },
        pushIcon(),
        h('div', { style: { minWidth: 0 } },
          h('div', {
            style: {
              color: primaryText,
              fontSize: '15px',
              fontWeight: 600,
              lineHeight: '22px',
            },
          }, t('settings.title')))),
        h('span', {
          style: {
            background: 'var(--dsw-alias-bg-layer-2, #f3f4f6)',
            border,
            borderRadius: '999px',
            color: !ready ? tertiaryText : configured ? brand : secondaryText,
            fontSize: '12px',
            lineHeight: '18px',
            padding: '1px 8px',
            whiteSpace: 'nowrap',
          },
        }, !ready
          ? t(snapshot.status === 'loading' ? 'settings.loadingShort' : 'settings.unavailableShort')
          : t(configured ? 'settings.configured' : 'settings.direct')))

        if (props.view === 'summary') {
          return h('div', {
            style: {
              alignItems: 'center',
              background: 'var(--dsw-alias-bg-layer-2, #f3f4f6)',
              border,
              borderRadius: '10px',
              display: 'flex',
              gap: '12px',
              justifyContent: 'space-between',
              padding: '10px 12px',
            },
          },
          h('div', {
            style: {
              color: secondaryText,
              fontSize: '13px',
              lineHeight: '20px',
              minWidth: 0,
            },
          }, t('settings.title')),
          h('span', {
            style: {
              color: ready && configured ? brand : tertiaryText,
              fontSize: '12px',
              lineHeight: '18px',
              whiteSpace: 'nowrap',
            },
          }, !ready
            ? t(snapshot.status === 'loading' ? 'settings.loadingShort' : 'settings.unavailableShort')
            : t(configured ? 'settings.configured' : 'settings.direct')))
        }

        const resetProbe = () => {
          probeRun.current += 1
          setProbing(null)
          setProbeResult(null)
        }

        const runProbe = async (kind) => {
          if (probeDisabled) return
          const runId = probeRun.current + 1
          probeRun.current = runId
          setProbing(kind)
          setProbeResult(null)
          try {
            const result = await requestProbe(kind === 'test' ? 'test' : 'speed')
            if (runId !== probeRun.current) return
            setProbeResult({ kind, ...result })
          } catch (error) {
            if (runId !== probeRun.current) return
            setProbeResult({
              kind,
              ok: false,
              error: {
                code: 'REQUEST_FAILED',
                message: error instanceof Error ? error.message : String(error),
              },
            })
          } finally {
            if (runId === probeRun.current) setProbing(null)
          }
        }

        const apply = async (nextValue) => {
          setSaving(true)
          setMessage(null)
          let ok = false
          try {
            ok = await form.set('proxyUrl', nextValue)
          } catch {
            ok = false
          }
          setSaving(false)
          if (ok) {
            setDraft(null)
            resetProbe()
            setMessage({ tone: 'info', text: t(nextValue === '' ? 'settings.cleared' : 'settings.saved') })
          } else {
            setMessage({ tone: 'error', text: t('settings.saveFailed') })
          }
        }

        const save = async () => {
          if (primaryDisabled) return
          const normalized = normalizeProxy(value)
          if (normalized.error) {
            setMessage({ tone: 'error', field: true, text: t(`settings.${normalized.error}`) })
            return
          }
          await apply(normalized.value)
        }

        const clear = async () => {
          if (clearDisabled) return
          await apply('')
        }

        return h('section', {
          'data-github-proxy-settings': 'true',
          style: {
            background: 'var(--dsw-alias-bg-layer-1, #ffffff)',
            border,
            borderRadius: '12px',
            boxSizing: 'border-box',
            color: primaryText,
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            maxWidth: '720px',
            padding: '16px',
          },
        },
        header,
        h('p', {
          style: {
            color: secondaryText,
            fontSize: '13px',
            lineHeight: '20px',
            margin: 0,
          },
        }, t('settings.description')),
        !ready
          ? h('p', {
            style: {
              color: secondaryText,
              fontSize: '13px',
              lineHeight: '20px',
              margin: 0,
            },
          }, t(snapshot.status === 'loading' ? 'settings.loading' : 'settings.unavailable'))
          : null,
        editable ? null : h('p', {
          style: {
            color: secondaryText,
            fontSize: '12px',
            lineHeight: '18px',
            margin: 0,
          },
        }, t('settings.readOnly')),
        ready ? h('label', {
          htmlFor: inputId,
          style: {
            color: primaryText,
            display: 'flex',
            flexDirection: 'column',
            fontSize: '13px',
            fontWeight: 500,
            gap: '6px',
          },
        },
        t('settings.addressLabel'),
        h('input', {
          id: inputId,
          type: 'text',
          value,
          placeholder: t('settings.placeholder'),
          autoComplete: 'off',
          spellCheck: false,
          disabled: !editable || saving,
          'aria-invalid': message?.field === true ? 'true' : undefined,
          onChange: (event) => {
            setDraft(event.target.value)
            setMessage(null)
            if (probing !== null || probeResult !== null) resetProbe()
          },
          onKeyDown: (event) => {
            if (event.key !== 'Enter' || event.nativeEvent?.isComposing) return
            event.preventDefault()
            void save()
          },
          style: {
            background: 'var(--dsw-alias-bg-layer-1, #ffffff)',
            border,
            borderRadius: '8px',
            boxSizing: 'border-box',
            color: primaryText,
            fontFamily: 'inherit',
            fontSize: '13px',
            height: '36px',
            lineHeight: '20px',
            padding: '0 10px',
            width: '100%',
          },
        })) : null,
        ready ? h('p', {
          style: {
            color: tertiaryText,
            fontSize: '12px',
            lineHeight: '18px',
            margin: 0,
          },
        }, t('settings.hint')) : null,
        ready ? h('div', {
          style: {
            alignItems: 'center',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            marginTop: '2px',
          },
        },
        h('button', {
          type: 'button',
          disabled: primaryDisabled,
          onClick: () => { void save() },
          style: {
            background: brand,
            border: 'none',
            borderRadius: '8px',
            color: 'var(--dsw-alias-label-on-color, #ffffff)',
            cursor: primaryDisabled ? 'default' : 'pointer',
            fontFamily: 'inherit',
            fontSize: '13px',
            fontWeight: 500,
            height: '32px',
            lineHeight: '20px',
            opacity: primaryDisabled ? 0.45 : 1,
            padding: '0 12px',
          },
        }, saving ? t('settings.saving') : t('settings.save')),
        h('button', {
          type: 'button',
          disabled: probeDisabled,
          onClick: () => { void runProbe('test') },
          style: secondaryButtonStyle(probeDisabled),
        }, probing === 'test' ? t('probe.testing') : t('probe.test')),
        h('button', {
          type: 'button',
          disabled: probeDisabled,
          onClick: () => { void runProbe('speed') },
          style: secondaryButtonStyle(probeDisabled),
        }, probing === 'speed' ? t('probe.speeding') : t('probe.speed')),
        h('button', {
          type: 'button',
          disabled: clearDisabled,
          onClick: () => { void clear() },
          style: {
            background: 'transparent',
            border,
            borderRadius: '8px',
            color: secondaryText,
            cursor: clearDisabled ? 'default' : 'pointer',
            fontFamily: 'inherit',
            fontSize: '13px',
            fontWeight: 500,
            height: '32px',
            lineHeight: '20px',
            opacity: clearDisabled ? 0.45 : 1,
            padding: '0 12px',
          },
        }, t('settings.clear'))) : null,
        ready && (!configured || changed) ? h('p', {
          style: {
            color: tertiaryText,
            fontSize: '12px',
            lineHeight: '18px',
            margin: 0,
          },
        }, t(!configured ? 'probe.configureFirst' : 'probe.saveFirst')) : null,
        probeResult === null ? null : h('p', {
          role: 'status',
          'aria-live': 'polite',
          style: {
            color: probeResult.ok === true ? secondaryText : primaryText,
            fontSize: '12px',
            lineHeight: '18px',
            margin: 0,
          },
        }, probeResultText(probeResult, t)),
        message === null ? null : h('p', {
          role: 'status',
          'aria-live': 'polite',
          style: {
            color: message.tone === 'error' ? primaryText : secondaryText,
            fontSize: '12px',
            lineHeight: '18px',
            margin: 0,
          },
        }, message.text))
      }

      return Settings
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-github-proxy: locale')
      const t = ctx.locale.bind(NS)
      const Settings = createSettingsView(ctx.configForms.get(NAMESPACE))
      const inject = () => ({ t })

      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: 'dsh-github-proxy',
        locale: NS,
        inject,
      }, Settings))

      ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
        name: 'plugins.row.config',
        key: 'dsh-github-proxy#github-proxy',
        locale: NS,
        inject,
      }, Settings))
    }

    return {
      name: 'github-proxy',
      inject: ['slots', 'locale', 'configForms'],
      apply,
    }
  },
})
