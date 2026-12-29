// Standalone Subversion unified diff reader. All repository data stays in text nodes.
;(() => {
  'use strict'

  const MAX_ROWS = 5000
  const MAX_COLUMNS = 16384
  const MAX_HIGHLIGHT = 1800
  const range = /^(@@|##) -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? \1/

  function parse(text) {
    const files = []
    let file, hunk, previous, left, right, oldCount, newCount
    let added = 0, removed = 0, digits = 2, rows = 0, clipped = false

    function open(path) {
      file = { path, blocks: [], added: 0, removed: 0 }
      if (++rows <= MAX_ROWS) files.push(file)
    }

    function clip(value) {
      if (value.length <= MAX_COLUMNS) return value
      clipped = true
      return value.slice(0, MAX_COLUMNS) + ' …'
    }

    // A source line can itself start with "+++" or "---". Only consume patch
    // headers outside a hunk, using SVN's declared old/new line counts.
    for (let start = 0; start < text.length;) {
      const end = text.indexOf('\n', start)
      const line = text.slice(start, end < 0 ? text.length : end).replace(/\r$/, '')
      start = end < 0 ? text.length : end + 1
      const prefix = line[0]
      if (previous && prefix === '\\') {
        previous.noNewline = true
        continue
      }
      previous = null
      if (hunk && ((prefix === '+' && newCount) || (prefix === '-' && oldCount) ||
          (prefix === ' ' && oldCount && newCount))) {
        const old = prefix === '+' ? null : left++
        const next = prefix === '-' ? null : right++
        if (old !== null) oldCount--
        if (next !== null) newCount--
        if (prefix === '+') { added++; file.added++ }
        if (prefix === '-') { removed++; file.removed++ }
        if (++rows <= MAX_ROWS) {
          digits = Math.max(digits, String(old ?? 0).length, String(next ?? 0).length)
          previous = { prefix, old, next, text: clip(line.slice(1)) }
          hunk.lines.push(previous)
        }
        continue
      }
      hunk = null
      if (line.startsWith('Index: ')) {
        open(clip(line.slice(7)))
        continue
      }
      if (!line || /^(?:={4,}|_{4,})$/.test(line) || /^(---|\+\+\+) /.test(line)) continue
      if (!file) open('')
      const match = range.exec(line)
      if (match) {
        left = Number(match[2])
        oldCount = Number(match[3] ?? 1)
        right = Number(match[4])
        newCount = Number(match[5] ?? 1)
        hunk = { type: 'hunk', label: clip(line), lines: [] }
        if (++rows <= MAX_ROWS) file.blocks.push(hunk)
        continue
      }
      if (++rows > MAX_ROWS) continue
      if (/^Property changes on: /.test(line)) {
        file.blocks.push({ type: 'property', label: '属性更改' })
      } else if (/^Cannot display: file marked as a binary type/.test(line) || /^Binary files /.test(line)) {
        file.blocks.push({ type: 'binary', label: '二进制文件，无法显示文本差异' })
      } else {
        const label = line.replace(/^Added: /, '新增属性  ').replace(/^Deleted: /, '删除属性  ')
          .replace(/^Modified: /, '修改属性  ')
        file.blocks.push({ type: 'note', label: clip(label) })
      }
    }
    return { files, added, removed, digits, limited: rows > MAX_ROWS || clipped }
  }

  // Mark only the changed middle of adjacent replacements. Comparing code
  // points rather than UTF-16 units keeps a changed emoji in one text node.
  function markPair(a, b) {
    if (!a || !b || a.text.length + b.text.length > MAX_HIGHLIGHT) return
    const x = Array.from(a.text), y = Array.from(b.text)
    const min = Math.min(x.length, y.length)
    let head = 0, tail = 0
    while (head < min && x[head] === y[head]) head++
    while (tail < min - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++
    if (!head && !tail) return
    const from = x.slice(0, head).join('').length
    const suffix = x.slice(x.length - tail).join('').length
    for (const line of [a, b]) {
      const to = line.text.length - suffix
      if (from < to) line.mark = { from, to }
    }
  }

  // Group replacements without interleaving -/+ rows in unified mode.
  function groups(rows, emit) {
    for (let i = 0; i < rows.length;) {
      if (rows[i].prefix === ' ') {
        const context = rows[i++]
        emit([context], [context], true)
        continue
      }
      const before = [], after = []
      while (rows[i]?.prefix === '-') before.push(rows[i++])
      while (rows[i]?.prefix === '+') after.push(rows[i++])
      for (let j = 0; j < before.length; j++) markPair(before[j], after[j])
      emit(before, after, false)
    }
  }

  const source = /\.(?:[cm]?[jt]sx?|jsonc?|py|rs|go|java|cs|c|cpp|hpp|h|kt|swift|vue|php|rb|css|scss|sh|yaml|yml|toml|xml|html)$/i
  const tokens = /(\/\/.*|#\s.*)|("[^"\\]*(?:\\.[^"\\]*)*"|'[^'\\]*(?:\\.[^'\\]*)*')|(\b(?:await|async|bool|break|case|catch|class|const|continue|def|default|do|else|enum|export|extends|finally|for|from|function|if|import|in|interface|let|new|of|private|public|return|static|struct|switch|this|throw|try|type|var|void|while|yield)\b)|(\b(?:true|false|null|undefined|None|True|False|\d+(?:\.\d+)?)\b)/g

  function render(element, text, mode = 'unified', { showPath = false } = {}) {
    const doc = element.ownerDocument
    const split = mode === 'split'
    const { files, added, removed, digits, limited } = parse(text || '')
    let tokenBudget = 16000
    function node(tag, name, value) {
      const el = doc.createElement(tag)
      el.className = name
      if (value != null) el.textContent = value
      return el
    }

    function code(line, highlight) {
      const body = node('span', 'sd-text')
      const { text, mark } = line
      function write(start, end, color) {
        if (start >= end) return
        const parent = color ? node('span', color) : body
        if (mark && mark.from < end && mark.to > start) {
          parent.append(text.slice(start, Math.max(start, mark.from)),
            node('mark', 'sd-change', text.slice(Math.max(start, mark.from), Math.min(end, mark.to))),
            text.slice(Math.min(end, mark.to), end))
        } else parent.append(text.slice(start, end))
        if (color) body.append(parent)
      }
      let offset = 0
      if (highlight && tokenBudget > 0 && text.length <= MAX_HIGHLIGHT) {
        for (const match of text.matchAll(tokens)) {
          write(offset, match.index)
          offset = match.index + match[0].length
          write(match.index, offset, match[1] ? 'sd-comment' : match[2] ? 'sd-string' : match[3] ? 'sd-key' : 'sd-number')
          if (--tokenBudget <= 0) break
        }
      }
      write(offset, text.length)
      if (line.noNewline) {
        const badge = node('span', 'sd-eol', '↵')
        badge.title = '末尾没有换行符'
        badge.setAttribute('aria-label', badge.title)
        body.append(badge)
      }
      return body
    }

    function row(line, side, highlight) {
      if (!line) return node('div', 'sd-line sd-gap')
      const style = line.prefix === '+' ? ' sd-add' : line.prefix === '-' ? ' sd-del' : ''
      const r = node('div', 'sd-line' + style)
      if (side !== 'new') r.append(node('span', 'sd-num', line.old))
      if (side !== 'old') r.append(node('span', 'sd-num', line.next))
      r.append(node('span', 'sd-sign', line.prefix), code(line, highlight))
      return r
    }

    function blockView(block, highlight) {
      const target = node('div', split ? 'sd-split' : 'sd-unified')
      function pane() {
        const scroll = node('div', 'sd-scroll')
        const sheet = node('div', 'sd-sheet')
        scroll.append(sheet)
        target.append(scroll)
        return sheet
      }
      const a = pane(), b = split ? pane() : null
      groups(block.lines, (before, after, context) => {
        if (split) {
          for (let i = 0; i < Math.max(before.length, after.length); i++) {
            a.append(row(before[i], 'old', highlight))
            b.append(row(after[i], 'new', highlight))
          }
        } else {
          for (const line of before) a.append(row(line, 'both', highlight))
          if (!context) for (const line of after) a.append(row(line, 'both', highlight))
        }
      })
      return target
    }

    const root = node('div', 'svn-diff')
    root.style.setProperty('--sd-gutter', (digits + 2) + 'ch')
    if (limited) root.append(node('div', 'sd-warning', '差异较大，部分内容已截断。请在 SVN 客户端查看完整差异。'))
    if (!files.length) root.append(node('div', 'sd-empty', '没有可显示的文本差异'))
    for (const file of files) {
      const named = file.path && (showPath || files.length > 1)
      const section = node(named ? 'details' : 'div', 'sd-file')
      if (named) {
        section.open = true
        const title = node('summary', 'sd-file-title')
        const path = node('span', 'sd-path', file.path)
        path.title = file.path
        title.append(path)
        if (file.added) title.append(node('span', 'sd-plus', '+' + file.added))
        if (file.removed) title.append(node('span', 'sd-minus', '−' + file.removed))
        section.append(title)
      }
      if (!file.blocks.length) section.append(node('div', 'sd-note', '没有可显示的文本差异'))
      for (const block of file.blocks) {
        section.append(node('div', 'sd-' + block.type, block.label))
        if (block.lines?.length) section.append(blockView(block, source.test(file.path) && block.label.startsWith('@@')))
      }
      root.append(section)
    }
    element.replaceChildren(root)
    element.scrollTop = 0
    element.scrollLeft = 0
    return { added, removed }
  }

  globalThis.SvnDiff = Object.freeze({ render })
})()
