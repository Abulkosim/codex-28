import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Grid3X3, Pause, Play, Scan, Minus, Plus } from 'lucide-react'
import { compose } from './engine/render'
import { center, dimensions, frameAt, type Crop, type Shot } from './shot'
import { clamp, type Project } from './world'

type Props = {
  project: Project
  shot: Shot
  change: (v: Partial<Shot>) => void
  motion: boolean
  locked: boolean
  editable: boolean
  onError: () => void
}
function asTime(seconds: number) {
  return Math.floor(seconds).toString().padStart(2, '0') + '.' + Math.floor((seconds * 10) % 10)
}

export function Framer({ project, shot, change, motion, locked, editable, onError }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const paint = useRef<ReturnType<typeof compose> | null>(null)
  const drag = useRef<{ origin: Crop; x: number; y: number; id: number } | null>(null)
  const [guides, grid] = useState(false)
  const [play, run] = useState(false)
  const [progress, seek] = useState(0)
  const [moving, setMoving] = useState(false)
  const twin = motion && shot.move !== 'Turntable'
  const atEnd = twin && progress >= 0.5
  const active = atEnd ? shot.end : shot.frame
  const transparent = editable && !motion && shot.transparent
  const time = motion ? progress : 0
  const { width, height } = dimensions(shot.ratio, 928)
  const proportion = width / height
  const error = useRef(onError)
  error.current = onError

  useLayoutEffect(() => {
    const el = canvas.current!
    el.width = width
    el.height = height
    try {
      paint.current = compose(project, width, height, transparent)
    } catch {
      paint.current = null
      error.current()
    }
    return () => {
      paint.current = null
    }
  }, [project, width, height, transparent])
  useLayoutEffect(() => {
    if (locked) return
    const id = requestAnimationFrame(() => {
      if (!paint.current || !canvas.current) return
      try {
        const out = paint.current(0, frameAt(project.view, shot, time, motion))
        const ctx = canvas.current.getContext('2d')!
        ctx.globalCompositeOperation = 'copy'
        ctx.drawImage(out, 0, 0)
      } catch {
        run(false)
        error.current()
      }
    })
    return () => cancelAnimationFrame(id)
  }, [project, shot, time, motion, locked])
  useEffect(() => {
    if (locked) run(false)
    if (!play || locked) return
    let raf = 0
    const start = performance.now() - progress * shot.seconds * 1000
    function tick(now: number) {
      const at = clamp((now - start) / (shot.seconds * 1000), 0, 1)
      seek(at)
      if (at < 1) raf = requestAnimationFrame(tick)
      else run(false)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [play, locked, shot.seconds])
  useEffect(() => {
    seek(0)
    run(false)
  }, [shot.move, shot.ratio])
  function jump(t: number) {
    run(false)
    seek(t)
  }
  function adjust(update: Partial<Crop>) {
    run(false)
    if (twin) seek(atEnd ? 1 : 0)
    const crop = { ...active, ...update }
    if (twin) change(atEnd ? { end: crop } : { frame: crop })
    else change({ frame: crop, ...(shot.move === 'Turntable' ? { end: crop } : {}) })
  }
  function shift(x: number, y: number) {
    const snap = (x: number) => (Math.abs(x) < 0.012 ? 0 : clamp(x, -0.5, 0.5))
    adjust({ x: snap(x), y: snap(y) })
  }
  const style = { '--proportion': proportion } as CSSProperties
  return (
    <div className="monitor" style={style}>
      <div className="row monitor-name">
        <strong>{project.world.name}</strong>
        {editable && (
          <div>
            <button
              type="button"
              className="icon"
              title="Rule of thirds"
              aria-label="Show guides"
              aria-pressed={guides}
              onClick={() => grid(!guides)}
            >
              <Grid3X3 />
            </button>
            <button
              type="button"
              className="icon"
              aria-label="Center and reset crop"
              title="Center and reset crop"
              onClick={() => adjust(center)}
            >
              <Scan />
            </button>
          </div>
        )}
      </div>
      <div className="matte">
        <div
          className={
            'matte-frame' +
            (transparent ? ' alpha' : '') +
            ((guides || moving) && editable && !play ? ' grid' : '')
          }
        >
          <canvas
            ref={canvas}
            className={editable ? 'interactive' : ''}
            aria-label="Frame preview"
            tabIndex={editable && !locked ? 0 : -1}
            onKeyDown={(e) => {
              if (!editable || locked) return
              const step = e.shiftKey ? 0.05 : 0.01
              if (e.key === 'ArrowRight') shift(active.x + step, active.y)
              else if (e.key === 'ArrowLeft') shift(active.x - step, active.y)
              else if (e.key === 'ArrowDown') shift(active.x, active.y + step)
              else if (e.key === 'ArrowUp') shift(active.x, active.y - step)
              else return
              e.preventDefault()
            }}
            onPointerDown={(e) => {
              if (e.button !== 0 || locked || !editable || drag.current) return
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { origin: active, x: e.clientX, y: e.clientY, id: e.pointerId }
              setMoving(true)
              run(false)
              if (twin) seek(atEnd ? 1 : 0)
            }}
            onPointerMove={(e) => {
              if (!drag.current || locked || e.pointerId !== drag.current.id) return
              const { origin, x, y } = drag.current
              const rect = e.currentTarget.getBoundingClientRect()
              shift(origin.x + (e.clientX - x) / rect.width, origin.y + (e.clientY - y) / rect.height)
            }}
            onLostPointerCapture={() => {
              setMoving(false)
              drag.current = null
            }}
          />
        </div>
      </div>
      {motion && (
        <div className="scrub">
          <button
            className="icon"
            aria-label={play ? 'Pause preview' : 'Play preview'}
            title={play ? 'Pause preview' : 'Play preview'}
            onClick={() => {
              if (progress >= 1) seek(0)
              run(!play)
            }}
          >
            {play ? <Pause /> : <Play />}
          </button>
          <input
            type="range"
            aria-label="Video position"
            min="0"
            max="1000"
            value={Math.round(time * 1000)}
            onChange={(e) => jump(Number(e.target.value) / 1000)}
            style={{ '--pct': time * 100 + '%' } as CSSProperties}
          />
          <span>
            {asTime(time * shot.seconds)} / {asTime(shot.seconds)}s
          </span>
        </div>
      )}
      {editable && (
        <div className="row monitor-settings">
          {twin ? (
            <div className="segments">
              <button onClick={() => jump(0)} aria-pressed={!play && time === 0}>
                Start
              </button>
              <button onClick={() => jump(1)} aria-pressed={!play && time === 1}>
                End
              </button>
            </div>
          ) : (
            <span className="muted">Drag to position</span>
          )}
          <div className="zoom-crop">
            <button
              className="icon"
              aria-label="Decrease scale"
              disabled={active.zoom <= 0.25}
              onClick={() => adjust({ zoom: Math.max(0.25, active.zoom - 0.05) })}
            >
              <Minus />
            </button>
            <input
              aria-label="Frame scale"
              type="range"
              min="25"
              max="400"
              value={Math.round(active.zoom * 100)}
              onChange={(e) => adjust({ zoom: Number(e.target.value) / 100 })}
              style={{ '--pct': ((active.zoom - 0.25) / 3.75) * 100 + '%' } as CSSProperties}
            />
            <button
              className="icon"
              aria-label="Increase scale"
              disabled={active.zoom >= 4}
              onClick={() => adjust({ zoom: Math.min(4, active.zoom + 0.05) })}
            >
              <Plus />
            </button>
            <button title="Reset scale" onClick={() => adjust({ zoom: 1 })}>
              {Math.round(active.zoom * 100)}%
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
