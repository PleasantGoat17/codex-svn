const standalone = window === window.parent && location.hostname === '127.0.0.1'
const bridge = (() => {
  let app, token
  const unwrap = result => {
    if (result.isError) throw new Error(result.content?.[0]?.text || 'SVN 操作失败。')
    if (result._meta?.svnPreferences)
      return { ...result.structuredContent, preferences: result._meta.svnPreferences }
    return result._meta?.svn || result.structuredContent
  }
  function theme(context = {}) {
    if (context.theme) McpApp.applyDocumentTheme(context.theme)
    if (context.styles?.variables) McpApp.applyHostStyleVariables(context.styles.variables)
    if (context.safeAreaInsets) {
      const padding = ['top', 'right', 'bottom', 'left'].map(k => (context.safeAreaInsets[k] || 0) + 'px')
      document.body.style.setProperty('--insets', padding.join(' '))
    }
  }
  async function call(name, args = {}) {
    if (!standalone) {
      const result = await app.callServerTool({ name, arguments: args }, { timeout: 210000 })
      const data = unwrap(result)
      if (!data) throw new Error('客户端未返回面板数据，请刷新或更新 Codex。')
      return data
    }
    const response = await fetch('/call', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ name, args })
    })
    if (response.status === 403) throw new Error('请使用启动时提供的完整本机链接重新打开。')
    const result = await response.json()
    if (!response.ok) throw new Error(result.error)
    return result.data
  }
  async function connect(ready, fail) {
    if (standalone) {
      token = location.hash.slice(1)
      return ready(await call('svn_panel'))
    }
    app = new McpApp.App({ name: 'SVN', version: '0.2.0' },
      { availableDisplayModes: ['fullscreen', 'inline'] }, { autoResize: false })
    let input = {}
    app.ontoolinput = event => { input = event.arguments || {} }
    app.ontoolresult = async result => {
      try {
        const data = unwrap(result)
        if (data) return ready(data)
        if (input.root) return ready({ ...await call('svn_status', { root: input.root }), draft: input.draft })
        ready({ choose: true })
      } catch (error) { fail(error) }
    }
    app.onhostcontextchanged = theme
    await app.connect()
    theme(app.getHostContext())
  }
  return { connect, call }
})()
