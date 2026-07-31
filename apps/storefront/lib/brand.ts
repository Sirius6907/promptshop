/**
 * Brand identity for the hero + theme.
 *
 * The generated brand (name/tagline/colors) lives in Medusa's store
 * metadata (`promptshop_brand`), written by the Phase 2 orchestrator.
 * The public Store API has no /store endpoint in Medusa 2.18, so this calls
 * the read-only GET /store/brand route (src/api/store/brand/route.ts) which
 * exposes the metadata, then falls back to a neutral theme.
 */

import { medusaFetch, MedusaStoreError } from "./medusa"

export type Brand = {
  name: string
  tagline: string
  primaryColor: string
  secondaryColor: string
}

const FALLBACK_BRAND: Brand = {
  name: "PromptShop",
  tagline: "One sentence in. A live storefront out.",
  primaryColor: "#111827",
  secondaryColor: "#F59E0B",
}

export async function getBrand(): Promise<Brand> {
  // 1. Preferred: read-only Store API route exposing the Phase 2 brand
  try {
    const data = await medusaFetch<{
      brandName: string | null
      tagline: string | null
      colors: { primary: string; secondary: string } | null
    }>("/store/brand")
    if (data.brandName && data.tagline && data.colors?.primary && data.colors?.secondary) {
      return {
        name: data.brandName,
        tagline: data.tagline,
        primaryColor: data.colors.primary,
        secondaryColor: data.colors.secondary,
      }
    }
  } catch (err) {
    if (!(err instanceof MedusaStoreError)) {
      console.error("[brand] unexpected error reading store metadata:", err)
    }
  }

  // 2. Legacy fallback: try the store endpoint directly (future Medusa versions)
  try {
    const data = await medusaFetch<{
      store?: { metadata?: { promptshop_brand?: Partial<Brand> } | null }
    }>("/store?fields=metadata")
    const b = data.store?.metadata?.promptshop_brand
    if (b?.name && b?.tagline && b?.primaryColor && b?.secondaryColor) {
      return b as Brand
    }
  } catch {
    // 3. Neutral fallback theme
  }
  return FALLBACK_BRAND
}
