import { readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { UsageError, loadCVFile, toContent } from './cv-file'

const API_URL = (process.env.CV_MAKER_API_URL || 'https://api.cv.lord2ve.tech').replace(/\/+$/, '')
const SITE_URL = (process.env.CV_MAKER_SITE_URL || 'https://cv.lord2ve.tech').replace(/\/+$/, '')

const USAGE = `Usage:
  node publish.mjs publish <cv.json>   Publish the CV to the public gallery on ${SITE_URL}
  node publish.mjs update  <cv.json>   Replace a CV published from this file
  node publish.mjs delete  <cv.json>   Remove a CV published from this file

After publishing, the CV's id and edit token are kept next to the CV file in
<name>.published.json. Update and delete need that file.`

type Receipt = { id: string; url: string; editToken: string }

class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

type ApiResponse<T> = { status: boolean; message?: string; error?: string; result?: T }

function receiptPath(cvPath: string) {
  const parsed = path.parse(cvPath)
  return path.join(parsed.dir, `${parsed.name}.published.json`)
}

/** The receipt saved next to the CV, or null if there is none. */
async function findReceipt(cvPath: string): Promise<Receipt | null> {
  const file = receiptPath(cvPath)
  let raw: string
  try {
    raw = await readFile(file, 'utf8')
  } catch {
    return null
  }
  try {
    const receipt = JSON.parse(raw) as Receipt
    if (receipt.id && receipt.url && receipt.editToken) return receipt
  } catch {
    // fall through
  }
  throw new UsageError(`${path.basename(file)} is damaged: it needs "id", "url" and "editToken".`)
}

async function readReceipt(cvPath: string): Promise<Receipt> {
  const receipt = await findReceipt(cvPath)
  if (!receipt) {
    throw new UsageError(
      `No ${path.basename(receiptPath(cvPath))} next to the CV, so there is nothing published from it to change.`,
    )
  }
  return receipt
}

async function call<T>(method: string, route: string, body?: unknown, token?: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_URL}/api/projects${route}`, {
      method,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch (e) {
    throw new Error(`Can't reach ${API_URL}: ${(e as Error).message}`)
  }

  const payload = (await res.json().catch(() => ({}))) as ApiResponse<T>
  if (!res.ok || !payload.status) {
    if (res.status === 429) throw new ApiError('Too many requests. Wait a minute and try again.', 429)
    throw new ApiError(payload.message || payload.error || `Request failed with HTTP ${res.status}`, res.status)
  }
  return payload.result as T
}

/** Says what a failed update or delete means for the CV file's receipt. */
function explain(e: unknown, receipt: Receipt): unknown {
  if (!(e instanceof ApiError)) return e
  if (e.status === 404) {
    return new UsageError(`${receipt.url} is no longer on the site. Delete the .published.json file to publish this CV again.`)
  }
  if (e.status === 401 || e.status === 403) {
    return new UsageError(`The edit token in the .published.json file doesn't match ${receipt.url}, so it can't be changed from here.`)
  }
  return e
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { help: { type: 'boolean', short: 'h' } },
  })
  const [command, file] = positionals
  if (values.help || !file || !['publish', 'update', 'delete'].includes(command)) {
    console.log(USAGE)
    process.exit(values.help ? 0 : 1)
  }
  const cvPath = path.resolve(file)

  if (command === 'delete') {
    const receipt = await readReceipt(cvPath)
    try {
      await call('DELETE', `/${encodeURIComponent(receipt.id)}`, undefined, receipt.editToken)
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw explain(e, receipt)
    }
    await rm(receiptPath(cvPath), { force: true })
    console.log(`Deleted: ${receipt.url} is no longer published.`)
    return
  }

  const cv = await loadCVFile(cvPath)
  if (cv.data.personal.profilePhoto && !/^https:\/\//i.test(cv.data.personal.profilePhoto)) {
    throw new UsageError('A published CV can only use a profile photo at an https:// URL. Use a URL or leave profilePhoto empty.')
  }
  const body = { title: cv.title, content: toContent(cv) }

  if (command === 'update') {
    const receipt = await readReceipt(cvPath)
    await call('PUT', `/${encodeURIComponent(receipt.id)}`, body, receipt.editToken).catch((e) => {
      throw explain(e, receipt)
    })
    console.log(`Updated: ${receipt.url}`)
    return
  }

  // Publishing again would make a second public copy and lose the first
  // one's edit token, leaving it impossible to change or remove.
  const existing = await findReceipt(cvPath)
  if (existing) {
    throw new UsageError(
      `This CV is already published at ${existing.url}.\nUse "update" to change it, or "delete" to take it down first.`,
    )
  }

  const created = await call<{ project: { id: string }; editToken: string }>('POST', '', body)
  const receipt: Receipt = {
    id: created.project.id,
    url: `${SITE_URL}/cv/${created.project.id}`,
    editToken: created.editToken,
  }
  await writeFile(receiptPath(cvPath), `${JSON.stringify(receipt, null, 2)}\n`, { mode: 0o600 })
  console.log(`Published: ${receipt.url}`)
  console.log('Open the link to see the CV and download it as a PDF.')
  console.log(`The edit token is saved in ${receiptPath(cvPath)}; keep it to update or delete this CV.`)
}

main().catch((e: unknown) => {
  console.error(e instanceof UsageError ? e.message : `Error: ${(e as Error).message}`)
  process.exit(1)
})
