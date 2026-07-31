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
    // Long product titles often return zero results — try the exact title,
    // then a generic niche query. The fallback rotates the result page by
    // product id so different products get different photos.
    const page = (hash(productId) % 5) + 1
    const queries = [title, "candle"]
    for (const query of queries) {
      try {
        const res = await fetch(
          `https://api.unsplash.com/search/photos?query=${encodeURIComponent(
            query
          )}&per_page=1&orientation=landscape&page=${query === "candle" ? page : 1}`,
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
        // try next query / fall through to placeholder
      }
    }
  }

  return fallbackUrl ?? `https://picsum.photos/seed/${encodeURIComponent(title)}/800/800`
}

/** Small deterministic string hash (for rotating fallback result pages). */
function hash(input: string): number {
  let h = 0
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0
  }
  return Math.abs(h)
}
