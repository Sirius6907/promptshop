import { NextRequest, NextResponse } from "next/server"
import {
  addShippingMethod,
  listShippingOptions,
  updateCartAddress,
  type ShippingAddress,
} from "@/lib/medusa"

const CART_COOKIE = "promptshop_cart_id"

/**
 * POST /api/checkout/shipping
 * Body: { address: ShippingAddress }
 * Sets the shipping address on the cookie-bound cart and selects the first
 * applicable shipping option (demo: Standard Shipping (US), $5 flat).
 */
export async function POST(req: NextRequest) {
  const cartId = req.cookies.get(CART_COOKIE)?.value
  if (!cartId) {
    return NextResponse.json({ error: "No cart found" }, { status: 400 })
  }

  let address: ShippingAddress
  try {
    const body = (await req.json()) as { address?: ShippingAddress }
    address = body.address as ShippingAddress
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const required: (keyof ShippingAddress)[] = [
    "first_name",
    "last_name",
    "address_1",
    "city",
    "postal_code",
    "country_code",
  ]
  for (const field of required) {
    if (typeof address?.[field] !== "string" || address[field].trim() === "") {
      return NextResponse.json(
        { error: `Missing shipping field: ${field}` },
        { status: 400 }
      )
    }
  }

  try {
    await updateCartAddress(cartId, address)

    const options = await listShippingOptions(cartId)
    if (options.length === 0) {
      return NextResponse.json(
        { error: "No shipping options available for this cart" },
        { status: 500 }
      )
    }
    await addShippingMethod(cartId, options[0].id)

    return NextResponse.json({ ok: true, shippingOption: options[0].name })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
