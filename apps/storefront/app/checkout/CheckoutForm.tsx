"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Elements, PaymentElement, useStripe, useElements } from "@stripe/react-stripe-js"
import { loadStripe } from "@stripe/stripe-js"

const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[var(--brand-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--brand-secondary)]/40"

type Address = {
  first_name: string
  last_name: string
  address_1: string
  city: string
  postal_code: string
  country_code: string
}

export function CheckoutForm({
  cartId,
  publishableKey,
}: {
  cartId: string
  publishableKey: string
}) {
  const [address, setAddress] = useState<Address>({
    first_name: "",
    last_name: "",
    address_1: "",
    city: "",
    postal_code: "",
    country_code: "us",
  })
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [phase, setPhase] = useState<"shipping" | "payment" | "done">("shipping")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!publishableKey) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <p className="text-sm text-red-600">
          STRIPE_PUBLISHABLE_KEY is not set in apps/storefront/.env — the
          payment form can&apos;t load.
        </p>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <h1 className="text-2xl font-bold text-gray-900">Checkout</h1>

      {phase === "shipping" && (
        <ShippingStep
          address={address}
          setAddress={setAddress}
          busy={busy}
          onSubmit={async (a) => {
            setBusy(true)
            setError(null)
            try {
              const res = await fetch("/api/checkout/shipping", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ address: a }),
              })
              const data = (await res.json()) as {
                ok?: boolean
                error?: string
              }
              if (!res.ok || !data.ok) throw new Error(data.error ?? "Shipping step failed")
              const pay = await fetch("/api/checkout/payment", { method: "POST" })
              const payData = (await pay.json()) as {
                clientSecret?: string
                error?: string
              }
              if (!pay.ok || !payData.clientSecret) {
                throw new Error(payData.error ?? "Could not create payment session")
              }
              setClientSecret(payData.clientSecret)
              setPhase("payment")
            } catch (err) {
              setError(err instanceof Error ? err.message : String(err))
            } finally {
              setBusy(false)
            }
          }}
        />
      )}

      {phase === "payment" && clientSecret && (
        <StripeStep
          clientSecret={clientSecret}
          publishableKey={publishableKey}
          cartId={cartId}
          onError={setError}
        />
      )}

      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
    </div>
  )
}

function ShippingStep({
  address,
  setAddress,
  busy,
  onSubmit,
}: {
  address: Address
  setAddress: (a: Address) => void
  busy: boolean
  onSubmit: (a: Address) => Promise<void>
}) {
  const set = (field: keyof Address) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setAddress({ ...address, [field]: e.target.value })

  return (
    <form
      className="mt-8 space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        void onSubmit(address)
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">First name</label>
          <input className={inputClass} value={address.first_name} onChange={set("first_name")} required />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Last name</label>
          <input className={inputClass} value={address.last_name} onChange={set("last_name")} required />
        </div>
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium text-gray-700">Street address</label>
        <input className={inputClass} value={address.address_1} onChange={set("address_1")} required />
      </div>
      <div className="grid grid-cols-3 gap-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">City</label>
          <input className={inputClass} value={address.city} onChange={set("city")} required />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Postal code</label>
          <input className={inputClass} value={address.postal_code} onChange={set("postal_code")} required />
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Country</label>
          <select className={inputClass} value={address.country_code} onChange={set("country_code")}>
            <option value="us">United States</option>
          </select>
        </div>
      </div>
      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-lg bg-[var(--brand-primary)] px-6 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
      >
        {busy ? "Setting up payment…" : "Continue to payment"}
      </button>
    </form>
  )
}

function StripeStep({
  clientSecret,
  publishableKey,
  cartId,
  onError,
}: {
  clientSecret: string
  publishableKey: string
  cartId: string
  onError: (msg: string) => void
}) {
  const router = useRouter()
  const stripe = useStripe()
  const elements = useElements()
  const [paying, setPaying] = useState(false)

  async function pay() {
    if (!stripe || !elements) return
    setPaying(true)
    onError("")
    try {
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        redirect: "if_required",
        confirmParams: {},
      })
      if (error) {
        onError(error.message ?? "Payment failed")
        return
      }
      // Medusa's Stripe provider uses manual capture: a successful card
      // confirm returns "requires_capture" (authorized, captured on
      // fulfillment/admin). Treat both as success.
      if (
        paymentIntent?.status !== "succeeded" &&
        paymentIntent?.status !== "requires_capture"
      ) {
        onError(`Payment not confirmed (status: ${paymentIntent?.status ?? "unknown"})`)
        return
      }
      // Payment succeeded → complete the Medusa cart → order
      const res = await fetch("/api/checkout/complete", { method: "POST" })
      const data = (await res.json()) as { orderId?: string; error?: string }
      if (!res.ok || !data.orderId) {
        onError(data.error ?? "Order could not be created")
        return
      }
      router.push(`/order/${data.orderId}`)
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err))
    } finally {
      setPaying(false)
    }
  }

  return (
    <div className="mt-8">
      <Elements
        stripe={loadStripe(publishableKey)}
        options={{ clientSecret }}
      >
        <PaymentElement />
        <button
          type="button"
          onClick={pay}
          disabled={paying || !stripe}
          className="mt-6 w-full rounded-lg bg-[var(--brand-primary)] px-6 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
        >
          {paying ? "Processing payment…" : "Pay with test card"}
        </button>
        <p className="mt-3 text-center text-xs text-gray-500">
          Test card: 4242 4242 4242 4242 · any future expiry · any CVC
        </p>
      </Elements>
    </div>
  )
}
