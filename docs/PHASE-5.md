# PromptShop — Phase 5: Minimal Admin Page

> Status: ✅ BUILT + ALL 3 SECTIONS TESTED LIVE

## Where & why

Built **inside the storefront at `/admin`** (not a separate app): same repo, same
`:3000` port, no second dev server; the admin client proxies every backend Admin API
call through server-side route handlers (which also keeps the admin bearer token
server-side — the browser never sees it). A separate app would add a second Next
server for zero benefit at this size.

## Architecture

```
apps/storefront/
├── app/admin/
│   ├── page.tsx              # server: cookie gate → AdminLogin or AdminClient
│   ├── AdminLogin.tsx        # client: password → POST /api/admin/login
│   ├── AdminClient.tsx       # client: generate + products + orders sections
│   └── LogoutButton.tsx
├── app/api/admin/
│   ├── login/route.ts        # password → httpOnly cookie (sha256 of ADMIN_PASSWORD)
│   ├── logout/route.ts
│   ├── generate-store/route.ts   # proxy: cancel orders+reservations → backend orchestrator
│   ├── generate-status/route.ts  # tails backend-dev.log → REAL per-agent states
│   ├── products/route.ts     # GET list
│   ├── products/[id]/route.ts    # POST title/description edit
│   ├── products/[id]/price/route.ts # POST variant price edit
│   └── orders/route.ts       # GET read-only list
├── lib/admin.ts              # Admin API client (bearer token, 10-min cache)
└── lib/admin-gate.ts         # adminHash() helper
```

## The three sections

1. **Generate a new store** — textarea → POST (proxied, bearer-token server-side) to the
   Phase 2 orchestrator. Live per-agent status **from the REAL backend log**
   (`backend-dev.log` — the dev server's stdout is redirected there; `generate-status`
   tails and parses `[generate-store] [agent] start/end/duration` lines). No fake
   timers. On success: brand name + tagline + 3 products + promo.
2. **Products** — table with inline title + price inputs, description preview
   (`line-clamp-2`); Save → Admin API (product update + variant price update).
3. **Orders** — read-only table: display id, status, payment status, line items, total.

## Env vars (apps/storefront/.env)

```bash
ADMIN_PASSWORD=promptshop-admin          # demo gate (cookie = sha256 of this)
MEDUSA_ADMIN_EMAIL=admin@promptshop.com
MEDUSA_ADMIN_PASSWORD=promptshop-dev-123
```

## Verified live (this session)

### 1. Generate replaced the store (different niche — candles → mugs)
```
POST /api/admin/generate-store  { businessDescription: "handmade ceramic mugs, hand-thrown on a pottery wheel, food-safe glazes" }
→ 200  brand: Clay & Kiln | tagline: "Hand-thrown mugs for everyday rituals"
   promo: MUGLOVE15 (15%)
   products: Speckled Stoneware Mug $32 · Glazed Ombre Coffee Cup $36 · Textured Porcelain Mug $40
```
Store API after: exactly those 3 (candles gone). Real per-agent timings from the
backend log (agents fired within 6ms of each other, all real durations):
```
brandAgent    start=17:23:17.513Z  end=…5314ms
productAgent  start=17:23:17.518Z  end=…16356ms
promoAgent    start=17:23:17.519Z  end=…3637ms
```

### 2. Inline edit persisted (Admin API confirmed)
```
Speckled Stoneware Mug  3200c → 2999c, title → "Speckled Stoneware Mug (Large)"
Admin API: product.variants[0].prices[0].amount === 2999 ✓
```

### 3. Orders table (correct totals)
```
#3 canceled | payment: canceled | $89.00 | Heritage Aromatherapy Candle Trio x2
#2 canceled | payment: canceled | $89.00 | Heritage Aromatherapy Candle Trio x2
#1 canceled | payment: canceled | $47.00 | Heritage Aromatherapy Candle Trio x1
```

## ⚠️ Real issue found & fixed during testing (important for the demo)

**Generating a new store failed once orders existed:**
`deleteProductsWorkflow → "Cannot remove inventory item(s) since they have reservations"`.

Root cause: the Phase 4 test orders **reserved inventory**; reservations are never
released (fulfillment/cancel don't release them in Medusa 2.18), so the orchestrator's
"wipe old products" step throws and the whole generation 500s.

Fix (storefront-side only — no backend code touched):
1. `/api/admin/generate-store` proxy now **cancels pending orders** then **deletes
   orphaned reservations** (`DELETE /admin/reservations/:id`) before calling the
   orchestrator.
2. The 3 test orders were canceled as part of the fix (totals/items/payment history
   remain visible; status shows canceled).

This also explains the 500s observed during the first Phase 5 test attempts.

## How to run

```bash
# backend must be started with stdout redirected (for live agent status):
cd apps/backend && npm run dev *> backend-dev.log 2>&1
# storefront as usual:
cd apps/storefront && npm run dev   # → http://localhost:3000/admin
```
