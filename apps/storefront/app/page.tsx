import Link from "next/link"
import { getBrand } from "@/lib/brand"
import { listProducts } from "@/lib/medusa"
import { getProductImage } from "@/lib/unsplash"
import { formatPrice } from "@/lib/format"

// Always render from live Medusa data — no build-time staleness.
export const dynamic = "force-dynamic"

export default async function HomePage() {
  const [brand, products] = await Promise.all([getBrand(), listProducts()])

  // Resolve one cached Unsplash photo per product (server-side).
  const cards = await Promise.all(
    products.map(async (p) => ({
      id: p.id,
      handle: p.handle,
      title: p.title,
      priceCents: p.variants[0]?.prices[0]?.amount ?? null,
      currency: p.variants[0]?.prices[0]?.currency_code ?? "usd",
      image: await getProductImage(p.id, p.title, p.thumbnail),
    }))
  )

  return (
    <>
      {/* Hero — generated brand name + tagline */}
      <section className="bg-[var(--brand-primary)] text-white">
        <div className="mx-auto max-w-6xl px-4 py-20 text-center sm:px-6 sm:py-28">
          <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
            {brand.name}
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-lg text-white/80">
            {brand.tagline}
          </p>
          <div className="mt-8 inline-block h-1 w-16 rounded-full bg-[var(--brand-secondary)]" />
        </div>
      </section>

      {/* Product grid */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <h2 className="mb-8 text-2xl font-semibold text-gray-900">
          Our products
        </h2>
        {cards.length === 0 ? (
          <p className="text-gray-500">
            No products yet — run the Phase 2 generator
            (POST /admin/generate-store) to create some.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((card) => (
              <Link
                key={card.id}
                href={`/products/${card.handle}`}
                className="group overflow-hidden rounded-2xl border border-gray-200 bg-white transition hover:shadow-lg"
              >
                <div className="aspect-square overflow-hidden bg-gray-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={card.image}
                    alt={card.title}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                </div>
                <div className="p-5">
                  <h3 className="font-medium text-gray-900">{card.title}</h3>
                  <p className="mt-1 font-semibold text-[var(--brand-primary)]">
                    {formatPrice(card.priceCents, card.currency)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  )
}
