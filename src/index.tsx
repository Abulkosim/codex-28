import logo from './assets/orbit.svg'
import { createRoot } from 'react-dom/client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  Bookmark,
  Check,
  CircleHelp,
  Focus,
  FolderOpen,
  LayoutGrid,
  Maximize,
  Minimize,
  Minus,
  Pause,
  Pencil,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Moon,
  Undo2,
  X,
} from 'lucide-react'
import '@fontsource-variable/inter/index.css'
import './style.css'
import Stage from './Stage'
import { Inspector, Modal, ZoomField } from './Controls'
import { Library, Collection } from './Files'
import { ExportDialog } from './ExportDialog'
import './studio.css'
import { clamp, home, initial, labels, randomWorld, type World, type View, type Project } from './world'
import { readDraft, readGallery, saveDraft, writeGallery } from './storage'
import { compose } from './engine/render'

const startup = readDraft()
const shortcuts = [
  ['Rotate', 'Drag'],
  ['Zoom', 'Scroll or pinch'],
  ['Play or pause', 'Space'],
  ['Randomize', 'R'],
  ['Reset camera', '0'],
  ['Focus mode', 'F'],
  ['Undo', '⌘ / Ctrl Z'],
  ['Redo', '⌘ / Ctrl ⇧ Z'],
  ['Save world', '⌘ / Ctrl S'],
  ['Export', '⌘ / Ctrl E'],
  ['Open library', 'L'],
  ['World presets', 'P'],
  ['Rename', 'N'],
  ['Shortcuts', '?'],
]
type Dialog = 'presets' | 'help' | 'export' | 'library' | 'name' | null
function App() {
  const [project, set] = useState(startup.project)
  const { world, view } = project
  const past = useRef<Project[]>([]),
    future = useRef<Project[]>([])
  const group = useRef('')
  const [playing, play] = useState(false)
  const [focus, focusMode] = useState(false)
  const [collapsed, collapse] = useState(false)
  const [dialog, show] = useState<Dialog>(null)
  const [toast, notify] = useState(startup.issue ?? '')
  const [saved, mark] = useState<Project | null>(null)
  const [light, theme] = useState(() => {
    try {
      return localStorage.getItem('orbit.theme') === 'light'
    } catch {
      return false
    }
  })
  const [name, setName] = useState('')
  const nameBox = useRef<HTMLInputElement>(null)
  const [fault, report] = useState(false)
  const live = useRef(project)
  live.current = project

  function edit(next: Project, key = '') {
    const prev = live.current
    if (JSON.stringify(next) === JSON.stringify(prev)) return
    if (!key || key !== group.current) past.current = [...past.current.slice(-79), prev]
    group.current = key
    future.current = []
    live.current = next
    set(next)
  }
  function change(update: Partial<World>, key?: string) {
    edit({ ...live.current, world: { ...live.current.world, ...update } }, key)
  }
  function move(to: View) {
    live.current = { ...live.current, view: to }
    set(live.current)
  }
  function zoom(to: number) {
    move({ ...view, zoom: clamp(to, 0.4, 3) })
  }
  function restore(direction: 'undo' | 'redo') {
    const undo = direction === 'undo'
    const next = (undo ? past : future).current.pop()
    if (!next) return
    group.current = ''
    ;(undo ? future : past).current.push(project)
    play(false)
    set(next)
  }
  function randomize() {
    edit({ world: randomWorld(world), view: home })
  }
  function open(which: Dialog) {
    if (which === 'name') setName(world.name)
    if (which) play(false)
    show(which)
  }
  function save() {
    play(false)
    try {
      const current = readGallery()
      const thumbnail = compose(project, 360, 216)().toDataURL('image/webp', 0.87)
      if (current.some((s) => JSON.stringify(s.project) === JSON.stringify(project))) {
        mark(project)
        notify('Already in My worlds')
        return
      }
      const saved = Date.now()
      writeGallery([{ id: String(saved), saved, project, thumbnail }, ...current])
      mark(project)
      notify('Saved to My worlds')
    } catch {
      notify('Couldn’t save in this browser. Export a project file to keep your world.')
    }
  }
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => notify(''), 3800)
    return () => clearTimeout(id)
  }, [toast])
  useEffect(() => {
    if (dialog === 'name') nameBox.current?.select()
  }, [dialog])
  useEffect(() => {
    function ungroup() {
      group.current = ''
    }
    function flush() {
      if (live.current === startup.project && (location.hash || !future.current.length)) return
      if (location.hash.startsWith('#world='))
        history.replaceState(null, '', location.pathname + location.search)
      try {
        saveDraft(live.current)
      } catch {
        report(true)
      }
    }
    function link() {
      if (!location.hash.startsWith('#world=')) return
      const { project, issue } = readDraft()
      if (issue) {
        notify(issue)
        return
      }
      edit(project)
      play(false)
      show(null)
    }
    window.addEventListener('hashchange', link)
    window.addEventListener('pagehide', flush)
    window.addEventListener('pointerup', ungroup)
    window.addEventListener('keyup', ungroup)
    return () => {
      window.removeEventListener('hashchange', link)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('pointerup', ungroup)
      window.removeEventListener('keyup', ungroup)
    }
  }, [])
  useEffect(() => {
    if (playing || (project === startup.project && !future.current.length)) return
    const id = setTimeout(() => {
      if (location.hash.startsWith('#world='))
        history.replaceState(null, '', location.pathname + location.search)
      try {
        saveDraft(project)
      } catch {
        report(true)
      }
    }, 300)
    return () => clearTimeout(id)
  }, [project, playing])
  useLayoutEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        dialog ||
        document.querySelector('dialog[open]') ||
        e.altKey ||
        e.target instanceof HTMLInputElement
      )
        return
      const k = e.key.toLowerCase(),
        ctrl = e.metaKey || e.ctrlKey
      if (ctrl) {
        if (k === 'z') restore(e.shiftKey ? 'redo' : 'undo')
        else if (k === 'y') restore('redo')
        else if (k === 's') save()
        else if (k === 'e') open('export')
        else return
      } else if (k === 'f') focusMode(!focus)
      else if (k === 'escape') {
        focusMode(false)
        collapse(false)
      } else if (k === ' ' && !(e.target instanceof HTMLButtonElement)) play(!playing)
      else if (k === 'r') randomize()
      else if (k === 'l') open('library')
      else if (k === 'p') open('presets')
      else if (k === '?') open('help')
      else if (k === 'n') open('name')
      else if (k === '0') move(home)
      else if (k === '+' || k === '=') zoom(view.zoom + 0.1)
      else if (k === '-') zoom(view.zoom - 0.1)
      else if (k === 'arrowleft' || k === 'arrowright')
        move({ ...view, yaw: (view.yaw + (k === 'arrowleft' ? 0.1 : -0.1)) % (Math.PI * 2) })
      else if (k === 'arrowup' || k === 'arrowdown')
        move({ ...view, pitch: clamp(view.pitch + (k === 'arrowup' ? -0.1 : 0.1), -1.5, 1.3) })
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  return (
    <main
      data-theme={light ? 'light' : 'dark'}
      className={[focus ? 'focus' : '', collapsed ? 'collapsed' : ''].join(' ')}
    >
      <Stage project={project} setView={move} playing={playing} pause={() => play(false)} />
      {!focus && (
        <>
          <nav className="topbar" aria-label="Project">
            <div className="brand">
              <img src={logo} width="36" height="36" alt="" />
              Orbit
            </div>
            <i className="divider" />
            <button
              className="library-link"
              aria-label="My worlds"
              title="My worlds (L)"
              onClick={() => open('library')}
            >
              <FolderOpen />
              <span>My worlds</span>
            </button>
            <button
              className="library-link presets-button"
              aria-label="Presets"
              title="Presets (P)"
              onClick={() => open('presets')}
            >
              <LayoutGrid />
              <span>Presets</span>
            </button>
            <div className="spacer" />
            <button
              className="icon"
              onClick={() => restore('undo')}
              title="Undo"
              aria-label="Undo"
              disabled={!past.current.length}
            >
              <Undo2 />
            </button>
            <button
              className="icon"
              onClick={() => restore('redo')}
              title="Redo"
              aria-label="Redo"
              disabled={!future.current.length}
            >
              <Redo2 />
            </button>
            <i className="divider history" />
            <button
              className="secondary save"
              title="Save a new copy to My worlds"
              aria-label="Save"
              onClick={save}
            >
              {saved === project ? <Check /> : <Bookmark />}
              <span>{saved === project ? 'Saved' : 'Save'}</span>
            </button>
            <button className="primary export" onClick={() => open('export')} aria-label="Export">
              <ArrowDownToLine />
              <span>Export</span>
            </button>
          </nav>
          <div className="identity">
            <button onClick={() => open('name')} title="Rename (N)" aria-label="Rename planet">
              <h1>{world.name}</h1>
              <Pencil />
            </button>
            <div>
              {labels[world.kind]}
              <b />
              Seed {world.seed}
            </div>
          </div>
          <button
            className="drawer-handle"
            aria-label={collapsed ? 'Open controls' : 'Hide controls'}
            onClick={() => collapse(!collapsed)}
          >
            {collapsed ? <SlidersHorizontal /> : <span />}
          </button>
          <Inspector world={world} change={change} randomize={randomize} />
          <button
            className="help-link icon"
            title="Shortcuts and settings (?)"
            aria-label="Shortcuts and settings"
            onClick={() => open('help')}
          >
            <CircleHelp />
          </button>
        </>
      )}
      <div className="transport glass" role="group" aria-label="View">
        <button
          className="icon play"
          title={playing ? 'Pause (Space)' : 'Rotate (Space)'}
          aria-label={playing ? 'Pause' : 'Play'}
          onClick={() => play(!playing)}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        {!focus && (
          <>
            <i className="divider" />
            <button
              className="icon"
              onClick={() => zoom(view.zoom - 0.1)}
              disabled={view.zoom <= 0.4}
              title="Zoom out"
              aria-label="Zoom out"
            >
              <Minus />
            </button>
            <ZoomField zoom={view.zoom} update={zoom} />
            <button
              className="icon"
              onClick={() => zoom(view.zoom + 0.1)}
              disabled={view.zoom >= 3}
              title="Zoom in"
              aria-label="Zoom in"
            >
              <Plus />
            </button>
            <i className="divider" />
            <button
              className="icon"
              onClick={() => move(home)}
              title="Reset view (0)"
              aria-label="Reset view"
            >
              <Focus />
            </button>
          </>
        )}
        <button
          className="icon"
          onClick={() => focusMode(!focus)}
          title={focus ? 'Exit focus (Esc)' : 'Focus mode (F)'}
          aria-label={focus ? 'Exit focus' : 'Focus mode'}
        >
          {focus ? <Minimize /> : <Maximize />}
        </button>
      </div>
      {dialog === 'name' && (
        <Modal title="Name your planet" close={() => show(null)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (name.trim()) {
                change({ name: name.trim() })
                show(null)
              }
            }}
          >
            <input
              className="text"
              aria-label="Planet name"
              maxLength={42}
              ref={nameBox}
              value={name}
              autoComplete="off"
              onChange={(e) => setName(e.target.value)}
            />
            <button className="primary full" disabled={!name.trim()}>
              Rename
            </button>
          </form>
        </Modal>
      )}
      {dialog === 'help' && (
        <Modal title="Shortcuts & settings" close={() => show(null)}>
          <div className="row appearance">
            Control theme
            <button
              className="secondary"
              onClick={() => {
                theme(!light)
                try {
                  localStorage.setItem('orbit.theme', light ? 'dark' : 'light')
                } catch {
                  report(true)
                }
              }}
            >
              {light ? <Sun /> : <Moon />}
              {light ? 'Light' : 'Dark'}
            </button>
          </div>
          <div className="shortcuts">
            {shortcuts.map(([label, key]) => (
              <div className="row" key={label}>
                {label}
                <kbd>{key}</kbd>
              </div>
            ))}
          </div>
          <button
            className="secondary full"
            onClick={() => {
              edit(initial)
              show(null)
            }}
          >
            <RotateCcw />
            Restore original world
          </button>
        </Modal>
      )}
      {dialog === 'library' && (
        <Library
          close={() => show(null)}
          load={(p) => {
            edit(p)
            show(null)
          }}
          save={save}
        />
      )}
      {dialog === 'presets' && (
        <Collection
          close={() => show(null)}
          load={(p) => {
            edit(p)
            show(null)
          }}
        />
      )}
      {dialog === 'export' && (
        <ExportDialog
          project={project}
          close={(p) => {
            edit(p)
            show(null)
          }}
        />
      )}
      {(toast || fault) && (
        <div className="toast glass" role="status">
          {toast || 'Autosave unavailable. Export a project file to keep your edits.'}
          <button
            aria-label="Dismiss"
            className="icon"
            onClick={() => {
              notify('')
              report(false)
            }}
          >
            <X />
          </button>
        </div>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
