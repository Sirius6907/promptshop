import { NextRequest, NextResponse } from "next/server"
import { cancelPendingOrders, generateStore } from "@/lib/admin"

/**
 * POST /api/admin/generate-store
 * Proxies the Phase 2 orchestrator (POST /admin/generate-store on the
 * backend) with the admin bearer token. Returns the created blueprint.
 */
export async function POST(req: NextRequest) {
  let businessDescription: string | undefined
  try {
    businessDescription = ((await req.json()) as { businessDescription?: string })
      .businessDescription
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  if (typeof businessDescription !== "string" || businessDescription.trim() === "") {
    return NextResponse.json(
      { error: "businessDescription (non-empty string) is required" },
      { status: 400 }
    )
  }

  try {
    // Release inventory reservations first: pending orders block the product
    // wipe inside the orchestrator ("reservations exist" error).
    const canceled = await cancelPendingOrders()
    const result = await generateStore(businessDescription.trim())
    return NextResponse.json({ ...result, canceledOrders: canceled })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
