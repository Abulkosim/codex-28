import { createPlanet } from './planet'
import { createFallback } from './fallback'
import { drawSky } from './sky'
import type { Project, World } from '../world'

export function renderer(canvas: HTMLCanvasElement) {
  try {
    const engine = createPlanet(canvas)
    const gl = canvas.getContext('webgl2')!
    const extension = gl.getExtension('WEBGL_debug_renderer_info')
    const software =
      extension && /swiftshader|llvmpipe/i.test(gl.getParameter(extension.UNMASKED_RENDERER_WEBGL))
    return { ...engine, fast: !software }
  } catch (error) {
    if (canvas.getContext('webgl2')) throw error
    return { ...createFallback(canvas), fast: false }
  }
}

// Base framing leaves room for a tilted ring system even on portrait canvases.
export function framing(width: number, height: number) {
  return Math.min(width * 0.535, height * 0.68) / Math.min(width, height)
}

export function sky(ctx: CanvasRenderingContext2D, world: World) {
  drawSky(ctx, { seed: world.seed, stars: world.stars, dust: world.dust, tint: world.tint })
}

// A single offscreen GL context serves the gallery, export preview and final output.
let painter: ReturnType<typeof renderer> | undefined
let layer: HTMLCanvasElement
export function compose({ world, view }: Project, width: number, height: number, transparent = false) {
  if (!painter) {
    layer = document.createElement('canvas')
    painter = renderer(layer)
    layer.addEventListener('webglcontextlost', () => {
      painter = undefined
    })
  }
  const output = document.createElement('canvas')
  const backdrop = document.createElement('canvas')
  output.width = backdrop.width = width
  output.height = backdrop.height = height
  const ctx = output.getContext('2d')!
  if (!transparent) sky(backdrop.getContext('2d')!, world)
  return (turn = 0, camera = view) => {
    if (!painter) throw new Error('Graphics context lost. Please retry.')
    if (layer.width !== width) layer.width = width
    if (layer.height !== height) layer.height = height
    painter.render(world, {
      ...camera,
      yaw: camera.yaw + turn * Math.PI * 2,
      zoom: camera.zoom * framing(width, height),
    })
    if (transparent) ctx.clearRect(0, 0, width, height)
    else ctx.drawImage(backdrop, 0, 0)
    ctx.drawImage(layer, 0, 0)
    return output
  }
}
