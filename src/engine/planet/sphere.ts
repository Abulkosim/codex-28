// A right-handed, Y-up UV sphere. The center of the map is on +Z.
// Each pole triangle gets its own tip to avoid spanning the longitude seam.
export function sphere() {
  const slices = 192,
    stacks = 96
  const count = (stacks - 1) * (slices + 1) + 2 * slices
  const position = new Float32Array(count * 3)
  const tangent = new Float32Array(count * 4)
  const uv = new Float32Array(count * 2)
  const indices = new Uint16Array(6 * slices * (stacks - 1))
  let next = 0
  function vertex(u: number, v: number) {
    const id = next++
    const longitude = (u === 1 ? -0.5 : u - 0.5) * 2 * Math.PI
    const radius = v === 0 || v === 1 ? 0 : Math.sin(v * Math.PI)
    const c = Math.cos(longitude),
      s = Math.sin(longitude)
    position.set([s * radius, Math.cos(v * Math.PI), c * radius], id * 3)
    // The PNG starts at the north pole. In glTF its V increases downward,
    // while normal-map green points north along cross(normal, tangent).
    tangent.set([c, 0, -s, 1], id * 4)
    uv.set([u, v], id * 2)
    return id
  }
  let offset = 0
  const face = (a: number, b: number, c: number) => {
    indices[offset++] = a
    indices[offset++] = b
    indices[offset++] = c
  }
  for (let j = 1; j < stacks; j++) {
    for (let i = 0; i <= slices; i++) vertex(i / slices, j / stacks)
  }
  for (let i = 0; i < slices; i++) {
    const u = (i + 0.5) / slices
    face(vertex(u, 0), i, i + 1)
    let a = i
    for (let j = 1; j < stacks - 1; j++) {
      const b = a + slices + 1
      face(a, b, a + 1)
      face(a + 1, b, b + 1)
      a = b
    }
    face(a, vertex(u, 1), a + 1)
  }
  return { position, normal: position.slice(), tangent, uv, indices }
}
