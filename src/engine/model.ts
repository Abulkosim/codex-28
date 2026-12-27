import type { World } from '../world'
import { bake } from './planet/bake'
import { normals, displacement } from './planet/normal'
import { png } from './planet/png'
import { sphere } from './planet/sphere'

const pad = (length: number) => (4 - (length % 4)) % 4

// Store each view on a 4-byte boundary. Passing Blobs to the final constructor
// avoids making a second large JS array containing all the compressed images.
function glb(world: World, images: { name: string; blob: Blob }[]) {
  const chunks: BlobPart[] = []
  const bufferViews: { buffer: number; byteLength: number; byteOffset: number; target?: number }[] = []
  let length = 0
  function view(blob: Blob, target?: number) {
    const index = bufferViews.length
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: blob.size, target })
    const padding = pad(blob.size)
    chunks.push(blob, new Uint8Array(padding))
    length += blob.size + padding
    return index
  }
  const { position, normal, tangent, uv, indices } = sphere()
  const attribute = (data: Float32Array<ArrayBuffer>, size: number) => ({
    bufferView: view(new Blob([data]), 34962),
    componentType: 5126,
    count: data.length / size,
    type: 'VEC' + size,
  })
  const accessors = [
    { ...attribute(position, 3), min: [-1, -1, -1], max: [1, 1, 1] },
    attribute(normal, 3),
    attribute(tangent, 4),
    attribute(uv, 2),
    {
      bufferView: view(new Blob([indices]), 34963),
      componentType: 5123,
      count: indices.length,
      type: 'SCALAR',
    },
  ]
  const textures = images.map(({ name, blob }) => ({
    name,
    bufferView: view(blob),
    mimeType: 'image/png',
  }))
  const model = {
    asset: { version: '2.0', generator: 'Orbit' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: world.name, mesh: 0 }],
    meshes: [
      {
        name: world.name,
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1, TANGENT: 2, TEXCOORD_0: 3 },
            indices: 4,
            material: 0,
          },
        ],
      },
    ],
    materials: [
      {
        name: world.name + ' surface',
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicRoughnessTexture: { index: 2 },
          metallicFactor: 0,
        },
        normalTexture: { index: 1, scale: world.kind === 'gas' ? 0.3 : 1 },
        ...(world.kind === 'lava' ? { emissiveTexture: { index: 3 }, emissiveFactor: [1, 1, 1] } : {}),
      },
    ],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 33071 }],
    textures: images.map(({ name }, source) => ({ name, source, sampler: 0 })),
    images: textures,
    accessors,
    bufferViews,
    buffers: [{ byteLength: length }],
  }
  const text = new TextEncoder().encode(JSON.stringify(model))
  const spaces = new Uint8Array(pad(text.length)).fill(32)
  const jsonLength = text.length + spaces.length
  const header = new Uint32Array([0x46546c67, 2, 28 + jsonLength + length, jsonLength, 0x4e4f534a])
  const binary = new Uint32Array([length, 0x004e4942])
  return new Blob([header, text, spaces, binary, ...chunks], { type: 'model/gltf-binary' })
}

export async function planetModel(
  world: World,
  width: number,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  signal.throwIfAborted()
  if (width !== 2048 && width !== 4096)
    throw new RangeError('Choose 2048 or 4096 pixels for the texture width.')
  let last = performance.now()
  async function update(value: number) {
    signal.throwIfAborted()
    onProgress(value)
    if (performance.now() - last >= 32) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      last = performance.now()
    }
    signal.throwIfAborted()
  }
  await update(0)
  const { color, relief, rough, emission } = await bake(world, width, (f) => update(0.55 * f))
  const images: { name: string; blob: Blob }[] = []
  async function image(name: string, format: 'srgb' | 'rgb', row: Parameters<typeof png>[3]) {
    const parts: BlobPart[] = []
    await png(
      {
        push(bytes) {
          parts.push(bytes)
        },
      },
      width,
      format,
      row,
      (f) => update(0.55 + (0.43 * (images.length + f)) / (emission ? 4 : 3)),
    )
    images.push({ name, blob: new Blob(parts, { type: 'image/png' }) })
  }
  const rgb = (src: Uint8Array) => (y: number, row: Uint8Array) => {
    row.set(src.subarray(y * row.length, (y + 1) * row.length))
  }
  await image('Base Color', 'srgb', rgb(color))
  await image('Normal', 'rgb', normals(relief, width, displacement[world.kind]))
  await image('Metallic Roughness', 'rgb', (y, row) => {
    // glTF samples roughness in G and metalness in B.
    for (let i = 0; i < width; i++) {
      row[i * 3] = 255
      row[i * 3 + 1] = rough[y * width + i]
      row[i * 3 + 2] = 0
    }
  })
  if (emission) await image('Emission', 'srgb', rgb(emission))
  const output = glb(world, images)
  await update(1)
  return output
}
