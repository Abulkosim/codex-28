import { useEffect, useRef, useState, type ReactNode, type CSSProperties } from 'react'
import { Check, Dice5, Earth, Orbit, Pencil, RefreshCw, Shuffle, Sun, X } from 'lucide-react'
import { kinds, labels, presets, rollPalette, clamp, isHex, type World, type Colors } from './world'

export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="dialog-content">
        <header className="row">
          <h2>{title}</h2>
          <button aria-label="Close" title="Close" onClick={close} className="icon">
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

type SliderKey =
  | 'detail'
  | 'turbulence'
  | 'atmosphere'
  | 'tilt'
  | 'ringSize'
  | 'ringDensity'
  | 'moons'
  | 'light'
  | 'lightAngle'
  | 'stars'
  | 'dust'
  | 'speed'
type Change = (update: Partial<World>, group?: string) => void
function Slider({
  world,
  change,
  num,
  label,
  start = 0,
  end = 100,
  suffix = '%',
}: {
  world: World
  change: Change
  num: SliderKey
  label: string
  start?: number
  end?: number
  suffix?: string
}) {
  const value = world[num]
  return (
    <label className="slider">
      <span className="row">
        {label}
        <span className="readout">
          {value}
          {suffix}
        </span>
      </span>
      <input
        type="range"
        aria-label={label}
        value={value}
        min={start}
        max={end}
        style={{ '--pct': ((value - start) / (end - start)) * 100 + '%' } as CSSProperties}
        onChange={(e) => change({ [num]: e.currentTarget.valueAsNumber }, num)}
      />
    </label>
  )
}
function Seed({ world, change }: { world: World; change: Change }) {
  const [edit, set] = useState<string | null>(null)
  return (
    <div className="row seed">
      <label htmlFor="seed">Seed</label>
      <div>
        <span>#</span>
        <input
          id="seed"
          inputMode="numeric"
          maxLength={6}
          value={edit ?? world.seed}
          onFocus={(e) => e.target.select()}
          onChange={(e) => set(e.target.value.replace(/\D/g, ''))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') {
              set(null)
              e.currentTarget.value = String(world.seed)
              e.currentTarget.blur()
            }
          }}
          onBlur={(e) => {
            if (e.target.value) change({ seed: Number(e.target.value) })
            set(null)
          }}
        />
        <button
          className="icon"
          aria-label="New seed"
          title="New seed"
          onClick={() =>
            change({ seed: (world.seed + 1 + Math.floor(Math.random() * 999999)) % 1000000 })
          }
        >
          <RefreshCw />
        </button>
      </div>
    </div>
  )
}

type ColorTarget = { label: string; value: string; update: (color: string, group?: string) => void }
function ColorEditor({ target, done }: { target: ColorTarget; done: () => void }) {
  const [value, set] = useState(target.value)
  const [hex, edit] = useState(value)
  function update(color: string) {
    edit(color)
    if (isHex(color)) {
      set(color)
      target.update(color, target.label)
    }
  }
  return (
    <Modal title={target.label} close={done}>
      <div className="color-editor">
        <label style={{ backgroundColor: value }}>
          Pick a color
          <input
            type="color"
            aria-label="Pick a color"
            value={value}
            onChange={(e) => update(e.target.value)}
          />
        </label>
        <input
          className="text"
          aria-label="Hex code"
          type="text"
          maxLength={7}
          value={hex}
          spellCheck={false}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => update(e.target.value)}
          onBlur={() => edit(value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && isHex(hex)) done()
          }}
        />
      </div>
      <div className="palette-choices">
        {[
          '#fff3d9',
          '#d1b595',
          '#e89760',
          '#d14728',
          '#862f3b',
          '#451e1a',
          '#f3becb',
          '#b07698',
          '#8f80be',
          '#5689bf',
          '#367f8c',
          '#235061',
          '#a4dac1',
          '#739b74',
          '#48643c',
          '#fbfbff',
          '#888b98',
          '#1a1a22',
        ].map((color) => (
          <button
            key={color}
            style={{ backgroundColor: color }}
            aria-label={color}
            onClick={() => update(color)}
          >
            {color === value && <Check />}
          </button>
        ))}
      </div>
      <div className="row">
        <button className="secondary" onClick={() => update(target.value)}>
          Restore
        </button>
        <button className="primary" onClick={done}>
          Done
        </button>
      </div>
    </Modal>
  )
}
const icons = import.meta.glob<string>('./assets/types/*.webp', { eager: true, import: 'default' })
const tabs = ['Surface', 'Orbit', 'Scene'] as const
export function Inspector({
  world,
  change,
  randomize,
}: {
  world: World
  change: Change
  randomize: () => void
}) {
  const [tab, setTab] = useState<(typeof tabs)[number]>('Surface')
  const [color, pick] = useState<ColorTarget | null>(null)
  function swatch(target: ColorTarget) {
    return (
      <button
        key={target.label}
        aria-label={target.label}
        title={target.label + ' · ' + target.value.toUpperCase()}
        className="swatch"
        style={{ backgroundColor: target.value }}
        onClick={() => pick(target)}
      >
        <Pencil />
      </button>
    )
  }
  const slide = (num: SliderKey, label: string, start?: number, end?: number, suffix?: string) => (
    <Slider {...{ world, change, num, label, start, end, suffix }} />
  )
  const scroller = useRef<HTMLDivElement>(null)
  return (
    <aside className="inspector glass" aria-label="Customize world">
      <div className="tabs" role="group" aria-label="Settings">
        {tabs.map((name, i) => {
          const Icon = [Earth, Orbit, Sun][i]
          return (
            <button
              key={name}
              aria-pressed={name === tab}
              onClick={() => {
                setTab(name)
                scroller.current!.scrollTop = 0
              }}
            >
              <Icon />
              {name}
            </button>
          )
        })}
      </div>
      <div className="panel-body" ref={scroller}>
        {tab === 'Surface' && (
          <>
            <section>
              <div className="row">
                Planet type<span className="muted">{labels[world.kind]}</span>
              </div>
              <div className="types">
                {kinds.map((k) => (
                  <button
                    key={k}
                    aria-label={labels[k]}
                    aria-pressed={world.kind === k}
                    title={labels[k]}
                    onClick={() => {
                      if (k !== world.kind) change({ kind: k, colors: presets[k][0] })
                    }}
                  >
                    <img src={icons['./assets/types/' + k + '.webp']} alt="" />
                  </button>
                ))}
              </div>
            </section>
            <section className="palette">
              <div className="row">
                Color palette
                <button
                  className="icon small"
                  title="Shuffle colors"
                  aria-label="Shuffle colors"
                  onClick={() => change({ colors: rollPalette(world) })}
                >
                  <Shuffle />
                </button>
              </div>
              <div className="swatches">
                {world.colors.map((value, i) =>
                  swatch({
                    label: ['Shadow color', 'Midtone color', 'Highlight color'][i],
                    value,
                    update: (hex, g) => {
                      const colors = [...world.colors] as Colors
                      colors[i] = hex
                      change({ colors }, g)
                    },
                  }),
                )}
              </div>
            </section>
            <div className="sliders">
              {slide('detail', 'Detail')}
              {slide('turbulence', world.kind === 'gas' ? 'Turbulence' : 'Distortion')}
              {slide('atmosphere', 'Atmosphere')}
            </div>
            <Seed {...{ world, change }} />
          </>
        )}
        {tab === 'Orbit' && (
          <>
            <div className="row">
              Rings
              <button
                type="button"
                role="switch"
                aria-label="Rings"
                aria-checked={world.rings}
                className="toggle"
                onClick={() => change({ rings: !world.rings })}
              />
            </div>
            <fieldset className="sliders" disabled={!world.rings}>
              <div className="row">
                Ring color
                {swatch({
                  label: 'Ring color',
                  value: world.ringColor,
                  update: (ringColor, g) => change({ ringColor }, g),
                })}
              </div>
              {slide('ringSize', 'Ring width')}
              {slide('ringDensity', 'Ring density')}
            </fieldset>
            <div className="sliders line-above">
              {slide('tilt', 'Axial tilt', -60, 60, '°')}
              {slide('moons', 'Moons', 0, 3, '')}
              {slide('speed', 'Rotation speed', 1)}
            </div>
          </>
        )}
        {tab === 'Scene' && (
          <>
            <div className="sliders">
              <h3>Lighting</h3>
              {slide('light', 'Brightness')}
              {slide('lightAngle', 'Sun angle', -180, 180, '°')}
            </div>
            <div className="sliders line-above">
              <h3>Deep space</h3>
              <div className="row">
                Nebula color
                {swatch({
                  label: 'Nebula color',
                  value: world.tint,
                  update: (tint, g) => change({ tint }, g),
                })}
              </div>
              {slide('dust', 'Nebula')}
              {slide('stars', 'Stars')}
            </div>
          </>
        )}
      </div>
      <footer>
        <button
          aria-label="Randomize"
          className="secondary random"
          onClick={randomize}
          title="Randomize planet (R)"
        >
          <Dice5 />
          Randomize<kbd>R</kbd>
        </button>
      </footer>
      {color && <ColorEditor target={color} done={() => pick(null)} />}
    </aside>
  )
}

export function ZoomField({ zoom, update }: { zoom: number; update: (zoom: number) => void }) {
  const [value, set] = useState<string | null>(null)
  return (
    <input
      aria-label="Zoom percentage"
      title="Zoom percentage"
      className="zoom"
      inputMode="numeric"
      value={value ?? Math.round(zoom * 100) + '%'}
      onFocus={(e) => {
        set(String(Math.round(zoom * 100)))
        e.target.select()
      }}
      maxLength={3}
      onChange={(e) => set(e.target.value.replace(/\D/g, ''))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
      onBlur={() => {
        if (value) update(clamp(Number(value) / 100, 0.4, 3))
        set(null)
      }}
    />
  )
}
