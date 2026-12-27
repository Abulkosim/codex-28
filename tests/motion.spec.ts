import { expect, test } from '@playwright/test'

test('a cancelled planet export can be retried as a playable WebM loop', async ({ page }) => {
  // Load only the production renderer and encoder, without the live studio preview.
  await page.route('/', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.goto('/')
  const result = await page.evaluate(async () => {
    const load = <T>(path: string): Promise<T> => import(path)
    const { compose } = await load<typeof import('../src/engine/render')>('/src/engine/render.ts')
    const { initial } = await load<typeof import('../src/world')>('/src/world.ts')
    const { exportMotion } = await load<typeof import('../src/motion')>('/src/motion.ts')
    const width = 640,
      height = 360
    const render = compose(initial, width, height)
    const options = { width, height, seconds: 1, render }

    const controller = new AbortController()
    let cancelledAt = 0
    const cancellation = await exportMotion({
      ...options,
      signal: controller.signal,
      onProgress() {
        if (++cancelledAt === 3) controller.abort()
      },
    }).then(
      () => 'completed',
      (error) => error.name,
    )

    const turns: number[] = []
    let progress = 0
    const blob = await exportMotion({
      ...options,
      signal: new AbortController().signal,
      render(turn) {
        turns.push(turn)
        return render(turn)
      },
      onProgress(fraction) {
        progress = fraction
      },
    })

    const video = document.createElement('video')
    const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', {
      willReadFrequently: true,
    })!
    // The planet fills the center of the initial view. The left edge is all sky.
    const planetPixels = async (time: number) => {
      await new Promise<void>((resolve, reject) => {
        video.onseeked = () => resolve()
        video.onerror = () => reject(video.error)
        video.currentTime = time
      })
      ctx.drawImage(video, 0, 0)
      return ctx.getImageData(240, 100, 160, 160).data
    }
    const url = URL.createObjectURL(blob)
    try {
      await new Promise<void>((resolve, reject) => {
        video.onloadedmetadata = () => resolve()
        video.onerror = () => reject(video.error)
        video.src = url
      })
      // Seek into each frame so the video has decoded before drawing it.
      const start = await planetPixels(0.02)
      const sky = ctx.getImageData(0, 0, 80, height).data
      const halfway = await planetPixels(0.52)
      // Red-channel thresholds tolerate small color shifts from lossy compression.
      const brightSkyPixels = sky.filter((red, i) => i % 4 === 0 && red > 30).length
      const changedPlanetPixels = start.filter(
        (red, i) => i % 4 === 0 && red > 40 && halfway[i] > 40 && Math.abs(red - halfway[i]) > 15,
      ).length
      return {
        cancellation,
        cancelledAt,
        turns,
        progress,
        brightSkyPixels,
        changedPlanetPixels,
        type: blob.type,
        width: video.videoWidth,
        height: video.videoHeight,
        duration: video.duration,
      }
    } finally {
      URL.revokeObjectURL(url)
    }
  })

  expect(result).toMatchObject({
    cancellation: 'AbortError',
    cancelledAt: 3,
    progress: 1,
    type: 'video/webm',
    width: 640,
    height: 360,
    duration: 1,
  })
  expect(result.turns).toEqual(Array.from({ length: 24 }, (_, i) => i / 24))
  expect(result.brightSkyPixels).toBeGreaterThan(3)
  expect(result.changedPlanetPixels).toBeGreaterThan(500)
})
