import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  // Load only the production renderer and encoder, without the live studio preview.
  await page.route('/', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }))
  await page.goto('/')
})

for (const [format, fps] of [
  ['webm', 24],
  ['mp4', 30],
] as const) {
  test(`cancel and retry a playable ${format} planet loop at ${fps} fps`, async ({ page }) => {
    if (format === 'mp4') {
      const supported = await page.evaluate(async () => {
        if (typeof VideoEncoder === 'undefined') return false
        for (const codec of ['avc1.42401f', 'avc1.64001f']) {
          const config = { codec, width: 640, height: 360, framerate: 30, bitrate: 1_500_000 }
          if ((await VideoEncoder.isConfigSupported(config)).supported) return true
        }
        return false
      })
      test.skip(!supported, 'The browser has no native H.264 encoder.')
    }
    const result = await page.evaluate(
      async ({ format, fps }) => {
        const load = <T>(path: string): Promise<T> => import(path)
        const { compose } = await load<typeof import('../src/engine/render')>('/src/engine/render.ts')
        const { initial } = await load<typeof import('../src/world')>('/src/world.ts')
        const { exportMotion, supportsMotion } =
          await load<typeof import('../src/motion')>('/src/motion.ts')
        const width = 640,
          height = 360
        const render = compose(initial, width, height)
        const supported = await supportsMotion(format, width, height, fps)
        // Leave the default WebM and 24 fps values implicit.
        const settings = format === 'mp4' ? { format, fps } : {}
        const options = { width, height, seconds: 1, render, ...settings }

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
        const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext(
          '2d',
          {
            willReadFrequently: true,
          },
        )!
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
            supported,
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
      },
      { format, fps },
    )

    expect(result).toMatchObject({
      supported: true,
      cancellation: 'AbortError',
      cancelledAt: 3,
      progress: 1,
      type: `video/${format}`,
      width: 640,
      height: 360,
      duration: 1,
    })
    expect(result.turns).toEqual(Array.from({ length: fps }, (_, i) => i / fps))
    expect(result.brightSkyPixels).toBeGreaterThan(3)
    expect(result.changedPlanetPixels).toBeGreaterThan(500)
  })
}

test('60 fps export validates settings and handles missing encoders before rendering', async ({
  page,
}) => {
  const result = await page.evaluate(async () => {
    const path = '/src/motion.ts'
    const { supportsMotion, exportMotion }: typeof import('../src/motion') = await import(path)
    const width = 320,
      height = 180
    const canvas = Object.assign(document.createElement('canvas'), { width, height })
    const ctx = canvas.getContext('2d')!
    let frames = 0
    const options = {
      width,
      height,
      seconds: 0.25,
      fps: 60,
      signal: new AbortController().signal,
      onProgress() {},
      render(turn: number) {
        frames++
        ctx.fillRect(turn * width, 0, 10, height)
        return canvas
      },
    }
    const supported = await supportsMotion('webm', width, height, 60)
    const clip = await exportMotion(options)
    const invalidSize = await supportsMotion('mp4', width + 1, height, 60)
    const invalidRate = await supportsMotion('webm', width, height, 0)
    const error = (changes: Partial<Parameters<typeof exportMotion>[0]>) =>
      exportMotion({ ...options, ...changes }).then(
        () => 'completed',
        (e) => e.name,
      )
    const sizeError = await error({ format: 'mp4', height: height + 1 })
    const rateError = await error({ fps: 120 })
    const cancelled = await error({ signal: AbortSignal.abort() })
    Object.defineProperty(window, 'VideoEncoder', { value: undefined })
    const missing = await supportsMotion('mp4', width, height, 60)
    const unavailable = await exportMotion({ ...options, format: 'mp4' }).then(
      () => 'completed',
      (e) => e.message,
    )
    return {
      supported,
      type: clip.type,
      frames,
      invalidSize,
      invalidRate,
      sizeError,
      rateError,
      cancelled,
      missing,
      unavailable,
    }
  })
  expect(result).toEqual({
    supported: true,
    type: 'video/webm',
    frames: 15,
    invalidSize: false,
    invalidRate: false,
    sizeError: 'RangeError',
    rateError: 'RangeError',
    cancelled: 'AbortError',
    missing: false,
    unavailable: expect.stringContaining('H.264'),
  })
})
