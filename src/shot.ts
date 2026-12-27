import type { View } from './world'

export type Crop = { x: number; y: number; zoom: number }
export const frames = ['16:9', '9:16', '1:1', '4:5', '3:2', '21:9'] as const
export const movements = ['Turntable', 'Drift', 'Reveal', 'Flyby', 'Custom'] as const
export type Shot = {
  ratio: (typeof frames)[number]
  frame: Crop
  end: Crop
  move: (typeof movements)[number]
  reverse: boolean
  transparent: boolean
  seconds: 4 | 6 | 12 | 20
  fps: 24 | 30 | 60
  size: 1280 | 1920 | 3840
}
export const center: Crop = { x: 0, y: 0, zoom: 1 }
export const defaultShot: Shot = {
  ratio: '16:9',
  frame: center,
  end: center,
  move: 'Turntable',
  reverse: false,
  transparent: false,
  seconds: 6,
  fps: 24,
  size: 1920,
}
export function validShot(raw: Shot): Shot {
  function crop(c: Crop) {
    if (
      !c ||
      ![c.x, c.y, c.zoom].every(Number.isFinite) ||
      Math.abs(c.x) > 0.5 ||
      Math.abs(c.y) > 0.5 ||
      c.zoom < 0.25 ||
      c.zoom > 4
    )
      throw Error('Invalid frame')
    return { x: c.x, y: c.y, zoom: c.zoom }
  }
  if (
    !raw ||
    !frames.includes(raw.ratio) ||
    !movements.includes(raw.move) ||
    typeof raw.reverse !== 'boolean' ||
    typeof raw.transparent !== 'boolean' ||
    ![4, 6, 12, 20].includes(raw.seconds) ||
    ![24, 30, 60].includes(raw.fps) ||
    ![1280, 1920, 3840].includes(raw.size)
  )
    throw Error('Invalid shot')
  const { frame, end, ratio, move, reverse, transparent, seconds, fps, size } = raw
  return { ratio, frame: crop(frame), end: crop(end), move, reverse, transparent, seconds, fps, size }
}
export function dimensions(ratio: Shot['ratio'], size: number) {
  const [x, y] = ratio.split(':').map(Number)
  const unit = size / Math.max(x, y)
  return { width: Math.round((unit * x) / 2) * 2, height: Math.round((unit * y) / 2) * 2 }
}
export function movement(move: Shot['move'], frame: Crop): Partial<Shot> {
  switch (move) {
    case 'Drift':
      return { move, frame: { x: -0.2, y: 0.08, zoom: 0.84 }, end: { x: 0.2, y: -0.08, zoom: 1.16 } }
    case 'Reveal':
      return { move, frame: { x: 0.12, y: 0.48, zoom: 3.6 }, end: center }
    case 'Flyby':
      return { move, frame: { x: 0.48, y: 0.36, zoom: 2.1 }, end: { x: -0.48, y: 0.2, zoom: 2.8 } }
    case 'Turntable':
      return { move, frame, end: frame }
    default:
      return { move }
  }
}

// Camera position is expressed in fractions of the output frame. Moving the
// camera and changing the aspect ratio are independent operations.
export function frameAt(view: View, shot: Shot, time: number, motion = true): View {
  const t = motion ? time : 0
  const { frame: a, end: b, move } = shot
  const ease = move === 'Flyby' ? t : t * t * (3 - 2 * t)
  const mix = (start: number, finish: number) => start + (finish - start) * ease
  const turn = move === 'Turntable'
  const ramp = move === 'Reveal' ? 1 - (1 - t) ** 3 : ease
  const zoom = turn ? a.zoom : a.zoom * (b.zoom / a.zoom) ** ramp
  const arc = move === 'Flyby' ? 0.48 : move === 'Reveal' ? 0.22 : 0
  const yaw = turn ? t * Math.PI * 2 : t * (move === 'Flyby' ? 1.85 : move === 'Reveal' ? 0.65 : 1.12)
  return {
    x: turn ? a.x : mix(a.x, b.x),
    y: turn ? a.y : mix(a.y, b.y),
    zoom: view.zoom * zoom,
    pitch: view.pitch + (motion ? arc * Math.sin(Math.PI * t) : 0),
    yaw: view.yaw + (shot.reverse ? -yaw : yaw),
  }
}
