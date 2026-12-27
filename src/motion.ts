import {
  BufferTarget,
  CanvasSource,
  getFirstEncodableVideoCodec,
  Output,
  QUALITY_VERY_HIGH,
  WebMOutputFormat,
} from 'mediabunny'

const fps = 24
const quality = QUALITY_VERY_HIGH

type MotionOptions = {
  width: number
  height: number
  seconds: number
  /** Paint the requested fraction of a revolution into the same canvas each time. */
  render: (turn: number) => HTMLCanvasElement
  onProgress: (fraction: number) => void
  signal: AbortSignal
}

async function selectCodec(width: number, height: number) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') return null
  return getFirstEncodableVideoCodec(['vp9', 'vp8'], { width, height, frameRate: fps, quality })
}

export async function supportsMotion(): Promise<boolean> {
  return Boolean(await selectCodec(1280, 720).catch(() => null))
}

export async function exportMotion({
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
  const output = new Output({ format: new WebMOutputFormat(), target })

  // Allow cancellation even when waiting on a busy encoder or flushing the final frames.
  let abort!: () => void
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason)
  })
  const waitFor = <T>(task: Promise<T>) => Promise.race([task, cancelled])
  signal.addEventListener('abort', abort, { once: true })
  try {
    const codec = await waitFor(selectCodec(width, height))
    if (!codec) throw new Error('WebM export is unavailable. Try Chrome or Edge on HTTPS or localhost.')

    const canvas = render(0)
    signal.throwIfAborted()
    if (canvas.width !== width || canvas.height !== height) {
      throw new Error('The canvas size does not match the video resolution.')
    }
    const source = new CanvasSource(canvas, { codec, quality, latencyMode: 'quality' })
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
    return new Blob([target.buffer], { type: 'video/webm' })
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel()
    throw error
  } finally {
    signal.removeEventListener('abort', abort)
  }
}
