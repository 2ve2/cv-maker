import { useEffect, useState, useCallback } from 'react'
import { type CVDocument, emptyCV } from '@/types/cv'

const STORAGE_KEY = 'cv_maker_current'
/** Id of the published CV the current draft is editing, if any. */
const PUBLISHED_ID_KEY = 'cv_maker_published_id'

function readDraft(): CVDocument {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return emptyCV()
    const stored = JSON.parse(raw) as Partial<CVDocument>
    const base = emptyCV()
    // Merge section by section so drafts from older versions gain new fields.
    return {
      ...base,
      ...stored,
      data: {
        ...base.data,
        ...stored.data,
        personal: { ...base.data.personal, ...stored.data?.personal },
      },
    }
  } catch (e) {
    console.error('Failed to parse stored CV, starting fresh:', e)
    return emptyCV()
  }
}

function readPublishedId(): string | null {
  try {
    return window.localStorage.getItem(PUBLISHED_ID_KEY)
  } catch {
    return null
  }
}

/** Snapshot of the stored draft, for pages that don't own the editor state. */
export function peekDraft() {
  return { doc: readDraft(), publishedId: readPublishedId() }
}

/** True when the draft has anything worth keeping. */
export function draftHasContent(doc: CVDocument): boolean {
  return JSON.stringify(doc.data) !== JSON.stringify(emptyCV().data)
}

/** Replaces the stored draft, e.g. to open a published CV in the editor. */
export function saveDraft(doc: CVDocument, publishedId: string | null) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(doc))
    if (publishedId) window.localStorage.setItem(PUBLISHED_ID_KEY, publishedId)
    else window.localStorage.removeItem(PUBLISHED_ID_KEY)
  } catch {
    // Storage unavailable: the editor falls back to an empty draft.
  }
}

export function useCVDocument() {
  const [doc, setDoc] = useState<CVDocument>(readDraft)
  const [publishedId, setPublishedId] = useState<string | null>(readPublishedId)

  useEffect(() => {
    saveDraft(doc, publishedId)
  }, [doc, publishedId])

  const update = useCallback((updater: (d: CVDocument) => CVDocument) => {
    setDoc((prev) => updater(prev))
  }, [])

  const reset = useCallback(() => {
    setDoc(emptyCV())
    setPublishedId(null)
  }, [])

  return { doc, setDoc, update, reset, publishedId, setPublishedId }
}
