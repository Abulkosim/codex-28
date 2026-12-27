import type { View, World } from '../world'
import { craterMap, ringMap, weatherMap } from './planet/textures'

const tau = Math.PI * 2
const rad = tau / 360
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
function smooth(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
function color(hex: string) {
  const v = parseInt(hex.slice(1), 16)
  return [v >> 16, (v >> 8) & 255, v & 255]
}

let craters: Uint8Array
function impact(x: number, y: number) {
  return craters[(Math.floor(x * 1024) & 1023) + ((Math.floor(y * 1024) & 1023) << 10)] / 255 - 0.55
}

let weather: Uint8Array
function noise(u: number, v: number, channel = 0) {
  const x = u * 512 - 0.5
  const y = v * 512 - 0.5
  const i = Math.floor(x),
    j = Math.floor(y)
  const a = ((i & 511) << 2) + channel,
    b = (((i + 1) & 511) << 2) + channel
  const top = (j & 511) << 11,
    bottom = ((j + 1) & 511) << 11
  return (
    mix(
      mix(weather[top + a], weather[top + b], x - i),
      mix(weather[bottom + a], weather[bottom + b], x - i),
      y - j,
    ) /
      255 -
    0.5
  )
}

// Cache only the visible texels. Rotating exposes new longitude strips while
// the material at previously sampled points remains valid.
const span = 2048
function material(world: World) {
  const map = new Uint8ClampedArray(span * (span / 2) * 4)
  const [dark, middle, pale] = world.colors.map(color)
  const sx = (world.seed * 0.61803399) % 1,
    sy = (world.seed * 0.75487767) % 1
  const turbulence = world.turbulence / 100,
    detail = world.detail / 100
  const kind = world.kind
  const soilTint = [0.89, 0.93, 0.76]
  function sample(index: number) {
    const u = ((index % span) + 0.5) / span - 0.5
    const v = (Math.floor(index / span) + 0.5) / span - 0.25
    let x = u + sx,
      y = v + sy
    let value,
      gain = 1,
      cloud = 0,
      sea = 0,
      opacity = 1,
      emission = 0
    if (kind === 'gas') {
      y = v + sy * 0.12
      const flow = turbulence * 0.067 * (0.16 + 0.97 * smooth(-0.2, 0.25, noise(x, y * 4)))
      const dx = u + 0.065,
        dy = (v - 0.019) * 2.1
      const spin = turbulence * 10.7 * Math.exp(-970 * (dx * dx + dy * dy))
      x += (Math.cos(spin) - 1) * dx - Math.sin(spin) * dy
      y += (Math.sin(spin) * dx + (Math.cos(spin) - 1) * dy) * 0.476
      let a = x + sx + noise(x * 4, y * 8, 2) * 0.009
      let b = y * 4 + sy + noise(x * 4, y * 8, 3) * 0.009
      for (let i = 0; i < 4; i++) {
        const vx = noise(a, b, 2) * flow,
          vy = noise(a, b, 3) * flow
        a -= vx
        b -= vy
        x -= vx
        y -= vy * 0.2
      }
      const lat = y + noise(x * 5, y * 12, 3) * flow * 0.072
      x += noise(x * 5, y * 12, 2) * flow * 0.19
      y = lat + noise(x * 13, lat * 32, 3) * flow * 0.031
      x += noise(x * 13, lat * 32, 2) * flow * 0.072
      x += noise(x, y * 10, 1) * 0.009
      const wide = noise(0.37, y * 2.8, 1),
        medium = noise(x, y * 7)
      const streak = noise(x * 2, y * 24),
        fine = noise(x * 5, y * 67),
        storm = noise(a * 2, b * 2)
      value = 0.54 + 1.04 * wide + (0.34 + 0.6 * detail) * medium + 0.4 * detail * storm
      value += 1.28 * detail * (0.35 * streak + 0.16 * fine)
      gain += (streak + fine + storm) * (0.04 + 0.305 * detail)
    } else {
      // Project the weather map onto all three axes with the same blend
      // weights as the GPU renderer, so coastlines stay continuous at poles.
      const qx = Math.sin(u * tau) * Math.cos(v * tau)
      const qy = Math.sin(v * tau)
      const qz = Math.cos(u * tau) * Math.cos(v * tau)
      const total = qx ** 4 + qy ** 4 + qz ** 4
      const wx = qx ** 4 / total,
        wy = qy ** 4 / total,
        wz = qz ** 4 / total
      function relief(a: number, b: number, c: number, channel = 0) {
        return noise(b, c, channel) * wx + noise(c, a, channel) * wy + noise(a, b, channel) * wz
      }
      x = qx * 0.125 + sx
      y = qy * 0.125 + sy
      let z = qz * 0.125 + sx
      const drift = relief(x * 1.8, y * 1.8, z * 1.8)
      const da = relief(x * 1.8, y * 1.8, z * 1.8, 1)
      const db = relief(x * 1.8, y * 1.8, z * 1.8, 2)
      const dc = relief(x * 1.8, y * 1.8, z * 1.8, 3)
      x += turbulence * 0.018 * da
      y += turbulence * 0.018 * db
      z += turbulence * 0.018 * dc
      const fine = relief(x * 4.4, y * 4.4, z * 4.4)
      const hills = relief(x * 4.4, y * 4.4, z * 4.4, 1)
      const land = relief(x, y, z) + 0.39 * hills
      const grit = (fine + 0.58 * relief(x * 18, y * 18, z * 18)) * (0.2 + detail)
      const ridges = 0.38 - Math.abs(1.4 * land + 0.22 * grit)
      gain += grit * detail * 0.55
      if (kind === 'rocky') {
        const a = qx * 0.55 + sx,
          b = qy * 0.55 + sx,
          c = qz * 0.55 + sy
        const dents = wx * impact(b, c) + wy * impact(c, a) + wz * impact(a, b)
        value = 0.48 + 0.82 * land + 0.34 * grit + 0.28 * ridges + 0.4 * dents
        const slope = wx * impact(b + 0.002, c) + wy * impact(c + 0.002, a) + wz * impact(a + 0.002, b)
        gain += 2.9 * (slope - dents)
      } else if (kind === 'ice') {
        const fault = Math.abs(relief(x, y, z, 1) + 0.074 * grit + 0.22 * hills)
        value =
          0.57 + 0.97 * land + 0.39 * grit - 0.43 * Math.exp(-fault * 82) + 0.22 * ridges + 0.42 * drift
      } else if (kind === 'ocean') {
        sea = 0.05 + 0.97 * smooth(-0.12, 0.17, land)
        opacity = smooth(0.131, 0.16, land)
        value = 0.68 + 0.51 * grit + 0.16 * land
        const a = qx * 0.28 + sy + turbulence * (0.17 * da + 0.045 * relief(x, y, z, 1))
        const b = qy * 0.53 + sx + turbulence * (0.17 * db + 0.045 * relief(x, y, z, 2))
        const c = qz * 0.28 + sy + turbulence * (0.17 * dc + 0.045 * relief(x, y, z, 3))
        const weatherFront = relief(a, b, c) + 0.16 * relief(x * 18, y * 18, z * 18, 1)
        const pole = smooth(0.81, 0.95, Math.abs(qy) + grit * 0.12)
        cloud = Math.max(pole, smooth(-0.03, 0.34, weatherFront + 0.13 * grit))
      } else {
        const fault = Math.abs(relief(x, y, z, 1) + 0.09 * grit + 0.24 * hills)
        const magma = Math.exp(-fault * 46) * smooth(-0.27, 0.03, drift)
        const lava =
          0.76 * Math.exp(-Math.abs(land + 0.13) * 49) + 0.39 * Math.exp(-Math.abs(land + 0.13) * 9)
        const flow = Math.exp(-Math.abs(hills + 0.079 * grit) * 67) * smooth(0.09, 0.35, da)
        emission = (0.83 * magma + lava + 0.87 * flow) * (0.83 + 0.49 * grit)
        value = 0
        gain = 1.24 + grit + clamp(0.25 + ridges + grit)
      }
    }
    const t = smooth(0, 0.58, value),
      f = smooth(0.42, 1, value)
    for (let c = 0; c < 3; c++) {
      const base = mix(mix(dark[c], middle[c], t), pale[c], f)
      const soil = kind === 'ocean' ? base * soilTint[c] : base
      const tint = mix(mix(dark[c], middle[c], sea), soil, opacity) * gain
      map[index * 4 + c] = mix(tint, 250, cloud)
    }
    // Zero flags a missing sample. Remaining values store lava emission.
    map[index * 4 + 3] = 1 + 180 * emission
  }
  return { map, sample, pale, middle }
}

// Prefix sums let one ring sample cover a full screen pixel even at a grazing angle.
const bands = ringMap(2048)
const sums = new Uint32Array(bands.length + 4)
for (let i = 0; i < bands.length; i++) sums[i + 4] = sums[i] + bands[i]
function band(u: number, blur: number, c = 0) {
  if (u < 0 || u > 1) return 0
  const radius = Math.max(0.5, blur * 1024)
  const a = Math.max(0, Math.round(u * 2048 - radius))
  const b = Math.min(2048, Math.round(u * 2048 + radius))
  return (sums[b * 4 + c] - sums[a * 4 + c]) / ((b - a) * 255)
}

// Lighting, projection, ring shadows and moons do not change with longitude.
// Store the contribution of the rotating globe separately from this fixed layer.
function project(width: number, height: number, w: World, view: View) {
  const image = new ImageData(width, height)
  const pixels = image.data
  const uv = new Float32Array(width * height)
  const light = new Uint8ClampedArray(pixels.length)
  const scale = Math.min(width, height) * view.zoom * 0.5
  const originX = width * (0.5 + (view.x ?? 0)),
    originY = height * (0.5 + (view.y ?? 0))
  const tilt = w.tilt * rad,
    angle = (w.lightAngle - w.tilt) * rad
  const ct = Math.cos(tilt),
    st = Math.sin(tilt)
  const eye = view.pitch + 0.266,
    ce = Math.cos(eye),
    se = Math.sin(eye)
  const slope = Math.abs(se) < 0.002 ? (se < 0 ? -0.002 : 0.002) : se
  const sx = -Math.cos(angle) * 0.908,
    sy = -Math.sin(angle) * 0.908,
    sz = 0.419
  const intensity = w.light / 75,
    air = w.atmosphere / 100
  const ringWidth = 1.3 + w.ringSize * 0.008 - 1.083
  const density = w.rings ? w.ringDensity / 65 : 0
  const lava = w.kind === 'lava'
  const middle = color(w.colors[1]),
    pale = color(w.colors[2])
  const rings = color(w.ringColor)
  if (w.moons || w.kind === 'rocky') craters ??= craterMap(1024)
  let state = w.seed | 0
  function grain() {
    state = (Math.imul(state, 1664525) + 1013904223) | 0
    return state / 4294967296
  }
  for (let j = 0; j < height; j++) {
    const dy = (originY - j - 0.5) / scale
    for (let i = 0; i < width; i++) {
      const dx = (i + 0.5 - originX) / scale
      const x = ct * dx + st * dy,
        y = ct * dy - st * dx
      const r2 = x * x + y * y
      const index = j * width + i,
        p = index * 4
      let red = 0,
        green = 0,
        blue = 0,
        alpha = 0
      const dot = x * sx + y * sy
      if (r2 < 2.25) {
        const r = Math.sqrt(r2)
        const radial = dot / Math.max(0.001, r)
        const haze = smooth(0.24, 0.97, radial)
        const heat = 0.17 * Math.max(0, radial)
        const hr = lava ? mix(middle[0], pale[0], heat) : 66 + haze * 133
        const hg = lava ? mix(middle[1], pale[1], heat) : 115 + haze * 117
        const hb = lava ? mix(middle[2], pale[2], heat) : 209 + haze * 46
        const glow = air * ((0.11 + 1.5 * Math.max(0, radial) ** 1.5) * intensity + (lava ? 0.92 : 0))
        const edge = smooth(-0.65, 0.65, (1 - r) * scale)
        const altitude = Math.max(0, r - 1) / (0.002 + air * 0.036)
        const scatter = 0.88 * Math.exp(-altitude) + 0.24 * Math.exp(-altitude / 6)
        const mist = clamp(glow * 1.15 * scatter) * (1 - edge) * (1 - smooth(1.24, 1.5, r))
        red = hr * mist
        green = hg * mist
        blue = hb * mist
        alpha = mist + edge
        if (edge > 0) {
          const z = Math.sqrt(Math.max(0, 1 - r2))
          const lat = y * ce + z * se
          const row = Math.min(
            span / 2 - 1,
            Math.floor(span * (0.25 + Math.asin(Math.max(-1, Math.min(1, lat))) / tau)),
          )
          const longitude = 0.5 + Math.atan2(x, z * ce - y * se) / tau
          uv[index] = row * span + Math.min(span - 0.25, span * longitude)
          const solar = dot + z * sz,
            day = smooth(-0.22, 0.32, solar)
          const travel = -lat / (ce * sy + se * sz)
          let shade = 1
          if (density && travel > 0) {
            const hit = Math.sqrt(1 + travel * (travel + 2 * solar))
            shade -=
              band((hit - 1.083) / ringWidth, (0.004 + 0.014 * travel) / ringWidth) * density * 0.59
          }
          const energy =
            0.034 + clamp(solar * 0.88 + 0.115) ** 0.72 * 1.06 * intensity * shade + 0.05 * day
          const warmth = smooth(0.05, 0.89, solar)
          const gain = energy * edge * 128
          light[p] = gain * (0.83 + 0.2 * warmth)
          light[p + 1] = gain * (0.66 + 0.34 * warmth)
          light[p + 2] = gain * (0.61 + 0.38 * warmth)
          light[p + 3] = edge * 255 * (lava ? 0.49 + 0.5 * z : 1)
          if (w.kind === 'ocean' || w.kind === 'ice') {
            const gleam = clamp((solar + z) / 1.685)
            const shine = (w.kind === 'ice' ? 36 * gleam ** 29 : 105 * gleam ** 47) * energy * edge
            red += 0.7 * shine
            green += 0.8 * shine
            blue += shine
          }
          const hazeLight = (glow + 0.075 * air) * (1.3 * (1 - z) ** 5 + 0.22 * (1 - z) ** 1.5)
          const dust = grain() * (7 + 0.186 * w.detail) * energy
          red += (hr * hazeLight + 5.6 * (1 - day) + dust) * edge
          green += (hg * hazeLight + 6.4 * (1 - day) + dust) * edge
          blue += (hb * hazeLight + 11 * (1 - day) + dust) * edge
        }
      }

      if (density) {
        const z = (-y * ce) / slope
        const hit = Math.sqrt(r2 + z * z)
        const u = (hit - 1.083) / ringWidth
        if (u >= 0 && u <= 1 && (z > 0 || alpha < 1)) {
          const blur =
            (1.12 * Math.sqrt(x * x + (y / (slope * slope)) ** 2)) / (hit * scale * ringWidth)
          const opacity = clamp(band(u, blur) * density)
          const sun = dot + z * sz
          const occlusion = Math.sqrt(Math.max(0, hit * hit - Math.min(0, sun) ** 2))
          const shade = 0.14 + 0.86 * smooth(1.02, 1.22, occlusion)
          const power = (0.48 + band(u, blur, 1) * 0.76) * shade * (0.94 + 0.15 * sun) * intensity
          const tint = 0.69 * band(u, blur, 2),
            dust = grain() * 35
          const pass = z > 0 ? 1 - opacity : 1
          const amount = power * opacity * (z > 0 ? 1 : 1 - alpha)
          red = red * pass + (mix(rings[0], 140, tint) + dust) * amount
          green = green * pass + (mix(rings[1], 158, tint) + dust) * amount
          blue = blue * pass + (mix(rings[2], 186, tint) + dust) * amount
          alpha += (1 - alpha) * opacity
          if (pass < 1) for (let c = 0; c < 4; c++) light[p + c] *= pass
        }
      }
      if (alpha > 0) {
        pixels[p] = red / alpha
        pixels[p + 1] = green / alpha
        pixels[p + 2] = blue / alpha
        pixels[p + 3] = 255 * alpha
        if (alpha < 1 && light[p + 3]) for (let c = 0; c < 4; c++) light[p + c] /= alpha
      }
    }
  }
  const moons = [
    [-1.27, 0.49, 0.102],
    [1.24, -0.65, 0.071],
    [0.82, 1.08, 0.044],
  ]
  for (const [mx, my, size] of moons.slice(0, w.moons)) {
    const cx = originX + scale * mx,
      cy = originY - scale * my,
      radius = scale * size
    for (let j = Math.max(0, Math.floor(cy - radius - 1)); j < Math.min(height, cy + radius + 1); j++) {
      for (
        let i = Math.max(0, Math.floor(cx - radius - 1));
        i < Math.min(width, cx + radius + 1);
        i++
      ) {
        const dx = (i + 0.5 - cx) / radius,
          dy = (cy - j - 0.5) / radius
        const x = ct * dx + st * dy,
          y = ct * dy - st * dx
        const r2 = x * x + y * y
        const opacity = smooth(-0.6, 0.6, (1 - Math.sqrt(r2)) * radius)
        if (!opacity) continue
        const u = x * 0.22 + ((w.seed * 0.61803399) % 1),
          v = y * 0.22 + ((w.seed * 0.75487767) % 1)
        const value = noise(u, v) + 0.47 * noise(u * 3, v * 3) + 0.32 * noise(u * 7, v * 7)
        const sun = x * sx + y * sy + sz * Math.sqrt(Math.max(0, 1 - r2))
        const crater = impact(u * 0.82, v * 0.82)
        const slope = impact(u * 0.82 - 0.003, v * 0.82 + 0.003) - crater
        const shade =
          clamp(sun * 0.97 + 0.03) ** 0.65 *
          intensity *
          (0.76 + value * 0.81 + grain() * 0.14 + 0.74 * crater + 1.6 * slope)
        const p = (j * width + i) * 4
        const alpha = opacity + ((1 - opacity) * pixels[p + 3]) / 255
        pixels[p] = mix(pixels[p], 240 * shade + 14, opacity / alpha)
        pixels[p + 1] = mix(pixels[p + 1], 217 * shade + 15, opacity / alpha)
        pixels[p + 2] = mix(pixels[p + 2], 199 * shade + 17, opacity / alpha)
        pixels[p + 3] = alpha * 255
      }
    }
  }
  return { image, base: pixels.slice(), uv, light }
}

export function createFallback(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D is unavailable.')
  const ctx = context
  weather ??= weatherMap(512)
  let scene: ReturnType<typeof project> | undefined
  let surface: ReturnType<typeof material> | undefined
  let sceneKey = '',
    surfaceKey = ''

  function render(w: World, view: View) {
    const { width, height } = canvas
    if (!width || !height) return
    const nextScene = [
      width,
      height,
      view.x,
      view.y,
      view.pitch,
      view.zoom,
      w.kind,
      w.kind === 'lava' ? w.colors : '',
      w.seed,
      w.detail,
      w.tilt,
      w.rings,
      w.ringSize,
      w.ringDensity,
      w.ringColor,
      w.atmosphere,
      w.light,
      w.lightAngle,
      w.moons,
    ].join()
    if (!scene || sceneKey !== nextScene) {
      scene = project(width, height, w, view)
      sceneKey = nextScene
    }
    const nextMaterial = [w.kind, w.colors, w.seed, w.detail, w.turbulence].join()
    if (!surface || surfaceKey !== nextMaterial) {
      surface = material(w)
      surfaceKey = nextMaterial
    }
    const { image, uv, light, base } = scene
    const { map, sample, pale, middle } = surface
    const pixels = image.data
    // Wrap longitude within its row and interpolate for smooth subpixel rotation.
    const offset = span * (view.yaw / tau + 2) - 0.5
    for (let i = 0; i < uv.length; i++) {
      const p = i * 4
      if (!light[p + 3]) continue
      const row = uv[i] & -span
      const x = uv[i] + offset
      const t = x - Math.floor(x)
      const a = (row + (x & (span - 1))) * 4
      const b = (row + ((x + 1) & (span - 1))) * 4
      if (!map[a + 3]) sample(a / 4)
      if (!map[b + 3]) sample(b / 4)
      const heat = ((mix(map[a + 3], map[b + 3], t) - 1) * light[p + 3]) / (180 * 255)
      const hot = smooth(0.18, 0.96, heat),
        emit = Math.min(1.23, heat * 1.7)
      for (let c = 0; c < 3; c++) {
        const albedo = mix(map[a + c], map[b + c], t)
        pixels[p + c] =
          base[p + c] + (albedo * light[p + c]) / 128 + mix(middle[c], pale[c], hot) * emit
      }
    }
    ctx.putImageData(image, 0, 0)
  }
  function dispose() {
    scene = undefined
    surface = undefined
  }
  return { render, dispose }
}
