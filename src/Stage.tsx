import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { clamp, type Project, type View } from './world'
import { framing, renderer, sky } from './engine/render'

type Props = {
  project: Project
  playing: boolean
  setView: (view: View) => void
  pause: () => void
}
const tau = Math.PI * 2
export default function Stage({ project, playing, setView, pause }: Props) {
  const { view, world } = project
  const stage = useRef<HTMLDivElement>(null)
  const backdrop = useRef<HTMLCanvasElement>(null)
  const planet = useRef<HTMLCanvasElement>(null)
  const engine = useRef<ReturnType<typeof renderer> | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0, dpr: 1 })
  const [lost, setLost] = useState(false)
  const [failed, setFailed] = useState(false)
  const live = useRef({ setView, view })
  live.current = { setView, view }
  useLayoutEffect(() => {
    const box = stage.current!,
      canvas = planet.current!
    function loss(e: Event) {
      e.preventDefault()
      setLost(true)
    }
    function restored() {
      setLost(false)
    }
    canvas.addEventListener('webglcontextlost', loss)
    canvas.addEventListener('webglcontextrestored', restored)
    const resize = () => {
      setSize({ width: box.clientWidth, height: box.clientHeight, dpr: Math.min(devicePixelRatio, 2) })
    }
    const observer = new ResizeObserver(resize)
    observer.observe(box)
    resize()
    function wheel(e: WheelEvent) {
      e.preventDefault()
      const { view, setView } = live.current
      setView({
        ...view,
        zoom: clamp(view.zoom * Math.exp(-e.deltaY * (e.deltaMode ? 0.04 : 0.0014)), 0.4, 3),
      })
    }
    box.addEventListener('wheel', wheel, { passive: false })
    return () => {
      observer.disconnect()
      box.removeEventListener('wheel', wheel)
      canvas.removeEventListener('webglcontextlost', loss)
      canvas.removeEventListener('webglcontextrestored', restored)
    }
  }, [])
  useLayoutEffect(() => {
    if (lost) return
    try {
      const r = renderer(planet.current!)
      engine.current = r
      return () => {
        r.dispose()
        engine.current = null
      }
    } catch (error) {
      console.error(error)
      setFailed(true)
    }
  }, [lost])
  const { width, height, dpr } = size
  const { seed, stars, dust, tint } = world
  useLayoutEffect(() => {
    if (!width || !height) return
    const canvas = backdrop.current!
    canvas.width = Math.round(canvas.clientWidth * dpr)
    canvas.height = Math.round(canvas.clientHeight * dpr)
    sky(canvas.getContext('2d')!, world)
  }, [width, height, dpr, seed, stars, dust, tint])
  const last = useRef(-Infinity)
  useLayoutEffect(() => {
    if (!engine.current || !width || !height) return
    const canvas = planet.current!
    const r = engine.current
    const draw = (scale: number) => {
      const w = Math.round(width * scale),
        h = Math.round(height * scale)
      if (w !== canvas.width) canvas.width = w
      if (h !== canvas.height) canvas.height = h
      r.render(world, { ...view, zoom: view.zoom * framing(width, height) })
    }
    const now = performance.now()
    const active = playing || now - last.current < 140
    last.current = now
    const pixelScale = Math.min(dpr, Math.sqrt(5200000 / (width * height)))
    const quickScale = Math.min(pixelScale, Math.sqrt((r.fast ? 2300000 : 300000) / (width * height)))
    if (active && quickScale < pixelScale) {
      draw(quickScale)
      if (!playing) {
        const id = setTimeout(() => draw(pixelScale), 150)
        return () => clearTimeout(id)
      }
    } else draw(pixelScale)
  }, [world, view, width, height, dpr, playing, lost])
  useEffect(() => {
    if (!playing || lost) return
    let prev = performance.now(),
      frame = 0
    function animate(time: number) {
      if (time - prev > 1000 / (engine.current?.fast ? 60 : 20) - 1) {
        const { view, setView } = live.current
        const step = Math.min(time - prev, 160) * (0.000018 + world.speed * 0.000009)
        setView({ ...view, yaw: (view.yaw + step) % tau })
        prev = time
      }
      frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [playing, world.speed, lost])

  const touches = useRef(new Map<number, { x: number; y: number }>())
  function distance() {
    const [a, b] = touches.current.values()
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    pause()
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const before = touches.current.get(e.pointerId)
    if (!before) return
    const d = distance()
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (d > 0) {
      setView({ ...view, zoom: clamp((view.zoom * distance()) / d, 0.4, 3) })
    } else {
      const unit = 3.25 / (Math.min(width, height) * framing(width, height) * view.zoom)
      setView({
        ...view,
        yaw: (view.yaw - (e.clientX - before.x) * unit) % tau,
        pitch: clamp(view.pitch + (e.clientY - before.y) * unit, -1.5, 1.3),
      })
    }
  }
  return (
    <>
      <canvas id="sky" ref={backdrop} aria-hidden="true" />
      <div
        ref={stage}
        className="viewport"
        onPointerDown={down}
        onPointerMove={move}
        onLostPointerCapture={(e) => touches.current.delete(e.pointerId)}
        onDoubleClick={() => setView({ yaw: 0, pitch: 0, zoom: 1 })}
      >
        <canvas ref={planet} aria-label={world.name + ' · Drag to rotate, scroll to zoom'} />
        {(lost || failed) && (
          <div className="graphics-error" role="alert">
            {lost
              ? 'Waiting for graphics to restart…'
              : 'Couldn’t draw the planet. Try reloading in a browser with WebGL 2.'}
          </div>
        )}
      </div>
    </>
  )
}
