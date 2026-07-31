"use client"

import { useCart } from "./CartProvider"

export function CartButton() {
  const { count, setOpen } = useCart()
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className="rounded-full border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-900 transition hover:border-[var(--brand-primary)] hover:bg-[var(--brand-primary)] hover:text-white"
      aria-label={`Open cart with ${count} items`}
    >
      Cart
      {count > 0 && (
        <span className="ml-2 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--brand-secondary)] px-1.5 text-xs font-bold text-[var(--brand-primary)]">
          {count}
        </span>
      )}
    </button>
  )
}
