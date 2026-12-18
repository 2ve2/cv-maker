import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * What render-pdf.mjs and publish.mjs share to start up and report errors.
 * This file imports nothing from npm, so it still loads when the skill's
 * libraries are not installed yet and can say how to install them.
 */

/** An error whose message is meant for the user as is, without "Error:". */
export class UsageError extends Error {}

/** The skill's folder: the one holding SKILL.md and package.json. */
export const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function setupHint(forPdf: boolean) {
  return [
    "The skill's libraries are not installed. Install them once, then try again:",
    `  cd "${SKILL_DIR}"`,
    '  npm ci',
    ...(forPdf ? ['  npx playwright install chromium'] : []),
  ].join('\n')
}

/** True when `error` says an npm package the skill needs is not installed. */
function isMissingPackage(error: unknown) {
  const { code, message } = (error ?? {}) as { code?: string; message?: string }
  return (code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND') && /Cannot find package/.test(message ?? '')
}

/**
 * Loads a script's code and runs its `main`, printing errors the way the
 * agent should read them. The code is loaded with import(), not a static
 * import, so a library that is missing is caught here.
 */
export function runScript(load: () => Promise<{ main(): Promise<void> }>, options: { forPdf: boolean }) {
  load()
    .then((script) => script.main())
    .catch((e: unknown) => {
      if (isMissingPackage(e)) console.error(setupHint(options.forPdf))
      else console.error(e instanceof UsageError ? e.message : `Error: ${(e as Error).message}`)
      process.exit(1)
    })
}
