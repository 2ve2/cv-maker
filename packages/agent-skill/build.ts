/**
 * Builds the agent skill:
 *   dist/cv-maker/            the skill folder (SKILL.md at its root)
 *   dist/cv-maker-skill.zip   the same folder's contents, zipped for upload
 */
import { $ } from 'bun'
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { build as viteBuild } from 'vite'

const root = import.meta.dirname
const dist = path.join(root, 'dist')
const out = path.join(dist, 'cv-maker')
const zipPath = path.join(dist, 'cv-maker-skill.zip')

await rm(out, { recursive: true, force: true })
await rm(zipPath, { force: true })

// 1. The renderer page, as one self-contained HTML file.
await viteBuild({ configFile: path.join(root, 'vite.config.ts'), logLevel: 'warn' })
const rendererDir = path.join(dist, 'renderer')
let html = await readFile(path.join(rendererDir, 'index.html'), 'utf8')
const assets = await readdir(path.join(rendererDir, 'assets'))
for (const asset of assets) {
  const code = await readFile(path.join(rendererDir, 'assets', asset), 'utf8')
  // Keep "</" from closing the inline tag early.
  const safe = code.replace(/<\/(script|style)/gi, '<\\/$1')
  const scriptTag = new RegExp(`<script[^>]*src="[^"]*${asset}"[^>]*></script>`)
  const linkTag = new RegExp(`<link[^>]*href="[^"]*${asset}"[^>]*>`)
  if (asset.endsWith('.js') && scriptTag.test(html)) {
    html = html.replace(scriptTag, () => `<script type="module">${safe}</script>`)
  } else if (asset.endsWith('.css') && linkTag.test(html)) {
    html = html.replace(linkTag, () => `<style>${safe}</style>`)
  } else {
    throw new Error(`Renderer asset ${asset} is not referenced from index.html`)
  }
}
await mkdir(path.join(out, 'assets'), { recursive: true })
await writeFile(path.join(out, 'assets', 'renderer.html'), html)

// 2. The scripts, bundled so they run with plain Node and no install.
const bundled = await Bun.build({
  entrypoints: [path.join(root, 'src/render-pdf.ts'), path.join(root, 'src/publish.ts')],
  outdir: path.join(out, 'scripts'),
  target: 'node',
  format: 'esm',
  naming: '[name].mjs',
  minify: false,
})
if (!bundled.success) {
  for (const log of bundled.logs) console.error(log)
  throw new Error('Bundling the scripts failed')
}

// 3. SKILL.md, references, example, license.
await cp(path.join(root, 'skill'), out, { recursive: true })
await cp(path.join(root, '../../LICENSE'), path.join(out, 'LICENSE'))

// 4. Zip with SKILL.md at the root of the archive.
await $`zip -qr ${zipPath} .`.cwd(out)

console.log(`Built ${path.relative(process.cwd(), out)}`)
console.log(`Zipped ${path.relative(process.cwd(), zipPath)}`)
