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

type ApiResponse<T> = { status: boolean; message?: string; error?: string; result?: T }

function receiptPath(cvPath: string) {
  const parsed = path.parse(cvPath)
  return path.join(parsed.dir, `${parsed.name}.published.json`)
}

async function readReceipt(cvPath: string): Promise<Receipt> {
  const file = receiptPath(cvPath)
  try {
    return JSON.parse(await readFile(file, 'utf8')) as Receipt
  } catch {
    throw new UsageError(`No ${path.basename(file)} next to the CV, so there is nothing published from it to change.`)
  }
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
    if (res.status === 429) throw new Error('Too many requests. Wait a minute and try again.')
    throw new Error(payload.message || payload.error || `Request failed with HTTP ${res.status}`)
  }
  return payload.result as T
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
    await call('DELETE', `/${encodeURIComponent(receipt.id)}`, undefined, receipt.editToken)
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
    await call('PUT', `/${encodeURIComponent(receipt.id)}`, body, receipt.editToken)
    console.log(`Updated: ${receipt.url}`)
    return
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
