# rationd

A self-hosted calorie, macro, and gym workout tracker running in a single Docker container on SQLite. Built as a phone-first PWA with a built-in MCP server and REST API so you and your AI assistant log to the same source of truth.

| Food & Macros | Workout Log | Weekly Muscle Progress |
| :---: | :---: | :---: |
| ![Food & Macros](docs/screenshots/food.png) | ![Workout Log](docs/screenshots/workout.png) | ![Weekly Muscle Progress](docs/screenshots/progress.png) |

## Highlights

- **Food & macros** — calories, protein, carbs, fat, fiber, sugar, sodium, meal grouping, favorites, and barcode/nutrition-label scanning
- **Plain-text workouts** — write sessions in Obsidian-style markdown (`Bench Press` / `- 85kg x 8`), parsed into sets, warmups, RPE, and `//` notes with a built-in rest timer
- **Weekly muscle progress** — front/back body map showing 7-day vs. prior 7-day strength (est. 1RM) and volume changes with per-lift progression charts
- **Body weight & trends** — kg/lb logging with 7/30/90-day and all-time averages
- **AI assistant & API** — per-user MCP endpoint in Settings plus REST OpenAPI docs at `/api-docs`
- **Single-box & offline-ready** — SQLite persistence, light/dark themes, and installable home-screen PWA

## Quick start (Docker)

```bash
git clone <this-repo-url>
cd diet-app
cp .env.example .env   # set a random JWT_SECRET (e.g. openssl rand -hex 32)
docker compose up -d --build
```

Data is stored in the `diet_data` volume (`/app/data/diet.db`) with automatic migrations and pre-migration snapshots. `docker-compose.yml` exposes port `3000` on an external `coolify` network for a reverse proxy (Coolify, Caddy, Traefik, nginx); for local testing, switch `expose` to `ports: ["3000:3000"]`.

| Variable | Required | Description |
| --- | --- | --- |
| `JWT_SECRET` | yes | Secret for signing 30-day session cookies |
| `DATABASE_URL` | no | SQLite path (defaults to `file:/app/data/diet.db`) |
| `INVITE_CODE` | no | Required to register after the first account; unset closes sign-ups |

## AI assistant & API

Copy your personal MCP connector URL from **Settings** into Claude, Cursor, ChatGPT, or any MCP client to log meals, scan labels, or track workouts in plain language. Interactive REST docs are served at `/api-docs`.

## Development

```bash
npm install
cp .env.example .env
npx prisma migrate dev
npm run db:seed   # optional demo user: demo@example.com / password123
npm run dev
```

Open <http://localhost:3000>.
