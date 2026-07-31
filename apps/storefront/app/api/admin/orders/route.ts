import { NextResponse } from "next/server"
import { listOrders } from "@/lib/admin"

/** GET /api/admin/orders — read-only order list. */
export async function GET() {
  try {
    const orders = await listOrders()
    return NextResponse.json({ orders })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
