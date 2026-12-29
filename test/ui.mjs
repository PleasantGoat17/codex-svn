import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { testBridge } from './app-bridge.mjs'
import { status, log } from '../plugins/svn/server/svn.mjs'

// An actual repository and a clean browser profile. No access to a user's projects.
const parent = realpathSync.native(tmpdir())
const base = mkdtempSync(path.join(parent, 'codex-svn-browser-'))
process.env.CODEX_HOME = path.join(base, 'settings')
process.env.PLUGIN_DATA = path.join(base, 'settings', 'plugin')
const { preview } = await import('../plugins/svn/server/preview.mjs')
const root = path.join(base, 'atlas-web')
const repo = pathToFileURL(path.join(base, 'repository')).href
const executablePath = process.env.SVN_TEST_BROWSER || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].find(existsSync)
const errors = []
const run = (...args) => execFileSync('svn', [...args, '--non-interactive'], { cwd: base, windowsHide: true })
const save = (name, content) => {
  const file = path.join(root, name)
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, content)
}
const message = '优化搜索排序并过滤隐藏项目'
let service, browser
try {
  execFileSync('svnadmin', ['create', 'repository'], { cwd: base, windowsHide: true })
  run('mkdir', repo + '/trunk', '-m', 'Initialize trunk')
  run('checkout', repo + '/trunk', root)
  const code = [
    "import { type Project } from './types'",
    "import { score } from './ranking'",
    '',
    'export function searchProjects(',
    '  projects: Project[],',
    '  query: string,',
    '  limit = 10,',
    ') {',
    '  const key = query.toLowerCase()',
    '',
    '  return projects',
    '    .filter(item => item.name.includes(key))',
    '    .sort((a, b) => a.name.localeCompare(b.name))',
    '    .slice(0, limit)',
    '}',
    '',
    'export function getRecent(projects: Project[]) {',
    '  return projects',
    '    .filter(item => item.visitedAt)',
    '    .sort((a, b) => b.visitedAt - a.visitedAt)',
    '    .slice(0, 5)',
    '}', ''
  ].join('\n')
  save('src/search.ts', code)
  save('src/types.ts', 'export type Project = { name: string, visitedAt: number }\n')
  save('src/legacy.ts', 'export const legacySearch = true\n')
  save('src/theme.css', '.result { padding: 8px }\n')
  save('tests/search.test.ts', 'test("search", () => {})\n')
  save('README.md', '# Atlas\n')
  run('add', root + '/src', root + '/tests', root + '/README.md')
  run('commit', root, '-m', 'Implement project search')
  run('update', root)
  save('src/search.ts', code
    .replace('limit = 10', 'limit = 20')
    .replace('query.toLowerCase()', 'query.trim().toLowerCase()\n  if (!key) return getRecent(projects)')
    .replace('.filter(item => item.name.includes(key))',
      '.filter(item => !item.hidden)\n    .filter(item => item.name.toLowerCase().includes(key))')
    .replace('a.name.localeCompare(b.name)', 'score(b, key) - score(a, key)')
    .replace('item => item.visitedAt', 'item => item.visitedAt && !item.hidden')
    .replace('slice(0, 5)', 'slice(0, 8)'))
  save('src/types.ts', 'export type Project = { name: string, visitedAt: number, hidden: boolean }\n')
  save('src/theme.css', '.result { padding: 12px }\n')
  save('src/ranking.ts', 'export const score = (item, key) => Number(item.name === key)\n')
  save('tests/search.test.ts', 'test("filters hidden items", () => {})\n')
  run('add', root + '/src/ranking.ts')
  run('delete', root + '/src/legacy.ts')
  save('notes.md', 'Local notes\n')
  service = await preview(root)
  const origin = new URL(service.url).origin
  const blocked = await fetch(origin + '/call', { method: 'POST', headers: { Origin: origin } })
  assert.equal(blocked.status, 403)
  browser = await chromium.launch({ executablePath, headless: true })
  const page = await browser.newPage({ viewport: { width: 1060, height: 768 }, deviceScaleFactor: 2, colorScheme: 'light' })
  page.setDefaultTimeout(8000)
  page.on('pageerror', error => { errors.push(error.message); console.error(error.message) })
  const shot = async name => {
    if (process.env.SVN_TEST_SHOTS) {
      await page.screenshot({ path: path.join(process.env.SVN_TEST_SHOTS, name + '.png'), animations: 'disabled' })
    }
  }
  await page.goto(service.url)
  await page.waitForSelector('#workspace:not([inert]) .file')
  const file = name => page.locator('button.file').filter({ hasText: name })
  const check = name => page.getByRole('checkbox', { name: '选择 ' + name, exact: true })
  await file('search.ts').click()
  await page.waitForSelector('.sd-add')
  assert.ok((await page.locator('#diff').innerText()).includes('getRecent'))
  assert.ok(await page.locator('#commit').isDisabled())
  for (const name of ['src/ranking.ts', 'src/search.ts', 'src/types.ts']) await check(name).check()
  await page.fill('#message', message)
  await page.locator('#message').blur()
  await shot('review')
  // The panel shortcut edits the host's settings schema, not separate browser storage.
  await page.click('#settings')
  await page.waitForSelector('#pref-diffView')
  assert.equal(await page.locator('#options label').count(), 8)
  assert.equal(await page.locator('#saveSettings').isDisabled(), true)
  await page.selectOption('#pref-diffView', '并排视图')
  await page.fill('#pref-historyLimit', '1')
  await page.fill('#pref-contextLines', '1')
  await page.fill('#pref-commitPrefix', '[Atlas]')
  await page.uncheck('#pref-showUnversioned')
  await page.check('#pref-readOnly')
  await page.locator('#pref-readOnly').blur()
  await page.setViewportSize({ width: 1080, height: 1020 })
  await shot('settings')
  await page.setViewportSize({ width: 1060, height: 768 })
  await page.click('.pref-inspect button')
  await page.locator('.pref-inspect small').filter({ hasText: /SVN [0-9]+\./ }).waitFor()
  await page.click('#saveSettings')
  await page.waitForSelector('#workspace:not([inert]) .sd-split')
  assert.equal(await page.locator('#locked').isVisible(), true)
  assert.equal(await page.locator('#update').isDisabled(), true)
  assert.equal(await page.locator('#composer').isVisible(), false)
  assert.equal(await page.locator('#list input').count(), 0)
  assert.equal(await file('notes.md').count(), 0)
  assert.equal(await page.locator('#count').innerText(), '6')
  await page.click('#history')
  await page.waitForSelector('#workspace:not([inert]) .entry')
  assert.equal(await page.locator('.entry').count(), 1)
  await page.click('#changes')
  await page.click('#settings')
  assert.equal(await page.inputValue('#pref-commitPrefix'), '[Atlas]')
  await page.uncheck('#pref-readOnly')
  await page.check('#pref-showUnversioned')
  await page.selectOption('#pref-diffView', '统一视图')
  await page.fill('#pref-historyLimit', '50')
  await page.fill('#pref-contextLines', '3')
  await page.click('#saveSettings')
  await page.waitForSelector('#workspace:not([inert]) #composer:not([hidden])')
  assert.equal(await page.inputValue('#message'), message)
  assert.equal(await file('notes.md').count(), 1)
  await page.reload()
  await page.waitForSelector('#workspace:not([inert]) #composer:not([hidden])')
  assert.equal(await page.inputValue('#message'), '[Atlas] ')
  await file('search.ts').click()
  for (const name of ['src/ranking.ts', 'src/search.ts', 'src/types.ts']) await check(name).check()
  await page.fill('#message', message)
  await page.locator('#message').blur()
  await page.waitForSelector('.sd-add')
  await page.click('#split')
  await page.waitForSelector('.sd-split')
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 1312, height: 660 })
  await shot('split-dark')
  await page.click('#unified')
  await page.emulateMedia({ colorScheme: 'light' })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.click('#back')
  await page.click('#settings')
  await page.waitForSelector('#pref-historyLimit')
  assert.equal(await page.locator('#options').evaluate(el => el.scrollWidth <= el.clientWidth + 1), true)
  await page.fill('#pref-commitPrefix', 'discarded')
  await page.click('#discardSettings')
  await shot('narrow')
  await page.click('#search')
  await page.fill('#query', 'search.ts')
  assert.equal(await page.locator('button.file').count(), 1)
  await page.click('#search')
  await file('search.ts').click()
  await page.waitForSelector('.sd-add')
  await shot('narrow-diff')
  await page.click('#back')
  await page.setViewportSize({ width: 960, height: 644 })
  await page.click('#commit')
  await page.waitForSelector('#confirm[open]')
  assert.equal(await page.locator('#targets').innerText(), 'src/ranking.ts\nsrc/search.ts\nsrc/types.ts')
  await page.click('#cancel')
  assert.equal((await log(root)).entries[0].revision, 2)
  await page.click('#commit')
  await page.click('#proceed')
  await page.waitForSelector('#workspace:not([inert]) #commit:disabled')
  const latest = (await log(root)).entries[0]
  assert.equal(await page.inputValue('#message'), '[Atlas] ')
  assert.equal(latest.revision, 3)
  assert.equal(latest.message, message)
  assert.deepEqual((await status(root)).files.map(f => f.path).sort(),
    ['notes.md', 'src/legacy.ts', 'src/theme.css', 'tests/search.test.ts'])
  await page.click('#history')
  await page.waitForSelector('#logInfo:not([hidden])')
  await page.waitForSelector('#diff .sd-file-title')
  assert.match(await page.locator('#logInfo').innerText(), /优化搜索/)
  await page.click('#changes')
  await file('theme.css').click()
  await page.click('#revert')
  await page.click('#proceed')
  await page.waitForSelector('#workspace:not([inert])')
  assert.equal((await status(root)).files.some(f => f.path === 'src/theme.css'), false)
  await page.getByRole('button', { name: '添加 notes.md', exact: true }).click()
  await page.click('#proceed')
  await page.waitForSelector('#workspace:not([inert])')
  assert.equal((await status(root)).files.find(f => f.path === 'notes.md').status, 'added')
  await page.click('#update')
  await page.click('#proceed')
  await page.waitForSelector('#workspace:not([inert])')
  assert.equal((await status(root)).revision, '3')
  assert.deepEqual(errors, [])
  await testBridge(browser, root, base)
  console.log('Browser passed: settings, read-only, persistence, theme, split, narrow layout, filter, cancel, selective commit, history, revert, add, update.')
} finally {
  await browser?.close()
  service?.server.close()
  if (path.dirname(base) === parent && path.basename(base).startsWith('codex-svn-browser-'))
    rmSync(base, { recursive: true, force: true, maxRetries: 5 })
}
