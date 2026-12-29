// The in-panel shortcut renders the same schema as the native plugin settings.
function attachSettings(onSaved) {
  const $ = id => document.getElementById(id)
  const dialog = $('preferences')
  const save = $('saveSettings')
  if (standalone) dialog.querySelector('footer span').textContent = '保存在本机预览配置中'
  const controls = new Map()
  let values, saving = false, generation = 0
  function error(message) {
    $('settingsError').hidden = !message
    $('settingsError').textContent = message || ''
  }
  function input(key, field, value) {
    const row = document.createElement('label')
    const copy = document.createElement('span')
    const control = document.createElement(field.enum ? 'select' : 'input')
    copy.textContent = field.title
    if (field.description) {
      const help = document.createElement('small')
      help.textContent = field.description
      copy.append(help)
    }
    control.id = 'pref-' + key
    control.name = key
    control.setAttribute('aria-label', field.title)
    control.autocomplete = 'off'
    if (field.enum) {
      for (const option of field.enum) control.add(new Option(option, option))
      control.value = value
    } else if (field.type === 'boolean') {
      control.type = 'checkbox'
      control.setAttribute('role', 'switch')
      control.checked = value
    } else if (field.type === 'integer') {
      control.type = 'number'
      control.min = field.minimum
      control.max = field.maximum
      control.step = 1
      control.required = true
      control.value = value
    } else {
      row.className = 'pref-text'
      control.type = 'text'
      control.maxLength = field.maxLength
      control.value = value
      control.placeholder = key === 'workingCopy' ? '选择工作副本时手动输入' : '不添加前缀'
      control.spellcheck = false
    }
    controls.set(key, control)
    row.append(copy, control)
    return row
  }
  function inspection() {
    const row = document.createElement('div')
    row.className = 'pref-inspect'
    const action = document.createElement('button')
    action.type = 'button'
    action.className = 'outline'
    action.textContent = '检查 SVN 客户端'
    const message = document.createElement('small')
    message.setAttribute('role', 'status')
    message.textContent = '检查本机路径和版本，不连接仓库。'
    action.onclick = async () => {
      action.disabled = true
      try {
        const result = await bridge.call('svn_check_client')
        message.textContent = 'SVN ' + result.version + ' · ' + result.executable
      } catch (e) { message.textContent = e.message }
      finally { action.disabled = false }
    }
    row.append(action, message)
    return row
  }
  function changed() {
    const set = {}
    for (const [key, el] of controls) {
      const next = el.type === 'checkbox' ? el.checked : el.type === 'number' ? el.valueAsNumber : el.value
      if (next !== values[key]) set[key] = next
    }
    return set
  }
  async function show() {
    const id = ++generation
    controls.clear()
    values = null
    error()
    save.disabled = true
    $('options').textContent = '正在读取设置…'
    dialog.showModal()
    try {
      const data = await bridge.call('svn_settings_read')
      if (id !== generation || !dialog.open) return
      values = data.values
      $('options').replaceChildren()
      for (const group of data.layout) {
        const section = document.createElement('section')
        const heading = document.createElement('h3')
        heading.textContent = group.title
        section.append(heading)
        for (const item of group.items) {
          if (item.kind === 'tool' && item.tool === 'svn_check_client') section.append(inspection())
          if (item.kind !== 'property') continue
          const key = item.property
          section.append(input(key, data.schema.properties[key], values[key]))
        }
        $('options').append(section)
      }
      $('options').scrollTop = 0
    } catch (e) {
      $('options').replaceChildren()
      error(e.message)
    }
  }
  $('settings').onclick = $('pickSettings').onclick = show
  $('discardSettings').onclick = $('closeSettings').onclick = () => { if (!saving) dialog.close() }
  dialog.oncancel = event => { if (saving) event.preventDefault() }
  $('settingsForm').oninput = () => {
    error()
    save.disabled = !Object.keys(changed()).length
  }
  // Some MCP Apps sandboxes disallow native form submissions, even with preventDefault.
  $('settingsForm').onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing && ['text', 'number'].includes(event.target.type)) save.click()
  }
  save.onclick = async () => {
    if (!values || saving || save.disabled) return
    for (const el of controls.values()) if (!el.reportValidity()) return
    saving = true
    save.disabled = true
    $('options').inert = true
    try {
      const result = await bridge.call('svn_settings_update', { set: changed() })
      dialog.close()
      await onSaved(result.values)
    } catch (e) { error(e.message); save.disabled = false }
    finally { saving = false; $('options').inert = false }
  }
}
