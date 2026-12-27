import { encodeProject, type Project } from './world'
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.download = name
  a.href = url
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
// Distribute an editable copy of this standalone build. Never serialize the live
// editor DOM, which could include private library thumbnails or extension UI.
export const portable = document.getElementById('orbit-app')
export function shareFile(project: Project) {
  const markup = `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <title>Orbit · Planet studio</title>
    <meta name="orbit-world" content="${encodeProject(project)}">
    ${document.querySelector('link[rel=icon]')?.outerHTML ?? ''}
    ${document.getElementById('orbit-css')!.outerHTML}
    ${document.getElementById('orbit-notices')!.outerHTML}
    ${portable!.outerHTML}</head><body style="margin:0;background:#08090b"><div id="root"></div></body></html>`
  download(new Blob([markup], { type: 'text/html' }), 'Orbit-' + project.world.seed + '.html')
}
