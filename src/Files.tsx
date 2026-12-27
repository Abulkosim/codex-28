import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  Bookmark,
  Check,
  Film,
  FolderOpen,
  Image,
  Link2,
  Orbit,
  Trash2,
  Upload,
} from 'lucide-react'
import { Modal } from './Controls'
import { readGallery, writeGallery, type Snapshot } from './storage'
import { encodeProject, parseProject, type Project } from './world'
import { compose } from './engine/render'

function download(blob: Blob, name: string) {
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
const portable = document.getElementById('orbit-app')
function shareFile(project: Project) {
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
const formats = ['Image', 'Video', 'Project'] as const
export function ExportDialog({ project, close }: { project: Project; close: () => void }) {
  const [format, setFormat] = useState<(typeof formats)[number]>('Image')
  const [resolution, choose] = useState(1920)
  const [ratio, shape] = useState('16:9')
  const [transparent, alpha] = useState(false)
  const [seconds, duration] = useState(6)
  const [video, available] = useState<boolean | null>(null)
  const [progress, busy] = useState<number | null>(null)
  const [error, fail] = useState('')
  const [copied, copy] = useState(false)
  const [manual, reveal] = useState(false)
  const [complete, success] = useState(false)
  const preview = useRef<HTMLCanvasElement>(null)
  const cancel = useRef<AbortController | null>(null)
  const motion = format === 'Video',
    image = format === 'Image'
  const size = motion ? Math.min(1920, resolution) : resolution
  const [a, b] = ratio.split(':').map(Number)
  const width = Math.round((size * a) / Math.max(a, b)),
    height = Math.round((size * b) / Math.max(a, b))
  const link = location.href.split('#')[0] + '#world=' + encodeProject(project)
  useEffect(() => {
    import('./motion')
      .then((m) => m.supportsMotion())
      .then(available)
      .catch(() => available(false))
    return () => cancel.current?.abort()
  }, [])
  useEffect(() => {
    if (!preview.current) return
    const canvas = preview.current
    canvas.width = Math.round((720 * width) / size)
    canvas.height = Math.round((720 * height) / size)
    try {
      canvas
        .getContext('2d')!
        .drawImage(compose(project, canvas.width, canvas.height, image && transparent)(), 0, 0)
    } catch {
      fail('Preview unavailable. You can still download the project.')
    }
  }, [ratio, format, transparent, project])
  useEffect(() => {
    success(false)
  }, [ratio, format, size, seconds, transparent])
  async function start() {
    if (cancel.current) return
    const token = new AbortController()
    cancel.current = token
    busy(0)
    fail('')
    success(false)
    const name = project.world.name.replace(/[^\p{L}\p{N}_ -]+/gu, '').trim() || 'Planet'
    try {
      await new Promise((resolve) => setTimeout(resolve, 30))
      token.signal.throwIfAborted()
      if (motion) {
        const { exportMotion } = await import('./motion')
        const blob = await exportMotion({
          width,
          height,
          seconds,
          render: compose(project, width, height),
          signal: token.signal,
          onProgress: busy,
        })
        token.signal.throwIfAborted()
        download(blob, name + '.webm')
      } else if (image) {
        const canvas = compose(project, width, height, transparent)()
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
        token.signal.throwIfAborted()
        if (!blob) throw new Error('No image')
        download(blob, name + '.png')
      } else {
        download(
          new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }),
          name + '.orbit.json',
        )
      }
      success(true)
    } catch {
      if (!token.signal.aborted)
        fail('Couldn’t render this size. Try a lower resolution or export the project.')
    } finally {
      cancel.current = null
      busy(null)
    }
  }
  return (
    <Modal
      title="Export"
      close={() => {
        if (cancel.current) cancel.current.abort()
        else close()
      }}
    >
      <fieldset className="export-options" disabled={progress !== null}>
        <div className="segments">
          {formats.map((f, i) => {
            const Icon = [Image, Film, Orbit][i]
            return (
              <button
                key={f}
                onClick={() => {
                  setFormat(f)
                  fail('')
                }}
                aria-pressed={format === f}
              >
                <Icon />
                {f}
              </button>
            )
          })}
        </div>
        <div className={'preview ' + (transparent && image ? 'checkers' : '')}>
          <canvas ref={preview} />
        </div>
        {motion || image ? (
          <>
            <label className="row">
              Frame
              <select value={ratio} onChange={(e) => shape(e.target.value)}>
                <option value="16:9">Landscape · 16:9</option>
                <option value="1:1">Square · 1:1</option>
                <option value="9:16">Portrait · 9:16</option>
              </select>
            </label>
            <label className="row">
              Resolution
              <select value={size} onChange={(e) => choose(Number(e.target.value))}>
                {(motion ? [1280, 1920] : [1280, 1920, 3840]).map((n) => (
                  <option value={n} key={n}>
                    {Math.round((width * n) / size)} × {Math.round((height * n) / size)}
                  </option>
                ))}
              </select>
            </label>
            {motion ? (
              <label className="row">
                Full rotation
                <select value={seconds} onChange={(e) => duration(Number(e.target.value))}>
                  <option value="6">6 seconds</option>
                  <option value="12">12 seconds</option>
                </select>
              </label>
            ) : (
              <div className="row setting">
                Transparent background
                <button
                  className="toggle"
                  role="switch"
                  aria-label="Transparent background"
                  aria-checked={transparent}
                  onClick={() => alpha(!transparent)}
                />
              </div>
            )}
            {motion && (
              <p className="muted">
                {video === false
                  ? 'Video needs a browser with WebCodecs on HTTPS or localhost. Image and project downloads still work.'
                  : '24 fps · Renders on this device. Keep this tab open until the download starts.'}
              </p>
            )}
          </>
        ) : (
          <p>
            Includes the world, colors and camera. Import this file from My worlds to edit it on another
            device.
          </p>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {progress === null ? (
        <button className="primary full" disabled={motion && !video} onClick={start}>
          {complete ? <Check /> : <ArrowDownToLine />}
          {complete ? 'Download again' : 'Download ' + (motion ? 'WebM' : image ? 'PNG' : 'project')}
        </button>
      ) : (
        <div className="row progress">
          <progress value={progress} max={1} />
          {Math.round(progress * 100)}%
          <button className="secondary" onClick={() => cancel.current?.abort()}>
            Cancel
          </button>
        </div>
      )}
      {portable ? (
        <button className="copy full" disabled={progress !== null} onClick={() => shareFile(project)}>
          <Orbit />
          Save editable HTML
        </button>
      ) : (
        <button
          className="copy full"
          disabled={progress !== null}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link)
              copy(true)
              setTimeout(() => copy(false), 2400)
            } catch {
              reveal(true)
            }
          }}
        >
          {copied ? <Check /> : <Link2 />}
          {copied ? 'Link copied' : 'Copy editable link'}
        </button>
      )}
      {manual && (
        <input
          className="text"
          readOnly
          value={link}
          onFocus={(e) => e.target.select()}
          aria-label="Editable link"
        />
      )}
    </Modal>
  )
}
export function Library({
  close,
  load,
  save,
}: {
  close: () => void
  load: (p: Project) => void
  save: () => void
}) {
  const [list, refresh] = useState<Snapshot[]>([])
  const [remove, confirm] = useState<Snapshot | null>(null)
  const [issue, fail] = useState('')
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    try {
      refresh(readGallery())
    } catch {
      fail('Browser storage unavailable. Import and export still work.')
    }
  }, [])
  function erase() {
    try {
      const next = readGallery().filter((s) => s.id !== remove?.id)
      writeGallery(next)
      refresh(next)
    } catch {
      fail('Couldn’t delete this world. Check browser storage.')
    }
    confirm(null)
  }
  return (
    <Modal title="My worlds" wide close={() => (remove ? confirm(null) : close())}>
      {remove ? (
        <div className="confirm">
          <p>Delete “{remove.project.world.name}” from this browser? You can’t undo this.</p>
          <div className="row">
            <button className="secondary" onClick={() => confirm(null)}>
              Cancel
            </button>
            <button className="danger" onClick={erase}>
              Delete world
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="row library-actions">
            <span className="muted">Saved in this browser</span>
            <input
              ref={file}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={async (e) => {
                const item = e.target.files?.[0]
                if (!item) return
                e.target.value = ''
                try {
                  if (item.size > 16384) throw new Error()
                  load(parseProject(JSON.parse(await item.text())))
                } catch {
                  fail('Can’t read that file. Choose a .orbit.json project from Orbit.')
                }
              }}
            />
            <button className="secondary" onClick={() => file.current?.click()}>
              <Upload />
              Import
            </button>
          </div>
          {issue && <p role="alert">{issue}</p>}
          {list.length ? (
            <div className="library-grid">
              {list.map(({ id, project, thumbnail, saved }, i) => (
                <article key={id}>
                  <button className="tile" onClick={() => load(project)}>
                    <img src={thumbnail} alt="" />
                    <strong>{project.world.name}</strong>
                    <span>
                      {new Date(saved).toLocaleString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                  </button>
                  <button
                    className="icon"
                    aria-label={'Delete ' + project.world.name}
                    title="Delete"
                    onClick={() => confirm(list[i])}
                  >
                    <Trash2 />
                  </button>
                </article>
              ))}
            </div>
          ) : (
            !issue && (
              <div className="empty">
                <FolderOpen />
                <h3>No saved worlds yet</h3>
                <p>Save a copy here before you try a new variation.</p>
                <button
                  className="primary"
                  onClick={() => {
                    save()
                    close()
                  }}
                >
                  <Bookmark />
                  Save current world
                </button>
              </div>
            )
          )}
        </>
      )}
    </Modal>
  )
}
