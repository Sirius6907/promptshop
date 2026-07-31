# PromptShop — Phase 1: Medusa Backend Skeleton

> Status: ✅ COMPLETE — verified live on `localhost:9000`

## What was built

A Medusa.js v2 backend (`@medusajs/medusa` 2.18.0) inside a npm-workspace monorepo:

```
promptshop/
├── package.json                 # npm workspaces + turbo (root)
├── apps/
│   └── backend/                 # Medusa backend application
│       ├── medusa-config.ts     # loads DATABASE_URL + CORS from .env
│       ├── .env                 # local env (DB URL, JWT/COOKIE secrets)
│       ├── src/
│       │   ├── api/
│       │   │   ├── admin/
│       │   │   │   └── generate-store/route.ts   # ⭐ POST /admin/generate-store (stub)
│       │   │   └── store/
│       │   │       └── custom/route.ts           # template example
│       │   ├── scripts/
│       │   │   └── seed.ts                       # ⭐ idempotent PromptShop seed
│       │   ├── migration-scripts/
│       │   │   └── initial-data-seed.ts          # template demo data (run once)
│       │   ├── admin/  jobs/  links/  modules/  subscribers/  workflows/
│       └── integration-tests/
```

## Local services

| Service | Where | Purpose |
|---|---|---|
| Postgres 16 | Docker container `promptshop-postgres` (`postgres:16-alpine`, port 5432) | Medusa DB `promptshop` |
| Medusa backend | `npm run dev` → `http://localhost:9000` | Admin API + Store API + dashboard (`/app`) |

## Exact commands

```bash
# 1. Postgres (Docker)
docker run -d --name promptshop-postgres \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=promptshop -p 5432:5432 \
  -v promptshop-pgdata:/var/lib/postgresql/data postgres:16-alpine

# 2. Scaffold (creates monorepo: root + apps/backend)
cd ~/.openclaw/workspace
npx create-medusa-app@latest promptshop \
  --db-url "postgres://postgres:postgres@localhost:5432/promptshop" \
  --no-browser        # answer: No storefront, No Claude plugin

# 3. Install (registry 429s → retry with backoff)
cd promptshop && npm install --legacy-peer-deps \
  --fetch-retries=10 --fetch-retry-factor=3 \
  --fetch-retry-mintimeout=15000 --fetch-retry-maxtimeout=180000

# 4. Migrations (SQL schema + one-time data seed scripts)
cd apps/backend && npm run db:migrate      # = medusa db:migrate

# 5. PromptShop seed (idempotent: Default Sales Channel + USD region + publishable key)
npm run db:seed                            # = medusa exec ./src/scripts/seed.ts

# 6. Admin user (needed to call /admin/* routes)
npm run user:create -- -e admin@promptshop.com -p <dev-password>
#   (or: npx medusa user -e admin@promptshop.com -p <dev-password>)

# 7. Run
npm run dev                                # server on :9000, hot reload
```

## How to verify (the Phase 1 checkpoint)

```bash
# publishable key (token) for store routes — grab from DB (never commit it):
docker exec promptshop-postgres psql -U postgres -d promptshop -t \
  -c "SELECT token FROM api_key WHERE title='PromptShop Publishable Key';"
# → pk_<redacted — local-dev only, look it up via the query above>

# 1) Store API returns real JSON products:
curl -H "x-publishable-api-key: pk_..." http://localhost:9000/store/products
# → { "products": [ { "title": "Medusa T-Shirt", ... } ] }

# 2) USD region seeded:
curl -H "x-publishable-api-key: pk_..." http://localhost:9000/store/regions
# → regions include: PromptShop Region (usd)

# 3) Custom admin route — unauthenticated → 401 (protected by default):
curl -X POST http://localhost:9000/admin/generate-store \
  -H "Content-Type: application/json" -d '{"businessDescription":"x"}'
# → 401 {"message":"Unauthorized"}

# 4) Authenticated → stub blueprint:
TOKEN=$(curl -s -X POST http://localhost:9000/auth/user/emailpass \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@promptshop.com","password":"<dev-password>"}' \
  | jq -r .token)
curl -X POST http://localhost:9000/admin/generate-store \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"businessDescription":"handmade candles"}'
# → { brandName, tagline, colors, products[3], promoCode, receivedDescription }
```

## Key design notes (for interviews)

- **`/admin` prefix = protected by default** in Medusa v2 — the custom route got auth for free. Verified: unauthenticated POST → 401.
- **Store routes require `x-publishable-api-key`** header (400 without it). This is Medusa's publishable-key scoping — our seed creates + links one to the sales channel.
- **Seed pattern**: custom CLI script (`npx medusa exec ./src/scripts/seed.ts`) using core workflows (`createSalesChannelsWorkflow`, `createRegionsWorkflow`, `createApiKeysWorkflow`) — idempotent by checking existence first.
- **Local event bus** is used in dev (no Redis needed). `REDIS_URL` is in `.env` for later.
- The `initial-data-seed.ts` template script auto-ran during `db:migrate` (that's where the 4 demo products + Europe region came from). Our `seed.ts` adds the USD region PromptShop actually needs.

## Phase 2 hook

`POST /admin/generate-store` returns a hardcoded blueprint but already matches the final contract the orchestrator will produce: `{ brandName, tagline, colors, products: [{title, description, price (cents), image_url}], promoCode }`. Next phase: replace the stub body with real AI fan-out and persist into Medusa via the Admin API.
