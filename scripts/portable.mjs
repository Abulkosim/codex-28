import { build } from 'vite'
import { mkdir, writeFile, readFile } from 'node:fs/promises'

// Keep the hosted version split and lazy. Pack a second, fully local version
// that can open over file:// without external module or font requests.
const result = await build({
  build: {
    write: false,
    assetsInlineLimit: 2_000_000,
    modulePreload: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
const files = (Array.isArray(result) ? result : [result]).flatMap((r) => r.output)
const chunks = files.filter((f) => f.type === 'chunk')
const index = files.find((f) => f.fileName === 'index.html')
const styles = files.filter((f) => f.fileName.endsWith('.css'))
if (!index || chunks.length !== 1 || !styles.length)
  throw Error('Expected one page with styles and a single script.')
const favicon = files.find((f) => f.fileName.endsWith('.svg'))
const code = chunks[0].code.replace(/<\/script/gi, '<\\/script')
const css = styles.map((f) => f.source).join('\n')
const notices = await readFile('public/THIRD_PARTY.txt', 'utf8')
const html = index.source
  .replace(
    '/' + favicon.fileName,
    'data:image/svg+xml;base64,' + Buffer.from(favicon.source).toString('base64'),
  )
  .replace(
    /<script [^>]*src=[^>]*><\/script>/,
    () => '<script id="orbit-app" type="module">' + code + '</script>',
  )
  .replace(
    /<link [^>]*rel="stylesheet"[^>]*>/,
    () =>
      '<style id="orbit-css">' +
      css +
      '</style><script type="text/plain" id="orbit-notices">' +
      notices +
      '</script>',
  )
if (!html.includes(code) || !html.includes(css) || /<(?:link|script) [^>]*(?:href|src)="\//.test(html))
  throw Error('Unexpected Vite HTML format')
await mkdir('dist', { recursive: true })
await writeFile('dist/Orbit.html', html)
