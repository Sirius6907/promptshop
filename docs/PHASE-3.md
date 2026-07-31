# PromptShop — Phase 3: Next.js Storefront

> Status: ✅ BUILT + VERIFIED — running on http://localhost:3000 against the Phase 2 backend on :9000

## Folder structure

```
promptshop/apps/storefront/
├── app/
│   ├── layout.tsx                    # server layout: brand CSS vars on <html>, header/cart/footer
│   ├── page.tsx                      # homepage (RSC): hero + product grid, force-dynamic
│   ├── globals.css                   # Tailwind + --brand-primary/secondary defaults
│   ├── products/
│   │   └── [handle]/
│   │       ├── page.tsx              # product detail (RSC): desc, price, image, AddToCart
│   │       └── AddToCart.tsx         # client: qty selector + add-to-cart → /api/cart
│   └── api/
│       └── cart/route.ts             # GET (read cart) / POST (create cart + add line item, sets cookie)
├── components/
│   ├── CartProvider.tsx              # client context: item count + drawer open state
│   ├── CartButton.tsx                # client: header cart button with live count
│   └── CartDrawer.tsx                # client: slide-in drawer, items + running total
├── lib/
│   ├── medusa.ts                     # typed Store API client (x-publishable-api-key on every call)
│   ├── brand.ts                      # getBrand(): store metadata → fallback theme
│   ├── unsplash.ts                   # cached Unsplash lookup per product (fallback → picsum)
│   ├── cache.ts                      # .cache/unsplash.json file cache (gitignored)
│   └── format.ts                     # formatPrice(cents → $X.XX)
├── .env / .env.template
└── package.json                      # name: promptshop-storefront (Next 14.2.35, Tailwind 3.4)
```

## How to run (against the Phase 2 backend)

```bash
# 0. Prereqs: backend running on :9000 (apps/backend: npm run dev) + Postgres container up

# 1. Env — apps/storefront/.env:
MEDUSA_BACKEND_URL=http://localhost:9000
MEDUSA_PUBLISHABLE_KEY=pk_<from backend DB: SELECT token FROM api_key;>
UNSPLASH_ACCESS_KEY=<your key — optional; empty → picsum placeholders>

# 2. Run (port 3000):
cd apps/storefront && npm run dev
# or from repo root: npm run storefront:dev

# 3. Open http://localhost:3000
```

## What's implemented (all verified live)

- **RSC server-side fetching** — homepage + product pages are server components;
  `force-dynamic` + `cache: "no-store"` on Store API calls = always live, no spinners.
- **Prices**: Store API hides prices by default → every call uses
  `fields=...variants.prices.amount,...` (the Phase 2 finding). `formatPrice()` renders cents → `$X.XX`.
- **Hero + theme**: brand name/tagline heading; generated colors injected as
  `--brand-primary` / `--brand-secondary` CSS vars on `<html>`; all buttons/accents use
  `var(--brand-*)` — zero hardcoded Tailwind colors.
- **Product grid** (homepage) + **detail page** (`/products/[handle]`, handle lookup verified):
  full description, price, quantity selector, Add to cart.
- **Cart**: first add-to-cart creates a Medusa cart (USD region) via Store API,
  cart id persisted in an httpOnly cookie (`promptshop_cart_id`); line items via
  `POST /store/carts/:id/line-items`; drawer shows items + running total.
- **Unsplash**: server-side search keyed by product title, `per_page=1`;
  chosen URL cached in `.cache/unsplash.json` per product id (file-backed, survives
  restarts) — refetches never happen once cached; any failure → Medusa thumbnail fallback.
- **Mobile responsive** — Tailwind grid (`sm:grid-cols-2 lg:grid-cols-3`), drawer is
  full-width on small screens.

## Verified test output (this session)

```
Homepage:   hero renders, 3 products, $18/$26/$42 prices formatted, CSS vars on <html> (18 hits)
Detail:     full 1111-char description renders (matches DB byte-for-byte), Add to cart present
Cart POST:  cart_01KYW8ZBC1TFNYAR2BDR1ACKDJ, 3 × $42 → total 12600 ($126.00), httpOnly cookie set
Cart GET:   same cart returned, qty 3, total $126.00
```

## ✅ Brand route — added & live (approved 20:02 IST)

`GET /store/brand` (read-only, additive) now serves the Phase 2 brand from store metadata
through the public Store API — key-protected like every other store route (400 without
`x-publishable-api-key`). `lib/brand.ts` calls it first, falls back to `/store?fields=metadata`
(future Medusa), then to the neutral theme.

Verified: hero shows **Hearth & Hand** / "Hand-poured soy, gentle on the planet." with
`--brand-primary:#B08968; --brand-secondary:#3A5A40` on `<html>`.

The route (in case it needs re-creating):

```ts
// apps/backend/src/api/store/brand/route.ts (LIVE — added 2026-07-31)
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const storeService = req.scope.resolve(Modules.STORE)
  const [store] = await storeService.listStores({}, { take: 1 })
  res.json({ brand: store.metadata?.promptshop_brand ?? null })
}
```

`lib/brand.ts` already calls `GET /store` first and uses the response when available —
the moment that route exists (or Medusa adds one), the hero lights up with the generated
brand with zero storefront changes.

## Phase 4 hook

Cart is real (Medusa cart + line items). Checkout = Stripe Payment Sessions on the
Medusa backend (`@medusajs/payment-stripe` is already in the backend deps), cart →
payment collection → redirect; orders land in Medusa admin (Phase 4 requirement).
