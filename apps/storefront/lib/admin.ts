/**
 * Minimal Medusa Admin API client (server-side only).
 * Authenticates with the admin user from env vars and caches the bearer
 * token (10 min). Used by the /admin page — never import in client code.
 */

const BACKEND_URL = process.env.MEDUSA_BACKEND_URL ?? "http://localhost:9000"
const ADMIN_EMAIL = process.env.MEDUSA_ADMIN_EMAIL
const ADMIN_PASSWORD = process.env.MEDUSA_ADMIN_PASSWORD

let cachedToken: string | null = null
let cachedTokenExpiry = 0

async function getToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedTokenExpiry) return cachedToken
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    throw new Error(
      "MEDUSA_ADMIN_EMAIL / MEDUSA_ADMIN_PASSWORD not set in apps/storefront/.env"
    )
  }
  const res = await fetch(`${BACKEND_URL}/auth/user/emailpass`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    cache: "no-store",
  })
  if (!res.ok) {
    throw new Error(`Admin auth failed (${res.status}) — check MEDUSA_ADMIN_* env vars`)
  }
  const data = (await res.json()) as { token: string }
  cachedToken = data.token
  cachedTokenExpiry = Date.now() + 10 * 60 * 1000
  return cachedToken
}

async function adminFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getToken()
  const res = await fetch(`${BACKEND_URL}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  })
  if (!res.ok) {
    throw new Error(
      `Admin API ${res.status} on ${path}: ${(await res.text()).slice(0, 300)}`
    )
  }
  return (await res.json()) as Promise<T>
}

// ---- types ----------------------------------------------------------------

export type AdminProduct = {
  id: string
  title: string
  description: string | null
  handle: string
  variants: {
    id: string
    title: string
    prices: { id: string; amount: number; currency_code: string }[]
  }[]
}

export type AdminOrder = {
  id: string
  display_id: number
  status: string
  payment_status: string
  total: number
  currency_code: string
  items: { title: string; quantity: number; total: number }[]
}

// ---- endpoints ------------------------------------------------------------

export async function listProducts(): Promise<AdminProduct[]> {
  const data = await adminFetch<{ products: AdminProduct[] }>(
    "/admin/products?fields=id,title,description,handle,variants.id,variants.title,variants.prices.id,variants.prices.amount,variants.prices.currency_code"
  )
  return data.products
}

export async function updateProduct(
  id: string,
  update: { title?: string; description?: string }
): Promise<void> {
  await adminFetch(`/admin/products/${id}`, {
    method: "POST",
    body: JSON.stringify(update),
  })
}

export async function updateVariantPrice(
  productId: string,
  variantId: string,
  priceId: string,
  amountCents: number
): Promise<void> {
  await adminFetch(`/admin/products/${productId}/variants/${variantId}`, {
    method: "POST",
    body: JSON.stringify({
      prices: [{ id: priceId, amount: amountCents, currency_code: "usd" }],
    }),
  })
}

export async function listOrders(): Promise<AdminOrder[]> {
  const data = await adminFetch<{ orders: AdminOrder[] }>(
    "/admin/orders?fields=id,display_id,status,payment_status,total,currency_code,items.title,items.quantity,items.total&order=-created_at"
  )
  return data.orders
}

/**
 * Cancel pending orders and clear their inventory reservations so the
 * generate-store wipe can delete the old products. Best-effort — pending
 * orders + their reservations block product deletion otherwise
 * ("Cannot remove inventory item(s) since they have reservations").
 */
export async function cancelPendingOrders(): Promise<number> {
  const { orders } = await adminFetch<{ orders: { id: string; status: string }[] }>(
    "/admin/orders?fields=id,status&limit=100"
  )
  const pending = orders.filter((o) => o.status !== "canceled")
  for (const o of pending) {
    await adminFetch(`/admin/orders/${o.id}/cancel`, {
      method: "POST",
      body: "{}",
    })
  }

  // Canceling does not release reservations in Medusa 2.18 — delete them.
  const resv = await adminFetch<{ reservations: { id: string }[] }>(
    "/admin/reservations?fields=id&limit=100"
  )
  for (const r of resv.reservations ?? []) {
    await adminFetch(`/admin/reservations/${r.id}`, { method: "DELETE" })
  }
  return pending.length
}

/** Proxy the Phase 2 orchestrator call. */
export async function generateStore(
  businessDescription: string
): Promise<Record<string, unknown>> {
  return adminFetch("/admin/generate-store", {
    method: "POST",
    body: JSON.stringify({ businessDescription }),
  })
}
