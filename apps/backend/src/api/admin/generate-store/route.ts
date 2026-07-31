import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  Modules,
  ProductStatus,
} from "@medusajs/framework/utils"
import {
  createInventoryLevelsWorkflow,
  createProductsWorkflow,
  createPromotionsWorkflow,
  deleteProductsWorkflow,
  deletePromotionsWorkflow,
  updateStoresWorkflow,
} from "@medusajs/medusa/core-flows"
import { generateStore } from "../../../lib/generate-store"
import { randomBytes } from "node:crypto"

/**
 * POST /admin/generate-store
 *
 * User sentence in → AI orchestrator fan-out → persisted storefront data:
 *  1. generateStore() runs brand/product/promo agents in parallel (OpenAI-compatible endpoint)
 *  2. wipes previous demo products + promo codes for a clean demo
 *  3. saves brand identity in the store's metadata (retrievable via admin)
 *  4. creates the 3 products (USD pricing, placeholder images, inventory)
 *  5. creates the promo code as a Medusa promotion
 *
 * Protected by default (route lives under the /admin prefix).
 *
 * Request body: { businessDescription: string }
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<{ businessDescription?: string }>,
  res: MedusaResponse
) => {
  const container = req.scope
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

  const { businessDescription } = req.body ?? {}
  if (
    typeof businessDescription !== "string" ||
    businessDescription.trim().length === 0
  ) {
    return res.status(400).json({
      message: "businessDescription (non-empty string) is required",
    })
  }

  try {
    // --- 1. AI orchestrator: 3 parallel sub-agents -------------------------
    logger.info(
      `[generate-store] orchestrating AI agents for: "${businessDescription}"`
    )
    const blueprint = await generateStore(businessDescription.trim())

    // --- 2. Clean slate: remove previous demo products + promos ------------
    const productModuleService = container.resolve(Modules.PRODUCT)
    const existingProducts = await productModuleService.listProducts(
      {},
      { select: ["id"] }
    )
    if (existingProducts.length > 0) {
      await deleteProductsWorkflow(container).run({
        input: { ids: existingProducts.map((p) => p.id) },
      })
      logger.info(`[generate-store] removed ${existingProducts.length} previous product(s)`)
    }

    const promotionModuleService = container.resolve(Modules.PROMOTION)
    const existingPromotions = await promotionModuleService.listPromotions({})
    if (existingPromotions.length > 0) {
      await deletePromotionsWorkflow(container).run({
        input: { ids: existingPromotions.map((p) => p.id) },
      })
      logger.info(`[generate-store] removed ${existingPromotions.length} previous promotion(s)`)
    }

    // --- 3. Persist brand identity in default store metadata ----------------
    const storeModuleService = container.resolve(Modules.STORE)
    const [store] = await storeModuleService.listStores({}, { take: 1 })
    await updateStoresWorkflow(container).run({
      input: {
        selector: { id: store.id },
        update: {
          metadata: {
            promptshop_brand: {
              name: blueprint.brandName,
              tagline: blueprint.tagline,
              colors: blueprint.colors,
              generated_at: new Date().toISOString(),
            },
          },
        },
      },
    })
    logger.info(`[generate-store] brand "${blueprint.brandName}" saved to store metadata`)

    // --- 4. Create the 3 products -------------------------------------------
    const salesChannelModuleService = container.resolve(Modules.SALES_CHANNEL)
    const [defaultSalesChannel] =
      await salesChannelModuleService.listSalesChannels({
        name: "Default Sales Channel",
      })

    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data: shippingProfiles } = await query.graph({
      entity: "shipping_profile",
      fields: ["id"],
    })

    const runSuffix = randomBytes(4).toString("hex")
    const productsData = blueprint.products.map((p) => ({
      title: p.title,
      handle: `${slugify(p.title)}-${runSuffix}`,
      description: p.description,
      status: ProductStatus.PUBLISHED,
      shipping_profile_id: shippingProfiles[0].id,
      images: [
        {
          url: `https://picsum.photos/seed/${slugify(p.title)}-${runSuffix}/800/800`,
        },
      ],
      options: [{ title: "Default", values: ["Default"] }],
      variants: [
        {
          title: "Default",
          options: { Default: "Default" },
          prices: [{ currency_code: "usd", amount: p.priceCents }],
        },
      ],
      sales_channels: [{ id: defaultSalesChannel.id }],
    }))

    const { result: createdProducts } = await createProductsWorkflow(
      container
    ).run({ input: { products: productsData } })
    logger.info(`[generate-store] created ${createdProducts.length} products`)

    // Stock the variants so checkout works
    const { data: stockLocations } = await query.graph({
      entity: "stock_location",
      fields: ["id"],
    })
    const { data: inventoryItems } = await query.graph({
      entity: "inventory_item",
      fields: ["id"],
    })
    await createInventoryLevelsWorkflow(container).run({
      input: {
        inventory_levels: inventoryItems.map((item) => ({
          location_id: stockLocations[0].id,
          stocked_quantity: 1000,
          inventory_item_id: item.id,
        })),
      },
    })
    logger.info(`[generate-store] stocked ${inventoryItems.length} inventory items`)

    // --- 5. Promo code as a Medusa promotion --------------------------------
    await createPromotionsWorkflow(container).run({
      input: {
        promotionsData: [
          {
            code: blueprint.promoCode,
            type: "standard",
            status: "active",
            application_method: {
              type: "percentage",
              target_type: "order",
              value: blueprint.percentOff,
            },
          },
        ],
      },
    })
    logger.info(
      `[generate-store] promo ${blueprint.promoCode} (${blueprint.percentOff}% off) created`
    )

    res.status(201).json({
      brandName: blueprint.brandName,
      tagline: blueprint.tagline,
      colors: blueprint.colors,
      promoCode: blueprint.promoCode,
      percentOff: blueprint.percentOff,
      products: createdProducts.map((p) => ({
        id: p.id,
        title: p.title,
        description: p.description,
        price: p.variants?.[0]?.prices?.[0]?.amount ?? null,
        image_url: p.images?.[0]?.url ?? null,
      })),
      generatedAt: new Date().toISOString(),
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    logger.error(`[generate-store] failed: ${message}`)
    res.status(500).json({ message })
  }
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
}
