import { execSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { TEMPLATE_IDS, TemplateIdSchema } from '@cv-maker/shared'
import { UsageError, loadCVFile, loadProfilePhoto, toContent } from './cv-file'

const USAGE = `Usage: node render-pdf.mjs <cv.json> [--out <file.pdf>] [--template <id>]

Renders the CV to an A4 PDF with the templates of cv.lord2ve.tech. The PDF
keeps real text and clickable links, so it can be searched and read by
applicant tracking systems.
Templates: ${TEMPLATE_IDS.join(', ')}`

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))

const PLAYWRIGHT_CLI = path.join(SCRIPT_DIR, 'node_modules', 'playwright', 'cli.js')

const SETUP_HINT = `Playwright is needed to render the PDF. Install it once, then try again:
  npm install --prefix "${SCRIPT_DIR}" playwright
  node "${PLAYWRIGHT_CLI}" install chromium`

const BROWSER_HINT = `No browser found. Install Chromium for Playwright once, then try again:
  node "${PLAYWRIGHT_CLI}" install chromium
(Google Chrome or Microsoft Edge, if installed, is used instead.)`

// About one A4 page (297 mm is 1122.5 CSS px), rounded down so a template
// that fills the screen height (100vh) still fits on one page.
const VIEWPORT_HEIGHT = 1122

// Only the parts of Playwright this script uses.
type Page = {
  setContent(html: string, options: { waitUntil: 'load' }): Promise<void>
  waitForFunction(fn: string, arg?: unknown, options?: { timeout: number }): Promise<unknown>
  evaluate<T>(fn: string): Promise<T>
  emulateMedia(options: { media: 'screen' }): Promise<void>
  pdf(options: object): Promise<Uint8Array>
  on(event: 'pageerror', handler: (error: Error) => void): void
}
type Browser = { newPage(options: object): Promise<Page>; close(): Promise<void> }
type Chromium = { launch(options?: { channel?: string }): Promise<Browser> }

async function loadChromium(): Promise<Chromium> {
  const bases = [path.join(SCRIPT_DIR, 'x.js'), path.join(process.cwd(), 'x.js')]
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
  throw new UsageError(`Couldn't start a browser (${errors[0]}).\n${BROWSER_HINT}`)
}

/** Counts the page objects in a PDF made by Chromium. */
function countPdfPages(pdf: Uint8Array): number {
  return (Buffer.from(pdf).toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length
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

  const content = toContent(file)
  const photo = await loadProfilePhoto(content, cvPath)
  if (photo.warning) console.warn(photo.warning)

  const rendererPath = fileURLToPath(new URL('../assets/renderer.html', import.meta.url))
  const renderer = await readFile(rendererPath, 'utf8')
  // Escape "<" so CV text can't close the script tag.
  const toScript = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')
  const escapeHtml = (value: string) =>
    value.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
  // Replacement functions, not strings: "$&" or "$'" in CV text must stay as typed.
  const html = renderer
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(file.title)}</title>`)
    .replace(
      '<head>',
      () =>
        `<head><script>window.__CV_CONTENT__ = ${toScript(content)}; window.__CV_PHOTO__ = ${toScript(photo.dataUrl)};</script>`,
    )

  const browser = await launch(await loadChromium())
  try {
    const page = await browser.newPage({ viewport: { width: 794, height: VIEWPORT_HEIGHT } })
    const pageErrors: string[] = []
    page.on('pageerror', (error) => pageErrors.push(error.message))

    // Lay out with the same CSS as on screen, then print.
    await page.emulateMedia({ media: 'screen' })
    await page.setContent(html, { waitUntil: 'load' })
    try {
      await page.waitForFunction('typeof window.cvMakerLayout === "function"', undefined, {
        timeout: 15000,
      })
    } catch {
      throw new Error(`The CV page failed to render.${pageErrors.length ? `\n${pageErrors.join('\n')}` : ''}`)
    }
    const print = () =>
      page.pdf({
        format: 'A4',
        printBackground: true,
        preferCSSPageSize: true,
        margin: { top: '0', right: '0', bottom: '0', left: '0' },
      })

    const layout = (options: { minPages?: number; fill?: boolean } = {}) =>
      page.evaluate<{ pages: number }>(`window.cvMakerLayout(${JSON.stringify(options)})`)

    let { pages } = await layout()
    let pdf = await print()
    if (countPdfPages(pdf) !== pages) {
      // Print layout broke a page differently than the screen layout.
      // Stretch backgrounds over the printed page count instead.
      ;({ pages } = await layout({ minPages: countPdfPages(pdf) }))
      pdf = await print()
    }
    if (countPdfPages(pdf) !== pages) {
      // Still off: print without stretching, which can't add a page.
      await layout({ fill: false })
      pdf = await print()
    }
    pages = countPdfPages(pdf)

    const outPath = path.resolve(values.out ?? defaultOutPath(cvPath))
    await mkdir(path.dirname(outPath), { recursive: true })
    await writeFile(outPath, pdf)
    console.log(`PDF saved: ${outPath} (template: ${content.template}, ${pages} page${pages === 1 ? '' : 's'})`)
  } finally {
    await browser.close()
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof UsageError ? e.message : `Error: ${(e as Error).message}`)
  process.exit(1)
})
