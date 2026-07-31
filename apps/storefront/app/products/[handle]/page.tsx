import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { getProductByHandle } from "@/lib/medusa"
import { getProductImage } from "@/lib/unsplash"
import { formatPrice } from "@/lib/format"
import { AddToCart } from "./AddToCart"

export const dynamic = "force-dynamic"

export async function generateMetadata({
  params,
}: {
  params: { handle: string }
}): Promise<Metadata> {
  const product = await getProductByHandle(params.handle)
  return { title: product?.title ?? "Product not found" }
}

export default async function ProductPage({
  params,
}: {
  params: { handle: string }
}) {
  const product = await getProductByHandle(params.handle)
  if (!product) notFound()

  const variant = product.variants[0]
  const priceCents = variant?.prices[0]?.amount ?? null
  const currency = variant?.prices[0]?.currency_code ?? "usd"
  const image = await getProductImage(product.id, product.title, product.thumbnail)

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <nav className="mb-8 text-sm text-gray-500">
        <Link href="/" className="hover:text-gray-900 hover:underline">
          Home
        </Link>
        <span className="mx-2">/</span>
        <span className="text-gray-900">{product.title}</span>
      </nav>

      <div className="grid gap-10 md:grid-cols-2">
        {/* image */}
        <div className="aspect-square overflow-hidden rounded-2xl border border-gray-200 bg-gray-100">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={image}
            alt={product.title}
            className="h-full w-full object-cover"
          />
        </div>

        {/* details */}
        <div className="flex flex-col">
          <h1 className="text-3xl font-bold tracking-tight text-gray-900">
            {product.title}
          </h1>
          <p className="mt-3 text-2xl font-semibold text-[var(--brand-primary)]">
            {formatPrice(priceCents, currency)}
          </p>

          <div className="my-6 h-px bg-gray-200" />

          {variant ? (
            <AddToCart
              variantId={variant.id}
              priceCents={priceCents}
              currency={currency}
              title={product.title}
            />
          ) : (
            <p className="text-sm text-red-600">This product is sold out.</p>
          )}

          <div className="my-6 h-px bg-gray-200" />

          <div className="prose-sm text-gray-700">
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">
              Description
            </h2>
            <p className="whitespace-pre-line leading-relaxed">
              {product.description ?? "No description available."}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
