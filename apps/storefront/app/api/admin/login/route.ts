import { createHash } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { ADMIN_COOKIE, adminHash } from "@/lib/admin-gate"

/**
 * POST /api/admin/login  { password }
 * Demo gate: sets an httpOnly cookie whose value is a hash of ADMIN_PASSWORD
 * (can't be forged without knowing the password). NOT production auth.
 */
export async function POST(req: NextRequest) {
  const expected = process.env.ADMIN_PASSWORD
  if (!expected) {
    return NextResponse.json({ error: "ADMIN_PASSWORD not set" }, { status: 500 })
  }

  let password: string | undefined
  try {
    password = ((await req.json()) as { password?: string }).password
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  if (!password || password !== expected) {
    return NextResponse.json({ error: "Wrong password" }, { status: 401 })
  }

  const res = NextResponse.json({ ok: true })
  res.cookies.set(ADMIN_COOKIE, adminHash(), {
    httpOnly: true,
    sameSite: "lax",
    path: "/admin",
    maxAge: 60 * 60 * 12, // 12h demo session
  })
  return res
}
