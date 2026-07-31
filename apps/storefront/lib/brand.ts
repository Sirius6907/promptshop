/**
 * Brand identity for the hero + theme.
 *
 * The generated brand (name/tagline/colors) lives in Medusa's store
 * metadata (`promptshop_brand`), written by the Phase 2 orchestrator.
 * The public Store API has no /store endpoint in Medusa 2.18 (admin-only),
 * so this tries the endpoint for forward-compat and falls back to a neutral
 * theme. A 15-line read-only Store API route can make the real data flow —
 * see docs/PHASE-3.md.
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
  try {
    const data = await medusaFetch<{
      store?: { metadata?: { promptshop_brand?: Partial<Brand> } | null }
    }>("/store?fields=metadata")
    const b = data.store?.metadata?.promptshop_brand
    if (
      b?.name &&
      b?.tagline &&
      b?.primaryColor &&
      b?.secondaryColor
    ) {
      return b as Brand
    }
  } catch (err) {
    // no /store endpoint in this Medusa version (or key missing) — fall back
    if (!(err instanceof MedusaStoreError)) {
      console.error("[brand] unexpected error reading store metadata:", err)
    }
  }
  return FALLBACK_BRAND
}
