/**
 * Minimal typed client for the Medusa Store API.
 * Every request carries the publishable API key header. Server-side only
 * (RSC pages + route handlers) — never import this from a client component.
 */

const BACKEND_URL = process.env.MEDUSA_BACKEND_URL ?? "http://localhost:9000"
const PUBLISHABLE_KEY = process.env.MEDUSA_PUBLISHABLE_KEY ?? ""

export type StoreProduct = {
  id: string
  title: string
  handle: string
  description: string | null
  thumbnail: string | null
  images: { url: string }[]
  variants: {
    id: string
    title: string
    prices: { amount: number; currency_code: string }[]
  }[]
}

export type StoreRegion = {
  id: string
  name: string
  currency_code: string
}

export type CartLineItem = {
  id: string
  quantity: number
  unit_price: number
  total: number
  title: string
  thumbnail: string | null
  variant_id: string
  variant: {
    id: string
    title: string
    product: { handle: string; title: string }
  }
}

export type MedusaCart = {
  id: string
  currency_code: string
  total: number
  item_total: number
  subtotal: number
  items: CartLineItem[]
}

export class MedusaStoreError extends Error {}

const PRODUCT_FIELDS =
  "id,title,handle,description,thumbnail,images.url,variants.id,variants.title,variants.prices.amount,variants.prices.currency_code"

const CART_FIELDS =
  "id,currency_code,total,item_total,subtotal,items.id,items.quantity,items.unit_price,items.total,items.title,items.thumbnail,items.variant_id,items.variant.title,items.variant.product.handle,items.variant.product.title"

export async function medusaFetch<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  if (!PUBLISHABLE_KEY) {
    throw new MedusaStoreError(
      "MEDUSA_PUBLISHABLE_KEY is not set. Add it to apps/storefront/.env"
    )
  }
  const res = await fetch(`${BACKEND_URL}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      "x-publishable-api-key": PUBLISHABLE_KEY,
      ...(init?.headers ?? {}),
    },
    // RSC: always fetch fresh from Medusa — never reuse stale cache
    cache: "no-store",
  })
  if (!res.ok) {
    const body = await res.text().catch(() => "")
    throw new MedusaStoreError(
      `Medusa Store API ${res.status} on ${path}: ${body.slice(0, 300)}`
    )
  }
  return (await res.json()) as Promise<T>
}

export async function listProducts(): Promise<StoreProduct[]> {
  const data = await medusaFetch<{ products: StoreProduct[] }>(
    `/store/products?fields=${PRODUCT_FIELDS}`
  )
  return data.products
}

export async function getProductByHandle(
  handle: string
): Promise<StoreProduct | null> {
  const data = await medusaFetch<{ products: StoreProduct[] }>(
    `/store/products?handle=${encodeURIComponent(handle)}&fields=${PRODUCT_FIELDS}`
  )
  return data.products[0] ?? null
}

export async function listRegions(): Promise<StoreRegion[]> {
  const data = await medusaFetch<{ regions: StoreRegion[] }>(
    "/store/regions?fields=id,name,currency_code"
  )
  return data.regions
}

export async function createCart(regionId: string): Promise<MedusaCart> {
  const data = await medusaFetch<{ cart: MedusaCart }>("/store/carts", {
    method: "POST",
    body: JSON.stringify({ region_id: regionId }),
  })
  return data.cart
}

export async function addLineItem(
  cartId: string,
  variantId: string,
  quantity: number
): Promise<MedusaCart> {
  const data = await medusaFetch<{ cart: MedusaCart }>(
    `/store/carts/${cartId}/line-items`,
    {
      method: "POST",
      body: JSON.stringify({ variant_id: variantId, quantity }),
    }
  )
  return data.cart
}

export async function getCart(cartId: string): Promise<MedusaCart> {
  const data = await medusaFetch<{ cart: MedusaCart }>(
    `/store/carts/${cartId}?fields=${CART_FIELDS}`
  )
  return data.cart
}

// ---- Phase 4: checkout helpers -------------------------------------------

export type ShippingAddress = {
  first_name: string
  last_name: string
  address_1: string
  city: string
  postal_code: string
  country_code: string
}

export type ShippingOption = {
  id: string
  name: string
}

export type PaymentSession = {
  id: string
  provider_id: string
  status: string
  data?: Record<string, unknown> & { client_secret?: string }
}

export type Order = {
  id: string
  display_id: number
  status: string
  total: number
  currency_code: string
  items: {
    id: string
    title: string
    quantity: number
    unit_price: number
    total: number
  }[]
  shipping_address?: {
    first_name?: string
    last_name?: string
    city?: string
  }
}

export async function updateCartAddress(
  cartId: string,
  shippingAddress: ShippingAddress
): Promise<void> {
  await medusaFetch(`/store/carts/${cartId}`, {
    method: "POST",
    body: JSON.stringify({ shipping_address: shippingAddress }),
  })
}

export async function listShippingOptions(
  cartId: string
): Promise<ShippingOption[]> {
  const data = await medusaFetch<{ shipping_options: ShippingOption[] }>(
    `/store/shipping-options?cart_id=${cartId}`
  )
  return data.shipping_options
}

export async function addShippingMethod(
  cartId: string,
  optionId: string
): Promise<void> {
  await medusaFetch(`/store/carts/${cartId}/shipping-methods`, {
    method: "POST",
    body: JSON.stringify({ option_id: optionId }),
  })
}

export async function createPaymentCollection(
  cartId: string
): Promise<string> {
  const data = await medusaFetch<{ payment_collection: { id: string } }>(
    "/store/payment-collections",
    { method: "POST", body: JSON.stringify({ cart_id: cartId }) }
  )
  return data.payment_collection.id
}

export async function createPaymentSession(
  paymentCollectionId: string,
  providerId: string
): Promise<PaymentSession> {
  const data = await medusaFetch<{
    payment_collection: { payment_sessions: PaymentSession[] }
  }>(`/store/payment-collections/${paymentCollectionId}/payment-sessions`, {
    method: "POST",
    body: JSON.stringify({ provider_id: providerId }),
  })
  const session = data.payment_collection.payment_sessions[0]
  if (!session) {
    throw new MedusaStoreError("No payment session was created")
  }
  return session
}

export async function completeCart(cartId: string): Promise<Order> {
  const data = await medusaFetch<{ type: string; order: Order }>(
    `/store/carts/${cartId}/complete`,
    { method: "POST" }
  )
  if (data.type !== "order" || !data.order) {
    throw new MedusaStoreError("Cart could not be completed")
  }
  return data.order
}

export async function getOrder(orderId: string): Promise<Order | null> {
  const data = await medusaFetch<{ order: Order }>(
    `/store/orders/${orderId}?fields=*`
  )
  return data.order ?? null
}
