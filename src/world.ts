import { validShot, type Shot } from './shot.ts'
export const kinds = ['gas', 'rocky', 'ice', 'ocean', 'lava'] as const
export type Kind = (typeof kinds)[number]
export const labels: Record<Kind, string> = {
  gas: 'Gas giant',
  rocky: 'Rocky',
  ice: 'Ice',
  ocean: 'Ocean',
  lava: 'Lava',
}
export type Colors = [string, string, string]
export type World = {
  name: string
  seed: number
  kind: Kind
  colors: Colors
  detail: number
  turbulence: number
  atmosphere: number
  tilt: number
  rings: boolean
  ringSize: number
  ringDensity: number
  ringColor: string
  moons: number
  light: number
  lightAngle: number
  stars: number
  dust: number
  tint: string
  speed: number
}
export type View = { yaw: number; pitch: number; zoom: number; x?: number; y?: number }
export type Project = { world: World; view: View; shot?: Shot }
export const presets: Record<Kind, Colors[]> = {
  gas: [
    ['#682d22', '#dc8054', '#ffe2b8'],
    ['#342536', '#ce7b95', '#ffd8ca'],
    ['#162c43', '#4489a8', '#c6ebe4'],
    ['#291f48', '#8868b2', '#ffe1c3'],
    ['#422e1a', '#bd914a', '#fff7dc'],
    ['#2e2838', '#877e77', '#f2ecdf'],
  ],
  rocky: [
    ['#3f211a', '#b95e3a', '#ffca8b'],
    ['#191720', '#77747c', '#ece4dc'],
    ['#2d2939', '#96667b', '#f1b490'],
    ['#192422', '#6d8473', '#e3dcb4'],
  ],
  ice: [
    ['#193561', '#6cb6da', '#effaff'],
    ['#2f4460', '#909eb6', '#f7ead4'],
    ['#332357', '#958ada', '#ffebff'],
    ['#0d3e43', '#51b6b4', '#d1f9fa'],
  ],
  ocean: [
    ['#07214e', '#108591', '#b6c077'],
    ['#132a4b', '#3c7399', '#edbd89'],
    ['#0c3547', '#208e83', '#bbdbb2'],
    ['#121d39', '#65569b', '#d59bbc'],
  ],
  lava: [
    ['#150f14', '#e04313', '#ffcb50'],
    ['#140d17', '#d7375b', '#ffbf7f'],
    ['#11121f', '#1466b4', '#55f8ff'],
    ['#1f1225', '#ad2997', '#ffa6f1'],
  ],
}
export const original: World = {
  name: 'Aurelia',
  seed: 7318,
  kind: 'gas',
  colors: presets.gas[0],
  detail: 70,
  turbulence: 45,
  atmosphere: 40,
  tilt: 19,
  rings: true,
  ringSize: 60,
  ringDensity: 75,
  ringColor: '#e3c9ae',
  moons: 1,
  light: 75,
  lightAngle: -35,
  stars: 55,
  dust: 55,
  tint: '#849cc2',
  speed: 20,
}
export const home: View = { yaw: 0, pitch: 0, zoom: 1 }
export const initial = { world: original, view: home }
export const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))
function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)]
}
function range(a: number, b: number) {
  return Math.floor(a + Math.random() * (b - a + 1))
}
export function rollPalette(world: World): Colors {
  return pick(presets[world.kind].filter((p) => p.join() !== world.colors.join()))
}
const names = [
  'Calypso',
  'Odessa',
  'Elara',
  'Thalos',
  'Amalthea',
  'Vespyr',
  'Triton',
  'Ione',
  'Halcyon',
  'Vela',
  'Oberon',
  'Nereid',
  'Rhea',
  'Cygnus',
  'Elysia',
  'Azura',
  'Meridian',
  'Borealis',
  'Lysithea',
  'Aster',
  'Nysa',
  'Solara',
  'Dione',
  'Aether',
  'Aquila',
  'Lyra',
  'Zephyr',
  'Tethys',
  'Ceres',
  'Talos',
  'Callisto',
  'Oriel',
]
export function randomWorld(current: World): World {
  const kind = pick(kinds.filter((k) => k !== current.kind))
  const colors = pick(presets[kind])
  return {
    ...original,
    kind,
    colors,
    name: pick(names.filter((n) => n !== current.name)),
    seed: range(1, 999999),
    detail: range(40, 89),
    turbulence: range(20, 80),
    atmosphere: range(15, 70),
    tilt: range(-38, 38),
    rings: kind === 'gas' || Math.random() > 0.44,
    ringSize: range(25, 80),
    ringDensity: range(40, 87),
    ringColor: pick([colors[2], original.ringColor, '#ccd3e0']),
    moons: range(0, 3),
    lightAngle: pick([range(-58, -10), range(-168, -118)]),
    tint: pick([colors[1], original.tint]),
    stars: range(30, 78),
    dust: range(25, 68),
    speed: current.speed,
  }
}

export function isHex(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)
}
const bounds: Partial<Record<keyof World, [number, number]>> = {
  seed: [0, 999999],
  moons: [0, 3],
  tilt: [-60, 60],
  lightAngle: [-180, 180],
}
export function parseProject(data: unknown): Project {
  const { world: w, view: v } = data as Project
  const fail = () => {
    throw new Error('Invalid planet file')
  }
  if (
    !w ||
    !v ||
    typeof w.name !== 'string' ||
    !w.name.trim() ||
    Array.from(w.name).length > 42 ||
    !kinds.includes(w.kind) ||
    typeof w.rings !== 'boolean' ||
    !isHex(w.ringColor) ||
    !isHex(w.tint) ||
    !Array.isArray(w.colors) ||
    w.colors.length !== 3 ||
    !w.colors.every(isHex)
  )
    fail()
  const world = { ...original }
  for (const key of Object.keys(original) as (keyof World)[]) {
    const value = w[key]
    const [min, max] = bounds[key] ?? [0, 100]
    if (
      typeof original[key] === 'number' &&
      (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
    )
      fail()
    Object.assign(world, { [key]: value })
  }
  const { yaw, pitch, zoom } = v
  if (
    ![yaw, pitch, zoom].every(Number.isFinite) ||
    Math.abs(pitch) > 1.5 ||
    Math.abs(yaw) > 7 ||
    zoom < 0.4 ||
    zoom > 3
  )
    fail()
  const shot = (data as Project).shot
  return { world, view: { yaw, pitch, zoom }, ...(shot !== undefined ? { shot: validShot(shot) } : {}) }
}
export function encodeProject(project: Project) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(project))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}
export function decodeProject(code: string) {
  if (code.length > 8192) throw new Error('Invalid planet link')
  const bytes = Uint8Array.from(atob(code.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
    c.charCodeAt(0),
  )
  return parseProject(JSON.parse(new TextDecoder().decode(bytes)))
}
