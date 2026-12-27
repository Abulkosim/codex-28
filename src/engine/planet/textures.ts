// Tileable value noise. The fluid texture stores cloud density, a coarser field,
// and the two components of a divergence-free velocity field.
function randomSource() {
  let state = 0x26b8fc31
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 0x100000000
  }
}

const smooth = (f: number) => f * f * (3 - 2 * f)
const byte = (f: number) => Math.min(255, Math.max(0, Math.round(f * 255)))

export function weatherMap(size: number) {
  const random = randomSource()
  const pixels = new Uint8Array(size * size * 4)
  const density = new Float32Array(size * size)
  const potential = new Float32Array(size * size)
  for (let step = 32; step >= 1; step /= 2) {
    const width = size / step
    const amplitude = Math.pow(step / 32, 0.52)
    const weight = (step / 32) ** 1.9
    const grid = new Float32Array(width * width)
    for (let i = 0; i < grid.length; i++) grid[i] = random() - 0.5
    for (let y = 0; y < size; ++y) {
      const f = smooth((y % step) / step)
      const a = ((y / step) | 0) * width
      const b = (a + width) % grid.length
      for (let x = 0; x < size; ++x) {
        const i = y * size + x
        const g = smooth((x % step) / step)
        const l = (x / step) | 0
        const r = (l + 1) % width
        const v =
          (grid[a + l] * (1 - g) + grid[a + r] * g) * (1 - f) +
          (grid[b + l] * (1 - g) + grid[b + r] * g) * f
        density[i] += v * amplitude
        if (step >= 8) potential[i] += v * weight
        if (step === 16) pixels[i * 4 + 1] = byte(density[i] * 0.76 + 0.5)
      }
    }
  }
  for (let y = 0; y < size; ++y) {
    for (let x = 0; x < size; ++x) {
      const i = x + y * size
      const dy =
        potential[(i + size) % density.length] - potential[(i + density.length - size) % density.length]
      const dx = potential[y * size + ((x + 1) % size)] - potential[y * size + ((x + size - 1) % size)]
      pixels[4 * i] = byte(density[i] * 0.58 + 0.5)
      pixels[4 * i + 2] = byte(0.5 + dy * 5)
      pixels[4 * i + 3] = byte(0.5 - dx * 5)
    }
  }
  return pixels
}

// Optical depth varies on scales from the width of a belt down to a strand.
export function ringMap(size: number) {
  const random = randomSource()
  const out = new Uint8Array(size * 4)
  let base = 0.5
  let strand = 0.5
  for (let i = 0; i < size; ++i) {
    const x = (i + 0.5) / size
    const fade = (a: number, b: number) => smooth(Math.min(1, Math.max(0, (x - a) / (b - a))))
    const belt = (a: number, b: number, f = 0.002) => fade(a, a + f) * fade(b, b - f)
    base = base * 0.94 + 0.06 * random()
    strand = strand * 0.62 + 0.38 * random()
    const grain = random()
    const depth =
      0.27 * belt(0.012, 0.24, 0.055) +
      0.45 * belt(0.15, 0.155) +
      0.4 * belt(0.193, 0.207) +
      0.62 * belt(0.228, 0.364) +
      0.89 * belt(0.366, 0.653) +
      0.17 * belt(0.65, 0.727) +
      0.42 * belt(0.675, 0.683) +
      0.71 * belt(0.713, 0.897) +
      0.56 * belt(0.91, 0.956) +
      0.27 * belt(0.966, 0.97) +
      0.66 * belt(0.985, 0.991)
    const modulation =
      (base - 0.5) * 1.65 +
      (strand - 0.5) * 1.05 +
      (grain - 0.5) * 0.33 +
      0.09 * Math.sin(136 * x + Math.sin(27 * x) * 4)
    out[i * 4] = byte(depth * (1 + modulation))
    out[i * 4 + 1] = byte(0.7 + modulation + 0.13 * Math.sin(75 * x))
    out[i * 4 + 2] = byte(0.5 + 0.38 * Math.cos(14 * x) + modulation * 0.37)
    out[i * 4 + 3] = 255
  }
  return out
}

// A periodic height field of overlapping impact basins, with sharp rims,
// central peaks and a falloff of ejecta extending beyond the rim.
export function craterMap(size: number) {
  const random = randomSource()
  const heights = new Float32Array(size * size)
  const out = new Uint8Array(size * size)
  for (let radius = size / 15; radius >= 1.25; radius *= 0.71) {
    const count = 0.018 * (size / radius) ** 2
    for (let i = 0; i < count; i++) {
      const px = size * random()
      const py = size * random()
      const r = radius * (0.72 + 0.28 * random())
      const extent = Math.ceil(r * 1.6)
      const depth = Math.sqrt((r * 15) / size) * (0.42 + 0.44 * random())
      for (let y = Math.floor(py) - extent; y <= py + extent; y++) {
        for (let x = Math.floor(px) - extent; x <= px + extent; x++) {
          const d = Math.sqrt((x - px) ** 2 + (y - py) ** 2) / r
          if (d > 1.56) continue
          const rim = Math.max(0, 1 - Math.abs(1 - d) * 1.82)
          const basin = Math.min(0.73, Math.max(0, 1 - d * d))
          const peak = Math.max(0, 1 - d * 5)
          const index = ((y + size) % size) * size + ((x + size) % size)
          heights[index] += depth * (0.4 * rim * rim * rim * rim - basin + 0.28 * peak)
        }
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = byte(0.55 + heights[i])
  return out
}
