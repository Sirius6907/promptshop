"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useCart } from "./CartProvider"
import { formatPrice } from "@/lib/format"

type CartItem = {
  id: string
  quantity: number
  unit_price: number
  total: number
  title: string
  thumbnail: string | null
  variant: { product: { handle: string } }
}

type CartPayload = {
  cart: {
    id: string
    currency_code: string
    total: number
    items: CartItem[]
  }
}

export function CartDrawer() {
  const { open, setOpen } = useCart()
  const [payload, setPayload] = useState<CartPayload | null>(null)
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/cart", { cache: "no-store" })
      if (res.ok) setPayload((await res.json()) as CartPayload)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (open) void load()
  }, [open, load])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    if (open) window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, setOpen])

  if (!open) return null

  const items = payload?.cart.items ?? []
  const total = payload?.cart.total ?? 0
  const currency = payload?.cart.currency_code ?? "usd"
  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0)

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Cart">
      {/* backdrop */}
      <button
        type="button"
        aria-label="Close cart"
        className="absolute inset-0 bg-black/40"
        onClick={() => setOpen(false)}
      />
      {/* panel */}
      <div className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-gray-900">
            Your cart
            {itemCount > 0 && (
              <span className="ml-2 text-sm font-normal text-gray-500">
                {itemCount} item{itemCount === 1 ? "" : "s"}
              </span>
            )}
          </h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-full p-2 text-gray-500 transition hover:bg-gray-100"
            aria-label="Close"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
              <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading && items.length === 0 ? (
            <p className="text-sm text-gray-500">Loading cart…</p>
          ) : items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
              <p className="text-sm text-gray-500">Your cart is empty.</p>
              <Link
                href="/"
                onClick={() => setOpen(false)}
                className="text-sm font-medium text-[var(--brand-primary)] underline"
              >
                Start shopping
              </Link>
            </div>
          ) : (
            <ul className="space-y-4">
              {items.map((item) => (
                <li key={item.id} className="flex gap-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.thumbnail ?? ""}
                    alt={item.title}
                    className="h-20 w-20 flex-shrink-0 rounded-lg border border-gray-200 object-cover"
                  />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <Link
                      href={`/products/${item.variant.product.handle}`}
                      onClick={() => setOpen(false)}
                      className="truncate text-sm font-medium text-gray-900 hover:underline"
                    >
                      {item.title}
                    </Link>
                    <p className="text-xs text-gray-500">Qty {item.quantity}</p>
                    <p className="mt-auto text-sm font-semibold text-gray-900">
                      {formatPrice(item.total, currency)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-gray-200 px-5 py-4">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-sm font-medium text-gray-600">Total</span>
            <span className="text-lg font-bold text-gray-900">
              {formatPrice(total, currency)}
            </span>
          </div>
          <Link
            href="/checkout"
            onClick={() => setOpen(false)}
            className="block w-full rounded-lg bg-[var(--brand-primary)] px-4 py-3 text-center text-sm font-semibold text-white transition hover:opacity-90"
          >
            Checkout
          </Link>
        </div>
      </div>
    </div>
  )
}
