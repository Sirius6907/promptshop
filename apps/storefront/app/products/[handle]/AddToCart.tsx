"use client"

import { useState } from "react"
import { useCart } from "@/components/CartProvider"

export function AddToCart({
  variantId,
  priceCents,
  currency,
  title,
}: {
  variantId: string
  priceCents: number | null
  currency: string
  title: string
}) {
  const [quantity, setQuantity] = useState(1)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { setCount, setOpen } = useCart()

  async function add() {
    setAdding(true)
    setError(null)
    try {
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ variant_id: variantId, quantity }),
      })
      const data = (await res.json()) as {
        cart?: { items: { quantity: number }[] }
        error?: string
      }
      if (!res.ok || !data.cart) {
        throw new Error(data.error ?? `Request failed (${res.status})`)
      }
      const itemCount = data.cart.items.reduce((s, i) => s + i.quantity, 0)
      setCount(itemCount)
      setOpen(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add to cart")
    } finally {
      setAdding(false)
    }
  }

  return (
    <div>
      <div className="flex items-center gap-4">
        {/* quantity selector */}
        <div className="flex items-center rounded-lg border border-gray-300">
          <button
            type="button"
            aria-label="Decrease quantity"
            className="px-3 py-2 text-gray-600 transition hover:text-gray-900 disabled:opacity-40"
            disabled={quantity <= 1}
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
          >
            −
          </button>
          <span className="w-10 text-center text-sm font-medium" aria-live="polite">
            {quantity}
          </span>
          <button
            type="button"
            aria-label="Increase quantity"
            className="px-3 py-2 text-gray-600 transition hover:text-gray-900"
            onClick={() => setQuantity((q) => q + 1)}
          >
            +
          </button>
        </div>

        <button
          type="button"
          onClick={add}
          disabled={adding}
          className="flex-1 rounded-lg bg-[var(--brand-primary)] px-6 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
        >
          {adding ? "Adding…" : "Add to cart"}
        </button>
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <p className="mt-2 text-xs text-gray-500">
        {title} — {priceCents ? `$${(priceCents / 100).toFixed(2)}` : "—"} · {currency.toUpperCase()}
      </p>
    </div>
  )
}
