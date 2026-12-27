import {
  BufferTarget,
  CanvasSource,
  canEncodeVideo,
  Mp4OutputFormat,
  Output,
  Quality,
  QUALITY_VERY_HIGH,
  type VideoEncodingConfig,
  WebMOutputFormat,
} from 'mediabunny'

export type MotionFormat = 'webm' | 'mp4'

type MotionOptions = {
  format?: MotionFormat
  fps?: number
  width: number
  height: number
  seconds: number
  /** Paint the requested fraction of a revolution into the same canvas each time. */
  render: (turn: number) => HTMLCanvasElement
  onProgress: (fraction: number) => void
  signal: AbortSignal
}

async function selectEncoding(format: MotionFormat, width: number, height: number, fps: number) {
  if (format !== 'webm' && format !== 'mp4') throw new RangeError('Choose WebM or MP4.')
  if (![24, 30, 60].includes(fps)) throw new RangeError('Choose 24, 30 or 60 frames per second.')
  if (![width, height].every((size) => Number.isInteger(size) && size > 0 && size <= 1920)) {
    throw new RangeError('Choose a video width and height between 1 and 1920 pixels.')
  }
  if (format === 'mp4' && (width % 2 || height % 2)) {
    throw new RangeError('H.264 video needs an even width and height.')
  }
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null

  // About 12 Mbps for 1080p24. Consecutive frames share more detail at higher rates.
  const bitrate = Math.round(width * height * 6 * Math.sqrt(fps / 24))
  const quality = new Quality({ bitrate: Math.max(500_000, bitrate) })
  const candidates: VideoEncodingConfig[] = []
  if (format === 'mp4') {
    // H.264 levels limit both 16×16 blocks per frame and blocks per second.
    // At 60 fps, 720p and 1080p need levels 3.2 and 4.2 respectively.
    const blocks = Math.ceil(width / 16) * Math.ceil(height / 16)
    const [standard, highRate] = blocks <= 3600 ? [31, 32] : blocks <= 8192 ? [40, 42] : [50, 51]
    const level = fps === 60 ? highRate : standard
    // Constrained Baseline avoids WebKit's High profile encoder stalls.
    for (const profile of ['4240', '6400']) {
      const fullCodecString = `avc1.${profile}${level.toString(16)}`
      candidates.push({ codec: 'avc', fullCodecString, quality })
    }
  } else {
    candidates.push({ codec: 'vp9', quality: QUALITY_VERY_HIGH }, { codec: 'vp8', quality })
  }
  for (const { codec, ...options } of candidates) {
    const config = { ...options, latencyMode: 'quality' as const }
    if (await canEncodeVideo(codec, { ...config, width, height, frameRate: fps })) {
      return { codec, ...config }
    }
  }
  return null
}

export async function supportsMotion(
  format: MotionFormat = 'webm',
  width = 1280,
  height = 720,
  fps = 24,
): Promise<boolean> {
  return Boolean(await selectEncoding(format, width, height, fps).catch(() => null))
}

export async function exportMotion({
  format = 'webm',
  fps = 24,
  width,
  height,
  seconds,
  render,
  onProgress,
  signal,
}: MotionOptions): Promise<Blob> {
  signal.throwIfAborted()
  const frames = seconds * fps
  if (!Number.isSafeInteger(frames) || frames <= 0) throw new RangeError('Invalid video duration.')

  const target = new BufferTarget()
  const container = format === 'mp4' ? new Mp4OutputFormat() : new WebMOutputFormat()
  const output = new Output({ format: container, target })

  // Allow cancellation even when waiting on a busy encoder or flushing the final frames.
  let abort!: () => void
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason)
  })
  const waitFor = <T>(task: Promise<T>) => Promise.race([task, cancelled])
  signal.addEventListener('abort', abort, { once: true })
  try {
    const config = await waitFor(selectEncoding(format, width, height, fps))
    if (!config) {
      throw new Error(
        format === 'mp4'
          ? 'H.264 encoding is unavailable for these settings. Try WebM or a lower resolution.'
          : 'WebM export is unavailable. Try Chrome or Edge on HTTPS or localhost.',
      )
    }

    const canvas = render(0)
    signal.throwIfAborted()
    if (canvas.width !== width || canvas.height !== height) {
      throw new Error('The canvas size does not match the video resolution.')
    }
    const source = new CanvasSource(canvas, config)
    output.addVideoTrack(source, { frameRate: fps })
    await waitFor(output.start())

    // Use frame indices for both angle and time. A slow render never drops frames,
    // and the last frame sits exactly one angular step before the first.
    let lastYield = performance.now()
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted()
      if (i > 0 && render(i / frames) !== canvas) {
        throw new Error('The video renderer must reuse its canvas.')
      }
      await waitFor(source.add(i / fps, 1 / fps))
      onProgress((0.99 * (i + 1)) / frames)
      // Yield to UI events even when the encoder accepts many frames synchronously.
      if (!document.hidden && performance.now() - lastYield >= 32) {
        await waitFor(new Promise((resolve) => setTimeout(resolve, 0)))
        lastYield = performance.now()
      }
    }
    signal.throwIfAborted()
    await waitFor(output.finalize())
    signal.throwIfAborted()
    if (!target.buffer?.byteLength) throw new Error('The video encoder returned an empty file.')
    onProgress(1)
    signal.throwIfAborted()
    return new Blob([target.buffer], { type: container.mimeType })
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel()
    throw error
  } finally {
    signal.removeEventListener('abort', abort)
  }
}
