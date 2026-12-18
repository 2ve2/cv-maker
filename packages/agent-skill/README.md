# CV Maker agent skill

Packages CV Maker as a skill for AI coding agents (Claude Code, Codex,
Cursor), in the format Agensi lists: a zip with `SKILL.md` at its root.

The skill writes the user's CV as JSON and then either:

- **renders a PDF locally** (`scripts/render-pdf.mjs`): opens a page made
  from the frontend's own templates in headless Chromium and prints it to an
  A4 PDF with real, selectable text and clickable links, or
- **publishes it** (`scripts/publish.mjs`): sends it to the existing
  `/api/projects` endpoint and returns the `cv.lord2ve.tech/cv/<id>` link,
  with `update` and `delete` using the edit token it keeps next to the CV.

The skill ships readable source only: nothing is bundled or minified. Its
libraries (Zod, React, Playwright, esbuild, Tailwind) are pinned to exact
versions in `skill/package.json` and `skill/package-lock.json` and installed
from npm with `npm ci` on the user's machine. The first PDF builds the
template page there with esbuild and the Tailwind CLI.

## Build

```bash
bun run --cwd packages/agent-skill build
```

Output:

- `dist/cv-maker/`: the skill folder
- `dist/cv-maker-skill.zip`: the same, zipped for upload

To try it: `cd dist/cv-maker && npm ci && npx playwright install chromium`,
then `node scripts/render-pdf.mjs examples/example-cv.json`.

## Layout

| Path | What |
|---|---|
| `skill/` | `SKILL.md`, references, the example CV, and the pinned `package.json` and lock, copied as-is |
| `src/` | The scripts. `render-pdf.ts` and `publish.ts` are the entry points; they load `render-pdf-main.ts` and `publish-main.ts` through `cli.ts`, which needs no npm library, so a missing install gets setup steps instead of a stack trace. `cv-file.ts` reads and checks CV files; `renderer-build.ts` builds the template page on first use |
| `renderer/` | The page printed to PDF. `main.tsx` renders a template and splits the CV into A4 pages so no entry is cut in half |
| `build.ts` | Copies everything into the skill folder and zips it |

`build.ts` turns the TypeScript into JavaScript by removing only the type
annotations (ts-blank-space) and formatting with Prettier, so comments and
structure stay. It also copies, the same way, the CV format from
`packages/shared` (as `scripts/cv-schema.mjs`) and the seven templates from
`apps/frontend` (into `renderer/templates/`), so the PDF matches the site.
Their theme, `apps/frontend/src/index.css`, becomes `renderer/theme.css`.

After changing `skill/package.json`, regenerate the lock with
`npm install --package-lock-only --ignore-scripts` in a copy of the `skill/`
folder outside this repository, and copy `package-lock.json` back.

`bun test` covers reading and checking CV files, the publish script's
commands, and that every library is pinned. `CV_MAKER_API_URL` and
`CV_MAKER_SITE_URL` point `publish.mjs` at another backend, such as a local
one.
