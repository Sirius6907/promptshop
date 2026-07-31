/**
 * PromptShop AI orchestrator.
 *
 * Takes one business description sentence and fans out to three parallel
 * sub-agent calls (brand, product, promo) against an OpenAI-compatible
 * chat completions endpoint, each returning STRICT JSON. All three run
 * concurrently via Promise.all — the timing logs prove parallelism.
 *
 * Env vars (all required):
 *   OPENAI_BASE_URL   e.g. https://my-proxy.example.com/v1  (no trailing slash needed)
 *   OPENAI_API_KEY    Bearer token for the endpoint
 *   OPENAI_MODEL      your model name — read from env, never hardcoded
 */

export type BrandResult = {
  name: string
  tagline: string
  primaryColor: string
  secondaryColor: string
}

export type ProductResult = {
  title: string
  description: string
  priceCents: number
}

export type PromoResult = {
  code: string
  percentOff: number
}

export type StoreBlueprint = {
  brandName: string
  tagline: string
  colors: { primary: string; secondary: string }
  products: ProductResult[]
  promoCode: string
  percentOff: number
}

const log = (agentName: string, message: string) =>
  console.log(`[generate-store] [${agentName}] ${message}`)

/**
 * Errors that must NOT trigger the JSON retry: env misconfiguration or
 * upstream API/network failures (retrying those with a "return ONLY JSON"
 * reminder is pointless and doubles latency).
 */
class NonRetryableError extends Error {}

/** Returns the list of missing required env vars (empty when all present). */
function missingEnvVars(): string[] {
  const missing: string[] = []
  if (!process.env.OPENAI_API_KEY) missing.push("OPENAI_API_KEY")
  if (!process.env.OPENAI_BASE_URL) missing.push("OPENAI_BASE_URL")
  if (!process.env.OPENAI_MODEL) missing.push("OPENAI_MODEL")
  return missing
}

function envError(): Error {
  return new NonRetryableError(
    `Missing env var(s): ${missingEnvVars().join(", ")}. ` +
      "Add them to apps/backend/.env before using /admin/generate-store."
  )
}

/** Single raw call to the OpenAI-compatible chat completions endpoint. */
async function callChatCompletions(
  agentName: string,
  system: string,
  userContent: string
): Promise<string> {
  if (missingEnvVars().length > 0) throw envError()

  const url = `${process.env.OPENAI_BASE_URL!.replace(/\/+$/, "")}/chat/completions`
  const payload = JSON.stringify({
    model: process.env.OPENAI_MODEL,
    messages: [
      { role: "system", content: system },
      { role: "user", content: userContent },
    ],
    temperature: 0.7,
  })

  // Transient upstream failures (5xx/429/network) get bounded retries with
  // backoff — separate from the JSON retry-once in callAgentStrict. Real
  // proxy timeouts are intermittent; a fresh attempt usually succeeds.
  const MAX_API_ATTEMPTS = 3
  for (let attempt = 1; attempt <= MAX_API_ATTEMPTS; attempt++) {
    let res: Response
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: payload,
      })
    } catch (err) {
      if (attempt < MAX_API_ATTEMPTS) {
        log(
          agentName,
          `network error (attempt ${attempt}/${MAX_API_ATTEMPTS}), retrying in ${1500 * attempt}ms`
        )
        await new Promise((r) => setTimeout(r, 1500 * attempt))
        continue
      }
      throw new NonRetryableError(
        `Network error calling chat completions for ${agentName}: ${err instanceof Error ? err.message : String(err)}`
      )
    }

    if (res.ok) {
      // The proxy may append trailing bytes after the JSON body (e.g. an SSE
      // "data: [DONE]" marker) — read as text and extract the JSON envelope.
      const data = parseJson<{
        choices?: { message?: { content?: string } }[]
      }>(await res.text())
      const text = data.choices?.[0]?.message?.content
      if (!text) {
        throw new Error(`Chat completions returned no content for ${agentName}`)
      }
      return text
    }

    const body = await res.text().catch(() => "")
    if (attempt < MAX_API_ATTEMPTS && (res.status === 429 || res.status >= 500)) {
      log(
        agentName,
        `API ${res.status} (attempt ${attempt}/${MAX_API_ATTEMPTS}), retrying in ${1500 * attempt}ms`
      )
      await new Promise((r) => setTimeout(r, 1500 * attempt))
      continue
    }
    throw new NonRetryableError(
      `Chat completions API error ${res.status} for ${agentName}: ${body.slice(0, 300)}`
    )
  }

  // Unreachable — every path above either returns or throws.
  throw new NonRetryableError(`chat completions call failed for ${agentName}`)
}

/** Parse model output as JSON, tolerating markdown fences AND trailing prose. */
function parseJson<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
  try {
    return JSON.parse(cleaned) as T
  } catch {
    // fall through to extraction
  }
  // Some models append prose after the JSON — extract the first balanced
  // JSON value ({...} or [...]) and parse just that.
  const start = cleaned.search(/[[{]/)
  if (start === -1) {
    throw new SyntaxError("no JSON object or array found in model output")
  }
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < cleaned.length; i++) {
    const ch = cleaned[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === "\\") escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === "{" || ch === "[") depth++
    else if (ch === "}" || ch === "]") {
      depth--
      if (depth === 0) {
        return JSON.parse(cleaned.slice(start, i + 1)) as T
      }
    }
  }
  throw new SyntaxError("unbalanced JSON in model output")
}

/**
 * One agent call with the strict-JSON contract:
 *  - call the model with the system prompt
 *  - JSON.parse the output (shape-validated per agent)
 *  - on failure, retry ONCE with a hard JSON reminder
 *  - on second failure, throw an error naming the agent
 * Logs start/end/duration so parallel execution is visible.
 */
async function callAgentStrict<T>(
  agentName: string,
  systemPrompt: string,
  userContent: string,
  validate: (value: unknown) => T
): Promise<T> {
  const start = Date.now()
  log(agentName, `start=${new Date(start).toISOString()}`)

  const attempt = async (reminder: string | null): Promise<T> => {
    const system = reminder ? `${systemPrompt}\n\n${reminder}` : systemPrompt
    const text = await callChatCompletions(agentName, system, userContent)
    // JSON.parse failure OR contract mismatch counts as an invalid response
    return validate(parseJson<T>(text))
  }

  try {
    const result = await attempt(null)
    log(
      agentName,
      `end=${new Date().toISOString()} duration=${Date.now() - start}ms (attempt 1)`
    )
    return result
  } catch (firstErr) {
    // API/env/network failures: fail fast — the JSON retry only helps with
    // malformed model output, not upstream errors.
    if (firstErr instanceof NonRetryableError) {
      throw new Error(`[${agentName}] failed: ${firstErr.message}`)
    }
    log(
      agentName,
      `attempt 1 invalid: ${firstErr instanceof Error ? firstErr.message : String(firstErr)}`
    )
    try {
      const result = await attempt(
        "Your last response was not valid JSON. Return ONLY the JSON object, nothing else."
      )
      log(
        agentName,
        `end=${new Date().toISOString()} duration=${Date.now() - start}ms (attempt 2 after retry)`
      )
      return result
    } catch (secondErr) {
      const detail =
        secondErr instanceof Error ? secondErr.message : String(secondErr)
      throw new Error(`[${agentName}] failed twice: ${detail}`)
    }
  }
}

// ---- per-agent validators --------------------------------------------------

function validateBrand(value: unknown): BrandResult {
  const v = value as Partial<BrandResult>
  if (
    typeof v.name !== "string" ||
    typeof v.tagline !== "string" ||
    typeof v.primaryColor !== "string" ||
    typeof v.secondaryColor !== "string"
  ) {
    throw new Error("brand output missing name/tagline/primaryColor/secondaryColor")
  }
  return {
    name: v.name,
    tagline: v.tagline,
    primaryColor: v.primaryColor,
    secondaryColor: v.secondaryColor,
  }
}

function validateProducts(value: unknown): ProductResult[] {
  if (!Array.isArray(value) || value.length !== 3) {
    throw new Error("product output must be an array of exactly 3 products")
  }
  return value.map((item, i) => {
    const p = item as Partial<ProductResult>
    if (
      typeof p.title !== "string" ||
      typeof p.description !== "string" ||
      typeof p.priceCents !== "number" ||
      !Number.isInteger(p.priceCents) ||
      p.priceCents <= 0
    ) {
      throw new Error(
        `product #${i + 1} missing title/description/priceCents (integer > 0)`
      )
    }
    return { title: p.title, description: p.description, priceCents: p.priceCents }
  })
}

function validatePromo(value: unknown): PromoResult {
  const v = value as Partial<PromoResult>
  if (
    typeof v.code !== "string" ||
    typeof v.percentOff !== "number" ||
    !Number.isInteger(v.percentOff) ||
    v.percentOff <= 0
  ) {
    throw new Error("promo output missing code/percentOff (integer > 0)")
  }
  return { code: v.code, percentOff: v.percentOff }
}

// ---- prompts ---------------------------------------------------------------

const brandPrompt = `You are a brand strategist. Given a business description, design a brand identity.
Return STRICT JSON only — no markdown fences, no prose, no commentary, no trailing text.
Respond with EXACTLY this shape:
{"name": string, "tagline": string, "primaryColor": string, "secondaryColor": string}
Rules:
- name: short (1-3 words), memorable, plausible as a real store name for the niche.
- tagline: one sentence under 12 words.
- primaryColor / secondaryColor: valid 6-digit hex codes with "#" prefix (e.g. "#1F2937"), chosen to fit the niche's vibe.`

const productPrompt = `You are a product designer for a handmade / print-on-demand goods store. Given a business description, invent exactly 3 sellable products.
Return STRICT JSON only — no markdown fences, no prose, no commentary.
Respond with EXACTLY this shape — a JSON array of exactly 3 objects:
[{"title": string, "description": string, "priceCents": number}, ...]
Rules:
- title: product name, 2-6 words, distinct per product.
- description: 150-200 words, persuasive but factual storefront copy, unique per product. Count your words carefully.
- priceCents: integer in USD cents, premium-but-reasonable for handmade goods (e.g. 2400 = $24).`

const promoPrompt = `You are a growth marketer for an ecommerce launch. Given a business description, invent one promo code.
Return STRICT JSON only — no markdown fences, no prose, no commentary.
Respond with EXACTLY this shape:
{"code": string, "percentOff": number}
Rules:
- code: uppercase letters and digits only, 6-12 chars, no spaces (e.g. "WELCOME10").
- percentOff: integer between 5 and 30.`

// ---- public entry point ----------------------------------------------------

/**
 * Orchestrates the three sub-agents in parallel and returns the full
 * storefront blueprint. Throws with an agent-named error if any agent
 * fails twice.
 */
export async function generateStore(
  businessDescription: string
): Promise<StoreBlueprint> {
  if (missingEnvVars().length > 0) throw envError()

  log("orchestrator", `firing 3 sub-agents in parallel for: "${businessDescription}"`)

  const [brand, products, promo] = await Promise.all([
    callAgentStrict<BrandResult>(
      "brandAgent",
      brandPrompt,
      businessDescription,
      validateBrand
    ),
    callAgentStrict<ProductResult[]>(
      "productAgent",
      productPrompt,
      businessDescription,
      validateProducts
    ),
    callAgentStrict<PromoResult>(
      "promoAgent",
      promoPrompt,
      businessDescription,
      validatePromo
    ),
  ])

  log("orchestrator", `all 3 agents returned. brand="${brand.name}", products=${products.length}, promo=${promo.code}`)

  return {
    brandName: brand.name,
    tagline: brand.tagline,
    colors: { primary: brand.primaryColor, secondary: brand.secondaryColor },
    products,
    promoCode: promo.code,
    percentOff: promo.percentOff,
  }
}
