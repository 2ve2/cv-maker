/**
 * Edit tokens for CVs published from this browser. The API returns a token
 * once, on publish; holding it is what allows updating or deleting the CV.
 */

const STORAGE_KEY = 'cv_maker_edit_tokens'

function readAll(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

function writeAll(tokens: Record<string, string>) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tokens))
  } catch {
    // Storage unavailable (private mode, quota): editing just won't persist.
  }
}

export const editTokens = {
  get(id: string): string | null {
    return readAll()[id] ?? null
  },
  set(id: string, token: string) {
    writeAll({ ...readAll(), [id]: token })
  },
  remove(id: string) {
    const { [id]: _removed, ...rest } = readAll()
    void _removed
    writeAll(rest)
  },
  ids(): Set<string> {
    return new Set(Object.keys(readAll()))
  },
}
