# CV Maker agent skill

Packages CV Maker as a skill for AI coding agents (Claude Code, Codex,
Cursor), in the format Agensi lists: a zip with `SKILL.md` at its root.

The skill writes the user's CV as JSON and then either:

- **renders a PDF locally** (`scripts/render-pdf.mjs`): opens a bundled page
  with the frontend's own templates and PDF export in headless Chromium, or
- **publishes it** (`scripts/publish.mjs`): sends it to the existing
  `/api/projects` endpoint and returns the `cv.lord2ve.tech/cv/<id>` link.

## Build

```bash
bun run --cwd packages/agent-skill build
```

Output:

- `dist/cv-maker/`: the skill folder
- `dist/cv-maker-skill.zip`: the same, zipped for upload

## Layout

| Path | What |
|---|---|
| `skill/` | `SKILL.md`, references and the example CV, copied as-is |
| `renderer/` | The page that renders a CV in the browser. Imports the templates and `lib/pdf.ts` from `apps/frontend`, so the PDF matches the site |
| `src/render-pdf.ts`, `src/publish.ts` | The two scripts, bundled to `.mjs` so they run with plain Node |
| `build.ts` | Builds the renderer into one HTML file, bundles the scripts, zips |

`CV_MAKER_API_URL` and `CV_MAKER_SITE_URL` point `publish.mjs` at another
backend, such as a local one.
