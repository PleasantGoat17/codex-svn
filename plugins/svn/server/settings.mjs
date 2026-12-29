import { mkdir, open, readFile, rename, stat, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import vendor from '../vendor/server.cjs'
import { workingCopy } from './svn.mjs'

const { createSettings, z } = vendor
export const readTool = 'svn_settings_read'
export const updateTool = 'svn_settings_update'
const fields = {
  workingCopy: {
    schema: z.string().max(4096), initial: '', title: '默认工作副本',
    description: '手动打开 SVN 标签页时使用的本机目录。留空时选择目录。对话中指定的项目优先。'
  },
  showUnversioned: {
    schema: z.boolean(), initial: true, title: '显示未纳入版本控制的文件',
    description: '仅影响面板中的列表，不修改 SVN 忽略规则。'
  },
  diffView: {
    schema: z.enum(['统一视图', '并排视图']), initial: '统一视图', title: '默认差异视图'
  },
  contextLines: {
    schema: z.number().int().min(0).max(20), initial: 3, title: '上下文行数',
    description: '每处差异前后显示的未修改行数，范围为 0 至 20。'
  },
  historyLimit: {
    schema: z.number().int().min(1).max(100), initial: 50, title: '历史记录条数',
    description: '每次读取最近 1 至 100 条提交记录。'
  },
  readOnly: {
    schema: z.boolean(), initial: false, title: '只读模式',
    description: '阻止此插件添加、还原、更新和提交文件。其他 SVN 客户端不受影响。'
  },
  commitPrefix: {
    schema: z.string().max(120), initial: '', title: '提交说明前缀',
    description: '预填在新提交说明的开头，可在提交前修改。留空时不添加。'
  },
  keepLocks: {
    schema: z.boolean(), initial: true, title: '提交后保留文件锁',
    description: '关闭后，由 SVN 在成功提交时释放所选文件的锁。'
  }
}
const group = (title, ...keys) => ({
  kind: 'group', title, items: keys.map(property => ({ kind: 'property', property }))
})
const layout = [
  group('工作副本', 'workingCopy', 'showUnversioned'),
  group('差异与历史', 'diffView', 'contextLines', 'historyLimit'),
  group('写入与提交', 'readOnly', 'commitPrefix', 'keepLocks'),
  { kind: 'group', title: '本机客户端', items: [
    { kind: 'tool', tool: 'svn_check_client', description: '查看 SVN 命令行程序的路径和版本，无需连接仓库。' }
  ] }
]
const keyed = pick => Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, pick(field)]))
const defaults = keyed(field => field.initial)
const schema = z.strictObject(keyed(({ schema, title, description }) => schema.meta({ title, description })))
const changes = schema.partial().refine(set => Object.keys(set).length > 0)
// Codex supplies a writable directory scoped to this plugin and installation.
// Manual standalone preview runs outside Codex and has its own preferences.
const directory = process.env.PLUGIN_DATA || path.join(process.env.CODEX_HOME || path.join(homedir(), '.codex'), 'svn')
const file = path.join(directory, 'settings.json')

export async function preferences() {
  let raw
  try { raw = await readFile(file, 'utf8') }
  catch (error) {
    if (error.code === 'ENOENT') return { ...defaults }
    throw new Error('无法读取 SVN 插件设置，请检查配置目录的权限。')
  }
  try { return { ...defaults, ...schema.partial().parse(JSON.parse(raw)) } }
  catch { throw new Error('SVN 插件设置格式错误，请检查 ' + file + '。') }
}

// The pending file doubles as a short inter-process lock. Successful replacement
// atomically publishes the complete JSON document and releases the lock.
async function lock(temp) {
  for (let i = 0; i < 100; i++) {
    try { return await open(temp, 'wx', 0o600) }
    catch (error) {
      if (error.code !== 'EEXIST') throw error
      const metadata = await stat(temp).catch(() => null)
      if (metadata && Date.now() - metadata.mtimeMs > 60000) {
        await unlink(temp).catch(() => {})
      }
      await wait(20)
    }
  }
  throw new Error('其他窗口正在保存 SVN 设置，请稍后重试。')
}

export async function updatePreferences(input) {
  const set = changes.parse(input)
  if (set.workingCopy !== undefined) {
    const requested = set.workingCopy.trim().replace(/^"(.*)"$/, '$1')
    try { set.workingCopy = requested ? await workingCopy(requested) : '' }
    catch { throw new Error('请输入已检出的 SVN 工作副本的本机绝对目录，或留空。') }
  }
  if (set.commitPrefix !== undefined && /[\0\r\n]/.test(set.commitPrefix))
    throw new Error('提交说明前缀只能包含一行文字。')
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const temp = file + '.pending'
  const handle = await lock(temp)
  try {
    const values = { ...await preferences(), ...set }
    await handle.writeFile(JSON.stringify(values, null, 2) + '\n', 'utf8')
    await handle.sync()
    await handle.close()
    await rename(temp, file)
    return values
  } catch (error) {
    await handle.close().catch(() => {})
    await unlink(temp).catch(() => {})
    throw error
  }
}

export function registerSettings(server) {
  // Use the SDK's native schema and settings handshake on both protocol versions.
  // These controls belong to the host and the panel, not the model's tool list.
  createSettings({
    server: server.server,
    registerTool(name, definition, handler) {
      return server.registerTool(name, {
        ...definition,
        title: name === readTool ? '读取 SVN 设置' : '保存 SVN 设置',
        annotations: { readOnlyHint: name === readTool, destructiveHint: false, openWorldHint: false },
        _meta: { ui: { visibility: ['app'] } }
      }, handler)
    }
  }).register({
    readTool, updateTool, fields, layout,
    read: () => preferences(), update: set => updatePreferences(set)
  })
}

// Same form for the loopback preview, which does not run an MCP host.
export async function settingsForm() {
  return { schema: z.toJSONSchema(schema), layout, values: await preferences() }
}
