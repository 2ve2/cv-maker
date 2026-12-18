import { spawn } from 'node:child_process'
import { access, mkdir, mkdtemp, readFile, readdir, rename, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Builds the page that render-pdf.mjs prints, from the readable sources in
 * renderer/: the CV Maker templates and their styles. Runs the first time a
 * PDF is made (and again if a source file changes), with esbuild and the
 * Tailwind CLI that `npm ci` installed. The result is kept in renderer/dist/.
 */

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const RENDERER_DIR = path.join(SKILL_DIR, 'renderer')
const DIST_DIR = path.join(RENDERER_DIR, 'dist')
const SCRIPT_NAME = 'renderer.js'
const STYLE_NAME = 'renderer.css'
const TAILWIND_CLI = path.join(SKILL_DIR, 'node_modules', '@tailwindcss', 'cli', 'dist', 'index.mjs')

/** The error Node gives for a package that is not installed. */
function notInstalled(name: string) {
  return Object.assign(new Error(`Cannot find package '${name}'`), { code: 'MODULE_NOT_FOUND' })
}

/** Newest change time among the renderer's source files. */
async function sourcesChangedAt(dir = RENDERER_DIR): Promise<number> {
  let newest = 0
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === 'dist') continue
    const full = path.join(dir, entry.name)
    const time = entry.isDirectory() ? await sourcesChangedAt(full) : (await stat(full)).mtimeMs
    newest = Math.max(newest, time)
  }
  return newest
}

/** Build time of renderer/dist, or 0 when it is missing or incomplete. */
async function builtAt(): Promise<number> {
  try {
    const times = await Promise.all(
      [SCRIPT_NAME, STYLE_NAME].map(async (name) => (await stat(path.join(DIST_DIR, name))).mtimeMs),
    )
    return Math.min(...times)
  } catch {
    return 0
  }
}

/** Bundles renderer/main.jsx, the templates and React into one script. */
async function buildScript(outfile: string) {
  const esbuild = await import('esbuild')
  await esbuild.build({
    entryPoints: [path.join(RENDERER_DIR, 'main.jsx')],
    outfile,
    bundle: true,
    format: 'iife',
    jsx: 'automatic',
    // Ignore any tsconfig.json in the folders above the skill.
    tsconfigRaw: {},
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
  })
}

/** Compiles renderer/renderer.css with the Tailwind CLI. */
async function buildStyles(output: string) {
  try {
    await access(TAILWIND_CLI)
  } catch {
    throw notInstalled('@tailwindcss/cli')
  }
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [TAILWIND_CLI, '--input', path.join(RENDERER_DIR, 'renderer.css'), '--output', output],
      { cwd: RENDERER_DIR, stdio: ['ignore', 'ignore', 'pipe'] },
    )
    let stderr = ''
    child.stderr.on('data', (chunk) => {
      stderr += chunk
    })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`Building the template styles failed:\n${stderr.trim()}`))
    })
  })
}

/** The built page's script and styles, building them first if needed. */
export async function loadRenderer(): Promise<{ script: string; css: string }> {
  if ((await builtAt()) < (await sourcesChangedAt())) {
    // Build into a fresh folder, then move the files in, so a second run
    // at the same time never reads a half-written file.
    await mkdir(DIST_DIR, { recursive: true })
    const temp = await mkdtemp(path.join(DIST_DIR, '.build-'))
    try {
      // Wait for both before cleaning up, even when one fails.
      const results = await Promise.allSettled([
        buildScript(path.join(temp, SCRIPT_NAME)),
        buildStyles(path.join(temp, STYLE_NAME)),
      ])
      for (const result of results) if (result.status === 'rejected') throw result.reason
      await rename(path.join(temp, STYLE_NAME), path.join(DIST_DIR, STYLE_NAME))
      await rename(path.join(temp, SCRIPT_NAME), path.join(DIST_DIR, SCRIPT_NAME))
    } finally {
      await rm(temp, { recursive: true, force: true })
    }
  }
  const [script, css] = await Promise.all([
    readFile(path.join(DIST_DIR, SCRIPT_NAME), 'utf8'),
    readFile(path.join(DIST_DIR, STYLE_NAME), 'utf8'),
  ])
  return { script, css }
}
