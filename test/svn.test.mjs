import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync,
  symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { diff, log, operations, revision, status, workingCopy } from '../plugins/svn/server/svn.mjs'

// Seed and verify the repository with the stock client, independently of the plugin.
function cli(cwd, ...args) {
  const env = { ...process.env }
  if (process.platform === 'win32') {
    for (const key of ['LC_ALL', 'LC_CTYPE', 'LANG', 'LANGUAGE']) delete env[key]
  }
  return execFileSync('svn', [...args, '--non-interactive'], { cwd, env, windowsHide: true, encoding: 'utf8' })
}

function read(root, file) {
  return readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n')
}

function fixture(t) {
  // Match fs.promises.realpath, including expansion of Windows 8.3 aliases.
  const parent = realpathSync.native(tmpdir())
  const base = mkdtempSync(join(parent, 'codex-svn-integration-'))
  t.after(() => {
    assert.equal(realpathSync.native(base), base)
    assert.equal(dirname(base), parent)
    assert.ok(basename(base).startsWith('codex-svn-integration-'))
    rmSync(base, { recursive: true, force: true, maxRetries: 5 })
  })
  execFileSync('svnadmin', ['create', 'repository'], { cwd: base, windowsHide: true })
  const url = pathToFileURL(join(base, 'repository')).href
  const checkout = name => {
    cli(base, 'checkout', url, name)
    return join(base, name)
  }
  mkdirSync(join(base, 'seed', 'src'), { recursive: true })
  writeFileSync(join(base, 'seed', 'src', 'main.txt'), 'initial\n')
  writeFileSync(join(base, 'seed', 'other.txt'), 'original\n')
  cli(base, 'import', '--no-auto-props', 'seed', url, '-m', 'initialize fixture')
  const root = checkout('working copy')
  const ops = operations()
  const inspect = async file => {
    const item = (await status(root)).files.find(f => f.path === file)
    assert.ok(item, 'Missing path in SVN status: ' + file)
    return item
  }
  const select = async paths => {
    const { files } = await status(root)
    return paths.map(path => {
      const item = files.find(f => f.path === path)
      assert.ok(item, 'Missing path in SVN status: ' + path)
      return { path, version: item.version }
    })
  }
  const run = async (action, paths = [], message = '') => {
    const plan = await ops.prepare({ root, action, message, files: await select(paths) })
    return ops.apply(plan.ticket)
  }
  return { root, base, checkout, ops, inspect, select, run }
}

test('commit only checked paths, preserving literal file names, UTF-8 messages and history', async t => {
  const { root, checkout, inspect, select, ops, run } = fixture(t)
  assert.equal(await workingCopy(join(root, 'src')), root)
  assert.deepEqual((await status(root)).files, [])
  const names = ['-flag & note@2.txt', 'end@', '报告 1@2.txt']
  // Short standalone non-ASCII strings can trip the native SVN binary detector.
  const source = 'const label = "中文内容"\nexport default label\n'
  for (const name of names) writeFileSync(join(root, name), source)
  writeFileSync(join(root, 'src', 'main.txt'), 'checked edit\n')
  writeFileSync(join(root, 'other.txt'), 'unchecked local edit\n')
  // Some Windows SVN builds use an ANSI code page without Chinese characters.
  // Such clients must reject the unrepresentable target, never silently retarget it.
  if (process.platform === 'win32') {
    const chinese = names.at(-1)
    const probe = cli(root, 'status', '--xml', '--depth', 'empty', './' + chinese + '@')
    if (!probe.includes(chinese)) {
      names.pop()
      await assert.rejects(run('add', [chinese]))
      t.diagnostic('Native SVN could not represent the Chinese filename on this Windows code page')
    }
  }
  assert.equal((await inspect(names[0])).canAdd, true)
  await run('add', names)
  assert.equal((await inspect(names[0])).status, 'added')
  assert.match((await diff(root, names[0])).diff, /\+const label = "中文内容"/)
  const message = '选择提交 & 测试 <literal>\n\nSecond line with @ and spaces.'
  const files = await select([...names, 'src/main.txt'])
  const plan = await ops.prepare({ root, action: 'commit', files, message })
  assert.equal((await log(root)).entries[0].revision, 1)
  const result = await ops.apply(plan.ticket)
  assert.equal(result.count, names.length + 1)
  await assert.rejects(ops.apply(plan.ticket))
  const fresh = checkout('verify')
  for (const name of names) assert.equal(read(fresh, name), source)
  assert.equal(read(fresh, 'src/main.txt'), 'checked edit\n')
  assert.equal(read(fresh, 'other.txt'), 'original\n')
  assert.equal(read(root, 'other.txt'), 'unchecked local edit\n')
  const { entries } = await log(root, 1)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].revision, 2)
  assert.equal(entries[0].message, message)
  const patch = (await revision(root, 2)).diff
  assert.match(patch, /\+checked edit/)
  assert.doesNotMatch(patch, /unchecked local edit/)
})

test('reject empty, duplicate, stale, untracked and out-of-scope targets before any write', async t => {
  const { root, base, ops, select } = fixture(t)
  const path = 'other.txt'
  writeFileSync(join(root, path), 'local changes\n')
  writeFileSync(join(root, 'scratch.txt'), 'not tracked\n')
  writeFileSync(join(base, 'outside.txt'), 'outside\n')
  const [item] = await select([path])
  const prepare = (files, message = 'test', action = 'commit') =>
    ops.prepare({ root, files, message, action })
  for (const action of ['commit', 'revert', 'add']) await assert.rejects(prepare([], 'test', action))
  await assert.rejects(prepare([item, item]))
  await assert.rejects(prepare([item], '   '))
  await assert.rejects(prepare([item], 'test', 'update'))
  await assert.rejects(prepare([{ ...item, version: 'stale' }]))
  await assert.rejects(prepare(await select(['scratch.txt'])))
  for (const invalid of ['.', '../outside.txt', join(base, 'outside.txt'), '.svn/wc.db', 'src/main.txt']) {
    await assert.rejects(prepare([{ ...item, path: invalid }]))
    await assert.rejects(diff(root, invalid))
  }
  await assert.rejects(workingCopy('relative/path'))
  await assert.rejects(revision(root, -1))
  await assert.rejects(log(root, 101))
  assert.equal(read(base, 'outside.txt'), 'outside\n')
  assert.equal((await log(root)).entries[0].revision, 1)
})

test('approval expires and detects content changes even with identical size and mtime', async t => {
  const { root, ops, select, run } = fixture(t)
  const path = 'other.txt'
  const replace = text => {
    writeFileSync(join(root, path), text)
    utimesSync(join(root, path), 1700000000, 1700000000)
  }
  replace('first version\n')
  const files = await select([path])
  const plan = await ops.prepare({ root, files, action: 'revert' })
  replace('later version\n')
  assert.deepEqual(await select([path]), files)
  await assert.rejects(ops.apply(plan.ticket))
  await assert.rejects(ops.apply(plan.ticket))
  assert.equal(read(root, path), 'later version\n')
  const expired = await ops.prepare({ root, files, action: 'revert' })
  const future = Date.now() + 180000
  const clock = t.mock.method(Date, 'now', () => future)
  try { await assert.rejects(ops.apply(expired.ticket)) } finally { clock.mock.restore() }
  assert.equal(read(root, path), 'later version\n')
  writeFileSync(join(root, 'src', 'main.txt'), 'unrelated edit\n')
  await run('revert', [path])
  assert.equal(read(root, path), 'original\n')
  assert.equal(read(root, 'src/main.txt'), 'unrelated edit\n')
})

test('add and commit at depth empty, requiring every new parent and preserving unchecked children', async t => {
  const { root, checkout, inspect, run } = fixture(t)
  mkdirSync(join(root, 'new dir'))
  const a = 'new dir/one.txt', b = 'new dir/two.txt'
  writeFileSync(join(root, a), 'one\n')
  writeFileSync(join(root, b), 'two\n')
  await run('add', ['new dir'])
  assert.equal((await inspect(a)).status, 'unversioned')
  await run('add', [a, b])
  await assert.rejects(run('commit', [a], 'missing parent'))
  await run('commit', ['new dir', a], 'parent and one child')
  const fresh = checkout('check-depth')
  assert.equal(read(fresh, a), 'one\n')
  assert.equal(existsSync(join(fresh, b)), false)
  assert.equal((await inspect(b)).status, 'added')
})

test('directory property-only commit excludes modified children and handles a selected file deletion', async t => {
  const { root, checkout, inspect, run } = fixture(t)
  cli(root, 'propset', 'test:review', 'value & more', 'src')
  writeFileSync(join(root, 'src', 'main.txt'), 'local only\n')
  cli(root, 'delete', 'other.txt')
  assert.equal((await inspect('src')).canCommit, true)
  assert.equal((await inspect('other.txt')).status, 'deleted')
  const { diff: patch } = await diff(root, 'src')
  assert.match(patch, /test:review/)
  assert.doesNotMatch(patch, /local only/)
  await run('commit', ['src', 'other.txt'], 'property and deletion')
  const fresh = checkout('check-properties')
  assert.equal(cli(fresh, 'propget', 'test:review', 'src').trim(), 'value & more')
  assert.equal(read(fresh, 'src/main.txt'), 'initial\n')
  assert.equal(existsSync(join(fresh, 'other.txt')), false)
  assert.equal((await inspect('src/main.txt')).status, 'modified')
})

test('update receives remote changes, leaves conflicts unresolved and blocks unsafe actions', async t => {
  const { root, checkout, inspect, run } = fixture(t)
  const peer = checkout('second-client')
  const remote = text => {
    writeFileSync(join(peer, 'other.txt'), text)
    cli(peer, 'commit', '-m', 'peer edit', 'other.txt')
  }
  remote('updated from peer\n')
  await run('update')
  assert.equal(read(root, 'other.txt'), 'updated from peer\n')
  writeFileSync(join(root, 'other.txt'), 'edited locally\n')
  remote('third revision on peer\n')
  await run('update')
  const conflict = await inspect('other.txt')
  assert.equal(conflict.status, 'conflicted')
  assert.equal(conflict.canCommit, false)
  assert.equal(conflict.canRevert, false)
  await assert.rejects(run('commit', ['other.txt'], 'conflict'))
  await assert.rejects(run('revert', ['other.txt']))
  await assert.rejects(run('update'))
  assert.match(read(root, 'other.txt'), /edited locally/)
})

test('a switched parent keeps its descendants out of the main working copy commit', async t => {
  const { root, inspect, run } = fixture(t)
  cli(root, 'copy', '^/src', '^/fork', '-m', 'create a branch')
  cli(root, 'switch', '^/fork', 'src')
  writeFileSync(join(root, 'src', 'main.txt'), 'edit on fork\n')
  // The SVN XML marks only the parent as switched. A write to its child would target ^/fork.
  assert.equal((await inspect('src/main.txt')).canCommit, false)
  await assert.rejects(run('commit', ['src/main.txt'], 'wrong branch'))
  assert.equal((await log(root)).entries[0].revision, 2)
})

test('do not follow an unversioned symlink or directory junction out of the working copy', async t => {
  const { root, base, ops } = fixture(t)
  const outside = join(base, 'outside')
  mkdirSync(outside)
  writeFileSync(join(outside, 'untouched.txt'), 'outside\n')
  symlinkSync(outside, join(root, 'linked'), process.platform === 'win32' ? 'junction' : 'dir')
  const { files } = await status(root)
  const link = files.find(item => item.path === 'linked')
  assert.ok(!link?.canAdd)
  await assert.rejects(ops.prepare({ root, action: 'add', files: [{ path: 'linked', version: link?.version }] }))
  await assert.rejects(diff(root, 'linked/untouched.txt'))
  assert.equal(read(outside, 'untouched.txt'), 'outside\n')
})
