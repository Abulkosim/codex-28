import { test, expect } from '@playwright/test'
import { sphere } from '../src/engine/planet/sphere'

test('UV sphere has outward faces, split seams and a north-facing bitangent', () => {
  const { position, indices, uv, tangent } = sphere()
  let winding = Infinity,
    maxSpan = 0,
    maxError = 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3
    const x = position[b] - position[a],
      y = position[b + 1] - position[a + 1],
      z = position[b + 2] - position[a + 2]
    const u = position[c] - position[a],
      v = position[c + 1] - position[a + 1],
      w = position[c + 2] - position[a + 2]
    winding = Math.min(
      winding,
      position[a] * (y * w - z * v) +
        position[a + 1] * (z * u - x * w) +
        position[a + 2] * (x * v - y * u),
    )
    const lon = [uv[indices[i] * 2], uv[indices[i + 1] * 2], uv[indices[i + 2] * 2]]
    maxSpan = Math.max(maxSpan, Math.max(...lon) - Math.min(...lon))
  }
  for (let i = 0; i < position.length / 3; i++) {
    const x = position[i * 3],
      y = position[i * 3 + 1],
      z = position[i * 3 + 2]
    const tx = tangent[i * 4],
      ty = tangent[i * 4 + 1],
      tz = tangent[i * 4 + 2],
      sign = tangent[i * 4 + 3]
    const latitude = uv[i * 2 + 1] * Math.PI
    const angle = (uv[i * 2] - 0.5) * 2 * Math.PI
    const r = Math.sin(latitude)
    maxError = Math.max(
      maxError,
      Math.abs(y - Math.cos(latitude)),
      Math.abs(x - r * Math.sin(angle)),
      Math.abs(z - r * Math.cos(angle)),
      Math.abs(x * tx + y * ty + z * tz),
      Math.abs(tx * tx + ty * ty + tz * tz - 1),
      Math.abs((z * tx - x * tz) * sign - r),
    )
  }
  expect(winding).toBeGreaterThan(0)
  expect(maxSpan).toBeLessThan(0.01)
  expect(maxError).toBeLessThan(1e-6)
})

test('a cancelled export can be retried as a self-contained GLB with embedded PNGs', async ({
  page,
}) => {
  await page.route('/', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const load = <T>(path: string): Promise<T> => import(path)
    const { original, presets } = await load<typeof import('../src/world')>('/src/world.ts')
    const { planetModel } = await load<typeof import('../src/engine/model')>('/src/engine/model.ts')
    const world = { ...original, kind: 'lava' as const, colors: presets.lava[0], name: 'Pyra ☄' }
    const stop = new AbortController()
    const cancelled = await planetModel(
      world,
      2048,
      (value) => {
        if (value > 0) stop.abort()
      },
      stop.signal,
    ).then(
      () => '',
      (e) => e.name,
    )
    let progress = 0
    const blob = await planetModel(
      world,
      2048,
      (value) => {
        progress = value
      },
      new AbortController().signal,
    )
    const bytes = await blob.arrayBuffer()
    const view = new DataView(bytes)
    const word = (offset: number) => view.getUint32(offset, true)
    if (word(0) !== 0x46546c67 || word(4) !== 2 || word(8) !== blob.size || word(16) !== 0x4e4f534a)
      throw Error('Invalid glTF header')
    const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, word(12))))
    const binary = 28 + word(12)
    if (word(binary - 4) !== 0x004e4942 || binary + word(binary - 8) !== bytes.byteLength)
      throw Error('Invalid BIN chunk')
    const sizes = []
    for (const texture of doc.textures) {
      const image = doc.images[texture.source]
      const data = doc.bufferViews[image.bufferView]
      if (image.uri || image.mimeType !== 'image/png' || data.byteOffset % 4 !== 0)
        throw Error('Expected an aligned, embedded PNG')
      const offset = binary + data.byteOffset
      const bitmap = await createImageBitmap(
        blob.slice(offset, offset + data.byteLength, image.mimeType),
      )
      sizes.push([bitmap.width, bitmap.height])
      bitmap.close()
    }
    const primitive = doc.meshes[0].primitives[0]
    return {
      cancelled,
      progress,
      type: blob.type,
      sizes,
      name: doc.nodes[0].name,
      attributes: primitive.attributes,
      material: doc.materials[primitive.material],
      external: !!doc.buffers[0].uri,
    }
  })
  expect(result).toMatchObject({
    cancelled: 'AbortError',
    progress: 1,
    type: 'model/gltf-binary',
    external: false,
    name: 'Pyra ☄',
    sizes: Array(4).fill([2048, 1024]),
    attributes: { POSITION: 0, NORMAL: 1, TANGENT: 2, TEXCOORD_0: 3 },
    material: {
      pbrMetallicRoughness: {
        baseColorTexture: { index: 0 },
        metallicRoughnessTexture: { index: 2 },
        metallicFactor: 0,
      },
      normalTexture: { index: 1 },
      emissiveTexture: { index: 3 },
      emissiveFactor: [1, 1, 1],
    },
  })
})
