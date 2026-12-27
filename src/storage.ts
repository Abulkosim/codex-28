import { initial, decodeProject, parseProject, type Project } from './world'
export type Snapshot = { id: string; project: Project; thumbnail: string; saved: number }
const galleryKey = 'orbit.gallery.1'
const embedded = document.querySelector<HTMLMetaElement>('meta[name="orbit-world"]')?.content
const draftKey = 'orbit.draft.1' + (embedded ? '.' + embedded : '')
export function readGallery(): Snapshot[] {
  const list = JSON.parse(localStorage.getItem(galleryKey) ?? '[]') as Snapshot[]
  return list.map((s) => {
    if (
      typeof s.id !== 'string' ||
      (s.thumbnail !== '' && !s.thumbnail.startsWith('data:image/')) ||
      !Number.isFinite(s.saved)
    )
      throw Error('Bad snapshot')
    return { ...s, project: parseProject(s.project) }
  })
}
export function writeGallery(snapshots: Snapshot[]) {
  // Keep the recent thumbnails hot without spending the storage quota on artwork.
  let chars = 0
  const compact = snapshots.map((s) => {
    chars += s.thumbnail.length
    return chars > 1250000 ? { ...s, thumbnail: '' } : s
  })
  localStorage.setItem(galleryKey, JSON.stringify(compact))
}
export function saveDraft(project: Project) {
  localStorage.setItem(draftKey, JSON.stringify(project))
}
export function readDraft(): { project: Project; issue?: string } {
  if (location.hash.startsWith('#world=')) {
    try {
      return { project: decodeProject(location.hash.slice(7)) }
    } catch {
      return { project: initial, issue: 'This link is incomplete. Open a world from your library.' }
    }
  }
  try {
    const raw = localStorage.getItem(draftKey)
    return {
      project: raw ? parseProject(JSON.parse(raw)) : embedded ? decodeProject(embedded) : initial,
    }
  } catch {
    return {
      project: embedded ? decodeProject(embedded) : initial,
      issue: 'Local drafts unavailable. Export a project file to keep your edits.',
    }
  }
}

export function backup(list: Snapshot[]) {
  const worlds = list.map(({ saved, project }) => ({ saved, project }))
  return new Blob([JSON.stringify({ format: 'orbit-library', worlds })], { type: 'application/json' })
}
export function restoreBackup(current: Snapshot[], worlds: unknown): Snapshot[] {
  if (!Array.isArray(worlds) || worlds.length === 0 || worlds.length > 5000)
    throw Error('Invalid library')
  const known = new Set(current.map((s) => JSON.stringify(s.project)))
  const restored: Snapshot[] = []
  const now = Date.now()
  for (const item of worlds) {
    const project = parseProject(item.project)
    const key = JSON.stringify(project)
    if (known.has(key)) continue
    known.add(key)
    const saved =
      Number.isSafeInteger(item.saved) && item.saved >= 0 && item.saved <= now ? item.saved : now
    restored.push({ id: 'restored-' + now + '-' + restored.length, project, saved, thumbnail: '' })
  }
  return [...current, ...restored].sort((a, b) => b.saved - a.saved)
}
