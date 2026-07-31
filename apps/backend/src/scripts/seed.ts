import { ExecArgs } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils"
import {
  createApiKeysWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  linkSalesChannelsToApiKeyWorkflow,
} from "@medusajs/medusa/core-flows"

/**
 * PromptShop idempotent seed script.
 *
 * Ensures the base store configuration exists:
 *  - One default sales channel ("Default Sales Channel")
 *  - One USD region ("PromptShop Region") usable for checkout
 *  - A publishable API key linked to the sales channel (needed by the storefront later)
 *
 * Run with: npx medusa exec ./src/scripts/seed.ts
 * Safe to run repeatedly — it checks before creating.
 */
export default async function seedPromptShop({ container }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const salesChannelModuleService = container.resolve(Modules.SALES_CHANNEL)
  const regionModuleService = container.resolve(Modules.REGION)
  const apiKeyModuleService = container.resolve(Modules.API_KEY)

  // --- 1. Default sales channel -------------------------------------------
  let defaultSalesChannel = (
    await salesChannelModuleService.listSalesChannels({
      name: "Default Sales Channel",
    })
  )[0]

  if (!defaultSalesChannel) {
    const { result } = await createSalesChannelsWorkflow(container).run({
      input: {
        salesChannelsData: [
          { name: "Default Sales Channel", description: "Created by PromptShop" },
        ],
      },
    })
    defaultSalesChannel = result[0]
    logger.info("Created Default Sales Channel.")
  } else {
    logger.info("Default Sales Channel already exists — skipping.")
  }

  // --- 2. USD region -------------------------------------------------------
  let usdRegion = (
    await regionModuleService.listRegions({ currency_code: "usd" })
  )[0]

  if (!usdRegion) {
    const { result } = await createRegionsWorkflow(container).run({
      input: {
        regions: [
          {
            name: "PromptShop Region",
            currency_code: "usd",
            payment_providers: ["pp_system_default"],
          },
        ],
      },
    })
    usdRegion = result[0]
    logger.info("Created PromptShop Region (USD).")
  } else {
    logger.info("USD region already exists — skipping.")
  }

  // --- 3. Publishable API key for the storefront ---------------------------
  let publishableApiKey = (
    await apiKeyModuleService.listApiKeys({
      type: "publishable",
      title: "PromptShop Publishable Key",
    })
  )[0]

  if (!publishableApiKey) {
    const { result } = await createApiKeysWorkflow(container).run({
      input: {
        api_keys: [
          {
            title: "PromptShop Publishable Key",
            type: "publishable",
            created_by: "",
          },
        ],
      },
    })
    publishableApiKey = result[0]

    await linkSalesChannelsToApiKeyWorkflow(container).run({
      input: {
        id: publishableApiKey.id,
        add: [defaultSalesChannel.id],
      },
    })
    logger.info("Created PromptShop Publishable Key and linked to sales channel.")
  } else {
    logger.info("PromptShop Publishable Key already exists — skipping.")
  }

  logger.info(
    `Seed complete. Sales channel: ${defaultSalesChannel.id} | Region: ${usdRegion.id} | API key: ${publishableApiKey.id}`
  )
}
