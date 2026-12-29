import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { accessSync, constants, createReadStream, statSync } from 'node:fs'
import { lstat, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import vendor from '../vendor/server.cjs'

const { DOMParser } = vendor
const windows = process.platform === 'win32'
// Resolve once from absolute PATH entries. Never search the working copy for executables.
const executable = (process.env.PATH || '').split(path.delimiter)
  .map(dir => dir.replace(/^"(.*)"$/, '$1')).filter(dir => path.isAbsolute(dir))
  .map(dir => path.join(dir, windows ? 'svn.exe' : 'svn')).find(file => {
    try { accessSync(file, constants.X_OK); return statSync(file).isFile() } catch { return false }
  })
const env = { ...process.env }
if (windows) {
  // A Unix locale inherited from an editor can make Win32 SVN mangle non-ASCII argv.
  for (const key of ['LC_ALL', 'LC_CTYPE', 'LANG', 'LANGUAGE']) delete env[key]
} else if (!/utf-?8/i.test(env.LC_ALL || env.LC_CTYPE || env.LANG || '')) {
  env.LC_ALL = process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8'
}
const utf8 = new TextDecoder('utf-8', { fatal: true })
const fallback = new TextDecoder(windows && !Intl.DateTimeFormat().resolvedOptions().locale.startsWith('zh')
  ? 'windows-1252' : 'gb18030')

function decode(bytes) {
  // SVN can mix native-encoded file headers with UTF-8 source lines.
  try { return utf8.decode(bytes) } catch {
    return bytes.toString('latin1').split('\n').map(line => {
      const raw = Buffer.from(line, 'latin1')
      try { return utf8.decode(raw) } catch { return fallback.decode(raw) }
    }).join('\n')
  }
}

export function svn(cwd, args, { input, limit = 8 * 1024 ** 2, timeout = 60000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!executable) return reject(new Error('未找到 svn 命令，请安装 SVN 并检查 PATH。'))
    const child = spawn(executable, [args[0], '--non-interactive', ...args.slice(1)], {
      cwd, env, windowsHide: true, shell: false, stdio: 'pipe'
    })
    let total = 0, failure
    const out = [], err = []
    function stop(message) {
      failure ||= message
      child.kill()
    }
    const timer = setTimeout(() => stop('SVN 操作超时，请检查网络和工作副本状态。'), timeout)
    for (const [stream, chunks] of [[child.stdout, out], [child.stderr, err]]) {
      stream.on('data', chunk => {
        total += chunk.length
        if (total > limit) stop('SVN 输出过大，请使用 SVN 客户端查看。')
        else chunks.push(chunk)
      })
    }
    child.stdin.on('error', () => {}) // A rejected target can close stdin before reading the log.
    child.stdin.end(input)
    child.once('error', error => {
      failure = error.code === 'ENOENT' ? '未找到 svn 命令，请安装 SVN 并检查 PATH。' : error.message
    })
    child.once('close', code => {
      clearTimeout(timer)
      const diagnostic = decode(Buffer.concat(err)).trim().replace(/(:\/\/)[^/\s]*@/g, '$1').slice(0, 2000)
      if (failure || code !== 0) reject(new Error(failure || diagnostic || 'SVN 操作失败'))
      else resolve(decode(Buffer.concat(out)))
    })
  })
}

export async function clientInfo() {
  const version = await svn(process.cwd(), ['--version', '--quiet'], { timeout: 5000 })
  return { executable, version: version.trim() }
}

function xml(text) {
  if (/<!DOCTYPE/i.test(text)) throw new Error('不支持的 SVN XML')
  return new DOMParser({ onError(level, message) { throw new Error(message) } })
    .parseFromString(text, 'application/xml')
}
const nodes = (node, tag) => Array.from(node.getElementsByTagName(tag))
const first = (node, tag) => node.getElementsByTagName(tag)[0]
const value = (node, tag) => first(node, tag)?.textContent || ''
const target = file => './' + file + (file.includes('@') ? '@' : '')
const slash = file => windows ? file.replaceAll('\\', '/') : file

async function inspect(file) {
  try { return await lstat(file, { bigint: true }) }
  catch (e) { if (e.code !== 'ENOENT') throw e }
}

export async function workingCopy(folder = process.cwd()) {
  if (!path.isAbsolute(folder) || (windows && !/^[A-Za-z]:[\\/]/.test(folder)))
    throw new Error('请输入本机工作副本的绝对目录。')
  let dir = await realpath(folder)
  if (!(await stat(dir)).isDirectory()) throw new Error('请选择目录。')
  while (true) {
    if ((await inspect(path.join(dir, '.svn', 'wc.db')))?.isFile()) return dir
    const parent = path.dirname(dir)
    if (dir === parent) throw new Error('此目录不在 SVN 工作副本中。')
    dir = parent
  }
}

async function info(root) {
  const doc = xml(await svn(root, ['info', '--xml', '--depth', 'empty', '--', '.']))
  const entry = first(doc, 'entry')
  if (path.resolve(value(entry, 'wcroot-abspath')) !== root)
    throw new Error('工作副本根目录不匹配，请重新打开。')
  const relative = value(entry, 'relative-url')
  return {
    root, name: path.basename(root), revision: entry.getAttribute('revision'),
    location: decodeURI(relative), identity: value(entry, 'uuid') + '|' + value(entry, 'url')
  }
}

async function fileInfo(root, file, deleted) {
  if (file !== '.' && file.split('/').some(p => !p || p === '.' || p === '..' || /^\.svn$/i.test(p)))
    throw new Error('无效相对路径。')
  if (/[\r\n\0]/.test(file) || path.isAbsolute(file) || (windows && /[:\\]/.test(file)))
    throw new Error('不支持此路径。')
  let full = root, s
  for (const part of file.split('/')) {
    full = path.join(full, part)
    s = await inspect(full)
    if (s?.isSymbolicLink()) throw new Error('不支持链接或目录联接。')
    if (full !== root && s?.isDirectory() && await inspect(path.join(full, '.svn')))
      throw new Error('请单独打开嵌套工作副本。')
  }
  let dir = !!s?.isDirectory()
  if (deleted) {
    const doc = xml(await svn(root, ['info', '--xml', '--depth', 'empty', '--', target(file)]))
    dir = first(doc, 'entry').getAttribute('kind') === 'dir'
  }
  return { dir, regular: !!s?.isFile(), stamp: s ? [s.size, s.mtimeNs, s.ino].join('.') : '-' }
}

async function changes(root, single) {
  const scope = single == null ? ['--', '.'] : ['--depth', 'empty', '--', target(single)]
  const doc = xml(await svn(root, ['status', '--xml', '--ignore-externals', ...scope]))
  const entries = nodes(doc, 'entry').map(e => {
    const wc = first(e, 'wc-status')
    const item = wc.getAttribute('item'), props = wc.getAttribute('props')
    const conflict = wc.getAttribute('tree-conflicted') === 'true' || [item, props].includes('conflicted')
    const status = conflict ? 'conflicted' : item === 'normal' && props === 'modified' ? 'modified' : item
    return { path: slash(e.getAttribute('path')), status, props, revision: wc.getAttribute('revision'),
      copied: wc.getAttribute('copied') === 'true', switched: wc.getAttribute('switched') === 'true',
      external: wc.getAttribute('file-external') === 'true',
      moved: !!(wc.getAttribute('moved-from') || wc.getAttribute('moved-to')) }
  }).filter(e => e.status !== 'external' && (e.status !== 'normal' || e.switched))
  // SVN marks the switched directory, but children silently target the other URL.
  const switched = new Set(entries.filter(e => e.switched).map(e => e.path))
  const special = new Set(entries.filter(e => e.copied || e.moved || e.external ||
    ['deleted', 'replaced', 'conflicted', 'obstructed'].includes(e.status)).map(e => e.path))
  const result = []
  for (let i = 0; i < entries.length; i += 16) {
    const part = await Promise.all(entries.slice(i, i + 16).map(async e => {
      let meta
      try { meta = await fileInfo(root, e.path, e.status === 'deleted') }
      catch (error) { return { ...e, reason: error.message } }
      const { dir, regular, stamp } = meta
      let nested = false
      for (let dirName = path.posix.dirname(e.path); dirName !== '.'; dirName = path.posix.dirname(dirName)) {
        if (switched.has(dirName)) e.switched = true
        if (special.has(dirName)) nested = true
      }
      const supported = !nested && !e.moved && !e.switched && !e.external && !e.copied
      const canCommit = supported && (
        (['added', 'modified'].includes(e.status) && (regular || dir)) ||
        (e.status === 'deleted' && !dir)
      )
      const canAdd = supported && e.status === 'unversioned' && (regular || dir)
      const canRevert = canCommit && e.status === 'modified' && regular
      const canDiff = ['modified', 'added', 'deleted', 'conflicted', 'replaced'].includes(e.status)
      const version = [e.status, e.props, e.revision, stamp].join('/')
      return { ...e, dir, version, canCommit, canAdd, canRevert, canDiff }
    }))
    result.push(...part)
  }
  return result
}

export async function status(folder) {
  const root = await workingCopy(folder)
  const [details, files] = await Promise.all([info(root), changes(root)])
  const { identity, ...publicInfo } = details
  return { ...publicInfo, files }
}

const diffOptions = ['diff', '--internal-diff', '--depth', 'empty']
async function localDiff(root, file, contextLines) {
  // Local svn diff treats the path literally, unlike commit/add/revert which parse a peg revision.
  return svn(root, [...diffOptions, '-x', '-U ' + contextLines, '--', './' + file], { limit: 1024 ** 2 })
}

export async function diff(folder, file, contextLines = 3) {
  const root = await workingCopy(folder)
  await fileInfo(root, file, false)
  const entry = (await changes(root, file)).find(e => e.path === file)
  if (!entry?.canDiff) throw new Error('请选择有版本控制且可以查看差异的路径。')
  return { path: file, version: entry.version, diff: await localDiff(root, file, contextLines) }
}

export async function log(folder, limit = 30) {
  const root = await workingCopy(folder)
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('无效日志条数。')
  const doc = xml(await svn(root, ['log', '--xml', '-r', 'HEAD:0', '-l', String(limit), '--', '.']))
  return { entries: nodes(doc, 'logentry').map(node => ({
    revision: Number(node.getAttribute('revision')), author: value(node, 'author'),
    date: value(node, 'date'), message: value(node, 'msg').slice(0, 8000)
  })).filter(e => e.revision > 0) }
}

export async function revision(folder, number, contextLines = 3) {
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('无效版本号。')
  const root = await workingCopy(folder)
  return { revision: number, diff: await svn(root, ['diff', '--internal-diff', '-x', '-U ' + contextLines, '-c', String(number), '--', '.'],
    { limit: 1024 ** 2 }) }
}

const required = { commit: 'canCommit', add: 'canAdd', revert: 'canRevert' }
async function fingerprint(root, file) {
  const hash = createHash('sha256')
  if (!file.dir && file.status !== 'deleted') {
    for await (const chunk of createReadStream(path.join(root, file.path))) hash.update(chunk)
  }
  if (file.props === 'modified') {
    hash.update(await svn(root, [...diffOptions, '--properties-only', '--', './' + file.path]))
  }
  return hash.digest('hex')
}

async function check(plan) {
  const { root, action, files, message } = plan
  if (await workingCopy(root) !== root) throw new Error('工作副本已移动。')
  const [details, all] = await Promise.all([info(root), changes(root)])
  const signature = [details.identity, details.revision]
  if (action === 'update') {
    if (files.length) throw new Error('更新仅支持整个工作副本。')
    if (all.some(f => f.status === 'conflicted')) throw new Error('请先解决已有冲突。')
    signature.push(all.map(f => [f.path, f.version]))
  } else {
    if (!Object.hasOwn(required, action) || !files.length || files.length > 200 ||
      new Set(files.map(f => f.path)).size !== files.length) throw new Error('请选择 1 到 200 个不同的路径。')
    if (action === 'commit' && (!message || !message.trim() || message.includes('\0') || message.length > 4000))
      throw new Error('请填写不超过 4000 字的提交说明。')
    const index = new Map(all.map(e => [e.path, e]))
    const targets = files.map(requested => {
      const file = index.get(requested.path)
      if (!file?.[required[action]] || file.version !== requested.version)
        throw new Error('路径或状态已变化，请刷新并重新检查所选文件。')
      if (action === 'commit' && all.some(parent => parent.dir && parent.status === 'added' &&
          file.path.startsWith(parent.path + '/') && !files.some(item => item.path === parent.path)))
        throw new Error('请一并勾选已添加的父目录。')
      return file
    })
    // Non-UTF8 Windows clients can silently retarget an unrepresentable name. Verify argv first.
    if (windows) {
      const names = targets.map(f => target(f.path))
      if (names.join(' ').length > 29000) throw new Error('所选路径总长度超出 Windows 限制，请分批操作。')
      const probe = xml(await svn(root, ['status', '--xml', '--depth', 'empty', '--ignore-externals', '--', ...names]))
      const actual = nodes(probe, 'target').map(t => slash(t.getAttribute('path')))
      if (actual.length !== targets.length || targets.some((f, i) => f.path !== actual[i]))
        throw new Error('SVN 客户端无法准确表示所选文件名。')
    }
    for (const file of targets) {
      signature.push([file.path, file.version, await fingerprint(root, file)])
    }
  }
  return { digest: JSON.stringify(signature), modified: all.length }
}

// A ticket binds the exact reviewed paths, contents, working copy and log message.
// Reject repeated clicks and stale approvals. Never default an empty selection to ".".
export function operations(readPreferences = () => ({ keepLocks: true })) {
  const plans = new Map()
  async function writeOptions() {
    const preferences = await readPreferences()
    if (preferences.readOnly) throw new Error('SVN 插件处于只读模式，已阻止写入。')
    return preferences
  }
  let busy = false
  return {
    async prepare({ root: folder, action, files = [], message = '' }) {
      const { keepLocks } = await writeOptions()
      const root = await workingCopy(folder)
      const plan = { root, action, files: structuredClone(files), message: message.trim() }
      if (action === 'commit') plan.keepLocks = keepLocks
      const { digest, modified } = await check(plan)
      for (const [key, item] of plans) if (item.until <= Date.now()) plans.delete(key)
      if (plans.size >= 32) plans.delete(plans.keys().next().value)
      const ticket = randomUUID()
      plans.set(ticket, { plan, digest, until: Date.now() + 120000 })
      return { ...plan, ticket, modified }
    },
    async apply(ticket) {
      const pending = plans.get(ticket)
      plans.delete(ticket)
      if (!pending || pending.until <= Date.now()) throw new Error('确认已过期，请重新检查。')
      if (busy) throw new Error('正在执行其他 SVN 操作。')
      busy = true
      try {
        const { plan, digest } = pending
        if ((await check(plan)).digest !== digest) throw new Error('内容已变化，操作已取消。请刷新后重试。')
        const { root, files, action, message } = plan
        const { keepLocks } = await writeOptions()
        if (action === 'commit' && keepLocks !== plan.keepLocks)
          throw new Error('保留锁的设置已更改，请重新确认提交。')
        const targets = files.map(f => target(f.path))
        const args = {
          update: ['update', '--accept', 'postpone', '--ignore-externals', '--', '.'],
          add: ['add', '--depth', 'empty', '--', ...targets],
          revert: ['revert', '--depth', 'empty', '--', ...targets],
          commit: ['commit', '--depth', 'empty', ...(keepLocks ? ['--no-unlock'] : []), '--encoding', 'UTF-8', '--file', '-', '--', ...targets]
        }[action]
        const output = await svn(root, args, { input: action === 'commit' ? message : undefined, timeout: 180000 })
        return { action, count: files.length, output: output.trim().slice(-1200) }
      } finally { busy = false }
    }
  }
}
