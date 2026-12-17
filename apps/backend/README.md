# CV Maker Backend

The REST API behind CV Maker — a Hono server on Bun that stores and serves CV projects, validated with Zod and persisted to serverless Neon PostgreSQL through Drizzle ORM. Deploys to Cloudflare Workers.

> This app lives in the CV Maker monorepo. The SPA that consumes this API ships in [`../frontend`](../frontend) — see the [root README](../../README.md) for the full picture.

## ✨ Features

- 📄 **Projects API** — Create, list, search, and fetch CV projects
- 🔍 **Pagination & search** — Offset pagination plus case-insensitive title search
- 🛡️ **Rate limiting** — Built-in protection on project routes
- 🔒 **Security headers** — Applied to every response
- 📏 **Payload limits** — Request body size capping
- ✅ **Zod validation** — Every input validated at the boundary
- 🚫 **No auth required** — Fully open access

## 🛠️ Tech Stack

| Technology | Purpose |
|---|---|
| **Bun** | JavaScript runtime & package manager |
| **Hono** | Fast, edge-ready web framework |
| **Cloudflare Workers** | Deployment target |
| **Neon PostgreSQL** | Serverless database |
| **Drizzle ORM** | Type-safe queries & migrations |
| **Zod** | Request validation |
| **cuid2** | Collision-resistant IDs |

## 🚀 Local Development

From the monorepo root (installs every workspace):

```bash
bun install
```

Then, from `apps/backend`:

```bash
# 1. Configure environment
cp .env.example .env        # then set DATABASE_URL to your Neon connection string

# 2. Push the database schema
bun run db:push

# 3. Start the dev server (hot reload)
bun run dev
```

The API serves at `http://localhost:3000`.

## 🔐 Environment Variables

Loaded from `apps/backend/.env` and validated with Zod at startup (`src/config/env.ts`).

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | Neon PostgreSQL connection string, e.g. `postgresql://user:password@host/database?sslmode=require` |
| `ALLOWED_ORIGINS` | No | Comma-separated frontend origins for CORS. Defaults to `http://localhost:5173,http://localhost:4173` |
| `NODE_ENV` | No | `production` enables the HSTS header (set in `wrangler.jsonc`) |

On Workers, `DATABASE_URL` is a secret and the others are `vars` in `wrangler.jsonc`.

## 📜 Scripts

| Command | Description |
|---|---|
| `bun run dev` | Start dev server with hot reload |
| `bun run start` | Start server without hot reload |
| `bun run build` | No-op — `wrangler deploy` bundles the Worker directly |
| `bun run db:generate` | Generate Drizzle migrations from the schema |
| `bun run db:migrate` | Apply generated migrations |
| `bun run db:push` | Push the schema directly to the database |
| `bun run db:studio` | Open Drizzle Studio (database GUI) |
| `bun run typecheck` | Type-check with `tsc` |
| `bun run test` | Run unit and route tests (`bun test`) |

## 🔌 API Endpoints

| Method | Endpoint | Description | Success |
|---|---|---|---|
| `GET` | `/` | Health check — status + timestamp | `200` |
| `GET` | `/api/projects` | List projects (paginated, searchable) | `200` |
| `GET` | `/api/projects/:id` | Get a single project by its cuid2 ID | `200` |
| `POST` | `/api/projects` | Publish a CV; returns the project and a one-time `editToken` | `201` |
| `PUT` | `/api/projects/:id` | Replace a CV (requires its edit token) | `200` |
| `DELETE` | `/api/projects/:id` | Delete a CV (requires its edit token) | `200` |

The list endpoint returns card metadata only (`id`, `title`, `template`, `jobTitle`, `createdAt`); fetch `/api/projects/:id` for the full CV.

### Edit tokens

`POST` responds with `result.editToken`. Send it as `Authorization: Bearer <editToken>` on `PUT` and `DELETE`. Missing token → `401`, wrong token → `403`, unknown id → `404`. Only a SHA-256 hash of the token is stored. CVs created before edit tokens existed can't be edited.

### Query parameters — `GET /api/projects`

| Param | Type | Default | Description |
|---|---|---|---|
| `limit` | number (1–100) | `10` | Max projects to return |
| `offset` | number (≥ 0) | `0` | Pagination offset |
| `order` | `"asc"` \| `"desc"` | `"desc"` | Order by creation date |
| `qTitle` | string | — | Case-insensitive title search |

### Request body — `POST` and `PUT /api/projects`

| Field | Type | Rules |
|---|---|---|
| `title` | `string` | Required, 1–120 characters (trimmed) |
| `content` | `object` | Required, `{ template, data }` validated by `CVContentSchema` in `packages/shared` (known template id, field length limits, list size caps; unknown keys are dropped) |

### Response format

```jsonc
// Success
{ "status": true, "message": "Optional message", "result": { } }

// Error
{ "status": false, "error": "Human-readable message", "code": "NOT_FOUND | VALIDATION_ERROR | INTERNAL_ERROR" }
```

## 🗄️ Database

### `project` table

| Column | Type | Description |
|---|---|---|
| `id` | `text` (PK) | Unique cuid2 identifier |
| `title` | `text` | Project title (1–120 chars) |
| `content` | `jsonb` | CV document (`{ template, data }`) |
| `edit_token_hash` | `text` (nullable) | SHA-256 of the author's edit token |
| `created_at` | `timestamp` | Auto-set creation time |
| `updated_at` | `timestamp` (nullable) | Last edit time |

**Indexes:** `idx_project_created_at`, `idx_project_title`

### Migrations

```bash
bun run db:generate   # generate SQL migrations from src/db/schema
bun run db:migrate    # apply pending migrations
bun run db:push       # sync schema directly (dev shortcut)
bun run db:studio     # browse data in Drizzle Studio
```

## 📦 Deployment (Cloudflare Workers)

The Worker is configured in `wrangler.jsonc` — name `cv-makers-backend`, entry `src/index.ts`, `nodejs_compat` enabled.

```bash
cd apps/backend
wrangler login
bunx wrangler secret put DATABASE_URL   # paste your Neon connection string (one-time)
bunx wrangler deploy
```

CORS origins come from `ALLOWED_ORIGINS` in `wrangler.jsonc`; add every domain the frontend is served from. Requests are rate-limited per client IP by the `RATE_LIMITER` binding (60/min); under Bun an in-memory sliding window (500 per 15 min) is used instead.

## 📁 Project Structure

```
src/
├── index.ts                 # Hono app: middleware, error handler, routes
├── config/
│   └── env.ts               # Zod-validated environment config
├── db/
│   ├── index.ts             # Neon serverless connection
│   ├── migrations/          # Drizzle migration files
│   └── schema/
│       └── project.ts       # Project table schema
├── lib/
│   └── response-helpers.ts  # Standardized JSON response utilities
├── middleware/
│   ├── rate-limit.ts        # Rate limiting
│   ├── payload-limit.ts     # Request body size limiter
│   └── security-headers.ts  # Security headers
├── routes/
│   └── projects.ts          # Project route handlers
├── services/
│   └── projectService.ts    # Business logic & database queries
└── types/
    └── schemas.ts           # Zod validation schemas & types
```

## 📄 License

MIT
