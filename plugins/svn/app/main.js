(() => {
  const $ = id => document.getElementById(id)
  const node = (tag, className, text) => {
    const el = document.createElement(tag)
    if (className) el.className = className
    if (text != null) el.textContent = text
    return el
  }
  const on = (id, handler) => { $(id).onclick = handler }
  function button(label, className, action) {
    const el = node('button', className)
    el.title = label
    el.setAttribute('aria-label', label)
    el.onclick = action
    return el
  }
  const actions = {
    add: ['添加到版本控制', '仅添加列出的路径。添加目录时，目录中的文件需要另行添加。', '确认添加'],
    commit: ['提交所选更改', '仅将以下路径提交到 SVN 服务器。', '确认提交'],
    revert: ['还原文件', '此操作会丢弃文件和属性的本地修改，无法撤销。', '确认还原'],
    update: ['更新工作副本', '从服务器更新整个工作副本。保留本地修改，遇到冲突时暂停处理。外部引用不会更新。', '确认更新']
  }
  const badges = {
    added: ['A', 'green', '已添加'], modified: ['M', 'orange', '已修改'],
    deleted: ['D', 'red', '已删除'], conflicted: ['C', 'red', '有冲突'],
    unversioned: ['?', 'muted-fg', '未纳入版本控制'], missing: ['!', 'red', '本地缺失'],
    replaced: ['R', 'orange', '已替换'], obstructed: ['!', 'red', '路径受阻']
  }
  let repo, current, history = false, entries = [], mode = 'unified', patch
  let loading = false, ticket, toastTimer, generation = 0, draft = ''
  let prefs = {}
  const prefix = settings => settings.commitPrefix?.trim() ? settings.commitPrefix.trim() + ' ' : ''
  const checked = new Set(), collapsed = new Set()
  const matches = text => text.toLowerCase().includes($('query').value.trim().toLowerCase())
  const narrow = () => matchMedia('(max-width: 665px)').matches
  const parts = file => [file.slice(0, file.lastIndexOf('/') + 1), file.slice(file.lastIndexOf('/') + 1)]
  const selected = () => repo.files.filter(f => f.canCommit && checked.has(f.path))

  function notify(message, error = false) {
    clearTimeout(toastTimer)
    $('notice').hidden = false
    $('notice').classList.toggle('error', error)
    $('note').textContent = message
    if (!error) toastTimer = setTimeout(() => { $('notice').hidden = true }, 4200)
  }
  function empty(parent, symbol, label, hint = '', action) {
    const box = node('div', 'empty')
    box.append(icon(symbol), node('h3', '', label))
    if (hint) box.append(node('p', '', hint))
    if (action) box.append(action)
    parent.replaceChildren(box)
  }
  function setBusy(value) {
    loading = value
    $('workspace').inert = value
    $('refresh').classList.toggle('fetching', value)
    $('workspace').setAttribute('aria-busy', value)
  }
  function showPicker(error = '') {
    $('folder').value = repo?.root || ''
    $('pickError').textContent = error
    $('leave').hidden = !repo
    if (!$('picker').open) $('picker').showModal()
    $('folder').focus()
    $('folder').select()
  }
  function compose() {
    const n = checked.size
    $('selection').textContent = n ? '已选 ' + n + ' 项' : '勾选要提交的更改'
    $('clear').hidden = !n
    $('commitText').textContent = n ? '提交所选更改 (' + n + ')' : '提交'
    const text = $('message').value.trim()
    $('commit').disabled = !!prefs.readOnly || !n || !text || text === prefix(prefs).trim()
  }
  function box(label, active, toggle) {
    const el = node('input')
    el.type = 'checkbox'
    el.checked = active
    el.setAttribute('aria-label', label)
    el.onchange = () => { toggle(el.checked); renderList(); compose() }
    return el
  }
  function paintFiles(isNew, files) {
    if (!files.length) return
    const label = isNew ? '未纳入版本控制' : '工作副本'
    const group = node('div', 'group')
    const choices = files.filter(f => f.canCommit)
    if (choices.length) {
      const n = choices.filter(f => checked.has(f.path)).length
      const all = box('全选当前可提交项', choices.length === n, value => {
        for (const file of choices) value ? checked.add(file.path) : checked.delete(file.path)
      })
      all.indeterminate = n > 0 && n !== choices.length
      group.append(all)
    }
    const toggle = button(label, 'heading', () => {
      if (collapsed.has(label)) collapsed.delete(label)
      else collapsed.add(label)
      renderList()
    })
    toggle.setAttribute('aria-expanded', !collapsed.has(label))
    toggle.append(node('strong', '', label), node('small', '', files.length), icon(collapsed.has(label) ? 'right' : 'down'))
    group.append(toggle)
    $('list').append(group)
    if (collapsed.has(label)) return
    const rows = document.createDocumentFragment()
    for (const file of files) {
      const row = node('div', 'row')
      const [symbol, color, meaning] = badges[file.status] || ['·', 'muted-fg', file.status]
      const [dir, name] = parts(file.path)
      if (file.canCommit) {
        const check = box('选择 ' + file.path, checked.has(file.path), value => {
          value ? checked.add(file.path) : checked.delete(file.path)
        })
        row.append(check)
      } else if (file.canAdd) {
        const add = button('添加 ' + file.path, 'icon', () => prepare('add', [file]))
        add.append(icon('plus'))
        add.style.width = '14px'
        row.append(add)
      } else row.append(node('span', 'file-icon'))
      const open = button(file.path + ' · ' + meaning, 'file', () => inspect(file, true))
      if (current?.path === file.path) {
        row.classList.add('selected')
        open.setAttribute('aria-current', 'true')
      }
      open.append(fileIcon(file), node('span', 'basename clip', name))
      if (dir) open.append(node('small', 'clip', dir.slice(0, -1)))
      const status = node('span', 'status', symbol)
      status.style.color = 'var(--' + color + ')'
      status.title = meaning
      open.append(status)
      row.append(open)
      rows.append(row)
    }
    $('list').append(rows)
  }
  function renderList() {
    const parent = $('list')
    const top = parent.scrollTop
    parent.replaceChildren()
    if (history) {
      for (const entry of entries.filter(e => matches([e.author, e.message, 'r' + e.revision].join(' ')))) {
        const title = entry.message || '无提交说明'
        const row = button('r' + entry.revision + ' · ' + title, 'entry', () => inspect(entry, true))
        if (current?.revision === entry.revision) row.classList.add('selected')
        const meta = node('small')
        const time = new Date(entry.date)
        const date = node('time', '', time.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' }))
        date.title = time.toLocaleString()
        meta.append(node('span', 'tag', 'r' + entry.revision), node('span', 'clip', entry.author || '未知作者'), date)
        row.append(node('span', 'clip', title.split('\n')[0]), meta)
        parent.append(row)
      }
    } else {
      const files = repo.files.filter(f => matches(f.path))
      paintFiles(false, files.filter(f => f.status !== 'unversioned'))
      paintFiles(true, files.filter(f => f.status === 'unversioned'))
    }
    if (!parent.childElementCount) {
      const query = $('query').value.trim()
      empty(parent, query ? 'search' : history ? 'history' : 'done',
        query ? '没有匹配的项目' : history ? '暂无历史记录' : repo.hiddenCount ? '没有已纳入版本控制的更改' : '没有本地更改',
        !query && !history && repo.hiddenCount ? '已隐藏 ' + repo.hiddenCount + ' 项未纳入版本控制的文件。' : '')
    }
    parent.scrollTop = top
  }

  function showPatch() {
    if (patch == null) return
    $('diff').scrollTo(0, 0)
    const { added, removed } = SvnDiff.render($('diff'), patch, mode, { showPath: history })
    $('added').textContent = '+' + added
    $('removed').textContent = '−' + removed
    $('stats').hidden = !added && !removed
    $('modes').hidden = !patch
  }

  async function inspect(item, navigate = false) {
    current = item
    const id = ++generation
    if (navigate) $('layout').classList.add('inspecting')
    renderList()
    patch = null
    $('crumb').replaceChildren()
    for (const el of ['stats', 'revert', 'logInfo', 'modes', 'readOnly']) $(el).hidden = true
    if (!item) {
      $('crumb').textContent = history ? '版本差异' : '文件差异'
      empty($('diff'), history ? 'history' : 'done', history ? '暂无历史记录' : '没有需要审查的更改',
        history ? '' : '所有受版本控制的文件均无本地更改。')
      return
    }
    if (history) {
      $('crumb').append(icon('history'), node('strong', 'clip', 'r' + item.revision + ' · 版本差异'))
      $('logInfo').hidden = false
      $('logInfo').replaceChildren(node('div', '', item.message || '无提交说明'),
        node('small', '', (item.author || '未知作者') + ' · ' + new Date(item.date).toLocaleString('zh-CN')))
    } else {
      const [dir, name] = parts(item.path)
      $('crumb').title = item.path
      $('crumb').append(fileIcon(item), node('span', 'folder clip', dir), node('strong', 'clip', name))
      $('revert').hidden = !item.canRevert
      if (!prefs.readOnly && !item.canCommit && !item.canAdd) {
        $('readOnly').hidden = false
        $('readOnly').textContent = item.switched ? '只读 · 此路径已切换到其他仓库位置。'
          : item.status === 'conflicted' ? '只读 · 请先在 SVN 客户端中解决冲突。'
          : '只读 · 请在 SVN 客户端中处理此路径。'
      }
      if (!item.canDiff) {
        if (item.canAdd) {
          const add = button('添加到版本控制', 'outline', () => prepare('add', [item]))
          add.append(icon('plus'), '添加到版本控制')
          empty($('diff'), item.dir ? 'folder' : 'file', '未纳入版本控制',
            '添加后即可检查更改并选择是否提交。', add)
        } else if (prefs.readOnly && item.status === 'unversioned') {
          empty($('diff'), 'file', '未纳入版本控制', '只读模式下无法添加文件。')
        } else {
          empty($('diff'), 'alert', '请在 SVN 客户端中处理', item.reason || '此状态不支持在面板中修改。')
        }
        return
      }
    }
    $('diff').replaceChildren(node('div', 'empty', '正在读取差异…'))
    try {
      const result = history ? await bridge.call('svn_revision', { root: repo.root, revision: item.revision })
        : await bridge.call('svn_diff', { root: repo.root, path: item.path })
      if (id !== generation) return
      if (!history && result.version !== item.version) throw new Error('文件已变化，刷新后即可查看最新差异。')
      patch = result.diff
      showPatch()
    } catch (error) {
      if (id === generation) empty($('diff'), 'alert', '无法显示差异', error.message)
    }
  }

  async function syncView(keep = false) {
    const last = keep ? current : undefined
    current = undefined
    generation++
    $('history').setAttribute('aria-pressed', history)
    $('changes').setAttribute('aria-pressed', !history)
    $('composer').hidden = history || !repo.files.some(f => f.canCommit)
    $('query').placeholder = history ? '筛选版本、作者或说明' : '筛选文件路径'
    if (!keep) {
      $('filter').hidden = true
      $('search').setAttribute('aria-expanded', 'false')
      $('query').value = ''
      $('layout').classList.remove('inspecting')
    }
    compose()
    if (history) {
      entries = []
      $('list').replaceChildren(node('div', 'empty', '正在读取历史记录…'))
      $('diff').replaceChildren()
      $('crumb').textContent = '版本差异'
      for (const el of ['stats', 'revert', 'logInfo', 'modes', 'readOnly']) $(el).hidden = true
      try {
        entries = (await bridge.call('svn_log', { root: repo.root, limit: prefs.historyLimit || 50 })).entries
      } catch (error) {
        empty($('list'), 'alert', '无法读取历史记录', error.message)
        return
      }
    }
    const item = history ? (entries.find(e => e.revision === last?.revision) || entries[0])
      : (repo.files.find(e => e.path === last?.path) || repo.files.find(e => e.canDiff) || repo.files[0])
    if (narrow() && !$('layout').classList.contains('inspecting')) {
      renderList()
      $('diff').replaceChildren()
      return
    }
    void inspect(item)
  }
  async function load(data, keep = false) {
    if (data.choose) {
      draft = data.draft || ''
      if (standalone) throw new Error(data.error || '未找到工作副本。')
      $('opening').textContent = '等待选择工作副本…'
      showPicker(data.error)
      return
    }
    const previous = prefs
    prefs = data.preferences || previous
    if (!keep || prefs.diffView !== previous.diffView) {
      mode = prefs.diffView === '并排视图' ? 'split' : 'unified'
      for (const label of ['unified', 'split']) $(label).setAttribute('aria-pressed', mode === label)
    }
    const visible = data.files.filter(f => prefs.showUnversioned !== false || f.status !== 'unversioned')
    const files = prefs.readOnly ? visible.map(f => ({ ...f, canAdd: false, canCommit: false, canRevert: false })) : visible
    data = { ...data, files, hiddenCount: data.files.length - files.length }
    $('locked').hidden = !prefs.readOnly
    $('update').disabled = !!prefs.readOnly
    if (!keep || data.root !== repo?.root) {
      history = false
      checked.clear()
      collapsed.clear()
      const proposed = data.draft || draft
      const start = prefix(prefs)
      $('message').value = proposed.startsWith(start) || start.length + proposed.length > 4000 ? proposed : start + proposed
      draft = ''
    } else {
      if (!$('message').value || $('message').value === prefix(previous)) $('message').value = prefix(prefs)
      for (const path of checked) {
        const old = repo.files.find(f => f.path === path)
        if (!data.files.some(f => f.canCommit && f.path === path && f.version === old?.version)) checked.delete(path)
      }
    }
    repo = data
    $('opening').hidden = true
    $('workspace').hidden = false
    $('name').textContent = data.name
    $('project').title = data.root
    $('project').disabled = standalone
    $('project').querySelector('i').hidden = standalone
    document.title = 'SVN · ' + data.name
    $('revision').textContent = 'r' + data.revision
    $('location').textContent = data.location
    $('count').textContent = data.files.length
    await syncView(keep)
  }
  async function refresh() {
    if (loading) return
    setBusy(true)
    try { await load(await bridge.call('svn_status', { root: repo.root }), true) }
    catch (error) { notify(error.message, true) }
    finally { setBusy(false) }
  }
  async function prepare(action, files = []) {
    if (prefs.readOnly || loading || $('confirm').open || (action === 'commit' && $('commit').disabled)) return
    setBusy(true)
    $('notice').hidden = true
    try {
      const args = { root: repo.root, action, files: files.map(({ path, version }) => ({ path, version })) }
      if (action === 'commit') args.message = $('message').value
      const plan = await bridge.call('svn_prepare', args)
      const [title, help, confirm] = actions[action]
      $('promptTitle').textContent = title + (files.length ? ' · ' + files.length + ' 项' : '')
      $('promptHelp').textContent = help + (action === 'update' ? ' 当前有 ' + plan.modified + ' 项更改。' : '')
      if (action === 'commit') $('promptHelp').textContent += plan.keepLocks
        ? ' 将保留已有文件锁。' : ' 提交成功后将释放所选文件的锁。'
      $('target').textContent = plan.root
      $('targets').textContent = plan.files.map(f => f.path).join('\n')
      $('logMessage').textContent = plan.message
      $('proceed').textContent = confirm
      $('proceed').classList.toggle('danger', action === 'revert')
      ticket = plan.ticket
      $('confirm').showModal()
      $('cancel').focus()
    } catch (error) { notify(error.message, true) }
    finally { setBusy(false) }
  }
  async function apply() {
    if (!ticket || loading) return
    const pending = ticket
    ticket = null
    $('confirm').close()
    setBusy(true)
    $('notice').hidden = true
    try {
      const result = await bridge.call('svn_apply', { ticket: pending })
      const rev = result.output.match(/(?:revision|版本)\s*(\d+)/i)?.[1]
      if (result.action === 'commit') {
        checked.clear()
        $('message').value = prefix(prefs)
      }
      $('layout').classList.remove('inspecting')
      $('query').value = ''
      const done = {
        commit: '已提交 ' + result.count + ' 项' + (rev ? ' · r' + rev : ''),
        update: '工作副本已更新', add: '已添加到版本控制', revert: '已还原所选文件'
      }[result.action]
      notify(done)
      try {
        await load(await bridge.call('svn_status', { root: repo.root }), true)
        const conflicts = repo.files.filter(f => f.status === 'conflicted')
        if (conflicts.length) notify(done + '，仍有 ' + conflicts.length + ' 项冲突需要处理。', true)
      } catch (error) { notify(done + '。刷新失败，请检查工作副本。\n' + error.message, true) }
    } catch (error) { notify(error.message + '\n重新操作前请刷新状态。', true) }
    finally { setBusy(false) }
  }

  attachSettings(async values => {
    if ($('picker').open) {
      $('folder').value = values.workingCopy || repo?.root || ''
      $('pickError').textContent = ''
      return
    }
    notify('SVN 设置已保存。')
    await refresh()
  })
  on('project', () => showPicker())
  on('refresh', refresh)
  on('update', () => prepare('update'))
  on('dismiss', () => { $('notice').hidden = true })
  on('search', () => {
    $('filter').hidden = !$('filter').hidden
    $('search').setAttribute('aria-expanded', !$('filter').hidden)
    if (!$('filter').hidden) $('query').focus()
    else { $('query').value = ''; renderList() }
  })
  $('query').oninput = renderList
  $('query').onkeydown = event => { if (event.key === 'Escape') $('search').click() }
  $('message').oninput = compose
  $('message').onkeydown = event => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') $('commit').click()
  }
  on('clear', () => { checked.clear(); renderList(); compose() })
  on('commit', () => prepare('commit', selected()))
  on('revert', () => prepare('revert', [current]))
  on('cancel', () => $('confirm').close())
  $('confirm').onclose = () => { ticket = null }
  on('proceed', apply)
  on('back', () => $('layout').classList.remove('inspecting'))
  on('leave', () => $('picker').close())
  $('picker').oncancel = event => { if (!repo) event.preventDefault() }
  $('folder').onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) $('openFolder').click()
  }
  $('openFolder').onclick = async () => {
    if (!$('folder').reportValidity()) return
    const submit = $('openFolder')
    submit.disabled = true
    $('pickError').textContent = ''
    try {
      const root = $('folder').value.trim().replace(/^"(.*)"$/, '$1')
      const data = await bridge.call('svn_status', { root })
      if (!$('picker').open) return
      $('picker').close()
      await load(data)
    } catch (error) { $('pickError').textContent = error.message }
    finally { submit.disabled = false }
  }
  for (const id of ['changes', 'history']) on(id, async () => {
    if (loading || history === (id === 'history')) return
    history = !history
    setBusy(true)
    try { await syncView() } finally { setBusy(false) }
  })
  for (const id of ['unified', 'split']) on(id, () => {
    mode = id
    for (const label of ['unified', 'split']) $(label).setAttribute('aria-pressed', mode === label)
    showPatch()
  })
  matchMedia('(max-width: 665px)').onchange = () => {
    if (repo && !narrow() && !current && !loading) void inspect(history ? entries[0] : repo.files[0])
  }
  const fail = error => empty($('opening'), 'alert', '无法打开 SVN 面板', error.message)
  bridge.connect(load, fail).catch(fail)
})()
