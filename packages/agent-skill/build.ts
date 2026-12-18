/**
 * Builds the agent skill:
 *   dist/cv-maker/            the skill folder (SKILL.md at its root)
 *   dist/cv-maker-skill.zip   the same folder's contents, zipped for upload
 *
 * Nothing is bundled or minified. The TypeScript sources are copied as
 * JavaScript with only their type annotations removed (ts-blank-space), then
 * formatted with Prettier, so the shipped code reads like the code here,
 * comments included. The libraries
 * they use are listed, at exact versions, in skill/package.json and
 * skill/package-lock.json, and are installed from npm on the user's machine.
 */
import { $ } from 'bun'
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import * as prettier from 'prettier'
import { blankSourceFile } from 'ts-blank-space'
import ts from 'typescript'

const root = import.meta.dirname
const repo = path.join(root, '../..')
const templatesDir = path.join(repo, 'apps/frontend/src/components/templates')
const dist = path.join(root, 'dist')
const out = path.join(dist, 'cv-maker')
const zipPath = path.join(dist, 'cv-maker-skill.zip')

/** TypeScript source to JavaScript: the type annotations become spaces. */
function stripTypes(source: string, file: string): string {
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind)
  const errors: string[] = []
  const js = blankSourceFile(sourceFile, (node) => errors.push(node.getText(sourceFile)))
  if (errors.length) throw new Error(`${file}: can't remove types from:\n${errors.join('\n')}`)
  return js
}

/** Prettier settings matching how the repo's code is written. */
const PRETTIER = {
  parser: 'babel',
  semi: false,
  singleQuote: true,
  printWidth: 110,
  trailingComma: 'all',
} as const

/** Points imports at the shipped files, which carry their extension. */
function rewriteImports(js: string, file: string, map: Record<string, string>): string {
  return js.replace(/(from\s+|import\s*\(\s*)'([^']+)'/g, (match, prefix: string, specifier: string) => {
    if (specifier in map) return `${prefix}'${map[specifier]}'`
    if (specifier.startsWith('.')) throw new Error(`${file}: no mapping for import '${specifier}'`)
    return match
  })
}

/** Reads a text file with Unix line endings, whatever git checked out. */
const readText = async (file: string) => (await readFile(file, 'utf8')).replace(/\r\n/g, '\n')

async function convert(from: string, to: string, map: Record<string, string>) {
  const source = await readText(from)
  const js = await prettier.format(rewriteImports(stripTypes(source, from), from, map), PRETTIER)
  if (/\bimport\s+type\b|\bexport\s+type\b/.test(js)) throw new Error(`${from}: a type import was left in`)
  await mkdir(path.dirname(to), { recursive: true })
  await writeFile(to, js)
}

await rm(out, { recursive: true, force: true })
await rm(zipPath, { force: true })

// 1. The scripts the agent runs, plus the CV format they check files against.
const scripts = path.join(out, 'scripts')
const scriptImports = {
  './cli': './cli.mjs',
  './cv-file': './cv-file.mjs',
  './render-pdf-main': './render-pdf-main.mjs',
  './publish-main': './publish-main.mjs',
  './renderer-build': './renderer-build.mjs',
  '@cv-maker/shared': './cv-schema.mjs',
}
for (const name of ['render-pdf', 'render-pdf-main', 'publish', 'publish-main', 'cli', 'cv-file', 'renderer-build']) {
  await convert(path.join(root, 'src', `${name}.ts`), path.join(scripts, `${name}.mjs`), scriptImports)
}
await convert(path.join(repo, 'packages/shared/src/cv.ts'), path.join(scripts, 'cv-schema.mjs'), {})

// 2. The page printed to PDF: the site's own templates and theme.
const renderer = path.join(out, 'renderer')
await convert(path.join(root, 'renderer/main.tsx'), path.join(renderer, 'main.jsx'), {
  '@/components/templates/registry': './templates/registry.js',
})
for (const file of await readdir(templatesDir)) {
  if (!/\.tsx?$/.test(file) || file.includes('.test.')) continue
  const name = path.parse(file).name
  const imports = { './shared': './shared.jsx' } as Record<string, string>
  for (const other of await readdir(templatesDir)) {
    const otherName = path.parse(other).name
    imports[`./${otherName}`] = `./${otherName}${other.endsWith('.tsx') ? '.jsx' : '.js'}`
  }
  await convert(
    path.join(templatesDir, file),
    path.join(renderer, 'templates', `${name}${file.endsWith('.tsx') ? '.jsx' : '.js'}`),
    imports,
  )
}
// The theme without its two @import lines: renderer.css imports Tailwind
// itself, and tw-animate-css is left out because no template animates.
const theme = await readText(path.join(repo, 'apps/frontend/src/index.css'))
const themeImports = /^@import "(tailwindcss|tw-animate-css)";\n/gm
if ((theme.match(themeImports) ?? []).length !== 2) {
  throw new Error('apps/frontend/src/index.css changed its imports; update build.ts')
}
await writeFile(path.join(renderer, 'theme.css'), theme.replace(themeImports, '').replace(/^\n+/, ''))
await cp(path.join(root, 'renderer/renderer.css'), path.join(renderer, 'renderer.css'))

// 3. SKILL.md, references, example, package.json and its lock, license.
await cp(path.join(root, 'skill'), out, { recursive: true })
await cp(path.join(repo, 'LICENSE'), path.join(out, 'LICENSE'))

// 4. Zip with SKILL.md at the root of the archive.
await $`zip -qr ${zipPath} .`.cwd(out)

console.log(`Built ${path.relative(process.cwd(), out)}`)
console.log(`Zipped ${path.relative(process.cwd(), zipPath)}`)
