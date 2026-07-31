import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

/**
 * POST /admin/generate-store
 *
 * Phase 1 stub: accepts a business description and returns a hardcoded
 * storefront blueprint. Phase 2 will replace the hardcoded payload with
 * real AI orchestrator fan-out (brand agent, product agent, promo agent)
 * writing into Medusa via the Admin API.
 *
 * Protected by default (route lives under the /admin prefix).
 *
 * Request body: { businessDescription: string }
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<{ businessDescription?: string }>,
  res: MedusaResponse
) => {
  const { businessDescription } = req.body ?? {}

  // TODO(phase-2): fan out to AI sub-agents and persist via Admin API.
  // For now, return a deterministic blueprint so the contract is testable.
  res.status(200).json({
    brandName: "Candle & Co.",
    tagline: "Hand-poured candles for slow evenings",
    colors: {
      primary: "#1F2937",
      secondary: "#F59E0B",
    },
    products: [
      {
        title: "Amber Nocturne Candle",
        description:
          "A hand-poured soy wax candle with warm amber, smoked vanilla, and a whisper of sandalwood. Burns for 45 hours and ships in plastic-free packaging.",
        price: 2400,
        image_url:
          "https://images.unsplash.com/photo-1603006905003-be475563bc59?w=800&q=80",
      },
      {
        title: "Lavender Field Candle",
        description:
          "French lavender and white tea in a reusable glass jar. Calming, clean-burning, and made in small batches with cotton wicks.",
        price: 2800,
        image_url:
          "https://images.unsplash.com/photo-1602874801007-bd458bb1b8b6?w=800&q=80",
      },
      {
        title: "Midnight Cedar Diffuser",
        description:
          "Cedarwood, vetiver, and bergamot reed diffuser that gently scents a room for up to 12 weeks. No flame, no fuss.",
        price: 3200,
        image_url:
          "https://images.unsplash.com/photo-1519710164239-da123dc03ef4?w=800&q=80",
      },
    ],
    promoCode: "WELCOME10",
    receivedDescription: businessDescription ?? null,
  })
}
