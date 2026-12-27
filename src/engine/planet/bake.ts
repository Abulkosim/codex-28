import { kinds, type World } from '../../world'
import { surfaceShader } from './shader'
import { craterMap, weatherMap } from './textures'

// Bake in short strips so the export can be cancelled and even the 4K option
// works with WebGL 2's minimum supported renderbuffer size.
const tileWidth = 2048
const tileHeight = 32

const vertex = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.);
}`

const fragment = `#version 300 es
#define BAKING
${surfaceShader}
uniform vec2 origin;
uniform int samples;
layout(location=0) out vec4 albedo;
layout(location=1) out vec4 displacement;
layout(location=2) out vec4 glow;

void main() {
  vec3 rgb = vec3(0.), light = vec3(0.);
  float height = 0., rough = 0.;
  // The 2K bake averages the same four sub-texels sampled by the 4K bake.
  for (int i=0; i<samples; ++i) {
    vec2 offset = samples==1 ? vec2(0.) : vec2(i%2,i/2) * .5 - .25;
    vec2 uv = ((origin + gl_FragCoord.xy + offset) / resolution - .5) * vec2(1.,-.5);
    if (kind==0) {
      rgb += gas(uv);
    } else {
      vec2 angle = uv * tau;
      vec3 q = vec3(sin(angle.x)*cos(angle.y),sin(angle.y),cos(angle.x)*cos(angle.y));
      vec3 emit, bump;
      rgb += terrain(q,vec3(0.,0.,1.),emit,bump);
      light += emit;
    }
    height += elevation;
    rough += roughness;
  }
  float n = float(samples);
  albedo = vec4(rgb,rough) / n;
  // Store both bytes explicitly. No float render targets or extensions needed.
  float code = floor(saturate(height / n) * 65535. + .5);
  displacement = vec4(floor(code/256.),mod(code,256.),0.,255.) / 255.;
  glow = vec4(light / n,1.);
}`

function context() {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    return canvas.getContext('webgl2', { antialias: false, depth: false })
  } catch {
    return null
  }
}

function release(gl: WebGL2RenderingContext) {
  gl.getExtension('WEBGL_lose_context')?.loseContext()
}

let supported: boolean | undefined
export function supportsMaps() {
  if (typeof document === 'undefined') return false
  if (supported === undefined) {
    const gl = context()
    supported = !!gl
    if (gl) release(gl)
  }
  return supported
}

function prepare(gl: WebGL2RenderingContext, world: World, width: number, cleanup: Array<() => void>) {
  const program = gl.createProgram()!
  cleanup.push(() => {
    gl.useProgram(null)
    gl.deleteProgram(program)
  })
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error('Could not prepare texture export on this graphics device.')
  gl.useProgram(program)
  const u = (name: string) => gl.getUniformLocation(program, name)
  gl.uniform1i(u('samples'), width === 2048 ? 4 : 1)
  gl.uniform2f(u('resolution'), width, width / 2)
  gl.uniform2f(u('seed'), (world.seed * 0.61803399) % 1, (world.seed * 0.75487767) % 1)
  gl.uniform1i(u('kind'), kinds.indexOf(world.kind))
  gl.uniform1f(u('detail'), world.detail / 100)
  gl.uniform1f(u('turbulence'), world.turbulence / 100)
  for (const [i, name] of ['dark', 'middle', 'pale'].entries()) {
    const color = parseInt(world.colors[i].slice(1), 16)
    gl.uniform3f(u(name), (color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255)
  }

  const bind = (unit: number, size: number, bytes: Uint8Array) => {
    gl.activeTexture(gl.TEXTURE0 + unit)
    const texture = gl.createTexture()
    cleanup.push(() => gl.deleteTexture(texture))
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      unit === 0 ? gl.RGBA8 : gl.R8,
      size,
      size,
      0,
      unit === 0 ? gl.RGBA : gl.RED,
      gl.UNSIGNED_BYTE,
      bytes,
    )
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.uniform1i(u(unit === 0 ? 'weather' : 'craters'), unit)
  }
  bind(0, 512, weatherMap(512))
  if (world.kind === 'rocky') bind(1, 768, craterMap(768))

  const frame = gl.createFramebuffer()
  cleanup.push(() => gl.deleteFramebuffer(frame))
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
  const targets = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]
  for (const target of targets) {
    const buffer = gl.createRenderbuffer()
    cleanup.push(() => gl.deleteRenderbuffer(buffer))
    gl.bindRenderbuffer(gl.RENDERBUFFER, buffer)
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, tileWidth, tileHeight)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, target, gl.RENDERBUFFER, buffer)
  }
  gl.drawBuffers(targets)
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw Error('The graphics device could not allocate the texture buffers.')
  gl.disable(gl.DITHER)
  gl.viewport(0, 0, tileWidth, tileHeight)
  return u('origin')
}

export async function bake(world: World, width: number, progress: (fraction: number) => Promise<void>) {
  const gl = context()
  if (!gl)
    throw Error('Texture export requires WebGL 2. Enable hardware acceleration or try another browser.')
  const cleanup: Array<() => void> = []
  try {
    const height = width / 2
    const count = width * height
    const color = new Uint8Array(count * 3)
    const rough = new Uint8Array(count)
    const relief = new Uint16Array(count)
    const emission = world.kind === 'lava' ? new Uint8Array(count * 3) : null
    const origin = prepare(gl, world, width, cleanup)
    const tile = new Uint8Array(tileWidth * tileHeight * 4)
    const read = (target: number) => {
      gl.readBuffer(target)
      gl.readPixels(0, 0, tileWidth, tileHeight, gl.RGBA, gl.UNSIGNED_BYTE, tile)
      if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR)
        throw Error('A graphics error interrupted the texture export. Try exporting again at 2K.')
    }
    const rgb = (data: Uint8Array, x: number, y: number, withRoughness: boolean) => {
      for (let row = 0, j = 0; row < tileHeight; row++) {
        let i = (y + row) * width + x
        for (let col = 0; col < tileWidth; col++, i++, j += 4) {
          data[i * 3] = tile[j]
          data[i * 3 + 1] = tile[j + 1]
          data[i * 3 + 2] = tile[j + 2]
          if (withRoughness) rough[i] = tile[j + 3]
        }
      }
    }
    for (let y = 0; y < height; y += tileHeight) {
      for (let x = 0; x < width; x += tileWidth) {
        gl.uniform2f(origin, x, y)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        read(gl.COLOR_ATTACHMENT0)
        rgb(color, x, y, true)
        read(gl.COLOR_ATTACHMENT1)
        for (let row = 0, j = 0; row < tileHeight; row++) {
          let i = (y + row) * width + x
          for (let col = 0; col < tileWidth; col++, j += 4) relief[i++] = (tile[j] << 8) | tile[j + 1]
        }
        if (emission) {
          read(gl.COLOR_ATTACHMENT2)
          rgb(emission, x, y, false)
        }
        await progress((y * width + (x + tileWidth) * tileHeight) / count)
      }
    }
    return { color, rough, relief, emission }
  } finally {
    for (const dispose of cleanup) dispose()
    release(gl)
  }
}
