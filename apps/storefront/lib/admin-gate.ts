import { createHash } from "node:crypto"

export const ADMIN_COOKIE = "promptshop_admin"

/** Hash of ADMIN_PASSWORD — the demo gate cookie value (not forgeable without the password). */
export function adminHash(): string {
  return createHash("sha256").update(process.env.ADMIN_PASSWORD ?? "").digest("hex")
}
