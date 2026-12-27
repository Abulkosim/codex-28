type SkyOptions = {
  seed: number
  stars: number
  dust: number
  tint: string
}

function randomSource(seed: number) {
  let value = seed | 0
  return () => {
    value = (Math.imul(1664525, value) + 1013904223) | 0
    return (value >>> 0) / 4294967296
  }
}

// A small tile of random values sampled at many scales.
function noiseField(seed: number) {
  const random = randomSource(seed)
  const grid = new Float32Array(65536)
  for (let i = 0; i < grid.length; i++) grid[i] = random() * 2 - 1
  return (x: number, y: number) => {
    const i = Math.floor(x)
    const j = Math.floor(y)
    const a = i & 255
    const b = (i + 1) & 255
    const c = (j & 255) << 8
    const d = ((j + 1) & 255) << 8
    x -= i
    y -= j
    x *= x * (3 - 2 * x)
    y *= y * (3 - 2 * y)
    const top = grid[c | a] * (1 - x) + grid[c | b] * x
    const bottom = grid[d | a] * (1 - x) + grid[d | b] * x
    return top * (1 - y) + bottom * y
  }
}

// Reuse the expensive density field when adjusting color or intensity.
let lastClouds: { w: number; h: number; seed: number; field: Float32Array } | undefined

function clouds(w: number, h: number, seed: number) {
  if (lastClouds?.seed === seed && lastClouds.w === w && lastClouds.h === h) {
    return lastClouds.field
  }
  const field = new Float32Array(w * h)
  const noise = noiseField(seed)
  const scale = 1 / Math.sqrt(w * h)
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = (i - w * 0.5) * scale
      const y = (j - h * 0.5) * scale
      // Warp the diagonal band to break it into irregular folds and gaps.
      const u = x - 0.54 * y
      const v = y + 0.54 * x
      const wind = noise(4 * u, 9 * v) * 0.055 + noise(12 * u, 23 * v) * 0.021
      const lane = v + wind + noise(2 * u, 4 * v + 6) * 0.055
      let a = u * 5 + wind * 3
      let b = lane * 10
      let detail = 0
      let amplitude = 0.55
      for (let k = 0; k < 7; k++) {
        detail += amplitude * noise(a, b)
        const next = 1.77 * a - 1.02 * b
        b = 1.02 * a + 1.77 * b
        a = next
        amplitude *= 0.67
      }
      const band = 1 / (1 + 62 * lane * lane)
      const light = Math.max(0, detail + 0.54 + 0.22 * noise(u * 3, v * 6 + 50))
      field[j * w + i] = (0.22 + 0.9 * light * light) * (0.05 + band)
    }
  }
  lastClouds = { w, h, seed, field }
  return field
}

export function drawSky(ctx: CanvasRenderingContext2D, options: SkyOptions): void {
  const { seed = 42, stars = 55, dust = 55, tint = '#849cc2' } = options
  const { width, height } = ctx.canvas
  if (!width || !height) return
  const image = ctx.createImageData(width, height)
  const pixels = image.data
  const size = Math.sqrt(width * height)
  const scale = Math.min(1, 510 / size)
  const w = Math.ceil(width * scale) + 1
  const h = Math.ceil(height * scale) + 1
  const field = dust > 0 ? clouds(w, h, seed) : new Float32Array(w * h)
  const rgb = parseInt(tint.slice(1), 16)
  const power = 0.115 * (dust / 55) ** 1.25
  const r = ((rgb >> 16) & 255) * power
  const g = ((rgb >> 8) & 255) * power
  const b = (rgb & 255) * power
  const grain = randomSource(seed + 345)
  // Upsample only the diffuse component. Grain and stars stay pixel sharp.
  let p = 0
  for (let j = 0; j < height; j++) {
    const y = j * scale
    const row = Math.floor(y) * w
    const v = y - Math.floor(y)
    for (let i = 0; i < width; i++) {
      const x = i * scale
      const offset = row + Math.floor(x)
      const u = x - Math.floor(x)
      const top = field[offset] * (1 - u) + field[offset + 1] * u
      const bottom = field[offset + w] * (1 - u) + field[offset + w + 1] * u
      const light = top * (1 - v) + bottom * v
      const base = 4 + (grain() - 0.5) * (1.35 + light * 2)
      pixels[p++] = base + r * light
      pixels[p++] = base + 1 + g * light
      pixels[p++] = base + 3 + b * light
      pixels[p++] = 255
    }
  }

  const random = randomSource(seed + 137)
  const unit = Math.max(0.57, size / 970)
  const count = 7000 * (stars / 55) ** 1.65 * Math.min(1, size / 600)
  for (let i = 0; i < count; i++) {
    const x = random() * width
    const y = random() * height
    const luminosity = random()
    const temp = random() - 0.58
    const haze = field[Math.floor(x * scale) + w * Math.floor(y * scale)]
    const faint = i % 4 !== 0
    const strength = faint
      ? (0.1 + (haze * dust) / 35) * (7 + 32 * luminosity)
      : 21 + 279 * luminosity ** 6
    const sigma = unit * (faint ? 0.43 : 0.46 + 0.29 * luminosity ** 2)
    const glow = !faint && luminosity > 0.965
    const glint = glow && luminosity > 0.993
    const radius = Math.ceil(sigma * (glint ? 16 : glow ? 10 : 2.5))
    const red = 1 + Math.min(0, temp * 0.56)
    const green = 0.97 - Math.abs(temp) * 0.23
    const blue = 1 - Math.max(0, temp * 0.72)
    for (let j = Math.max(0, Math.floor(y) - radius); j <= Math.min(height - 1, y + radius); j++) {
      for (let k = Math.max(0, Math.floor(x) - radius); k <= Math.min(width - 1, x + radius); k++) {
        const dist = ((x - k) ** 2 + (y - j) ** 2) / (sigma * sigma)
        let intensity = Math.exp(-dist)
        if (glow) intensity += 0.065 * Math.exp(-dist / 22)
        if (glint) {
          const axis = Math.min((x - k) ** 2, (y - j) ** 2) / (sigma * sigma)
          intensity += 0.048 * Math.exp(-dist / 130) + 0.19 * Math.exp(-dist / 28 - axis)
        }
        const light = strength * intensity
        const offset = (j * width + k) * 4
        pixels[offset] += light * red
        pixels[offset + 1] += light * green
        pixels[offset + 2] += light * blue
      }
    }
  }
  ctx.putImageData(image, 0, 0)
}
