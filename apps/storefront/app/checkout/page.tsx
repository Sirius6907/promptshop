import type { Metadata } from "next"
import { cookies } from "next/headers"
import Link from "next/link"
import { CheckoutForm } from "./CheckoutForm"

export const metadata: Metadata = { title: "Checkout" }

export default async function CheckoutPage() {
  const cartId = cookies().get("promptshop_cart_id")?.value
  const publishableKey = process.env.STRIPE_PUBLISHABLE_KEY ?? ""

  if (!cartId) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="text-2xl font-bold text-gray-900">Your cart is empty</h1>
        <p className="mt-2 text-gray-500">
          Add a product to your cart before checking out.
        </p>
        <Link
          href="/"
          className="mt-6 inline-block rounded-lg bg-[var(--brand-primary)] px-6 py-3 text-sm font-semibold text-white"
        >
          Browse products
        </Link>
      </div>
    )
  }

  return <CheckoutForm cartId={cartId} publishableKey={publishableKey} />
}
