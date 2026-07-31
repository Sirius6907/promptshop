/**
 * Tiny file-backed key-value cache (JSON) for expensive lookups like the
 * Unsplash photo search. The chosen image URL for a product is written once
 * and read back on every render — no refetch, no rate-limit burn.
 * Stored in .cache/ (gitignored).
 */

import fs from "node:fs"
import path from "node:path"

const cacheDir = path.join(process.cwd(), ".cache")
const cacheFile = path.join(cacheDir, "unsplash.json")

let store: Record<string, string> | null = null

function load(): Record<string, string> {
  if (store) return store
  try {
    store = JSON.parse(fs.readFileSync(cacheFile, "utf8")) as Record<
      string,
      string
    >
  } catch {
    store = {}
  }
  return store
}

export function readCache(key: string): string | null {
  return load()[key] ?? null
}

export function writeCache(key: string, value: string): void {
  const data = load()
  data[key] = value
  try {
    fs.mkdirSync(cacheDir, { recursive: true })
    fs.writeFileSync(cacheFile, JSON.stringify(data, null, 2))
  } catch {
    // non-fatal: cache is an optimization, not a dependency
  }
}
