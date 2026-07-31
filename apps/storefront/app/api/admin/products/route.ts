import { NextResponse } from "next/server"
import { listProducts } from "@/lib/admin"

/** GET /api/admin/products — list products with prices. */
export async function GET() {
  try {
    const products = await listProducts()
    return NextResponse.json({ products })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
