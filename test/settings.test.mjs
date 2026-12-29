import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { OpenAISettingsReadResultSchema } from '@openai/mcp-extensions'

const server = fileURLToPath(new URL('../plugins/svn/server/index.mjs', import.meta.url))
function temporary(t) {
  const parent = realpathSync.native(tmpdir())
  const base = mkdtempSync(join(parent, 'codex-svn-settings-'))
  const clients = []
  t.after(async () => {
    await Promise.all(clients.map(c => c.close()))
    assert.equal(dirname(base), parent)
    assert.ok(basename(base).startsWith('codex-svn-settings-'))
    rmSync(base, { recursive: true, force: true, maxRetries: 6 })
  })
  const data = join(base, 'plugin-data')
  const connect = async () => {
    const client = new Client({ name: 'svn-settings-test', version: '1' })
    clients.push(client)
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [server],
      env: { ...process.env, PLUGIN_DATA: data, CODEX_HOME: join(base, 'unused') }
    }))
    const invoke = async (name, args = {}) => {
      const result = await client.callTool({ name, arguments: args })
      if (result.isError) throw new Error(result.content[0].text)
      return result._meta?.svn || result.structuredContent
    }
    const cap = client.getServerCapabilities().extensions['openai/settings']
    return {
      invoke,
      read: () => invoke(cap.readTool),
      update: async set => (await invoke(cap.updateTool, { set })).values
    }
  }
  return { base, data, connect }
}

test('native settings enforce types, merge across servers and survive a new process', async t => {
  const { data, connect } = temporary(t)
  const a = await connect()
  const initial = OpenAISettingsReadResultSchema.parse(await a.read())
  assert.equal(initial.values.diffView, '统一视图')
  assert.equal(initial.values.keepLocks, true)
  assert.equal(initial.values.readOnly, false)
  assert.equal(initial.values.workingCopy, '')
  assert.equal(Object.keys(initial.schema.properties).length, 8)
  assert.equal(existsSync(data), false, 'read is side-effect free')
  const b = await connect()
  await Promise.all([
    a.update({ diffView: '并排视图', contextLines: 0, historyLimit: 12 }),
    b.update({ showUnversioned: false, commitPrefix: '修复' })
  ])
  for (const set of [{}, { unknown: true }, { historyLimit: 0 }, { historyLimit: 1.5 },
    { contextLines: 21 }, { readOnly: 'true' }, { workingCopy: 'relative' },
    { commitPrefix: 'line\nbreak' }, { diffView: 'invalid' }]) {
    await assert.rejects(a.update(set))
  }
  const saved = (await (await connect()).read()).values
  assert.deepEqual(saved, { ...initial.values, diffView: '并排视图', contextLines: 0,
    historyLimit: 12, showUnversioned: false, commitPrefix: '修复' })
  assert.deepEqual(JSON.parse(readFileSync(join(data, 'settings.json'), 'utf8')), saved)
  assert.match((await b.invoke('svn_check_client')).version, /^\d+\./)
})

test('default root, diff context, history, pending writes and file locks follow preferences', async t => {
  const { base, connect } = temporary(t)
  const { invoke, update } = await connect()
  const repo = join(base, 'repository')
  const url = pathToFileURL(repo).href
  const cli = (...args) => execFileSync('svn', [...args, '--non-interactive'], { cwd: base, encoding: 'utf8', windowsHide: true })
  execFileSync('svnadmin', ['create', repo], { windowsHide: true })
  const root = join(base, 'project')
  const other = join(base, 'other')
  cli('checkout', url, root)
  const file = join(root, 'note.txt')
  const before = 'first\nsecond\nthird\nfourth\nlast\n'
  writeFileSync(file, before)
  cli('add', file)
  cli('commit', '-m', 'seed', root)
  cli('checkout', url, other)
  cli('lock', file, '-m', 'test lock')
  writeFileSync(file, before.replace('third', 'new text'))
  await update({ workingCopy: root, contextLines: 0, historyLimit: 1 })
  const panel = await invoke('svn_panel')
  assert.equal(panel.root, root)
  assert.equal((await invoke('svn_panel', { root: other })).root, other)
  const change = await invoke('svn_diff', { root, path: 'note.txt' })
  assert.match(change.diff, /\+new text/)
  assert.doesNotMatch(change.diff, /second/)
  await update({ contextLines: 2 })
  assert.match((await invoke('svn_diff', { root, path: 'note.txt' })).diff, /second/)
  const files = [{ path: 'note.txt', version: change.version }]
  const prepare = () => invoke('svn_prepare', { root, action: 'commit', files, message: 'selected' })
  const first = await prepare()
  assert.equal(first.keepLocks, true)
  await update({ readOnly: true })
  await assert.rejects(invoke('svn_apply', { ticket: first.ticket }), /只读/)
  await assert.rejects(prepare(), /只读/)
  await assert.rejects(invoke('svn_prepare', { root, action: 'update', files: [] }), /只读/)
  assert.match(cli('info', '--xml', file), /<lock>/)
  await update({ readOnly: false })
  const pending = await prepare()
  await update({ keepLocks: false })
  await assert.rejects(invoke('svn_apply', { ticket: pending.ticket }), /保留锁/)
  const approved = await prepare()
  assert.equal(approved.keepLocks, false)
  await invoke('svn_apply', { ticket: approved.ticket })
  assert.doesNotMatch(cli('info', '--xml', file), /<lock>/)
  assert.equal((await invoke('svn_log', { root })).entries.length, 1)
  assert.equal((await invoke('svn_log', { root, limit: 10 })).entries.length, 2)
  await update({ workingCopy: '' })
  assert.equal((await invoke('svn_panel')).choose, true)
})
