import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

// Connect a real stdio client and the Apps SDK through a sandbox with no allow-forms.
export async function testBridge(browser, root, base) {
  const script = fileURLToPath(new URL('../plugins/svn/server/index.mjs', import.meta.url))
  const client = new Client({ name: 'svn-host-test', version: '1' })
  const page = await browser.newPage({ viewport: { width: 940, height: 760 } })
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [script],
      env: { ...process.env, PLUGIN_DATA: join(base, 'bridge-settings') }
    }))
    const bundle = await build({
      bundle: true, write: false, platform: 'browser', format: 'iife', globalName: 'HostSdk',
      stdin: {
        contents: "export {AppBridge, PostMessageTransport} from '@modelcontextprotocol/ext-apps/app-bridge'",
        resolveDir: process.cwd()
      }
    })
    const panel = (await client.listTools()).tools.find(t => t.name === 'svn_panel')
    const { contents } = await client.readResource({ uri: panel._meta.ui.resourceUri })
    const invoke = (name, args = {}) => client.callTool({ name, arguments: args })
    const result = await invoke('svn_panel')
    assert.ok(result._meta.svn.choose)
    await page.route('**/*', route => route.request().url() === 'https://host.invalid/'
      ? route.fulfill({ contentType: 'text/html', body: '<iframe sandbox="allow-scripts" width="910" height="730"></iframe>' })
      : route.abort())
    await page.goto('https://host.invalid/')
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    await page.exposeFunction('callPlugin', invoke)
    await page.evaluate(async ({ html, result }) => {
      const { AppBridge, PostMessageTransport } = HostSdk
      const frame = document.querySelector('iframe')
      const bridge = new AppBridge(null, { name: 'test', version: '1' },
        { serverTools: {}, logging: {} }, { hostContext: { theme: 'dark', displayMode: 'fullscreen' } })
      bridge.oncalltool = request => window.callPlugin(request.name, request.arguments)
      bridge.oninitialized = async () => {
        await bridge.sendToolInput({ arguments: {} })
        await bridge.sendToolResult(result)
      }
      await bridge.connect(new PostMessageTransport(frame.contentWindow, frame.contentWindow))
      frame.srcdoc = html
    }, { html: contents[0].text, result })

    const app = page.frameLocator('iframe')
    const field = id => app.locator('#' + id)
    await field('folder').fill(root)
    await field('openFolder').click()
    await field('settings').click()
    await field('pref-historyLimit').fill('17')
    await field('pref-readOnly').check()
    await field('saveSettings').click()
    await field('locked').waitFor({ state: 'visible' })
    assert.ok(await field('update').isDisabled())
    const settings = client.getServerCapabilities().extensions['openai/settings']
    const saved = (await invoke(settings.readTool)).structuredContent.values
    assert.equal(saved.historyLimit, 17)
    assert.equal(saved.readOnly, true)
    await invoke(settings.updateTool, { set: { historyLimit: 28, readOnly: false } })
    await field('refresh').click()
    await field('locked').waitFor({ state: 'hidden' })
    await field('settings').click()
    assert.equal(await field('pref-historyLimit').inputValue(), '28')
    assert.deepEqual(errors, [])
    console.log('Sandboxed MCP App passed: folder selection, settings persistence and two-way sync.')
  } finally {
    await page.close()
    await client.close()
  }
}
