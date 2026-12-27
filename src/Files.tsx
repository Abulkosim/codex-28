import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Bookmark, FolderOpen, Trash2, Upload, Search } from 'lucide-react'
import { Modal } from './Controls'
import { readGallery, writeGallery, backup, restoreBackup, type Snapshot } from './storage'
import { parseProject, type Project, labels, kinds } from './world'
import { compose } from './engine/render'
import { download } from './download'
import { collection } from './collection'

export function Collection({ close, load }: { close: () => void; load: (p: Project) => void }) {
  const [filter, setFilter] = useState('all')
  return (
    <Modal title="Presets" close={close}>
      <div className="preset-filters">
        <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
          All worlds
        </button>
        {kinds.map((k) => (
          <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {labels[k]}
          </button>
        ))}
      </div>
      <div className="preset-grid">
        {collection
          .filter(({ project }) => filter === 'all' || project.world.kind === filter)
          .map(({ project, image }) => (
            <button
              key={project.world.name}
              onClick={() => load(project)}
              aria-label={project.world.name}
            >
              <img src={image} alt="" />
              <div>
                <strong>{project.world.name}</strong>
                <span>{labels[project.world.kind]}</span>
              </div>
            </button>
          ))}
      </div>
    </Modal>
  )
}

// Only visible snapshots need a render after a backup restore.
function Thumbnail({ snapshot }: { snapshot: Snapshot }) {
  const [url, setUrl] = useState(snapshot.thumbnail)
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    if (url) return
    let id = 0
    const visible = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(id)
      if (entry.isIntersecting)
        id = requestAnimationFrame(() => {
          try {
            setUrl(compose(snapshot.project, 360, 216)().toDataURL('image/webp', 0.87))
          } catch {
            /* A graphics failure must not prevent opening a saved project. */
          }
          visible.disconnect()
        })
    })
    visible.observe(image.current!)
    return () => {
      visible.disconnect()
      cancelAnimationFrame(id)
    }
  }, [url, snapshot])
  return <img src={url || undefined} ref={image} alt="" />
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
  const [query, search] = useState('')
  const [message, note] = useState('')
  const filtered = list.filter((s) =>
    s.project.world.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  )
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
                  if (item.size > 8 * 1024 * 1024) throw new Error()
                  const data = JSON.parse(await item.text())
                  if (data?.format === 'orbit-library') {
                    const current = readGallery()
                    const next = restoreBackup(current, data.worlds)
                    const count = next.length - current.length
                    try {
                      writeGallery(next)
                    } catch {
                      fail(
                        'Couldn’t restore the library. Check browser storage. Your saved worlds are unchanged.',
                      )
                      return
                    }
                    refresh(next)
                    search('')
                    fail('')
                    note(
                      count
                        ? 'Restored ' + count + ' ' + (count === 1 ? 'world' : 'worlds')
                        : 'All worlds are already in your library.',
                    )
                  } else load(parseProject(data))
                } catch {
                  fail('Can’t read that file. Choose an Orbit project or library backup.')
                }
              }}
            />
            <div className="file-actions">
              {!!list.length && (
                <button
                  className="secondary"
                  onClick={() => download(backup(readGallery()), 'My-worlds.orbit.json')}
                >
                  <ArrowDownToLine />
                  Backup
                </button>
              )}
              <button className="secondary" onClick={() => file.current?.click()}>
                <Upload />
                Import
              </button>
            </div>
          </div>
          {message && !issue && <p role="status">{message}</p>}
          {issue && <p role="alert">{issue}</p>}
          {(list.length > 5 || query) && (
            <label className="search">
              <Search />
              <input
                type="search"
                aria-label="Find worlds"
                placeholder="Find a world"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
          )}
          {list.length > 0 && !filtered.length && <p>No worlds match that name.</p>}
          {list.length ? (
            <div className="library-grid">
              {filtered.map(({ id, project, saved }, i) => (
                <article key={id}>
                  <button className="tile" onClick={() => load(project)}>
                    <Thumbnail snapshot={filtered[i]} />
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
                    onClick={() => confirm(filtered[i])}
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
