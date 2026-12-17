<div align="center">

# CV Maker

**Build a polished, recruiter-ready résumé in minutes — free, open-source, no sign-up.**

**[Try it live → cv.lord2ve.tech](https://cv.lord2ve.tech)**

[![CI](https://github.com/2ve2/cv-maker/actions/workflows/ci.yml/badge.svg)](https://github.com/2ve2/cv-maker/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![React 19](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)](#%EF%B8%8F-tech-stack)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](#%EF%B8%8F-tech-stack)
[![Bun](https://img.shields.io/badge/Bun-000000?logo=bun&logoColor=white)](#%EF%B8%8F-tech-stack)
[![Hono](https://img.shields.io/badge/Hono-E36002)](#%EF%B8%8F-tech-stack)
[![Cloudflare](https://img.shields.io/badge/Cloudflare-F38020?logo=cloudflare&logoColor=white)](#-deployment)

</div>

CV Maker is a full-stack résumé builder with a real-time editor, seven professionally designed templates, and one-click PDF export. Everything runs on Cloudflare's global edge — the SPA and the API each on Workers, with serverless Neon Postgres behind it — so it's fast everywhere and costs nothing to host.

## ✨ Features

Seven hand-crafted templates, all rendering from the same CV data — switch styles without losing content:

| Template | Style |
|---|---|
| **Modern** | Clean two-column layout with accent sidebar |
| **Dark** | Dark theme with vibrant accent colors |
| **Classic** | Traditional single-column professional design |
| **Minimal** | Ultra-clean minimalist layout |
| **Executive** | Corporate style with strong typography |
| **Vibrant** | Colorful and creative design |
| **ATS** | Applicant-tracking-system friendly single column |

Plus a real-time editor with live preview, instant PDF export, and a public gallery of published CVs to browse for inspiration — no account required. Authors can edit or delete what they published from the same browser (an edit token is kept locally; no sign-up).

## 🏗️ Architecture

A Bun-workspaces monorepo with two independently deployable apps and a shared package:

```
  Browser
    │
    ├── static SPA ──────►  Cloudflare Workers (Static Assets)  ·  apps/frontend
    │                       React 19 · Vite · Tailwind CSS
    │
    └── REST · JSON ─────►  Cloudflare Workers  ·  apps/backend
                            Hono · Zod · Drizzle ORM
                                  │
                                  └── SQL over HTTPS ──►  Neon PostgreSQL
```

The frontend talks to the backend through a single axios client (`apps/frontend/src/lib/apiClient.ts`) whose base URL comes from `VITE_API_URL`. The CV document schema lives in `packages/shared`: the frontend derives its types from it and the backend validates every published CV against it. The backend also applies rate limits and security headers, and persists CV projects to Neon Postgres via Drizzle ORM.

## 🛠️ Tech Stack

| | Frontend (`apps/frontend`) | Backend (`apps/backend`) |
|---|---|---|
| **Runtime** | — | [Bun](https://bun.sh) |
| **Framework** | [React 19](https://react.dev) | [Hono](https://hono.dev) |
| **Language** | TypeScript | TypeScript |
| **Styling** | [Tailwind CSS 4](https://tailwindcss.com) + Radix UI | — |
| **Build** | [Vite 8](https://vite.dev) | Wrangler (bundles at deploy) |
| **Data** | TanStack Query · axios | [Drizzle ORM](https://orm.drizzle.team) · [Zod](https://zod.dev) · [Neon Postgres](https://neon.tech) |
| **Hosting** | Cloudflare Workers (Static Assets) | Cloudflare Workers |

## 🚀 Quick Start

**Prerequisites:** [Bun](https://bun.sh/) ≥ 1.0 and a [Neon](https://neon.tech/) PostgreSQL database (free tier works).

```bash
# 1. Clone and install all workspace dependencies
git clone https://github.com/2ve2/cv-maker.git cv-maker
cd cv-maker
bun install

# 2. Configure the backend
cp apps/backend/.env.example apps/backend/.env
#    edit apps/backend/.env and set your Neon connection string

# 3. Push the database schema
cd apps/backend && bun run db:push && cd ../..

# 4. Run everything
bun run dev
```

| URL | App |
|---|---|
| `http://localhost:5173` | Frontend (Vite dev server) |
| `http://localhost:3000` | Backend (Hono API) |

Environment variables:

| Variable | Location | Description |
|---|---|---|
| `DATABASE_URL` | `apps/backend/.env` | **Required.** Neon PostgreSQL connection string, e.g. `postgresql://user:password@host/database?sslmode=require` |
| `ALLOWED_ORIGINS` | `apps/backend/.env` | Comma-separated frontend origins for CORS. Defaults to `http://localhost:5173,http://localhost:4173` |
| `VITE_API_URL` | `apps/frontend/.env.local` | Backend base URL. Defaults to `http://localhost:3000`; production builds read `apps/frontend/.env.production` |

<details>
<summary>Other useful scripts</summary>

| Command | Description |
|---|---|
| `bun run dev:frontend` | Frontend dev server only |
| `bun run dev:backend` | Backend dev server only |
| `bun run build:frontend` | Type-check + production build |
| `bun run build:backend` | No-op — `wrangler deploy` bundles the Worker directly |
| `bun run check` | Type-check, lint, test, and build everything (what CI runs) |
| `bun run test` | Run the backend and shared-package tests |

</details>

> In development the frontend calls `http://localhost:3000`, so `bun run dev` pairs the two apps with no extra setup.

## 📦 Deployment

Each app deploys independently to Cloudflare Workers. You need [Wrangler](https://developers.cloudflare.com/workers/wrangler/) (`bunx wrangler login`).

### 1. Database

Apply schema changes to your Neon database before deploying a backend that needs them:

```bash
cd apps/backend
DATABASE_URL='postgresql://…' bun run db:push
```

`db:push` is safe for databases first created with `db:push`; the edit-token columns are nullable, so existing CVs keep working (they stay read-only).

### 2. Backend → Workers

```bash
cd apps/backend
bunx wrangler secret put DATABASE_URL   # one-time
bunx wrangler deploy
```

`apps/backend/wrangler.jsonc` sets `ALLOWED_ORIGINS` (add every domain the frontend is served from), `NODE_ENV=production` (enables HSTS), and a [Rate Limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) allowing 60 requests per minute per IP.

### 3. Frontend → Workers (Static Assets)

Set `VITE_API_URL` in `apps/frontend/.env.production` to the backend URL, then:

```bash
cd apps/frontend
bun run deploy   # vite build + wrangler deploy
```

`apps/frontend/wrangler.jsonc` serves `dist/` with single-page-application fallback.

### Custom domain

1. Add the domain to your Cloudflare account (its nameservers must point to Cloudflare).
2. Attach it to each Worker, either in the dashboard (**Worker → Settings → Domains & Routes → Add → Custom domain**) or with a `routes` entry in that app's `wrangler.jsonc`:

   ```jsonc
   "routes": [{ "pattern": "cv.example.com", "custom_domain": true }]
   ```

   A common split is `cv.example.com` for the frontend and `api.cv.example.com` for the backend.
3. Point `VITE_API_URL` at the API domain, add the frontend domain to `ALLOWED_ORIGINS`, and redeploy both apps.

## 📁 Project Structure

```
cv-maker/
├── apps/
│   ├── frontend/               # React 19 + Vite + Tailwind CSS
│   │   ├── public/             # Static assets
│   │   └── src/
│   │       ├── components/     # CVEditor, SiteHeader, templates/, ui/
│   │       ├── pages/          # Home, Editor, CVs, CV view, 404
│   │       ├── hooks/          # CV document state, mobile detection
│   │       ├── lib/            # apiClient, projects service, PDF export
│   │       └── types/          # CV & project type definitions
│   └── backend/                # Hono + Bun + Drizzle + Neon
│       └── src/
│           ├── config/         # Zod-validated environment
│           ├── db/             # Connection, schema, migrations
│           ├── middleware/     # Rate limit, payload limit, security headers
│           ├── routes/         # /api/projects handlers
│           ├── services/       # Business logic & queries
│           └── types/          # Request schemas
├── packages/
│   └── shared/                 # CV document Zod schema + types (used by both apps)
├── .github/workflows/ci.yml    # Type-check, lint, test, build
├── package.json                # Workspace root + convenience scripts
├── bun.lock                    # Single lockfile for the monorepo
└── README.md
```

## 🤝 Contributing

Issues and pull requests are welcome. To contribute:

1. Fork the repo and create a branch for your change
2. `bun install` from the root, then `bun run dev` to work on either app
3. Run `bun run check` before pushing (it is what CI runs)
4. Keep changes focused — no application-logic rewrites in a single PR
5. Open a pull request with a short description of what and why

## 📄 License

[MIT](LICENSE)
