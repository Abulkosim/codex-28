import { Zip, ZipPassThrough, strToU8 } from 'fflate'
import { labels, type World } from '../world'
import { bake } from './planet/bake'
import { displacement, normals } from './planet/normal'
import { png } from './planet/png'

export { supportsMaps } from './planet/bake'

function guide(world: World, width: number) {
  const note = {
    gas: 'Height represents the cloud decks. For a smooth atmosphere, lower normal strength to 0.3 and skip geometry displacement.',
    rocky: 'Height includes impact basins and raised crater rims.',
    ice: 'The surface includes frozen fractures. Use restrained specular lighting for the ice.',
    ocean:
      'Clouds and polar ice are baked into BaseColor. Height follows terrain, with oceans at midgray.',
    lava: 'Emission.png is an sRGB emissive color. Connect it to Emission Color and start with strength 2. For a halo, enable bloom or add a glare effect.',
  }[world.kind]
  return `ORBIT   /   ${world.name}
${labels[world.kind]}   |   seed ${world.seed}   |   ${width} × ${width / 2} px

MAPPING
Use a UV sphere with a single equirectangular UV layout. Map the entire
image once around the equator. North is up. The center is longitude 0°
at the equator. Repeat horizontally, clamp vertically, and use mipmaps.
The seam lies on the far meridian. Keep tangent splits at the UV seam.

BLENDER
Use the sphere's UV coordinates for every Image Texture node.
Connect these maps to a Principled BSDF with Metallic set to 0.

BaseColor.png   sRGB       → Base Color
Roughness.png   Non-Color  → Roughness (white is matte)
NormalGL.png    Non-Color  → Normal Map node (Tangent Space) → Normal
Height.png      Non-Color  → optional Displacement node → Material Output

Height is a 16-bit grayscale relief map, with raised areas in white.
Start with Midlevel 0.5 and Scale ${displacement[world.kind]} × sphere radius. Use a densely
subdivided sphere for true displacement. Turn down the normal strength
when displacement is active to avoid exaggerating relief.

GAME ENGINES
Use tangent-space normals with OpenGL +Y (green up). For a DirectX
normal workflow invert the green channel once. Import scalar maps and
normals as linear data. Invert roughness if your shader uses smoothness.

WORLD NOTES
${note}

The surface excludes scene lighting, atmospheric glow, rings, moons, and
the sky. Add your own lights and set the axial tilt on your object.
Relief and roughness are artistic estimates. Surface colors are unlit,
so your renderer's lighting and color management affect the final look.
`
}

export async function texturePack(
  world: World,
  width: number,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  signal.throwIfAborted()
  if (width !== 2048 && width !== 4096)
    throw new RangeError('Choose 2048 or 4096 pixels for the texture width.')
  let last = performance.now()
  const update = async (value: number) => {
    signal.throwIfAborted()
    onProgress(value)
    if (performance.now() - last >= 32) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      last = performance.now()
    }
    signal.throwIfAborted()
  }
  await update(0)
  const { color, rough, relief, emission } = await bake(world, width, (f) => update(0.55 * f))
  const parts: BlobPart[] = []
  const zip = new Zip((error, data) => {
    if (error) throw error
    parts.push(data)
  })
  function entry(name: string) {
    const file = new ZipPassThrough(name)
    zip.add(file)
    return file
  }
  const read = (source: Uint8Array) => (y: number, row: Uint8Array) => {
    row.set(source.subarray(y * row.length, (y + 1) * row.length))
  }
  const count = emission ? 5 : 4
  const step = (index: number) => (f: number) => update(0.55 + 0.44 * ((index + f) / count))
  entry('README.txt').push(strToU8(guide(world, width)), true)
  await png(entry('BaseColor.png'), width, 'srgb', read(color), step(0))
  await png(
    entry('NormalGL.png'),
    width,
    'rgb',
    normals(relief, width, displacement[world.kind]),
    step(1),
  )
  await png(entry('Roughness.png'), width, 'gray', read(rough), step(2))
  await png(
    entry('Height.png'),
    width,
    'gray16',
    (y, row) => {
      for (let i = 0; i < width; i++) {
        const value = relief[y * width + i]
        row[i * 2] = value >>> 8
        row[i * 2 + 1] = value & 255
      }
    },
    step(3),
  )
  if (emission) await png(entry('Emission.png'), width, 'srgb', read(emission), step(4))
  zip.end()
  const blob = new Blob(parts, { type: 'application/zip' })
  await update(1)
  return blob
}
