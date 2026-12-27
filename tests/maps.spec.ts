import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('/', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.goto('/')
})

for (const [kind, width] of [
  ['gas', 2048],
  ['lava', 4096],
] as const) {
  test(`${kind} ${width}px textures decode, wrap and use OpenGL tangent normals`, async ({ page }) => {
    const result = await page.evaluate(
      async ({ kind, width }) => {
        const load = <T>(path: string): Promise<T> => import(path)
        const { original, presets } = await load<typeof import('../src/world')>('/src/world.ts')
        const { supportsMaps, texturePack } =
          await load<typeof import('../src/engine/maps')>('/src/engine/maps.ts')
        const { unzipSync } = await load<typeof import('fflate')>('/node_modules/fflate/esm/browser.js')
        if (!supportsMaps()) throw new Error('Missing WebGL 2')
        const world = { ...original, kind, colors: presets[kind][0], light: 0, rings: true, moons: 3 }
        const stop = new AbortController()
        const cancelled = await texturePack(
          world,
          width,
          (value) => {
            if (value > 0) stop.abort()
          },
          stop.signal,
        ).then(
          () => 'completed',
          (e) => e.name,
        )
        let progress = 0
        const zip = await texturePack(
          world,
          width,
          (next) => {
            if (next < progress || next > 1) throw new Error('Invalid progress')
            progress = next
          },
          new AbortController().signal,
        )
        const files = unzipSync(new Uint8Array(await zip.arrayBuffer()))
        const height = width / 2
        const canvas = document.createElement('canvas')
        canvas.width = 4
        canvas.height = height
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        const edges: Record<string, Uint8ClampedArray> = {}
        const seams: Record<string, number> = {}
        for (const [name, data] of Object.entries(files)) {
          if (!name.endsWith('.png')) continue
          const image = await createImageBitmap(new Blob([data], { type: 'image/png' }))
          if (image.width !== width || image.height !== height) throw Error('Wrong image size')
          // Compare adjacent texel differences across the seam with the two
          // neighboring differences. A blank texture or a cut edge fails.
          ctx.drawImage(image, 2 - width, 0)
          ctx.drawImage(image, 2, 0)
          image.close()
          const px = ctx.getImageData(0, 0, 4, height).data
          edges[name] = px
          let seam = 0,
            local = 0
          for (let i = 0; i < px.length; i += 16) {
            for (let c = i; c < i + 3; c++) {
              seam += Math.abs(px[c + 4] - px[c + 8])
              local += Math.abs(px[c] - px[c + 4]) + Math.abs(px[c + 8] - px[c + 12])
            }
          }
          seams[name] = (2 * seam) / local
        }
        const normal = edges['NormalGL.png']
        const h = edges['Height.png']
        let checked = 0
        for (let i = 20; i < h.length - 16; i += 16) {
          // Red points downhill to the right, green downhill to the north.
          const dx = h[i - 4] - h[i + 4]
          const dy = h[i + 16] - h[i - 16]
          if (Math.abs(dx) > 2 && Math.abs(dy) > 2) {
            if ((normal[i] - 127.5) * dx < 0 || (normal[i + 1] - 127.5) * dy < 0 || normal[i + 2] < 128)
              throw Error('Normal direction disagrees with height')
            checked++
          }
        }
        return {
          cancelled,
          progress,
          seams,
          checked,
          type: zip.type,
          bits: files['Height.png'][24],
          guide: new TextDecoder().decode(files['README.txt']),
        }
      },
      { kind, width },
    )
    expect(result).toMatchObject({
      cancelled: 'AbortError',
      progress: 1,
      type: 'application/zip',
      bits: 16,
    })
    expect(result.guide).toContain('OpenGL +Y')
    expect(result.checked).toBeGreaterThan(25)
    const maps = ['BaseColor.png', 'Height.png', 'NormalGL.png', 'Roughness.png']
    if (kind === 'lava') maps.push('Emission.png')
    expect(Object.keys(result.seams).sort()).toEqual(maps.sort())
    for (const ratio of Object.values(result.seams)) {
      expect(ratio).toBeGreaterThan(0.55)
      expect(ratio).toBeLessThan(1.65)
    }
  })
}

test('texture export reports unavailable WebGL 2', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const load = <T>(path: string): Promise<T> => import(path)
    const { original } = await load<typeof import('../src/world')>('/src/world.ts')
    const { supportsMaps, texturePack } =
      await load<typeof import('../src/engine/maps')>('/src/engine/maps.ts')
    HTMLCanvasElement.prototype.getContext = () => null
    return {
      supported: supportsMaps(),
      error: await texturePack(original, 2048, () => {}, new AbortController().signal).then(
        () => '',
        (error) => error.message,
      ),
    }
  })
  expect(result.supported).toBe(false)
  expect(result.error).toContain('WebGL 2')
})
