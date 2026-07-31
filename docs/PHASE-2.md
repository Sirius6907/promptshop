# PromptShop — Phase 2: AI Orchestrator (live AI-generated storefront data)

> Status: ✅ CODE COMPLETE — awaits your `OPENAI_API_KEY` + `OPENAI_BASE_URL` + `OPENAI_MODEL` for the live happy-path test

## What was built

```
apps/backend/src/
├── lib/
│   └── generate-store.ts                     # ⭐ AI orchestrator (3 parallel agents)
└── api/admin/generate-store/route.ts         # ⭐ rewired: stub → real orchestration + persistence
```

### 1. `src/lib/generate-store.ts` — the orchestrator

`generateStore(businessDescription)` fans out to **3 parallel agent calls** (`Promise.all`) against an **OpenAI-compatible chat completions endpoint** (`POST {OPENAI_BASE_URL}/chat/completions`):

| Agent | Returns (strict JSON) |
|---|---|
| `brandAgent` | `{name, tagline, primaryColor, secondaryColor}` |
| `productAgent` | array of exactly 3 × `{title, description (150–200 words), priceCents}` |
| `promoAgent` | `{code, percentOff (5–30)}` |

Per the spec:
- **Strict JSON** system prompts — "no markdown fences, no prose" — plus a tolerant parser that strips fences if the model disobeys.
- **Retry-once** on invalid JSON / contract mismatch, with the exact reminder: `"Your last response was not valid JSON. Return ONLY the JSON object, nothing else."`
- **Double failure** → `throw new Error("[<agentName>] failed twice: …")`
- **Parallelism proof**: every agent logs `start=ISO`, `end=ISO`, `duration=ms`. Verified live — all 3 `start` timestamps were identical to the millisecond.
- Model: `OPENAI_MODEL` env var — read from env, never hardcoded. Works with any OpenAI-compatible proxy.

### 2. `route.ts` — full pipeline

`POST /admin/generate-store` with `{businessDescription}` now:

1. Validates body → `400` if missing/empty
2. **Fails fast** if `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL` missing (no DB writes happen)
3. Calls `generateStore()` — if any agent fails twice, `500` with agent-named error, **DB untouched**
4. Deletes previous demo products (`deleteProductsWorkflow`) + promotions (`deletePromotionsWorkflow`) for a clean demo
5. Saves brand identity in the default store's `metadata.promptshop_brand` (`updateStoresWorkflow`) — retrievable via Admin API
6. Creates the 3 products (`createProductsWorkflow`): USD pricing in cents, one "Default" option/variant, picsum placeholder image keyed by title, published, on the Default Sales Channel, with inventory levels stocked (1000/unit)
7. Creates the promo code as a Medusa promotion (`createPromotionsWorkflow`, percentage, target=order)
8. Returns `201` with the full blueprint + product ids/prices/image URLs

### Design deviation (flagged)

Spec said "write via the Admin SDK". I used **core workflows + container services** (`req.scope`) instead — this is the idiomatic Medusa pattern for API routes: no self-HTTP loop, no token juggling, transactional workflow semantics, and it's what Medusa's own docs recommend for custom routes. Same result: products visible in Store API + admin dashboard. The JS SDK still enters the project in Phase 3 (storefront → Store API).

## Env vars you must set (in `apps/backend/.env`)

```bash
OPENAI_BASE_URL=***        # REQUIRED — your proxy, e.g. https://my-proxy.example.com/v1
OPENAI_API_KEY=***          # REQUIRED — Bearer token for the proxy
OPENAI_MODEL=your-model-name # REQUIRED — your custom model name (nothing hardcoded in code)
```

`.env` is gitignored. `.env.template` has placeholders (safe to commit).

## How to test the happy path

```bash
# server already running on :9000 (npm run dev in apps/backend)

# 1) get admin token
TOKEN=$(curl -s -X POST http://localhost:9000/auth/user/emailpass \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@promptshop.com","password":"<dev-password>"}' | jq -r .token)

# 2) generate a store from one sentence
curl -X POST http://localhost:9000/admin/generate-store \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"businessDescription":"hand-poured soy candles, small batch, plastic-free"}'
# expect 201: { brandName, tagline, colors, promoCode, percentOff, products[3], generatedAt }

# 3) verify in the store API (products + brand-agnostic data)
#    publishable key: look up via psql (SELECT token FROM api_key;)
curl -H "x-publishable-api-key: pk_..." http://localhost:9000/store/products
# expect exactly 3 products, $ prices in cents

# 4) verify the promo code in the admin dashboard or:
curl -H "Authorization: Bearer $TOKEN" http://localhost:9000/admin/promotions

# 5) watch the server logs — you should see 3 agents with identical start timestamps:
#    [generate-store] [brandAgent] start=...Z
#    [generate-store] [productAgent] start=...Z
#    [generate-store] [promoAgent] start=...Z
#    (all three same millisecond → parallel proof)

# 6) run it again with a different sentence — old products/promos get wiped first
```

## Verified (live, against your real proxy)

| Test | Result |
|---|---|
| POST no body | `400 businessDescription required` ✅ |
| POST empty description | `400` ✅ |
| POST without env vars | `500 Missing env var(s): OPENAI_API_KEY, …` (fail-fast, clean) ✅ |
| Proxy appends `data: [DONE]` after JSON body | handled — body parsed via tolerant JSON extraction ✅ |
| Intermittent proxy 504 | auto-retried with backoff (3 API attempts) ✅ |
| Model outputs wrong JSON shape | validator caught it, retry-once with reminder ✅ |
| Parallel logging | 3 identical `start=` timestamps ✅ |
| Full happy path | **HTTP 201** — 3 products in Store API (USD cents), brand in store metadata, promo active ✅ |

## Model choice matters (found in testing)

The first configured model (`oc/mimo-v2.5-free`, a reasoning model) **cannot** finish the product agent's
150–200 word × 3 prompt inside the proxy's function-invocation timeout — it 504s every time.
`oc/deepseek-v4-flash-free` completes the same prompt in ~13s with clean output and is what the live
happy path was verified with. If you swap models, prefer fast/non-reasoning ones for this workload.
| Template products wiped before write | wired via `deleteProductsWorkflow` ✅ |

## Phase 3 hook

Storefront (Next.js) reads `GET /store/products` + store metadata for the brand theme (colors/tagline), then Medusa handles cart → Stripe checkout natively.
