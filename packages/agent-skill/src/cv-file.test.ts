import { describe, expect, test } from 'bun:test'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { UsageError, loadCVFile, loadProfilePhoto, toContent } from './cv-file'

const example = path.join(import.meta.dirname, '../skill/examples/example-cv.json')

async function tempFile(name: string, body: string) {
  const dir = await mkdtemp(path.join(tmpdir(), 'cv-file-'))
  const file = path.join(dir, name)
  await writeFile(file, body)
  return file
}

describe('loadCVFile', () => {
  test('accepts the example CV shipped with the skill', async () => {
    const cv = await loadCVFile(example)
    expect(cv.template).toBe('modern')
    expect(cv.data.experience).toHaveLength(2)
  })

  test('fills defaults for a minimal file', async () => {
    const file = await tempFile('cv.json', JSON.stringify({ template: 'ats', data: {} }))
    const cv = await loadCVFile(file)
    expect(cv.title).toBe('CV')
    expect(cv.data.personal.fullName).toBe('')
    expect(toContent(cv)).toEqual({ template: 'ats', data: cv.data })
  })

  test('lists every field that is wrong', async () => {
    const file = await tempFile(
      'cv.json',
      JSON.stringify({ template: 'fancy', data: { experience: [{ role: 'x' }] } }),
    )
    const error = await loadCVFile(file).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(UsageError)
    expect((error as Error).message).toContain('template')
    expect((error as Error).message).toContain('data.experience.0.id')
  })

  test('reports invalid JSON and missing files', async () => {
    const file = await tempFile('cv.json', '{oops')
    await expect(loadCVFile(file)).rejects.toThrow('not valid JSON')
    await expect(loadCVFile(path.join(tmpdir(), 'no-such-cv.json'))).rejects.toThrow("Can't read")
  })
})

describe('loadProfilePhoto', () => {
  const withPhoto = async (photo: string) => {
    const cv = await loadCVFile(example)
    cv.data.personal.profilePhoto = photo
    return toContent(cv)
  }

  test('no photo gives no data URL', async () => {
    expect(await loadProfilePhoto(await withPhoto(''), example)).toEqual({ dataUrl: '' })
  })

  test('reads a file next to the CV', async () => {
    const cvPath = await tempFile('cv.json', '{}')
    await writeFile(path.join(path.dirname(cvPath), 'me.png'), Buffer.from([137, 80, 78, 71]))
    const { dataUrl, warning } = await loadProfilePhoto(await withPhoto('me.png'), cvPath)
    expect(warning).toBeUndefined()
    expect(dataUrl).toBe('data:image/png;base64,iVBORw==')
  })

  test('skips a missing file or an unknown type with a warning', async () => {
    const missing = await loadProfilePhoto(await withPhoto('nope.png'), example)
    expect(missing.dataUrl).toBe('')
    expect(missing.warning).toContain('Profile photo skipped')

    const cvPath = await tempFile('cv.json', '{}')
    await writeFile(path.join(path.dirname(cvPath), 'me.txt'), 'hello')
    const text = await loadProfilePhoto(await withPhoto('me.txt'), cvPath)
    expect(text.dataUrl).toBe('')
    expect(text.warning).toContain('not an image')
  })

  test('downloads a photo URL', async () => {
    const server = Bun.serve({
      port: 0,
      fetch: () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } }),
    })
    try {
      const { dataUrl } = await loadProfilePhoto(await withPhoto(`http://localhost:${server.port}/me.jpg`), example)
      expect(dataUrl).toBe('data:image/jpeg;base64,AQID')
    } finally {
      server.stop(true)
    }
  })
})
