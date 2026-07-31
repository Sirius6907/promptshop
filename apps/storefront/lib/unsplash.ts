/**
 * Server-side Unsplash lookup, keyed by product title, cached per product id.
 * Falls back to the product's Medusa thumbnail (picsum placeholder) if
 * UNSPLASH_ACCESS_KEY is unset or the search fails — the storefront must
 * never break because of an image provider hiccup.
 */

import { readCache, writeCache } from "./cache"

export async function getProductImage(
  productId: string,
  title: string,
  fallbackUrl: string | null
): Promise<string> {
  const cached = readCache(productId)
  if (cached) return cached

  const accessKey = process.env.UNSPLASH_ACCESS_KEY
  if (accessKey) {
    try {
      const res = await fetch(
        `https://api.unsplash.com/search/photos?query=${encodeURIComponent(
          title
        )}&per_page=1&orientation=landscape`,
        {
          headers: { Authorization: `Client-ID ${accessKey}` },
          cache: "no-store",
        }
      )
      if (res.ok) {
        const data = (await res.json()) as {
          results?: { urls?: { regular?: string } }[]
        }
        const url = data.results?.[0]?.urls?.regular
        if (url) {
          writeCache(productId, url)
          return url
        }
      }
    } catch {
      // fall through to placeholder
    }
  }

  return fallbackUrl ?? `https://picsum.photos/seed/${encodeURIComponent(title)}/800/800`
}
