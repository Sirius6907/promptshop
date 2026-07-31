import { NextRequest, NextResponse } from "next/server"
import {
  createPaymentCollection,
  createPaymentSession,
} from "@/lib/medusa"

const CART_COOKIE = "promptshop_cart_id"

const STRIPE_PROVIDER_ID = "pp_stripe"

/**
 * POST /api/checkout/payment
 * Creates a payment collection + Stripe payment session for the cookie-bound
 * cart and returns the client_secret for the Payment Element.
 */
export async function POST(req: NextRequest) {
  const cartId = req.cookies.get(CART_COOKIE)?.value
  if (!cartId) {
    return NextResponse.json({ error: "No cart found" }, { status: 400 })
  }

  try {
    const paymentCollectionId = await createPaymentCollection(cartId)
    const session = await createPaymentSession(
      paymentCollectionId,
      STRIPE_PROVIDER_ID
    )

    const clientSecret =
      session.data?.client_secret ?? session.data?.clientSecret ?? null
    if (!clientSecret) {
      return NextResponse.json(
        { error: "Stripe did not return a client secret. Is STRIPE_SECRET_KEY set on the backend?" },
        { status: 500 }
      )
    }

    return NextResponse.json({
      clientSecret,
      paymentSessionId: session.id,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
