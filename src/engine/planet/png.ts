import { Zlib, strToU8 } from 'fflate'

const table = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let n = 0; n < 8; n++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0)
  return i
})

function chunk(type: string, data = new Uint8Array(0)) {
  const bytes = new Uint8Array(12 + data.length)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, data.length)
  bytes.set(strToU8(type), 4)
  bytes.set(data, 8)
  let crc = 0xffffffff
  for (let i = 4; i < bytes.length - 4; i++) crc = table[(crc ^ bytes[i]) & 255] ^ (crc >>> 8)
  view.setUint32(bytes.length - 4, ~crc)
  return bytes
}

// Streaming PNG avoids an extra full-size canvas per texture. In particular,
// height stays 16-bit from the shader output to the grayscale PNG.
export async function png(
  file: { push(bytes: Uint8Array<ArrayBuffer>, final?: boolean): void },
  width: number,
  format: 'srgb' | 'rgb' | 'gray' | 'gray16',
  row: (y: number, target: Uint8Array) => void,
  progress: (fraction: number) => Promise<void>,
) {
  const height = width / 2
  const gray = format === 'gray' || format === 'gray16'
  const stride = gray ? (format === 'gray16' ? 2 : 1) : 3
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header[8] = format === 'gray16' ? 16 : 8
  header[9] = gray ? 0 : 2
  file.push(Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10))
  file.push(chunk('IHDR', header))
  if (format === 'srgb') file.push(chunk('sRGB', Uint8Array.of(0)))
  const stream = new Zlib({ level: 2 }, (data) => file.push(chunk('IDAT', data)))
  const lineSize = 1 + stride * width
  const lines = new Uint8Array(lineSize * 16)
  for (let y = 0; y < height; y += 16) {
    for (let i = 0; i < 16; i++) {
      const offset = i * lineSize
      const target = lines.subarray(offset + 1, offset + lineSize)
      row(y + i, target)
      // PNG filter 1 stores differences between adjacent pixels.
      lines[offset] = 1
      for (let j = target.length - 1; j >= stride; --j) target[j] -= target[j - stride]
    }
    stream.push(lines, y + 16 === height)
    await progress((y + 16) / height)
  }
  file.push(chunk('IEND'), true)
}
