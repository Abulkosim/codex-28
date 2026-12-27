import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  original,
  initial,
  encodeProject,
  decodeProject,
  parseProject,
  randomWorld,
  rollPalette,
} from '../src/world.ts'

test('editable links preserve non-Latin names and exact camera settings', () => {
  const p = {
    world: { ...original, name: 'Yulduz ✨ موازي' },
    view: { yaw: -0.123, pitch: 0.33, zoom: 1.3 },
  }
  const code = encodeProject(p)
  assert.match(code, /^[a-zA-Z0-9_-]+$/)
  assert.deepEqual(decodeProject(code), p)
})
test('randomized planets differ and remain editable', () => {
  let w = original
  for (let i = 0; i < 200; i++) {
    const next = randomWorld(w)
    assert.notEqual(w.name, next.name)
    assert.notEqual(w.kind, next.kind)
    assert.notDeepEqual(next.colors, rollPalette(next))
    assert.deepEqual(parseProject({ ...initial, world: next }).world, next)
    w = next
  }
})
test('rejects invalid projects before sending settings to the renderer', () => {
  for (const bad of [
    { kind: 'none' },
    { seed: -1 },
    { moons: 77 },
    { name: '   ' },
    { name: 'x'.repeat(43) },
    { colors: ['#ccc'] },
    { tilt: '7' },
    { detail: NaN },
    { stars: Infinity },
    { tint: 'red' },
    { rings: 0 },
  ]) {
    assert.throws(() => parseProject({ ...initial, world: { ...original, ...bad } }))
  }
  for (const bad of [{ zoom: 0 }, { pitch: -2 }, { yaw: null }, { zoom: 3.1 }]) {
    assert.throws(() => parseProject({ ...initial, view: { ...initial.view, ...bad } }))
  }
  assert.throws(() => decodeProject('!broken'))
  assert.throws(() => decodeProject('A'.repeat(10000)))
})
