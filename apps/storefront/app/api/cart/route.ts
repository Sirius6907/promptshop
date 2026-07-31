import { NextRequest, NextResponse } from "next/server"
import {
  addLineItem,
  createCart,
  getCart,
  listRegions,
  type MedusaCart,
} from "@/lib/medusa"

const CART_COOKIE = "promptshop_cart_id"

/**
 * GET /api/cart — returns the current cart (line items + total) for the
 * cookie-bound cart id, or an empty cart if none exists yet.
 */
export async function GET(req: NextRequest) {
  const cartId = req.cookies.get(CART_COOKIE)?.value
  if (!cartId) {
    return NextResponse.json({
      cart: { id: null, currency_code: "usd", total: 0, items: [] },
    })
  }
  try {
    const cart = await getCart(cartId)
    return NextResponse.json({ cart })
  } catch {
    // cart no longer exists / expired — reset
    const res = NextResponse.json({
      cart: { id: null, currency_code: "usd", total: 0, items: [] },
    })
    res.cookies.delete(CART_COOKIE)
    return res
  }
}

/**
 * POST /api/cart — adds a line item. Creates the Medusa cart on first use
 * (USD region) and persists the cart id in an httpOnly cookie.
 * Body: { variant_id: string, quantity: number }
 */
export async function POST(req: NextRequest) {
  let body: { variant_id?: string; quantity?: number }
  try {
    body = (await req.json()) as { variant_id?: string; quantity?: number }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  if (!body.variant_id || typeof body.variant_id !== "string") {
    return NextResponse.json(
      { error: "variant_id (string) is required" },
      { status: 400 }
    )
  }
  const quantity = Math.max(
    1,
    Math.floor(Number(body.quantity) || 1)
  )

  let cart: MedusaCart
  let cartId = req.cookies.get(CART_COOKIE)?.value

  if (!cartId) {
    // First add-to-cart: create a Medusa cart on the USD region.
    const regions = await listRegions()
    const usd = regions.find((r) => r.currency_code === "usd")
    if (!usd) {
      return NextResponse.json(
        { error: "No USD region found — run the backend seed first" },
        { status: 500 }
      )
    }
    cart = await createCart(usd.id)
    cartId = cart.id
  }

  cart = await addLineItem(cartId, body.variant_id, quantity)

  const res = NextResponse.json({
    cart: {
      id: cart.id,
      currency_code: cart.currency_code,
      total: cart.total,
      items: cart.items,
    },
  })
  res.cookies.set(CART_COOKIE, cartId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30, // 30 days
  })
  return res
}
