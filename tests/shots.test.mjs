import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultShot, frameAt, movement, dimensions, frames, movements } from '../src/shot.ts'
import { initial, home, parseProject, encodeProject, decodeProject } from '../src/world.ts'

test('projects preserve crops and movement while original files keep working', () => {
  assert.deepEqual(parseProject(initial), initial)
  const p = {
    ...initial,
    shot: {
      ...defaultShot,
      ...movement('Flyby', defaultShot.frame),
      fps: 60,
      seconds: 20,
      reverse: true,
    },
  }
  assert.deepEqual(decodeProject(encodeProject(p)), p)
  for (const patch of [
    { fps: 999 },
    { ratio: '0:0' },
    { size: 88888 },
    { move: 'other' },
    { frame: { x: -0.8, y: 0, zoom: 2 } },
    { end: { x: 0, y: 1, zoom: 0 } },
    { seconds: Infinity },
    { reverse: 1 },
    { transparent: 'no' },
  ]) {
    assert.throws(() => parseProject({ ...p, shot: { ...p.shot, ...patch } }))
  }
})
test('all video dimensions are even and all shots land at the requested crop', () => {
  for (const ratio of frames) {
    for (const size of [1280, 1920]) {
      const { width, height } = dimensions(ratio, size)
      assert.equal(Math.max(width, height), size)
      assert.equal((width % 2) + (height % 2), 0)
    }
  }
  for (const name of movements) {
    const shot = { ...defaultShot, ...movement(name, defaultShot.frame) }
    const start = frameAt(home, shot, 0),
      end = frameAt(home, shot, 1)
    for (const key of ['x', 'y', 'zoom']) {
      assert.equal(start[key], shot.frame[key])
      assert.ok(Math.abs(end[key] - shot.end[key]) < 1e-8)
    }
    if (name === 'Turntable') assert.equal(end.yaw - start.yaw, Math.PI * 2)
    assert.equal(frameAt(home, { ...shot, reverse: true }, 1).yaw, -end.yaw)
  }
})
