import { kinds, type World, type View } from '../world'
import { fragmentShader } from './planet/shader'
import { craterMap, ringMap, weatherMap } from './planet/textures'

// Reuse the CPU maps between the interactive view and the export context.
let weatherData: Uint8Array, ringData: Uint8Array, craterData: Uint8Array
const vertexShader = `#version 300 es
void main() {
  vec2 xy = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  gl_Position = vec4(xy, 0., 1.);
}`
const rad = Math.PI / 180

export function createPlanet(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
    depth: false,
    stencil: false,
    antialias: false,
  })
  if (!context) throw new Error('WebGL 2 is unavailable.')
  const gl = context
  const program = gl.createProgram()!
  function attach(type: number, source: string) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) || 'Shader compilation failed')
    }
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  attach(gl.VERTEX_SHADER, vertexShader)
  attach(gl.FRAGMENT_SHADER, fragmentShader)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) || 'Program linking failed')
  }
  gl.useProgram(program)
  const locations = new Map<string, WebGLUniformLocation>()
  function u(name: string) {
    let location = locations.get(name)
    if (!location) {
      location = gl.getUniformLocation(program, name)!
      locations.set(name, location)
    }
    return location
  }
  function texture(
    name: string,
    unit: number,
    data: Uint8Array,
    w: number,
    h: number,
    grayscale = false,
  ) {
    const tex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      grayscale ? gl.R8 : gl.RGBA,
      w,
      h,
      0,
      grayscale ? gl.RED : gl.RGBA,
      gl.UNSIGNED_BYTE,
      data,
    )
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      h === 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    )
    if (h === 1) gl.generateMipmap(gl.TEXTURE_2D)
    gl.uniform1i(u(name), unit)
    return tex
  }
  const weather = texture('weather', 0, (weatherData ??= weatherMap(512)), 512, 512)
  const ring = texture('bands', 1, (ringData ??= ringMap(2048)), 2048, 1)
  const craters = texture('craters', 2, (craterData ??= craterMap(768)), 768, 768, true)
  function color(name: string, hex: string) {
    const value = parseInt(hex.slice(1), 16)
    gl.uniform3f(u(name), (value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255)
  }
  function rotation(name: string, angle: number) {
    gl.uniform2f(u(name), Math.cos(angle), Math.sin(angle))
  }
  function render(w: World, view: View) {
    const { width, height } = canvas
    gl.viewport(0, 0, width, height)
    gl.uniform2f(u('resolution'), width, height)
    gl.uniform2f(u('shift'), (view.x ?? 0) * width, -(view.y ?? 0) * height)
    gl.uniform1f(u('scale'), Math.min(width, height) * view.zoom * 0.5)
    gl.uniform2f(u('seed'), (w.seed * 0.61803399) % 1, (w.seed * 0.75487767) % 1)
    gl.uniform1i(u('kind'), kinds.indexOf(w.kind))
    gl.uniform1i(u('moons'), w.moons)
    gl.uniform1f(u('density'), w.rings ? w.ringDensity / 65 : 0)
    gl.uniform1f(u('radius'), 1.3 + w.ringSize * 0.008)
    gl.uniform1f(u('detail'), w.detail / 100)
    gl.uniform1f(u('turbulence'), w.turbulence / 100)
    gl.uniform1f(u('air'), w.atmosphere / 100)
    gl.uniform1f(u('intensity'), w.light / 75)
    // The fragment shader works in the tilted plane of the equator.
    const angle = (w.lightAngle - w.tilt) * rad
    gl.uniform3f(u('sun'), -Math.cos(angle) * 0.908, -Math.sin(angle) * 0.908, 0.419)
    rotation('tilt', w.tilt * rad)
    rotation('eye', view.pitch + 0.266)
    rotation('turn', view.yaw % (2 * Math.PI))
    color('dark', w.colors[0])
    color('middle', w.colors[1])
    color('pale', w.colors[2])
    color('ringColor', w.ringColor)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  function dispose() {
    gl.deleteTexture(weather)
    gl.deleteTexture(ring)
    gl.deleteTexture(craters)
    gl.useProgram(null)
    gl.deleteProgram(program)
  }
  return { render, dispose }
}
