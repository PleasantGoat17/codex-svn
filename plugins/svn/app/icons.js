function icon(name) {
  const paths = {
    settings: 'M9.6 3 10 2h4l.5 2.2 2.2 1.3 2.1-.7 2 3.4-1.6 1.7v4.2l1.6 1.7-2 3.4-2.1-.7-2.2 1.3L14 22h-4l-.5-2.2-2.2-1.3-2.1.7-2-3.4 1.6-1.7V9.9L3.2 8.2l2-3.4 2.1.7 2.2-1.3ZM8.5 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0',
    branch: 'M6 8v8M18 8c0 5-3 6-8 6H6 M3.5 5.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M15.5 5.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M3.5 18.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M14 19l2.2 2.1L21 16',
    download: 'M12 3v12m-5-5 5 5 5-5M4 16v2q0 2 2 2h12q2 0 2-2v-2',
    refresh: 'M20 5v5h-5M4 19v-5h5M4.5 9A8 8 0 0 1 20 10M4 14a8 8 0 0 0 15.5 1',
    search: 'M4 10.5a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0M15.5 15.5 21 21',
    commit: 'M2 12h5m10 0h5M7 12a5 5 0 1 0 10 0a5 5 0 1 0-10 0',
    undo: 'M9 5 4 10l5 5M5 10h9a6 6 0 0 1 6 6v3',
    down: 'm6 9 6 6 6-6', right: 'm9 6 6 6-6 6', left: 'm15 6-6 6 6 6',
    split: 'M6 4h12q2 0 2 2v12q0 2-2 2H6q-2 0-2-2V6q0-2 2-2ZM12 4v16',
    unified: 'M6 4h12q2 0 2 2v12q0 2-2 2H6q-2 0-2-2V6q0-2 2-2ZM8 9h8m-8 6h6',
    file: 'M13 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9ZM13 3v6h6M9 13h6m-6 4h4',
    folder: 'M3 7q0-2 2-2h5l2 2h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2ZM3 10h18',
    plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6 6 18',
    done: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M8 12l3 3 5-6',
    alert: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v6m0 3v.2',
    history: 'M3 5v6h6M3 11a9 9 0 1 1 2 7M12 7v5l4 2',
    code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16'
  }
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  for (const [key, value] of Object.entries({
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.7',
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'
  })) svg.setAttribute(key, value)
  const p = document.createElementNS(ns, 'path')
  p.setAttribute('d', paths[name] || paths.file)
  svg.append(p)
  return svg
}

function fileIcon(item) {
  const el = document.createElement('span')
  el.className = 'file-icon'
  el.setAttribute('aria-hidden', 'true')
  const ext = item.path.split('.').pop().toLowerCase()
  const labels = {
    ts: ['TS', 'blue'], tsx: ['TS', 'blue'], js: ['JS', 'orange'], mjs: ['JS', 'orange'],
    jsx: ['JS', 'orange'], py: ['Py', 'blue'], md: ['M↓', 'blue'], json: ['{}', 'orange'],
    css: ['#', 'blue'], scss: ['#', 'red'], less: ['#', 'blue'], vue: ['V', 'green'],
    cs: ['C#', 'green'], cpp: ['C+', 'blue'], c: ['C', 'blue'], rs: ['Rs', 'orange']
  }
  if (item.dir) el.append(icon('folder'))
  else if (Object.hasOwn(labels, ext)) {
    el.textContent = labels[ext][0]
    el.style.color = 'var(--' + labels[ext][1] + ')'
  } else if (['html', 'xml', 'php', 'java', 'go', 'rb'].includes(ext)) {
    el.append(icon('code'))
    el.style.color = 'var(--orange)'
  } else el.append(icon('file'))
  return el
}
document.querySelectorAll('[data-icon]').forEach(el => el.append(icon(el.dataset.icon)))
