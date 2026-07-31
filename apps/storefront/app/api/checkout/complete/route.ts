import { NextRequest, NextResponse } from "next/server"
import { completeCart } from "@/lib/medusa"

const CART_COOKIE = "promptshop_cart_id"

/**
 * POST /api/checkout/complete
 * Completes the cookie-bound cart → order. Returns { orderId, displayId }.
 */
export async function POST(req: NextRequest) {
  const cartId = req.cookies.get(CART_COOKIE)?.value
  if (!cartId) {
    return NextResponse.json({ error: "No cart found" }, { status: 400 })
  }

  try {
    const order = await completeCart(cartId)
    // cart is consumed — clear the cookie
    const res = NextResponse.json({
      orderId: order.id,
      displayId: order.display_id,
    })
    res.cookies.delete(CART_COOKIE)
    return res
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
