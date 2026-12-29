import { readFileSync } from 'node:fs'

const asset = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8')
export const version = JSON.parse(asset('plugin.json')).version
const icon = (file, theme) => ({
  src: 'data:image/svg+xml;base64,' + Buffer.from(asset('assets/' + file)).toString('base64'),
  mimeType: 'image/svg+xml', sizes: ['80x80'], theme
})
export const icons = [icon('svn.svg', 'light'), icon('svn-dark.svg', 'dark')]

export function html() {
  const style = ['vendor/host.css', 'app/style.css', 'app/diff.css', 'app/settings.css'].map(asset).join('\n')
  const js = ['vendor/bridge.js', 'app/icons.js', 'app/host.js', 'app/diff.js', 'app/settings.js', 'app/main.js'].map(asset).join('\n;\n')
  return asset('app/index.html')
    .replace('<!--theme-->', () => '<style>' + style + '</style>')
    .replace('<!--app-->', () => '<script>' + js.replace(/<\/script/gi, '<\\/script') + '</script>')
}
