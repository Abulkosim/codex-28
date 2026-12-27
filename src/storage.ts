import { initial, decodeProject, parseProject, type Project } from './world'
export type Snapshot = { id: string; project: Project; thumbnail: string; saved: number }
const galleryKey = 'orbit.gallery.1'
const embedded = document.querySelector<HTMLMetaElement>('meta[name="orbit-world"]')?.content
const draftKey = 'orbit.draft.1' + (embedded ? '.' + embedded : '')
export function readGallery(): Snapshot[] {
  const list = JSON.parse(localStorage.getItem(galleryKey) ?? '[]') as Snapshot[]
  return list.map((s) => {
    if (typeof s.id !== 'string' || !s.thumbnail.startsWith('data:image/') || !Number.isFinite(s.saved))
      throw Error('Bad snapshot')
    return { ...s, project: parseProject(s.project) }
  })
}
export function writeGallery(snapshots: Snapshot[]) {
  localStorage.setItem(galleryKey, JSON.stringify(snapshots))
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
      project: initial,
      issue: 'Couldn’t restore the last session. Export a project file to keep your edits.',
    }
  }
}
