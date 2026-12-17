import { describe, expect, test } from 'bun:test'
import { CVContentSchema } from './cv'

describe('CVContentSchema', () => {
  test('fills defaults for drafts saved before newer sections existed', () => {
    const parsed = CVContentSchema.parse({
      template: 'modern',
      data: { personal: { fullName: 'Jane Doe' }, experience: [] },
    })

    expect(parsed.data.personal.email).toBe('')
    expect(parsed.data.certificates).toEqual([])
    expect(parsed.data.projects).toEqual([])
  })

  test('rejects content the templates cannot render', () => {
    expect(CVContentSchema.safeParse({ template: 'modern', data: { experience: 'oops' } }).success).toBe(false)
    expect(CVContentSchema.safeParse({ template: 'unknown', data: {} }).success).toBe(false)
  })

  test('rejects oversized fields', () => {
    const result = CVContentSchema.safeParse({
      template: 'ats',
      data: { summary: 'x'.repeat(3001) },
    })
    expect(result.success).toBe(false)
  })

  test('drops unknown keys', () => {
    const parsed = CVContentSchema.parse({ template: 'ats', data: {}, extra: 1 })
    expect('extra' in parsed).toBe(false)
  })
})
