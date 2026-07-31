# PromptShop — Phase 4: Stripe Checkout (test mode)

> Status: ✅ CODE COMPLETE — payment flow verified end-to-end with the system provider;
> **Stripe leg needs your test keys** (steps at the bottom)

## What was added

### Backend (apps/backend) — all additive, no orchestrator changes
| Change | File | Purpose |
|---|---|---|
| Stripe payment provider | `medusa-config.ts` | `Modules.PAYMENT` + `@medusajs/payment-stripe` provider (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`) |
| US shipping | `src/scripts/seed-shipping.ts` (new, idempotent) | US fulfillment set + service zone, flat **$5 Standard Shipping (US)** option, stock-location link |
| Region data | via admin API (persisted in DB) | USD region: `countries: ["us"]`, `payment_providers: [pp_system_default, pp_stripe]` |

Registered Stripe provider IDs (verified): `pp_stripe`, `pp_stripe-bancontact`, `pp_stripe-blik`,
`pp_stripe-giropay`, `pp_stripe-ideal`, `pp_stripe-oxxo`, `pp_stripe-promptpay`, `pp_stripe-przelewy24`.

### Storefront (apps/storefront)
| File | Purpose |
|---|---|
| `app/checkout/page.tsx` | server: empty-cart guard, passes Stripe publishable key to form |
| `app/checkout/CheckoutForm.tsx` | client: shipping form → payment session → **Stripe Payment Element** → confirm → complete |
| `app/api/checkout/shipping/route.ts` | POST: set address + select shipping option (cookie-bound cart) |
| `app/api/checkout/payment/route.ts` | POST: payment collection + `pp_stripe` session → `client_secret` |
| `app/api/checkout/complete/route.ts` | POST: complete cart → order, clears cart cookie |
| `app/order/[id]/page.tsx` | RSC confirmation: order number, items, total (Store API `fields=*`) |
| `lib/medusa.ts` | + address/shipping/payment-collection/session/complete/order helpers |
| `components/CartDrawer.tsx` | Checkout button → `/checkout` |

## The checkout flow

```
/checkout (client form)
  → POST /api/checkout/shipping     {address}      → cart address + shipping option ($5)
  → POST /api/checkout/payment                    → payment collection + pp_stripe session → client_secret
  → Stripe Payment Element (test publishable key) → user enters 4242… → stripe.confirmPayment
  → paymentIntent.status === "succeeded"
  → POST /api/checkout/complete                   → cart complete → ORDER
  → /order/{id} confirmation page (order number + items + total)
```

## ✅ VERIFIED LIVE with real test keys (2026-07-31 21:41+)

Keys wired from `stripe-keys.txt` (backend: STRIPE_SECRET_KEY/STRIPE_WEBHOOK_SECRET,
storefront: STRIPE_PUBLISHABLE_KEY). Full card flow executed against the real Stripe API
(simulating the browser Payment Element: tok_visa = 4242 4242 4242 4242):

```
1. cart + address + Standard Shipping (US)
2. payment session (pp_stripe) → client_secret pi_3TzJ8A…
3. card confirm (4242) → requires_capture   ← manual-capture provider, normal
4. cart complete → ORDER order_01KYWFFMF7E4YM9DZDEB3ZGWET (display #2)
```

Admin API verification (NOT just UI):
```
order: order_01KYWFFMF7E4YM9DZDEB3ZGWET | display #2 | status: pending | payment_status: AUTHORIZED
line items: Heritage Aromatherapy Candle Trio × 2 @ 4200 = 8400c
payment: pp_stripe session → status: authorized   total: 8900c ($89.00)
```

**Important behavior:** Medusa's Stripe provider uses **manual capture** — the card confirm
returns `requires_capture` (funds authorized, captured later on fulfillment/admin capture).
`CheckoutForm.tsx` treats `requires_capture` as success; the cart-complete step authorizes
the session → order payment_status `authorized`. This is the designed Medusa flow.

## Env vars you must set

```bash
# apps/backend/.env   (TEST MODE keys from https://dashboard.stripe.com/test/apikeys)
STRIPE_SECRET_KEY=***   # sk_test_…
STRIPE_WEBHOOK_SECRET=***   # whsec_… (optional for the demo flow; needed for async events)

# apps/storefront/.env
STRIPE_PUBLISHABLE_KEY=***   # pk_test_…
```

## Verified without keys (this session)

- Order flow end-to-end with `pp_system_default`: cart → address → shipping option
  (Standard Shipping (US) $5) → payment collection → session → **complete → `order_01KYWAGP8XQWWF3RRX1NS99X86`**
  (display #1, 1× Heritage Trio 4200c + 500c shipping = 4700c)
- Order readable via **Store API** (`GET /store/orders/:id?fields=*` → total 4700, items with prices)
  and **Admin API** (same order, status pending)
- Storefront: `/checkout` empty-cart state ✓, `/api/checkout/shipping` ✓ (Standard Shipping (US)),
  `/order/[id]` renders **Order #1, $47.00 total** ✓
- `/api/checkout/payment` fails fast with a clear error until `STRIPE_SECRET_KEY` is set ✓

## Test with the test card

```bash
# 0. Set the 3 env vars above, restart backend + storefront
# 1. Add a product to the cart on :3000
# 2. Go to /checkout, fill the form (country: United States), Continue to payment
# 3. Card: 4242 4242 4242 4242 · any future expiry · any CVC → Pay
# 4. Confirmation page shows the order number
# 5. Verify the order really exists (NOT just UI):
#    backend admin: curl -H "Authorization: Bearer <token>" \
#      http://localhost:9000/admin/orders/<order_id>?fields=id,display_id,status,total,items.title,items.quantity
#    (or the Orders list in the admin dashboard at :9000/app)
```

If payment session creation errors: confirm `STRIPE_SECRET_KEY` is a **test-mode** `sk_test_…`
key (the module is configured with the exact env name; wrong key → Stripe API auth error in
the backend logs).
