import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { copyFile, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

/**
 * Runs publish.ts as the agent would, against a stand-in for the backend
 * that answers like /api/projects (same status codes and response shape).
 */
const projects = new Map<string, { token: string; body: { title: string } }>()
let nextId = 1

const reply = (status: number, body: object) => Response.json(body, { status })

const server = Bun.serve({
  port: 0,
  async fetch(req) {
    const url = new URL(req.url)
    const id = url.pathname.replace(/^\/api\/projects\/?/, '')
    const token = req.headers.get('authorization')?.replace(/^Bearer /, '')
    if (req.method === 'POST' && !id) {
      const project = { id: `p${nextId++}`, token: `token-${crypto.randomUUID()}`, body: await req.json() }
      projects.set(project.id, project)
      return reply(201, { status: true, result: { project: { id: project.id }, editToken: project.token } })
    }
    const project = projects.get(id)
    if (!project) return reply(404, { status: false, error: 'Project not found' })
    if (!token) return reply(401, { status: false, error: 'Edit token required' })
    if (token !== project.token) return reply(403, { status: false, error: "You can't edit this CV" })
    if (req.method === 'PUT') {
      project.body = await req.json()
      return reply(200, { status: true, result: { project: { id } } })
    }
    projects.delete(id)
    return reply(200, { status: true, result: null })
  },
})

afterAll(() => server.stop(true))

// PUBLISH_SCRIPT=<built skill>/scripts/publish.mjs runs the same tests on
// the shipped script, with Node.
const script = process.env.PUBLISH_SCRIPT ?? path.join(import.meta.dirname, 'publish.ts')
const runtime = process.env.PUBLISH_SCRIPT ? 'node' : 'bun'
const example = path.join(import.meta.dirname, '../skill/examples/example-cv.json')
let dir = ''
let cvPath = ''
const receiptPath = () => path.join(dir, 'cv.published.json')
const readReceipt = async () => JSON.parse(await readFile(receiptPath(), 'utf8'))

async function run(...args: string[]) {
  const proc = Bun.spawn([runtime, script, ...args], {
    env: { ...process.env, CV_MAKER_API_URL: `http://localhost:${server.port}`, CV_MAKER_SITE_URL: 'https://cv.test' },
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  return { code, output: out + err }
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'publish-'))
  cvPath = path.join(dir, 'cv.json')
  await copyFile(example, cvPath)
})

describe('publish.mjs', () => {
  test('publish sends the CV and keeps the edit token next to it', async () => {
    const { code, output } = await run('publish', cvPath)
    expect(code).toBe(0)
    const receipt = await readReceipt()
    expect(output).toContain(`Published: https://cv.test/cv/${receipt.id}`)
    expect(projects.get(receipt.id)?.token).toBe(receipt.editToken)
    expect(projects.get(receipt.id)?.body.title).toBe('Jane Doe - Backend Engineer')
    if (process.platform !== 'win32') expect((await stat(receiptPath())).mode & 0o777).toBe(0o600)
  })

  test('publishing the same file twice is refused', async () => {
    await run('publish', cvPath)
    const { code, output } = await run('publish', cvPath)
    expect(code).toBe(1)
    expect(output).toContain('already published')
  })

  test('update replaces the published CV', async () => {
    await run('publish', cvPath)
    const cv = JSON.parse(await readFile(cvPath, 'utf8'))
    await writeFile(cvPath, JSON.stringify({ ...cv, title: 'New title' }))
    const { code } = await run('update', cvPath)
    expect(code).toBe(0)
    expect(projects.get((await readReceipt()).id)?.body.title).toBe('New title')
  })

  test('a wrong edit token is explained', async () => {
    await run('publish', cvPath)
    await writeFile(receiptPath(), JSON.stringify({ ...(await readReceipt()), editToken: 'wrong' }))
    const { code, output } = await run('update', cvPath)
    expect(code).toBe(1)
    expect(output).toContain("doesn't match")
  })

  test('delete takes it down and forgets the token, even if already gone', async () => {
    await run('publish', cvPath)
    const { id } = await readReceipt()
    expect((await run('delete', cvPath)).code).toBe(0)
    expect(projects.has(id)).toBe(false)
    await expect(stat(receiptPath())).rejects.toThrow()

    await run('publish', cvPath)
    projects.clear()
    const { code, output } = await run('delete', cvPath)
    expect(code).toBe(0)
    expect(output).toContain('no longer published')
  })

  test('update and delete need a published file', async () => {
    const { code, output } = await run('update', cvPath)
    expect(code).toBe(1)
    expect(output).toContain('nothing published')
  })

  test('a local profile photo is refused before anything is sent', async () => {
    const cv = JSON.parse(await readFile(cvPath, 'utf8'))
    cv.data.personal.profilePhoto = 'me.png'
    await writeFile(cvPath, JSON.stringify(cv))
    const before = projects.size
    const { code, output } = await run('publish', cvPath)
    expect(code).toBe(1)
    expect(output).toContain('https:// URL')
    expect(projects.size).toBe(before)
  })
})
