import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { Script } from 'node:vm'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { Client as LegacyClient } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport as LegacyTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { parse } from 'yaml'

const repo = fileURLToPath(new URL('..', import.meta.url))
const root = join(repo, 'plugins', 'svn')
const read = file => readFileSync(join(root, file), 'utf8')
const json = file => JSON.parse(read(file))
const manifest = json('plugin.json')
const mcp = json('mcp.json')

test('marketplace, portable package and Codex compatibility files agree', () => {
  const catalog = json('../../.agents/plugins/marketplace.json')
  const listing = catalog.plugins.find(item => item.name === 'svn')
  assert.equal(catalog.name, 'codex-svn')
  assert.equal(listing.source.source, 'local')
  assert.equal(resolve(repo, listing.source.path), root)
  assert.equal(listing.policy.installation, 'AVAILABLE')
  assert.equal(manifest.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json')
  assert.equal(manifest.name, listing.name)
  assert.equal(manifest.version, json('../../package.json').version)
  const legacy = json('.codex-plugin/plugin.json')
  const ui = manifest.extensions['com.openai'].interface
  assert.equal(legacy.name, manifest.name)
  assert.equal(legacy.version, manifest.version)
  assert.deepEqual(legacy.interface, ui)
  assert.equal(ui.category, listing.category)
  assert.ok(ui.shortDescription.length > 0 && ui.shortDescription.length <= 30)
  for (const key of ['logo', 'logoDark', 'composerIcon', 'composerIconDark']) {
    assert.match(read(ui[key]), /<svg\b/)
  }
  const yaml = read(join(legacy.skills, 'svn', 'SKILL.md')).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/)
  const skill = parse(yaml[1])
  assert.equal(skill.name, 'svn')
  assert.ok(skill.description.trim())
  assert.equal(mcp.$schema, 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json')
  assert.deepEqual(json(legacy.mcpServers).mcpServers, mcp.mcpServers)
  assert.equal(mcp.mcpServers.svn.type, 'stdio')
  assert.equal(mcp.mcpServers.svn.command, 'node')
  assert.equal(mcp.mcpServers.svn.cwd, '${PLUGIN_DATA}')
  assert.deepEqual(mcp.mcpServers.svn.args, ['${PLUGIN_ROOT}/server/index.mjs'])
})

for (const [version, SdkClient, Transport] of [
  ['v1', LegacyClient, LegacyTransport],
  ['v2', Client, StdioClientTransport]
]) {
  test('MCP SDK ' + version + ' discovers the packaged server and opens its thread view', async t => {
    const client = new SdkClient({ name: 'svn-plugin-test', version: '1.0.0' })
    t.after(() => client.close())
    const args = mcp.mcpServers.svn.args.map(arg => arg.replace('${PLUGIN_ROOT}', () => root))
    await client.connect(new Transport({ command: process.execPath, args, cwd: root,
      env: { ...process.env, PLUGIN_DATA: join(repo, 'test-results', 'empty-data') } }))
    assert.equal(client.getServerVersion().version, manifest.version)
    const caps = client.getServerCapabilities()
    const native = caps.extensions?.['openai/settings'] || caps.experimental?.['openai/settings']
    assert.deepEqual(native, { readTool: 'svn_settings_read', updateTool: 'svn_settings_update' })

    const { tools } = await client.listTools()
    const byName = Object.fromEntries(tools.map(tool => [tool.name, tool]))
    for (const name of ['svn_panel', 'svn_status', 'svn_diff', 'svn_log', 'svn_revision']) {
      assert.equal(byName[name].annotations.readOnlyHint, true)
    }
    for (const name of ['svn_prepare', 'svn_apply', native.readTool, native.updateTool]) {
      assert.deepEqual(byName[name]._meta.ui.visibility, ['app'])
    }
    assert.equal(byName.svn_apply.annotations.destructiveHint, true)
    assert.equal(byName[native.readTool].annotations.readOnlyHint, true)
    assert.ok(byName[native.readTool].outputSchema.properties.schema)
    assert.ok(byName[native.updateTool].outputSchema.properties.values)
    const nativeForm = await client.callTool({ name: native.readTool, arguments: {} })
    assert.equal(nativeForm.structuredContent.values.historyLimit, 50)
    assert.equal(nativeForm.structuredContent.layout.length, 4)
    assert.deepEqual(byName.svn_apply.inputSchema.required, ['ticket'])
    const panel = byName.svn_panel
    assert.ok(panel._meta['openai/ui'].entrypoints.some(entry => entry.type === 'thread'))
    assert.ok(!panel.inputSchema.required?.length, 'thread entrypoints must accept {}')

    const opening = await client.callTool({ name: 'svn_panel', arguments: {} })
    assert.ok(!opening.isError)
    assert.ok(opening._meta.svn.choose || Array.isArray(opening._meta.svn.files))
    const invalid = await client.callTool({ name: 'svn_status', arguments: { root: 'relative' } })
    assert.equal(invalid.isError, true)
    const uri = panel._meta.ui.resourceUri
    assert.match(uri, /^ui:\/\//)
    const { resources } = await client.listResources()
    assert.ok(resources.some(entry => entry.uri === uri))
    const { contents: [view] } = await client.readResource({ uri })
    assert.equal(view.mimeType, 'text/html;profile=mcp-app')
    assert.equal(view._meta['openai/ui'].preferredDisplayMode, 'fullscreen')
    assert.match(view.text, /<style>[\s\S]+<\/style>/i)
    assert.doesNotMatch(view.text, /<!--(?:theme|app)-->|<script\b[^>]*\bsrc=/i)
    const script = view.text.match(/<script>([\s\S]+?)<\/script>/i)
    assert.ok(script, 'the panel should include its bridge and application code')
    new Script(script[1], { filename: 'svn-panel.js' })
  })
}
