import { describe, expect, test } from 'bun:test'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'

const root = path.join(import.meta.dirname, '..')
const readJson = async (file: string) => JSON.parse(await readFile(path.join(root, file), 'utf8'))

const pkg = await readJson('skill/package.json')
const lock = await readJson('skill/package-lock.json')
const deps: Record<string, string> = pkg.dependencies

/** Packages imported by the files that ship in the skill. */
async function shippedImports(): Promise<Set<string>> {
  const files = [
    ...(await readdir(path.join(root, 'src')))
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .map((f) => path.join(root, 'src', f)),
    path.join(root, 'renderer/main.tsx'),
  ]
  const templates = path.join(root, '../../apps/frontend/src/components/templates')
  for (const f of await readdir(templates)) {
    if (/\.tsx?$/.test(f) && !f.includes('.test.')) files.push(path.join(templates, f))
  }
  files.push(path.join(root, '../shared/src/cv.ts'))

  const found = new Set<string>()
  for (const file of files) {
    const source = await readFile(file, 'utf8')
    const statics = source.matchAll(/^import\s+(type\s)?[^;]*?\bfrom\s+'([^']+)'/gm)
    const dynamics = source.matchAll(/\bimport\(\s*'([^']+)'\s*\)/g)
    const specifiers = [
      ...[...statics].filter(([, type]) => !type).map(([, , specifier]) => specifier), // type imports are removed when the skill is built
      ...[...dynamics].map(([, specifier]) => specifier),
    ]
    for (const specifier of specifiers) {
      if (specifier.startsWith('.') || specifier.startsWith('node:')) continue
      if (specifier.startsWith('@/') || specifier === '@cv-maker/shared') continue // copied into the skill
      const name = specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]
      found.add(name)
    }
  }
  return found
}

describe('skill/package.json', () => {
  test('pins every library to an exact version', () => {
    expect(Object.keys(deps).length).toBeGreaterThan(0)
    for (const [name, version] of Object.entries(deps)) {
      expect(`${name}@${version}`).toMatch(/@\d+\.\d+\.\d+$/)
    }
    expect(pkg.devDependencies).toBeUndefined()
  })

  test('package-lock.json matches it', () => {
    expect(lock.lockfileVersion).toBe(3)
    expect(lock.packages[''].dependencies).toEqual(deps)
    for (const [name, version] of Object.entries(deps)) {
      expect(`${name}@${lock.packages[`node_modules/${name}`]?.version}`).toBe(`${name}@${version}`)
    }
    type Entry = { resolved?: string; inBundle?: boolean }
    for (const [key, entry] of Object.entries(lock.packages as Record<string, Entry>)) {
      // Packages shipped inside another package's tarball have no URL of their own.
      if (key === '' || entry.inBundle) continue
      expect(entry.resolved ?? '').toStartWith('https://registry.npmjs.org/')
    }
  })

  test('lists every library the shipped code imports', async () => {
    const imports = await shippedImports()
    // JSX compiles to imports of react/jsx-runtime.
    imports.add('react')
    // Run by the build on the user's machine rather than imported.
    imports.add('@tailwindcss/cli')
    imports.add('tailwindcss')
    expect([...imports].sort()).toEqual(Object.keys(deps).sort())
  })
})
