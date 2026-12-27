// Full black-to-white excursion as a fraction of the sphere radius.
export const displacement = { gas: 0.006, rocky: 0.018, ice: 0.012, ocean: 0.014, lava: 0.009 }

export function normals(relief: Uint16Array, width: number, strength: number) {
  const height = width / 2
  const scale = (strength * width) / (4 * Math.PI * 65535)
  return (y: number, row: Uint8Array) => {
    const start = y * width
    const north = Math.max(y - 1, 0) * width
    const south = Math.min(y + 1, height - 1) * width
    // East-west spacing shrinks toward the poles. Fade out the tangent
    // singularity at the two tips of the UV sphere.
    const latitude = Math.sin((Math.PI * (y + 0.5)) / height)
    const vertical = scale * Math.min(1, latitude * 55)
    const horizontal = vertical / Math.max(0.045, latitude)
    for (let x = 0; x < width; x++) {
      const left = start + (x === 0 ? width - 1 : x - 1)
      const right = start + (x === width - 1 ? 0 : x + 1)
      const u = (relief[left] - relief[right]) * horizontal
      const v = (relief[south + x] - relief[north + x]) * vertical
      const z = 127.5 / Math.sqrt(u * u + v * v + 1)
      row[x * 3] = Math.round(127.5 + u * z)
      row[x * 3 + 1] = Math.round(127.5 + v * z)
      row[x * 3 + 2] = Math.round(127.5 + z)
    }
  }
}
