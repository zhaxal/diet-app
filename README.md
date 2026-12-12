# rationd

A self-hosted calorie, macro, and gym workout tracker running in a single Docker container on SQLite (`better-sqlite3` + Kysely + `better-auth`). Built with Next.js Pages Router as a phone-first PWA with a built-in MCP server and REST API.

## Highlights

- **Food & macros** — calories, protein, carbs, fat, fiber, sugar, sodium, meal grouping, favorites, copy tray, and barcode/nutrition-label scanning
- **Plain-text workouts** — write sessions in Obsidian-style markdown (`Bench Press` / `- 85kg x 8`), parsed into sets, warmups, RPE, and `//` notes with a built-in rest timer
- **Weekly muscle progress** — front/back body map showing period-over-period strength (est. 1RM) and volume changes
- **Body weight & trends** — kg/lb logging with 7/30/90-day and all-time charts + calendar adherence
- **AI assistant & API** — per-user MCP endpoint (`/api/mcp`) plus REST OpenAPI docs at `/api-docs`
- **Single-box & offline-ready** — SQLite persistence, light/dark themes, and installable home-screen PWA

## Development

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run db:codegen
npm run db:seed   # optional demo user: demo@example.com / password123
npm run dev
```

Open <http://localhost:3000>.

## Migrating an Existing Prisma `diet.db`

```bash
npm run db:migrate-prisma -- /path/to/old-prisma-diet.db ./dev.db
```

This idempotently copies users (preserving existing bcrypt passwords and API keys), products, favorites, templates, food entries, weight logs, workouts, exercises, and sets into the Kysely + `better-auth` schema.

## Quick Start (Docker)

```bash
cp .env.example .env   # set BETTER_AUTH_SECRET (e.g. openssl rand -hex 32)
docker compose up -d --build
```

| Variable | Required | Description |
| --- | --- | --- |
| `BETTER_AUTH_SECRET` | yes | Secret for signing sessions (`JWT_SECRET` accepted as fallback) |
| `DATABASE_URL` | no | SQLite path (defaults to `file:/app/data/diet.db`) |
| `INVITE_CODE` | no | Required to register after the first account; unset closes sign-ups |
