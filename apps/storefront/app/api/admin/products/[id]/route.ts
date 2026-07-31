import { NextRequest, NextResponse } from "next/server"
import { updateProduct } from "@/lib/admin"

/**
 * POST /api/admin/products/:id
 * Body: { title?, description? } — inline edit save via the Admin API.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  let body: { title?: string; description?: string }
  try {
    body = (await req.json()) as { title?: string; description?: string }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const update: { title?: string; description?: string } = {}
  if (typeof body.title === "string" && body.title.trim() !== "") {
    update.title = body.title.trim()
  }
  if (typeof body.description === "string") {
    update.description = body.description
  }
  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 })
  }

  try {
    await updateProduct(params.id, update)
    return NextResponse.json({ ok: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
