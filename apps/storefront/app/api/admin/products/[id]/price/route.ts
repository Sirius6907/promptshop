import { NextRequest, NextResponse } from "next/server"
import { updateVariantPrice } from "@/lib/admin"

/**
 * POST /api/admin/products/:id/price
 * Body: { variantId, priceId, amountCents } — inline price edit via the Admin API.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  let body: { variantId?: string; priceId?: string; amountCents?: number }
  try {
    body = (await req.json()) as {
      variantId?: string
      priceId?: string
      amountCents?: number
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  if (
    !body.variantId ||
    !body.priceId ||
    typeof body.amountCents !== "number" ||
    body.amountCents <= 0
  ) {
    return NextResponse.json(
      { error: "variantId, priceId and amountCents (>0) are required" },
      { status: 400 }
    )
  }

  try {
    await updateVariantPrice(
      params.id,
      body.variantId,
      body.priceId,
      Math.round(body.amountCents)
    )
    return NextResponse.json({ ok: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
