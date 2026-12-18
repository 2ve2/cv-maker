import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { CVContentSchema, CV_TITLE_MAX, type CVContent } from '@cv-maker/shared'
import { z } from 'zod'

/**
 * The file the agent writes: the same `{ template, data }` content the site
 * stores, plus the title shown in the gallery and used as the PDF name.
 */
export const CVFileSchema = CVContentSchema.extend({
  title: z.string().trim().min(1).max(CV_TITLE_MAX).default('CV'),
})

export type CVFile = z.infer<typeof CVFileSchema>

export class UsageError extends Error {}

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
 * Turns `personal.profilePhoto` into a data URL so the headless browser can
 * draw it without network or file access. Accepts a path (relative to the CV
 * file) or an http(s) URL. Returns a warning instead of failing.
 */
export async function inlineProfilePhoto(
  content: CVContent,
  cvFilePath: string,
): Promise<{ content: CVContent; warning?: string }> {
  const photo = content.data.personal.profilePhoto.trim()
  if (!photo || photo.startsWith('data:')) return { content }

  const withPhoto = (dataUrl: string): CVContent => ({
    ...content,
    data: { ...content.data, personal: { ...content.data.personal, profilePhoto: dataUrl } },
  })
  const withoutPhoto = withPhoto('')

  try {
    if (/^https?:\/\//i.test(photo)) {
      const res = await fetch(photo)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const type = res.headers.get('content-type')?.split(';')[0] || 'image/jpeg'
      if (!type.startsWith('image/')) throw new Error(`not an image (${type})`)
      const bytes = Buffer.from(await res.arrayBuffer())
      return { content: withPhoto(`data:${type};base64,${bytes.toString('base64')}`) }
    }

    const photoPath = path.resolve(path.dirname(cvFilePath), photo)
    const type = IMAGE_TYPES[path.extname(photoPath).toLowerCase()]
    if (!type) throw new Error('unsupported image type')
    const bytes = await readFile(photoPath)
    return { content: withPhoto(`data:${type};base64,${bytes.toString('base64')}`) }
  } catch (e) {
    return {
      content: withoutPhoto,
      warning: `Profile photo skipped (${photo}): ${(e as Error).message}`,
    }
  }
}
