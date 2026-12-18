import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { CVContentSchema, CV_TITLE_MAX, type CVContent } from '@cv-maker/shared'
import { z } from 'zod'
import { UsageError } from './cli'

/**
 * The file the agent writes: the same `{ template, data }` content the site
 * stores, plus the title shown in the gallery and used as the PDF name.
 */
export const CVFileSchema = CVContentSchema.extend({
  title: z.string().trim().min(1).max(CV_TITLE_MAX).default('CV'),
})

export type CVFile = z.infer<typeof CVFileSchema>

export { UsageError }

export async function loadCVFile(filePath: string): Promise<CVFile> {
  let raw: string
  try {
    raw = await readFile(filePath, 'utf8')
  } catch {
    throw new UsageError(`Can't read ${filePath}.`)
  }

  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch (e) {
    throw new UsageError(`${filePath} is not valid JSON: ${(e as Error).message}`)
  }

  const parsed = CVFileSchema.safeParse(json)
  if (!parsed.success) {
    const lines = parsed.error.issues.map(
      (issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`,
    )
    throw new UsageError(`${filePath} does not match the CV format:\n${lines.join('\n')}`)
  }
  return parsed.data
}

export function toContent(file: CVFile): CVContent {
  return { template: file.template, data: file.data }
}

const IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
}

/**
 * Reads `personal.profilePhoto` into a data URL so the headless browser can
 * draw it without network or file access. Accepts a path (relative to the CV
 * file) or an http(s) URL. The data URL is handed to the page separately,
 * because it is longer than the photo field allows. Returns a warning
 * instead of failing.
 */
export async function loadProfilePhoto(
  content: CVContent,
  cvFilePath: string,
): Promise<{ dataUrl: string; warning?: string }> {
  const photo = content.data.personal.profilePhoto.trim()
  if (!photo) return { dataUrl: '' }
  if (photo.startsWith('data:image/')) return { dataUrl: photo }

  try {
    let type: string
    let bytes: Buffer
    if (/^https?:\/\//i.test(photo)) {
      const res = await fetch(photo, { signal: AbortSignal.timeout(15000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      type = res.headers.get('content-type')?.split(';')[0].trim() || ''
      // Some hosts send images as application/octet-stream.
      if (!type.startsWith('image/')) {
        type = IMAGE_TYPES[path.extname(new URL(photo).pathname).toLowerCase()] ?? type
      }
      bytes = Buffer.from(await res.arrayBuffer())
    } else {
      const photoPath = path.resolve(path.dirname(cvFilePath), photo)
      type = IMAGE_TYPES[path.extname(photoPath).toLowerCase()] ?? ''
      bytes = await readFile(photoPath)
    }
    if (!type.startsWith('image/')) throw new Error(`not an image (${type || 'unknown type'})`)
    return { dataUrl: `data:${type};base64,${bytes.toString('base64')}` }
  } catch (e) {
    return { dataUrl: '', warning: `Profile photo skipped (${photo}): ${(e as Error).message}` }
  }
}
