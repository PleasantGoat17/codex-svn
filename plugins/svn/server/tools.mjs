import vendor from '../vendor/server.cjs'
import { clientInfo, diff, log, operations, revision, status } from './svn.mjs'
import { preferences } from './settings.mjs'

const { z } = vendor
const root = z.string().min(1).max(4096).describe('Absolute local path inside a Subversion working copy.')
const writers = operations(preferences)
const entry = z.strictObject({ path: z.string().min(1), version: z.string().min(1) })
export const uri = 'ui://codex-svn/review-v2.html'
export const mimeType = 'text/html;profile=mcp-app'
const onlyApp = { ui: { visibility: ['app'] } }
async function panelStatus(folder, options) {
  const { workingCopy, ...display } = options
  return { ...await status(folder), preferences: display }
}
export const tools = {
  svn_check_client: {
    title: '检查 SVN 客户端', description: 'Show the local SVN executable and version without accessing a repository.',
    schema: {}, meta: onlyApp, run: clientInfo
  },
  svn_panel: {
    title: 'SVN',
    description: 'Open the interactive SVN review panel. Pass the absolute project directory and optionally a proposed commit message. No files are changed.',
    schema: { root: root.optional(), draft: z.string().max(4000).optional() },
    meta: {
      ui: { resourceUri: uri, visibility: ['model', 'app'] },
      'openai/ui': { entrypoints: [{ type: 'thread' }] },
      'openai/outputTemplate': uri
    },
    async run({ root, draft }) {
      const options = await preferences()
      const folder = root || options.workingCopy
      if (!folder) return { choose: true, error: '', draft }
      try { return { ...await panelStatus(folder, options), draft } }
      catch (error) { return { choose: true, error: folder ? error.message : '', draft } }
    }
  },
  svn_status: {
    title: 'SVN 工作副本状态',
    description: 'List local changes and conflicts at the working copy root, without contacting the repository.',
    schema: { root }, run: async args => panelStatus(args.root, await preferences())
  },
  svn_diff: {
    title: 'SVN 文件差异',
    description: 'Show the local unified diff of one exact relative path from svn_status, including property changes.',
    schema: { root, path: z.string().min(1) }, run: async args => diff(args.root, args.path, (await preferences()).contextLines)
  },
  svn_log: {
    title: 'SVN 历史记录',
    description: 'Read recent revisions from the SVN repository. Requires existing SVN credentials.',
    schema: { root, limit: z.number().int().min(1).max(100).optional() },
    remote: true, run: async args => log(args.root, args.limit ?? (await preferences()).historyLimit)
  },
  svn_revision: {
    title: 'SVN 版本差异',
    description: 'Read a revision diff for this working copy from the SVN repository.',
    schema: { root, revision: z.number().int().positive() },
    remote: true, run: async args => revision(args.root, args.revision, (await preferences()).contextLines)
  },
  svn_prepare: {
    title: '检查所选 SVN 路径',
    description: 'Prepare the confirmation dialog for the review panel. The ticket is valid once for two minutes.',
    meta: onlyApp,
    schema: { root, action: z.enum(['add', 'revert', 'commit', 'update']), files: z.array(entry).max(200),
      message: z.string().max(4000).optional() },
    run: args => writers.prepare(args)
  },
  svn_apply: {
    title: '执行已确认的 SVN 操作',
    description: 'Apply the single pending operation after the user confirms its exact targets in the panel.',
    meta: onlyApp, write: true, remote: true,
    schema: { ticket: z.string().uuid() }, run: args => writers.apply(args.ticket)
  }
}

export async function call(name, args) {
  if (!Object.hasOwn(tools, name)) throw new Error('未知操作。')
  const tool = tools[name]
  return tool.run(z.strictObject(tool.schema).parse(args))
}
