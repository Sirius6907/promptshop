import { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  ModuleRegistrationName,
  Modules,
} from "@medusajs/framework/utils"
import {
  createShippingOptionsWorkflow,
  linkSalesChannelsToStockLocationWorkflow,
} from "@medusajs/medusa/core-flows"

/**
 * PromptShop shipping seed (Phase 4, idempotent).
 *
 * Ensures the USD region ("PromptShop Region") can actually ship:
 *  - a fulfillment set + service zone covering the US
 *  - a flat "Standard Shipping (US)" shipping option ($5, manual provider)
 *  - stock location linked to the Default Sales Channel
 *
 * Run with: npx medusa exec ./src/scripts/seed-shipping.ts
 * Safe to run repeatedly — checks before creating.
 */
export default async function seedShipping({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const regionModuleService = container.resolve(Modules.REGION)
  const fulfillmentModuleService = container.resolve(
    ModuleRegistrationName.FULFILLMENT
  )

  const usdRegion = (
    await regionModuleService.listRegions({ currency_code: "usd" })
  )[0]
  if (!usdRegion) {
    throw new Error("USD region not found — run src/scripts/seed.ts first.")
  }

  const { data: stockLocations } = await query.graph({
    entity: "stock_location",
    fields: ["id"],
  })
  const stockLocation = stockLocations[0]

  const { data: shippingProfiles } = await query.graph({
    entity: "shipping_profile",
    fields: ["id"],
  })
  const shippingProfile = shippingProfiles[0]

  // 1. US fulfillment set + service zone (idempotent by name)
  let fulfillmentSet = (
    await fulfillmentModuleService.listFulfillmentSets({
      name: "PromptShop US delivery",
    })
  )[0]

  if (!fulfillmentSet) {
    const created = await fulfillmentModuleService.createFulfillmentSets({
      name: "PromptShop US delivery",
      type: "shipping",
      service_zones: [
        {
          name: "United States",
          geo_zones: [{ country_code: "us", type: "country" }],
        },
      ],
    })
    fulfillmentSet = created
    logger.info("Created PromptShop US fulfillment set.")

    await link.create({
      [Modules.STOCK_LOCATION]: { stock_location_id: stockLocation.id },
      [Modules.FULFILLMENT]: { fulfillment_set_id: fulfillmentSet.id },
    })
  } else {
    logger.info("US fulfillment set already exists — skipping.")
  }

  const serviceZoneId = fulfillmentSet.service_zones?.[0]?.id
  if (!serviceZoneId) {
    throw new Error("US fulfillment set has no service zone.")
  }

  // 2. Standard shipping option (idempotent by name)
  const existing = await query.graph({
    entity: "shipping_option",
    fields: ["id"],
    filters: { name: "Standard Shipping (US)" },
  })
  if ((existing.data ?? []).length > 0) {
    logger.info("Standard Shipping (US) already exists — skipping.")
  } else {
    await createShippingOptionsWorkflow(container).run({
      input: [
        {
          name: "Standard Shipping (US)",
          price_type: "flat",
          provider_id: "manual_manual",
          service_zone_id: serviceZoneId,
          shipping_profile_id: shippingProfile.id,
          type: {
            label: "Standard",
            description: "Ships in 2-3 days.",
            code: "standard",
          },
          prices: [
            { currency_code: "usd", amount: 500 },
            { region_id: usdRegion.id, amount: 500 },
          ],
          rules: [
            {
              attribute: "enabled_in_store",
              value: "true",
              operator: "eq",
            },
            {
              attribute: "is_return",
              value: "false",
              operator: "eq",
            },
          ],
        },
      ],
    })
    logger.info("Created Standard Shipping (US) — $5 flat.")
  }

  // 3. Link stock location to the default sales channel (idempotent-ish)
  const salesChannelModuleService = container.resolve(Modules.SALES_CHANNEL)
  const [defaultSalesChannel] =
    await salesChannelModuleService.listSalesChannels({
      name: "Default Sales Channel",
    })
  await linkSalesChannelsToStockLocationWorkflow(container).run({
    input: {
      id: stockLocation.id,
      add: [defaultSalesChannel.id],
    },
  })

  logger.info("Shipping seed complete.")
}
