import { test } from 'node:test'
import assert from 'node:assert/strict'
import '../plugins/svn/app/diff.js'

// Exercise the public renderer with only its small DOM surface, even on CI
// runners where no browser is installed. Unknown DOM operations fail the test.
class Element {
  ownerDocument = { createElement: tag => new Element(tag) }
  style = { setProperty() {} }
  children = []
  constructor(tag) { this.tag = tag }
  setAttribute() {}
  append(...items) { this.children.push(...items) }
  replaceChildren(...items) { this.children = items }
  set textContent(text) { this.children = [String(text)] }
  get textContent() { return this.children.map(x => x.textContent ?? x).join('') }
  find(name) {
    return this.children.filter(x => x instanceof Element).flatMap(x =>
      [...(x.className.split(' ').includes(name) ? [x] : []), ...x.find(name)])
  }
}

function read(text, mode, options) {
  const host = new Element('div')
  const stats = globalThis.SvnDiff.render(host, text, mode, options)
  const all = name => host.find('sd-' + name)
  const values = name => all(name).map(node => node.textContent)
  return { stats, all, values, host }
}

const patch = [
  'Index: src/name.js',
  '===================================================================',
  '--- src/name.js\t(revision 10)',
  '+++ src/name.js\t(working copy)',
  '@@ -10,3 +10,4 @@',
  ' const n = 0',
  '-name = "旧🙂"',
  '+name = "新😀"',
  '+call()',
  ' done()',
  '@@ -82 +83,0 @@',
  '-removed',
  '\\ No newline at end of file',
  ''
].join('\r\n')

test('unified mode preserves row ordering, hunk offsets, Unicode highlights and EOF markers', () => {
  const { stats, values } = read(patch, 'unified')
  assert.deepEqual(stats, { added: 2, removed: 2 })
  assert.deepEqual(values('path'), [])
  assert.deepEqual(values('hunk'), ['@@ -10,3 +10,4 @@', '@@ -82 +83,0 @@'])
  assert.deepEqual(values('sign'), [' ', '-', '+', '+', ' ', '-'])
  assert.deepEqual(values('num'), ['10', '10', '11', '', '', '11', '', '12', '12', '13', '82', ''])
  assert.deepEqual(values('change'), ['旧🙂', '新😀'])
  assert.deepEqual(values('eol'), ['↵'])
  assert.deepEqual(values('text').slice(1, 3), ['name = "旧🙂"', 'name = "新😀"'])
})

test('split mode pads unmatched rows without double counting context', () => {
  const { stats, all, values } = read(patch, 'split', { showPath: true })
  assert.deepEqual(stats, { added: 2, removed: 2 })
  assert.deepEqual(values('path'), ['src/name.js'])
  assert.deepEqual(all('sheet').map(node => node.children.length), [4, 4, 1, 1])
  assert.equal(all('gap').length, 2)
  assert.deepEqual(values('num'), ['10', '11', '12', '10', '11', '12', '13', '82'])
})

test('property diffs, binary files and multiple file summaries are visible', () => {
  const { stats, values, all } = read([
    'Index: 图片.png', 'Cannot display: file marked as a binary type.', 'svn:mime-type = image/png',
    'Index: .', 'Property changes on: .', '_________', 'Modified: svn:ignore',
    '## -1 +1 ##', '-log', '\\ No newline at end of property', '+tmp', '\\ No newline at end of property'
  ].join('\n'))
  assert.deepEqual(values('path'), ['图片.png', '.'])
  assert.equal(all('file')[0].tag, 'details')
  assert.equal(all('binary').length, 1)
  assert.equal(all('property').length, 1)
  assert.equal(all('eol').length, 2)
  assert.match(values('note').join(), /svn:ignore/)
  assert.deepEqual(stats, { added: 1, removed: 1 })
})

test('source resembling patch headers or markup stays literal', () => {
  const hostile = '<img src=x onerror="alert(1)">'
  const { values, stats } = read('@@ -1 +1 @@\n--- old\n+++ ' + hostile)
  assert.deepEqual(stats, { added: 1, removed: 1 })
  assert.deepEqual(values('text'), ['-- old', '++ ' + hostile])
})

test('empty and oversized patches remain bounded, counts include undisplayed lines', () => {
  assert.equal(read('').all('empty').length, 1)
  const large = read('@@ -0,0 +1,5200 @@\n' + '+\n'.repeat(5200))
  assert.equal(large.stats.added, 5200)
  assert.equal(large.all('warning').length, 1)
  assert.ok(large.all('line').length <= 5000)
  const long = read('@@ -0,0 +1 @@\n+' + 'x'.repeat(20000))
  assert.equal(long.all('warning').length, 1)
  assert.ok(long.values('text')[0].length < 17000)
})
