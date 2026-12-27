import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Check, Film, Image, Link2, Orbit, Layers, FileJson } from 'lucide-react'
import { Modal } from './Controls'
import { Framer } from './Framer'
import { defaultShot, frames, frameAt, dimensions, movement, movements, type Shot } from './shot'
import type { MotionFormat } from './motion'
import { encodeProject, type Project } from './world'
import { compose } from './engine/render'
import { portable, shareFile, download } from './download'

const formats = ['Image', 'Video', '3D', 'Project'] as const
const notes = {
  Turntable: 'One seamless rotation. Drag to move the planet in every frame.',
  Drift: 'A slow pan across the frame. Drag to change the start and end positions.',
  Flyby: 'A close pass over the surface. Set the start and end framing below the preview.',
  Reveal: 'Pull back from the horizon. Adjust the start and end scale to change the distance.',
  Custom: 'Set a start and end crop. The camera eases between them while the planet turns.',
}
type Props = { project: Project; close: (next: Project) => void }
export function ExportDialog({ project, close }: Props) {
  const [shot, setShot] = useState(project.shot ?? defaultShot)
  const [format, setFormat] = useState<(typeof formats)[number]>('Image')
  const [codecs, setCodecs] = useState<MotionFormat[] | null>(null)
  const [codec, encode] = useState<MotionFormat>('mp4')
  const [asset, output] = useState('model')
  const [mapSize, mapResolution] = useState(2048)
  const [bake, allowBake] = useState<boolean | null>(null)
  const [progress, busy] = useState<number | null>(null)
  const [error, fail] = useState('')
  const [copied, copy] = useState(false)
  const [manual, reveal] = useState(false)
  const [complete, success] = useState(false)
  const cancel = useRef<AbortController | null>(null)
  const motion = format === 'Video',
    image = format === 'Image',
    maps = format === '3D',
    framed = motion || image
  const size = motion ? Math.min(shot.size, 1920) : shot.size
  const { width, height } = dimensions(shot.ratio, size)
  const bundle = shot === (project.shot ?? defaultShot) ? project : { ...project, shot }
  const link = location.href.split('#')[0] + '#world=' + encodeProject(bundle)
  const container = codecs?.includes(codec) ? codec : (codecs?.[0] ?? codec)
  const model = asset === 'model'
  const label = maps
    ? model
      ? 'GLB'
      : 'texture pack'
    : motion
      ? container === 'mp4'
        ? 'MP4'
        : 'WebM'
      : image
        ? 'PNG'
        : 'project'
  const disabled = Boolean((motion && !codecs?.length) || (maps && !bake))
  useEffect(() => () => cancel.current?.abort(), [])
  useEffect(() => {
    if (!motion) return
    let active = true
    setCodecs(null)
    import('./motion')
      .then(async (m) => {
        const list: MotionFormat[] = ['mp4', 'webm']
        const support = await Promise.all(list.map((f) => m.supportsMotion(f, width, height, shot.fps)))
        if (active) setCodecs(list.filter((_, i) => support[i]))
      })
      .catch(() => {
        if (active) setCodecs([])
      })
    return () => {
      active = false
    }
  }, [motion, width, height, shot.fps])
  useEffect(() => {
    if (maps && bake === null)
      import('./engine/maps').then((m) => allowBake(m.supportsMaps())).catch(() => allowBake(false))
  }, [maps, bake])
  useEffect(() => {
    success(false)
    fail('')
    copy(false)
    reveal(false)
  }, [shot, codec, mapSize, asset, format])
  function change(update: Partial<Shot>) {
    setShot((s) => ({ ...s, ...update }))
  }

  async function start() {
    if (cancel.current || disabled) return
    const token = new AbortController()
    cancel.current = token
    busy(0)
    fail('')
    success(false)
    const name = project.world.name.replace(/[^\p{L}\p{N}_ -]+/gu, '').trim() || 'Planet'
    try {
      await new Promise((resolve) => setTimeout(resolve, 30))
      token.signal.throwIfAborted()
      let blob: Blob
      let extension: string
      if (motion) {
        const { exportMotion } = await import('./motion')
        const render = compose(project, width, height)
        // Closed loops omit the duplicate last frame. Open shots land on the end crop.
        const count = shot.seconds * shot.fps
        const end = shot.move === 'Turntable' ? 1 : count / (count - 1)
        blob = await exportMotion({
          format: container,
          width,
          height,
          fps: shot.fps,
          seconds: shot.seconds,
          signal: token.signal,
          onProgress: busy,
          render: (t) => render(0, frameAt(project.view, shot, Math.min(t * end, 1))),
        })
        extension = container
      } else if (image) {
        const canvas = compose(
          project,
          width,
          height,
          shot.transparent,
        )(0, frameAt(project.view, shot, 0, false))
        const bytes = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
        if (!bytes) throw new Error('Image unavailable')
        blob = bytes
        extension = 'png'
      } else if (maps && model) {
        const { planetModel } = await import('./engine/model')
        blob = await planetModel(project.world, mapSize, busy, token.signal)
        extension = 'glb'
      } else if (maps) {
        const { texturePack } = await import('./engine/maps')
        blob = await texturePack(project.world, mapSize, busy, token.signal)
        extension = 'textures.zip'
      } else {
        blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' })
        extension = 'orbit.json'
      }
      token.signal.throwIfAborted()
      download(blob, name + '.' + extension)
      success(true)
    } catch {
      if (!token.signal.aborted)
        fail(
          maps
            ? 'Couldn’t bake the maps. Try 2K with WebGL 2 enabled.'
            : motion
              ? 'Video encoding stopped. Try another format or lower the frame rate.'
              : 'Couldn’t render this size. Try a lower resolution or export the project.',
        )
    } finally {
      cancel.current = null
      busy(null)
    }
  }
  return (
    <Modal
      title="Export"
      close={() => {
        if (cancel.current) cancel.current.abort()
        else close(bundle)
      }}
    >
      <div className="export-layout">
        <fieldset className="preview-group" disabled={progress !== null}>
          <Framer
            key={format}
            project={project}
            editable={framed}
            locked={progress !== null}
            motion={motion}
            shot={framed ? shot : defaultShot}
            change={change}
            onError={() => fail('Preview unavailable. You can still download the project.')}
          />
        </fieldset>
        <div className="delivery">
          <fieldset className="export-options" disabled={progress !== null}>
            <div className="segments">
              {formats.map((f, i) => {
                const Icon = [Image, Film, Layers, FileJson][i]
                return (
                  <button key={f} onClick={() => setFormat(f)} aria-pressed={f === format}>
                    <Icon />
                    {f}
                  </button>
                )
              })}
            </div>
            {framed ? (
              <div className={motion ? 'choices video-choices' : 'choices'}>
                <label className="row">
                  Frame
                  <select
                    aria-label="Frame"
                    value={shot.ratio}
                    onChange={(e) => change({ ratio: e.target.value as Shot['ratio'] })}
                  >
                    {frames.map((f, i) => (
                      <option value={f} key={f}>
                        {['Landscape', 'Portrait', 'Square', 'Social', 'Photo', 'Cinema'][i]} · {f}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="row">
                  Resolution
                  <select
                    aria-label="Resolution"
                    value={size}
                    onChange={(e) => change({ size: Number(e.target.value) as Shot['size'] })}
                  >
                    {(motion ? [1280, 1920] : [1280, 1920, 3840]).map((n) => {
                      const { width, height } = dimensions(shot.ratio, n)
                      return (
                        <option key={n} value={n}>
                          {width} × {height}
                        </option>
                      )
                    })}
                  </select>
                </label>
                {motion ? (
                  <>
                    <label className="row">
                      Motion
                      <select
                        aria-label="Motion"
                        value={shot.move}
                        onChange={(e) => change(movement(e.target.value as Shot['move'], shot.frame))}
                      >
                        {movements.map((m) => (
                          <option key={m}>{m}</option>
                        ))}
                      </select>
                    </label>
                    <label className="row">
                      Duration
                      <select
                        value={shot.seconds}
                        onChange={(e) => change({ seconds: Number(e.target.value) as Shot['seconds'] })}
                      >
                        {[4, 6, 12, 20].map((n) => (
                          <option key={n} value={n}>
                            {n} seconds
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="row">
                      Frame rate
                      <select
                        value={shot.fps}
                        onChange={(e) => change({ fps: Number(e.target.value) as Shot['fps'] })}
                      >
                        {[24, 30, 60].map((n) => (
                          <option key={n} value={n}>
                            {n} fps
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="row">
                      Format
                      <select
                        value={container}
                        onChange={(e) => encode(e.target.value as MotionFormat)}
                      >
                        <option value="mp4" disabled={!codecs?.includes('mp4')}>
                          MP4 · H.264
                        </option>
                        <option value="webm" disabled={!codecs?.includes('webm')}>
                          WebM
                        </option>
                      </select>
                    </label>
                    <div className="row setting">
                      Reverse spin
                      <button
                        className="toggle"
                        role="switch"
                        aria-label="Reverse spin"
                        aria-checked={shot.reverse}
                        onClick={() => change({ reverse: !shot.reverse })}
                      />
                    </div>
                    <p>
                      {codecs?.length === 0
                        ? 'Video needs WebCodecs and a compatible encoder. Try Chrome on HTTPS or localhost.'
                        : notes[shot.move]}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="row setting">
                      Transparent background
                      <button
                        className="toggle"
                        role="switch"
                        aria-label="Transparent background"
                        aria-checked={shot.transparent}
                        onClick={() => change({ transparent: !shot.transparent })}
                      />
                    </div>
                    <p>
                      {shot.transparent
                        ? 'Export the planet, rings and moons as a cutout for compositing.'
                        : 'The PNG includes the full sky. Drag the planet in the preview to make room for text.'}
                    </p>
                  </>
                )}
              </div>
            ) : maps ? (
              <div className="map-panel">
                <h3>{model ? 'Textured planet' : 'Surface textures'}</h3>
                <p>
                  {model
                    ? 'A sphere with embedded materials for Blender, game engines and the web.'
                    : 'Wrap these maps around a sphere in Blender or a game engine.'}{' '}
                  The surface excludes lighting, atmosphere, rings and moons.
                </p>
                <label className="row">
                  Format
                  <select value={asset} onChange={(e) => output(e.target.value)}>
                    <option value="model">3D model · GLB</option>
                    <option value="maps">Texture pack · ZIP</option>
                  </select>
                </label>
                <label className="row">
                  Resolution
                  <select
                    aria-label="Resolution"
                    value={mapSize}
                    onChange={(e) => mapResolution(Number(e.target.value))}
                  >
                    <option value="2048">2K · 2048 × 1024</option>
                    <option value="4096">4K · 4096 × 2048</option>
                  </select>
                </label>
                <div className="map-list">
                  {[
                    'Base color',
                    'Normal · OpenGL',
                    'Roughness',
                    ...(model ? [] : ['Height · 16-bit']),
                    ...(project.world.kind === 'lava' ? ['Emission'] : []),
                  ].map((t) => (
                    <span key={t}>
                      <Check />
                      {t}
                    </span>
                  ))}
                </div>
                <p>
                  {bake === false
                    ? 'Surface maps need WebGL 2. Try enabling hardware acceleration.'
                    : model
                      ? 'One glTF 2.0 file. Surface relief comes from the normal map.'
                      : 'ZIP with equirectangular PNGs and setup instructions.'}
                </p>
              </div>
            ) : (
              <div className="map-panel">
                <h3>Editable project</h3>
                <p>
                  Keep the planet, lighting, camera and shot settings together. Restore this file
                  through My worlds → Import.
                </p>
                <p>A project contains this world only. The rest of your library stays private.</p>
              </div>
            )}
          </fieldset>
          <div className="send">
            {error && <p role="alert">{error}</p>}
            {progress === null ? (
              <button className="primary full" disabled={disabled} onClick={start}>
                {complete ? <Check /> : <ArrowDownToLine />}
                {complete ? 'Download again' : 'Download ' + label}
              </button>
            ) : (
              <div role="status" className="rendering">
                <div className="row">
                  {maps
                    ? model
                      ? 'Building model'
                      : 'Baking textures'
                    : motion
                      ? 'Rendering video'
                      : 'Preparing download'}
                  <span>{(motion || maps) && Math.floor(progress * 100) + '%'}</span>
                </div>
                <div className="row progress">
                  <progress max={1} value={motion || maps ? progress : undefined} />
                  <button className="secondary" onClick={() => cancel.current?.abort()}>
                    Cancel
                  </button>
                </div>
                <p>Keep this tab open. Rendering runs on your device.</p>
              </div>
            )}
            {portable ? (
              <button
                className="copy full"
                disabled={progress !== null}
                onClick={() => shareFile(bundle)}
              >
                <Orbit />
                Save editable HTML
              </button>
            ) : (
              <button
                className="copy full"
                disabled={progress !== null}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link)
                    copy(true)
                    setTimeout(() => copy(false), 2400)
                  } catch {
                    reveal(true)
                  }
                }}
              >
                {copied ? <Check /> : <Link2 />}
                {copied ? 'Link copied' : 'Copy editable link'}
              </button>
            )}
            {manual && (
              <input
                className="text"
                readOnly
                value={link}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Editable link"
              />
            )}
          </div>
        </div>
      </div>
    </Modal>
  )
}
