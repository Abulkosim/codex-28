import { useId, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Check, Pipette, RotateCcw } from 'lucide-react'
import { Modal } from './Controls'
import { clamp, isHex } from './world'
import './color.css'

type ColorTarget = { label: string; value: string; update: (color: string, group?: string) => void }
type HSV = { h: number; s: number; v: number }
type Dropper = new () => { open(): Promise<{ sRGBHex: string }> }

const swatches = [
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
]

function parseHex(input: string) {
  const digits = input.trim().replace(/^#/, '')
  const hex = '#' + (digits.length === 3 ? digits.replace(/./g, '$&$&') : digits)
  return isHex(hex) ? hex.toLowerCase() : null
}

function toHSV(hex: string, fallbackHue = 0): HSV {
  const n = parseInt(hex.slice(1), 16)
  const r = n >> 16,
    g = (n >> 8) & 255,
    b = n & 255
  const max = Math.max(r, g, b)
  const range = max - Math.min(r, g, b)
  if (range === 0) return { h: fallbackHue, s: 0, v: (max * 100) / 255 }
  const sector = max === r ? (g - b) / range : max === g ? (b - r) / range + 2 : (r - g) / range + 4
  return {
    h: (sector * 60 + 360) % 360,
    s: (100 * range) / max,
    v: (max * 100) / 255,
  }
}

function toHex({ h, s, v }: HSV) {
  function channel(offset: number) {
    const k = (offset + h / 60) % 6
    const rgb = (v / 100) * (1 - (s / 100) * clamp(Math.min(k, 4 - k), 0, 1))
    return Math.round(255 * rgb)
      .toString(16)
      .padStart(2, '0')
  }
  return '#' + channel(5) + channel(3) + channel(1)
}

function Channel({
  name,
  value,
  max,
  update,
}: {
  name: string
  value: number
  max: number
  update: (n: number) => void
}) {
  const [empty, setEmpty] = useState(false)
  return (
    <label className="hsv-channel">
      {name[0]}
      <input
        aria-label={name}
        type="number"
        min={0}
        max={max}
        inputMode="numeric"
        value={empty ? '' : Math.round(value)}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={() => setEmpty(false)}
        onChange={(e) => {
          const n = e.currentTarget.valueAsNumber
          setEmpty(!Number.isFinite(n))
          if (Number.isFinite(n)) update(clamp(n, 0, max))
        }}
      />
      {max === 360 ? '°' : '%'}
    </label>
  )
}

export default function ColorEditor({ target, done }: { target: ColorTarget; done: () => void }) {
  const [hsv, setHSV] = useState(() => toHSV(target.value))
  const [hex, setHex] = useState(target.value)
  const [error, setError] = useState('')
  const [activeSwatch, setActiveSwatch] = useState(() =>
    Math.max(0, swatches.indexOf(target.value.toLowerCase())),
  )
  const hint = useId()
  const invalid = !parseHex(hex)
  const color = toHex(hsv)
  const EyeDropper = (window as Window & { EyeDropper?: Dropper }).EyeDropper

  function setColor(text: string) {
    setError('')
    setHex(text)
    const next = parseHex(text)
    if (next) setHSV(toHSV(next, hsv.h))
  }
  function adjust(values: Partial<HSV>) {
    const next = { ...hsv, ...values }
    setError('')
    setHSV(next)
    setHex(toHex(next))
  }
  function apply() {
    if (invalid) return
    if (color !== target.value.toLowerCase()) target.update(color)
    done()
  }
  async function sample() {
    if (!EyeDropper) return
    try {
      const result = await new EyeDropper().open()
      setColor(result.sRGBHex)
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        setError('Couldn’t sample that color. Try another spot.')
    }
  }
  function point(e: PointerEvent<HTMLDivElement>) {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect()
    adjust({
      s: clamp((100 * (e.clientX - left)) / width, 0, 100),
      v: clamp(100 * (1 - (e.clientY - top) / height), 0, 100),
    })
  }
  function navigateSwatches(e: KeyboardEvent<HTMLDivElement>) {
    const count = swatches.length
    const columns = count / 2
    const destinations: Record<string, number> = {
      ArrowLeft: activeSwatch - 1,
      ArrowRight: activeSwatch + 1,
      ArrowUp: activeSwatch - columns,
      ArrowDown: activeSwatch + columns,
      Home: 0,
      End: count - 1,
    }
    const index = destinations[e.key]
    if (index === undefined) return
    e.preventDefault()
    e.currentTarget.querySelectorAll('button')[(index + count) % count].focus()
  }
  function movePoint(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 10 : 1
    const moves: Record<string, Partial<HSV>> = {
      ArrowLeft: { s: clamp(hsv.s - step, 0, 100) },
      ArrowRight: { s: clamp(hsv.s + step, 0, 100) },
      ArrowUp: { v: clamp(hsv.v + step, 0, 100) },
      ArrowDown: { v: clamp(hsv.v - step, 0, 100) },
      Home: { s: 0 },
      End: { s: 100 },
      PageUp: { v: 100 },
      PageDown: { v: 0 },
    }
    if (moves[e.key]) {
      e.preventDefault()
      adjust(moves[e.key])
    }
  }

  return (
    <Modal title={target.label} close={done}>
      <div className="hsv-picker">
        <div className="hsv-gradients">
          <div
            className="hsv-plane"
            role="slider"
            aria-label="Saturation and value"
            tabIndex={0}
            aria-valuenow={Math.round(hsv.s)}
            aria-valuetext={Math.round(hsv.s) + '% saturation, ' + Math.round(hsv.v) + '% value'}
            aria-describedby={hint}
            style={{ backgroundColor: 'hsl(' + hsv.h + ' 100% 50%)' }}
            onPointerDown={(e) => {
              if (e.button !== 0 || !e.isPrimary) return
              e.currentTarget.focus({ preventScroll: true })
              e.currentTarget.setPointerCapture(e.pointerId)
              point(e)
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) point(e)
            }}
            onKeyDown={movePoint}
          >
            <i style={{ left: hsv.s + '%', top: 100 - hsv.v + '%', backgroundColor: color }} />
          </div>
          <span hidden id={hint}>
            Left and right arrows adjust saturation. Up and down arrows adjust value. Hold Shift for
            larger steps.
          </span>
          <input
            type="range"
            aria-label="Hue"
            className="hsv-hue"
            min={0}
            max={360}
            value={Math.round(hsv.h)}
            aria-valuetext={Math.round(hsv.h) + ' degrees'}
            onChange={(e) => adjust({ h: e.currentTarget.valueAsNumber })}
          />
        </div>
        <div className="hsv-values">
          <div className="hsv-row">
            <div className="hsv-preview">
              <button
                aria-label="Restore original color"
                title={'Original · ' + target.value.toUpperCase()}
                style={{ backgroundColor: target.value }}
                onClick={() => setColor(target.value)}
              >
                <RotateCcw />
              </button>
              <span
                role="img"
                aria-label={'Current color ' + color}
                title={'Current · ' + color.toUpperCase()}
                style={{ backgroundColor: color }}
              />
            </div>
            <input
              className="text hsv-hex"
              aria-label="Hex code"
              aria-invalid={invalid}
              value={hex}
              autoComplete="off"
              spellCheck={false}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setColor(e.currentTarget.value)}
              onBlur={() => {
                if (!invalid) setHex(color)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') apply()
              }}
            />
            {EyeDropper && (
              <button
                className="secondary hsv-dropper"
                onClick={sample}
                title="Pick a color from the screen"
                aria-label="Eyedropper"
              >
                <Pipette />
              </button>
            )}
          </div>
          {(invalid || error) && (
            <p className="hsv-error" role="alert">
              {invalid ? 'Use three or six hex digits, like #FF8844.' : error}
            </p>
          )}
          <div className="hsv-row">
            <Channel name="Hue" max={360} value={hsv.h} update={(h) => adjust({ h })} />
            <Channel name="Saturation" max={100} value={hsv.s} update={(s) => adjust({ s })} />
            <Channel name="Value" max={100} value={hsv.v} update={(v) => adjust({ v })} />
          </div>
        </div>
        <div
          className="hsv-swatches"
          role="toolbar"
          aria-label="Suggested colors"
          onKeyDown={navigateSwatches}
        >
          {swatches.map((c, index) => (
            <button
              key={c}
              tabIndex={index === activeSwatch ? 0 : -1}
              onFocus={() => setActiveSwatch(index)}
              style={{ backgroundColor: c }}
              title={c.toUpperCase()}
              aria-label={c}
              aria-pressed={c === color}
              onClick={() => setColor(c)}
            >
              {c === color && <Check />}
            </button>
          ))}
        </div>
        <div className="row hsv-actions">
          <button className="secondary" onClick={() => setColor(target.value)}>
            <RotateCcw />
            Restore
          </button>
          <button className="primary" onClick={apply} disabled={invalid}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  )
}
