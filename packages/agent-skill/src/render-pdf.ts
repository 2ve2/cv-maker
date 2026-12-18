import { execSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { TEMPLATE_IDS, TemplateIdSchema } from '@cv-maker/shared'
import { UsageError, inlineProfilePhoto, loadCVFile, toContent } from './cv-file'

const USAGE = `Usage: node render-pdf.mjs <cv.json> [--out <file.pdf>] [--template <id>]

Renders the CV to a PDF with the same templates and export as cv.lord2ve.tech.
Templates: ${TEMPLATE_IDS.join(', ')}`

const SETUP_HINT = `Playwright is needed to render the PDF. Install it once, then try again:
  npm install --prefix "${path.dirname(fileURLToPath(import.meta.url))}" playwright
  npx playwright install chromium`

// Only the parts of Playwright this script uses.
type Page = {
  setContent(html: string, options: { waitUntil: 'load' }): Promise<void>
  waitForFunction(fn: string, arg?: unknown, options?: { timeout: number }): Promise<unknown>
  evaluate<T>(fn: string): Promise<T>
  on(event: 'pageerror', handler: (error: Error) => void): void
}
type Browser = { newPage(options: object): Promise<Page>; close(): Promise<void> }
type Chromium = { launch(options?: { channel?: string }): Promise<Browser> }

async function loadChromium(): Promise<Chromium> {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url))
  const bases = [path.join(scriptDir, 'x.js'), path.join(process.cwd(), 'x.js')]
  try {
    bases.push(path.join(execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(), 'x.js'))
  } catch {
    // npm not on PATH; local installs only
  }

  for (const base of bases) {
    for (const pkg of ['playwright', 'playwright-core']) {
      try {
        const resolved = createRequire(base).resolve(pkg)
        const mod = await import(pathToFileURL(resolved).href)
        const chromium = (mod.chromium ?? mod.default?.chromium) as Chromium | undefined
        if (chromium) return chromium
      } catch {
        // try the next location
      }
    }
  }
  throw new UsageError(SETUP_HINT)
}

async function launch(chromium: Chromium): Promise<Browser> {
  // Playwright's own Chromium first, then a Chrome or Edge already installed.
  const errors: string[] = []
  for (const channel of [undefined, 'chrome', 'msedge']) {
    try {
      return await chromium.launch(channel ? { channel } : {})
    } catch (e) {
      errors.push((e as Error).message.split('\n')[0])
    }
  }
  throw new UsageError(`Couldn't start a browser (${errors[0]}).\n${SETUP_HINT}`)
}

function defaultOutPath(cvPath: string) {
  const parsed = path.parse(cvPath)
  return path.join(parsed.dir, `${parsed.name}.pdf`)
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', short: 'o' },
      template: { type: 'string', short: 't' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (values.help || positionals.length !== 1) {
    console.log(USAGE)
    process.exit(values.help ? 0 : 1)
  }

  const cvPath = path.resolve(positionals[0])
  const file = await loadCVFile(cvPath)
  if (values.template) {
    const parsed = TemplateIdSchema.safeParse(values.template)
    if (!parsed.success) throw new UsageError(`Unknown template "${values.template}".\n${USAGE}`)
    file.template = parsed.data
  }

  const { content, warning } = await inlineProfilePhoto(toContent(file), cvPath)
  if (warning) console.warn(warning)

  const rendererPath = fileURLToPath(new URL('../assets/renderer.html', import.meta.url))
  const renderer = await readFile(rendererPath, 'utf8')
  // Escape "<" so CV text can't close the script tag.
  const json = JSON.stringify(content).replace(/</g, '\\u003c')
  const html = renderer.replace(
    '<head>',
    `<head><script>window.__CV_CONTENT__ = ${json};</script>`,
  )

  const browser = await launch(await loadChromium())
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 1400 } })
    const pageErrors: string[] = []
    page.on('pageerror', (error) => pageErrors.push(error.message))

    await page.setContent(html, { waitUntil: 'load' })
    try {
      await page.waitForFunction('typeof window.cvMakerExportPdf === "function"', undefined, {
        timeout: 15000,
      })
    } catch {
      throw new Error(`The CV page failed to render.${pageErrors.length ? `\n${pageErrors.join('\n')}` : ''}`)
    }
    const base64 = await page.evaluate<string>('window.cvMakerExportPdf()')

    const outPath = path.resolve(values.out ?? defaultOutPath(cvPath))
    await writeFile(outPath, Buffer.from(base64, 'base64'))
    console.log(`PDF saved: ${outPath} (template: ${content.template})`)
  } finally {
    await browser.close()
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof UsageError ? e.message : `Error: ${(e as Error).message}`)
  process.exit(1)
})
