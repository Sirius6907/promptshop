"use client"

import { useRouter } from "next/navigation"

export function LogoutButton() {
  const router = useRouter()
  return (
    <button
      type="button"
      onClick={async () => {
        await fetch("/api/admin/logout", { method: "POST" })
        router.refresh()
      }}
      className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
    >
      Log out
    </button>
  )
}
