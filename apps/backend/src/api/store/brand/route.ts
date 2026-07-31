import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"

/**
 * GET /store/brand — READ-ONLY.
 *
 * Exposes the AI-generated brand identity (written to store metadata by the
 * Phase 2 orchestrator) through the public Store API, scoped by the
 * publishable API key like every other store route.
 *
 * Response: { brandName, tagline, colors: { primary, secondary } }
 * All fields are null until a store has been generated.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const storeModuleService = req.scope.resolve(Modules.STORE)
  const [store] = await storeModuleService.listStores({}, { take: 1 })

  const brand = (store?.metadata?.promptshop_brand ?? null) as
    | {
        name?: string
        tagline?: string
        colors?: { primary?: string; secondary?: string }
      }
    | null

  res.json({
    brandName: brand?.name ?? null,
    tagline: brand?.tagline ?? null,
    colors: brand?.colors ?? null,
  })
}
