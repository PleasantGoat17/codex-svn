import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { workingCopy } from './svn.mjs'
import { call } from './tools.mjs'
import { html } from './view.mjs'
import { readTool, updateTool, settingsForm, updatePreferences } from './settings.mjs'

// Optional local fallback for hosts without MCP Apps. Bound to one working copy.
export async function preview(folder) {
  const root = await workingCopy(folder)
  const token = randomBytes(32).toString('hex')
  let origin
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy',
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    if ('http://' + req.headers.host !== origin) return res.writeHead(403).end()
    if (req.method === 'GET' && req.url === '/')
      return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html())
    if (req.method !== 'POST' || req.url !== '/call' || req.headers.origin !== origin ||
        req.headers.authorization !== 'Bearer ' + token ||
        req.headers['content-type'] !== 'application/json') return res.writeHead(403).end()
    res.setHeader('Content-Type', 'application/json')
    try {
      const body = []
      let size = 0
      for await (const bytes of req) {
        if ((size += bytes.length) > 128 * 1024) return res.writeHead(413).end()
        body.push(bytes)
      }
      const { name, args } = JSON.parse(Buffer.concat(body))
      if (name === readTool) return res.end(JSON.stringify({ data: await settingsForm() }))
      if (name === updateTool) return res.end(JSON.stringify({ data: { values: await updatePreferences(args.set) } }))
      if (!['svn_apply', 'svn_check_client'].includes(name)) args.root = root
      res.end(JSON.stringify({ data: await call(name, args) }))
    } catch (error) {
      res.writeHead(400).end(JSON.stringify({ error: error.message }))
    }
  })
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  origin = 'http://127.0.0.1:' + server.address().port
  return { server, url: origin + '/#' + token }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const { url } = await preview(process.argv[2] || process.cwd())
    console.log('在本机浏览器中打开下方链接。按 Ctrl+C 关闭服务。\n' + url)
  } catch (e) { console.error(e.message); process.exitCode = 1 }
}
