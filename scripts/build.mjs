import { build } from 'esbuild'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const vendor = 'plugins/svn/vendor/'
const packages = new Set()
const outputs = [
  ['server.cjs', 'node', [
    "export { McpServer } from '@modelcontextprotocol/server'",
    "export { serveStdio } from '@modelcontextprotocol/server/stdio'",
    "export { createSettings } from '@openai/mcp-extensions/server'",
    "export { z } from 'zod'",
    "export { DOMParser } from '@xmldom/xmldom'"
  ]],
  ['bridge.js', 'browser', [
    "export { App, applyHostStyleVariables, applyDocumentTheme } from '@modelcontextprotocol/ext-apps'"
  ]],
  ['host.css', 'browser', ["@import '@openai/mcp-extensions/app/styles.css';"]]
]
for (const [name, platform, lines] of outputs) {
  const css = name.endsWith('.css')
  const result = await build({
    stdin: { contents: lines.join('\n'), resolveDir: process.cwd(), loader: css ? 'css' : 'js' },
    outfile: vendor + name, platform, target: platform === 'node' ? 'node22' : 'es2022',
    bundle: true, minify: true, legalComments: 'inline', metafile: true,
    ...(name === 'bridge.js' ? { globalName: 'McpApp', format: 'iife' } : {})
  })
  // Include packages contributing emitted bytes, excluding imports fully removed by tree shaking.
  for (const [file, info] of Object.entries(Object.values(result.metafile.outputs)[0].inputs)) {
    if (!info.bytesInOutput) continue
    const match = file.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)/)
    if (match) packages.add(match[1])
  }
}
const notices = []
for (const dir of [...packages].sort()) {
  const meta = JSON.parse(readFileSync(resolve(dir, 'package.json')))
  const files = readdirSync(dir).filter(f => /^(licen[sc]e|notice)(\..+)?$/i.test(f))
  if (!files.length) throw new Error('Missing license for ' + dir)
  notices.push(meta.name + ' ' + meta.version + ' (' + meta.license + ')',
    ...files.map(f => readFileSync(resolve(dir, f), 'utf8').trim().replace(/\r\n/g, '\n')))
}
writeFileSync(vendor + 'NOTICES.txt', notices.join('\n\n') + '\n')
