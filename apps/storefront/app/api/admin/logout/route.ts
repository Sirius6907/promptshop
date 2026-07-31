import { NextResponse } from "next/server"

/** POST /api/admin/logout — clears the admin gate cookie. */
export async function POST() {
  const res = NextResponse.json({ ok: true })
  res.cookies.delete("promptshop_admin")
  return res
}
