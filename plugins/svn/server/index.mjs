import vendor from '../vendor/server.cjs'
import { tools, uri, mimeType } from './tools.mjs'
import { version, icons, html } from './view.mjs'
import { registerSettings } from './settings.mjs'

const { McpServer, serveStdio, z } = vendor
const resourceMeta = {
  ui: { prefersBorder: false, csp: { connectDomains: [], resourceDomains: [] } },
  'openai/ui': { availableDisplayModes: ['fullscreen', 'inline'], preferredDisplayMode: 'fullscreen' }
}

function describe(name, data) {
  switch (name) {
    case 'svn_panel': return data.choose ? '请选择 SVN 工作副本。' : data.name + ' · ' + data.files.length + ' 项更改'
    case 'svn_status': return [data.root + ' · r' + data.revision, ...data.files.map(f => f.status + '  ' + f.path)].join('\n')
    case 'svn_diff':
    case 'svn_revision': return data.diff || '没有文本差异。'
    case 'svn_log': return data.entries.map(e => 'r' + e.revision + '  ' + e.author + '  ' + e.date + '\n' + e.message).join('\n\n')
    case 'svn_check_client': return 'SVN ' + data.version + '\n' + data.executable
    case 'svn_apply': return data.output || 'SVN 操作完成。'
    default: return '请在 SVN 面板中检查并确认。'
  }
}

serveStdio(() => {
  const server = new McpServer({ name: 'codex-svn', title: 'SVN', version, icons })
  registerSettings(server)
  server.registerResource('svn-panel', uri, { mimeType, _meta: resourceMeta }, () => ({
    contents: [{ uri, mimeType, text: html(), _meta: resourceMeta }]
  }))
  for (const [name, tool] of Object.entries(tools)) {
    server.registerTool(name, {
      title: tool.title, description: tool.description, inputSchema: z.strictObject(tool.schema),
      annotations: { readOnlyHint: !tool.write, destructiveHint: !!tool.write, openWorldHint: !!tool.remote },
      ...(tool.meta && { _meta: tool.meta }), ...(name === 'svn_panel' && { icons })
    }, async args => {
      try {
        const data = await tool.run(args)
        const text = describe(name, data)
        // UI-only results stay out of the model's transcript.
        const panel = ['svn_panel', 'svn_prepare', 'svn_apply'].includes(name)
        const { preferences, ...publicData } = data
        const result = panel ? { _meta: { svn: data } } : { structuredContent: publicData }
        if (!panel && preferences) result._meta = { svnPreferences: preferences }
        return { content: [{ type: 'text', text }], ...result }
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: error.message }] }
      }
    })
  }
  return server
})
