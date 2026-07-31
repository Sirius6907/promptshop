import type { Metadata } from "next"
import { cookies } from "next/headers"
import { adminHash } from "@/lib/admin-gate"
import { AdminClient } from "./AdminClient"
import { AdminLogin } from "./AdminLogin"
import { LogoutButton } from "./LogoutButton"

export const metadata: Metadata = { title: "Admin | PromptShop" }

export default async function AdminPage() {
  const expected = process.env.ADMIN_PASSWORD
  const authed =
    !!expected && cookies().get("promptshop_admin")?.value === adminHash()

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex items-center justify-between">
        <h1 className="text-3xl font-bold text-gray-900">Store Admin</h1>
        {authed && <LogoutButton />}
      </div>
      {authed ? <AdminClient /> : <AdminLogin />}
    </div>
  )
}
