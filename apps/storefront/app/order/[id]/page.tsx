import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { getOrder } from "@/lib/medusa"
import { formatPrice } from "@/lib/format"

export const dynamic = "force-dynamic"

export async function generateMetadata({
  params,
}: {
  params: { id: string }
}): Promise<Metadata> {
  return { title: `Order #${params.id.slice(-8)}` }
}

export default async function OrderPage({
  params,
}: {
  params: { id: string }
}) {
  const order = await getOrder(params.id)
  if (!order) notFound()

  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6">
      <div className="rounded-2xl border border-green-200 bg-green-50 p-6 text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-green-700">
          Order confirmed
        </p>
        <h1 className="mt-2 text-3xl font-bold text-gray-900">
          Order #{order.display_id}
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          Status: {order.status}
          {order.shipping_address?.first_name &&
            ` · ${order.shipping_address.first_name} ${order.shipping_address.last_name ?? ""}${
              order.shipping_address.city ? `, ${order.shipping_address.city}` : ""
            }`}
        </p>
      </div>

      <div className="mt-8 overflow-hidden rounded-2xl border border-gray-200">
        <ul className="divide-y divide-gray-200">
          {order.items.map((item) => (
            <li key={item.id} className="flex items-center justify-between px-5 py-4">
              <div>
                <p className="font-medium text-gray-900">{item.title}</p>
                <p className="text-sm text-gray-500">
                  {formatPrice(item.unit_price, order.currency_code)} × {item.quantity}
                </p>
              </div>
              <p className="font-semibold text-gray-900">
                {formatPrice(item.total, order.currency_code)}
              </p>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between border-t border-gray-200 bg-gray-50 px-5 py-4">
          <span className="font-semibold text-gray-900">Total</span>
          <span className="text-lg font-bold text-[var(--brand-primary)]">
            {formatPrice(order.total, order.currency_code)}
          </span>
        </div>
      </div>

      <div className="mt-8 text-center">
        <Link
          href="/"
          className="text-sm font-medium text-[var(--brand-primary)] underline"
        >
          Back to store
        </Link>
      </div>
    </div>
  )
}
