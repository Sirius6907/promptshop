# PromptShop Demo Video — Recording Guide & Teleprompter

**Target:** 2–3 min | **URL:** http://localhost:3000 | **Admin:** http://localhost:3000/admin
**Admin password:** `promptshop-admin` | **Test card:** `4242 4242 4242 4242` · any future expiry · any CVC

---

## ⚠️ PRE-RECORDING CHECKLIST (10 min)

1. **Browser prep:** Fresh **incognito/private window** (clean cart cookie = clean demo). No devtools open. Close notifications (Windows: Focus Assist ON).
2. **Window size:** maximized, zoom 100%. Make sure admin table + agent status are visible, not cut off.
3. **Recorder:** OBS (or Windows `Win+G`). 1080p. Mic test first. Record **browser window only**.
4. **Teleprompter:** second monitor / phone with this file open — but NOT in the recording window.
5. **Stack check** (should be all green — verified 09:33 today):
   - Postgres up · backend :9000 · storefront :3000 · admin login 200 · Stripe `pk_test_` + `sk_test_` loaded
6. **DECIDE THE NICHE BEFORE CAMERA.** Type it into the admin textarea **before pressing record** (pre-typed = smooth take). See options below.
7. **Do NOT regenerate the store before recording** — and **do NOT press Generate twice** during the take. Once on camera is the demo.

### Demo prompt options (pick one, pre-type it)
- `handmade ceramic mugs` → brand "Clay & Kiln" (already known-good, consistent with repo)
- `sustainable bamboo desk accessories`
- `artisanal soy candles`
- `small-batch coffee brewing gear`

---

## 🎬 SCENE BY SCENE (with timing budget)

### Scene 1 — Intro (0:00–0:10, ~10s)
**Screen:** storefront home page (hero visible: brand name + tagline + product grid)

> "This is PromptShop — an AI-native storefront generator. You give it a one-line business description, and it builds a complete store: brand identity, product catalog, real copy, checkout with Stripe — everything."

**Action:** nothing, just talk. (Home page = already generated demo state. Don't click.)

---

### Scene 2 — Admin: generate (0:10–0:50, ~40s)
**Action:**
1. Go to `http://localhost:3000/admin` → password `promptshop-admin` → Enter
2. Textarea already has the description → click **Generate**
3. **Agent status panel appears** — watch it live (~15–20s):
   - *Naming your brand…* → ✓ done
   - *Writing product copy…* → ✓ done (slowest, 10–16s)
   - *Setting up promo…* → ✓ done
4. Green result card: **"Store generated: <Brand> + tagline + 3 products + promo code"**

> "Behind the scenes, three AI agents run in parallel — one names the brand, one writes the product catalog and copy, one sets up the promo. This status panel isn't faked — it's polling the actual backend logs, so you're seeing real agent timing: the product agent takes the longest because it generates the most content."

**Timing note:** product agent takes ~10–16s. Keep talking while it runs — don't go silent.

---

### Scene 3 — Storefront: browse (0:50–1:20, ~30s)
**Action:**
1. Click the brand name / logo → back to home (`http://localhost:3000/`)
2. Scroll product grid: **3 products, real photos, real copy** — point at 1–2
3. Click **one product** → product page (photo, description, price)
4. Click **Add to cart** → cart drawer slides open showing the item

> "And here's the storefront — the brand, the tagline, real product photography, and product copy the agent wrote. Let's grab one and check out."

**Don't:** browse all 3 products fully — time. One deep-dive is enough.

---

### Scene 4 — Checkout: Stripe test payment (1:20–1:55, ~35s)
**Action:**
1. In cart drawer → **Checkout**
2. Shipping form (fast, ~5s): First name, Last name, Street, City, Postal code (`10001`), Country: United States → **Continue to payment**
3. Stripe PaymentElement loads (test-mode badge visible) → card: `4242 4242 4242 4242`, expiry any future (`12/30`), CVC any (`123`), ZIP `10001` → **Pay with test card**
4. **Order confirmed** page: green box "Order confirmed — Order #4", item + total

> "Checkout is a real Stripe integration — this is Stripe's test mode with the standard test card. Paying creates a real order in the Medusa backend, with the payment captured through Stripe."

**Don't:** type a real card. 4242 only.

---

### Scene 5 — Admin: order appears (1:55–2:15, ~20s)
**Action:**
1. Navigate back to `http://localhost:3000/admin` (still logged in)
2. Scroll to **Orders** table → **new order at the TOP**: `#4 · pending · <item> × 1 · $<total>`
3. Point at it: "This order just came from the checkout we did — live in the same database, no refresh tricks"

> "Back in the admin panel, the order we just placed is at the top of the orders table — real-time proof the whole loop works end to end."

---

### Scene 6 — Closing (2:15–2:30, ~10s)
**Screen:** stay on admin orders (or home)

> "Under the hood: Next.js frontend, Medusa as the commerce engine, Postgres for data, and a multi-agent orchestrator that calls an LLM to generate everything. The hardest engineering problem was the data lifecycle — regenerating a store when orders already exist means handling inventory reservations, so a brand-new store can't break existing orders. That's PromptShop."

**Total: ~2:15–2:30. Perfectly in the 2–3 min window.**

---

## 🚨 PITFALLS (read once before recording)

| Pitfall | Avoid by |
|---|---|
| Generate twice on camera | Press Generate exactly once. Extra run = new brand mid-take |
| Silent gap during product agent | Pre-planned filler lines (Scene 2) |
| Cart cookie from earlier session | Incognito window |
| Real card number | 4242 test card only |
| Admin not logged in at Scene 5 | Session persists in same window — don't close tab between 2 and 5 |
| Notifications/mic noise | Focus Assist ON, mic test |
| Order #4 not on top | Orders sort by `-created_at` — new order is always first |

## ✅ AFTER RECORDING
- Store is now a NEW brand (whatever you generated) + 1 real order (#4, the demo payment).
- **Lock it in:** run `scripts/reset-demo.ps1` → should be GO. Don't regenerate again unless you want a fresh demo niche.
- Order #1–3 (old candles demo) remain as historical canceled orders — harmless, can be part of the story ("this store has real history").

## 🔑 Reference — full click path (no narration needed)
```
/ (home) → /admin → password → textarea → Generate → [agents ✓✓✓] → result card
→ / (home) → /products/<handle> → Add to cart → drawer → Checkout
→ shipping form → Continue → 4242… → Pay → /order/<id> (confirmed)
→ /admin → Orders table → #4 on top
```
