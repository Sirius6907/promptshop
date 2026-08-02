#!/usr/bin/env node
/**
 * PromptShop env validator (cross-platform, Node).
 *
 * Verifies both apps' required env vars are present (and non-placeholder)
 * before anything expensive runs. Because .env files are gitignored, this
 * script reads .env.template to learn the required keys, then checks the
 * live .env (if present). Prints a unified report and exits non-zero when
 * any REQUIRED key is missing.
 *
 * Usage:
 *   node scripts/check-env.mjs
 *   node scripts/check-env.mjs --json   # machine-readable
 */
import { readFileSync, existsSync } from "node:fs"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, "..")

// Apps that must have a complete set of secrets before boot.
const APPS = [
  { name: "backend", required: true },
  { name: "storefront", required: true },
]

const PLACEHOLDERS = new Set([
  "your_key_here",
  "changeme",
  "change-me",
  "xxxxx",
  "example",
  "replace",
  "todo",
  "xxx",
])

function parseEnv(file) {
  const out = {}
  if (!existsSync(file)) return out
  const raw = readFileSync(file, "utf8")
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim()
    if (!t || t.startsWith("#")) continue
    const eq = t.indexOf("=")
    if (eq === -1) continue
    const k = t.slice(0, eq).trim()
    const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, "")
    if (k) out[k] = v
  }
  return out
}

function isPlaceholder(v) {
  return PLACEHOLDERS.has(v.toLowerCase())
}

function classify(k, v) {
  const value = (v || "").toLowerCase()
  const lc = k.toLowerCase() + ":" + value
  if (lc.includes("cors")) return { kind: "cors", required: true }
  if (lc.includes("secret") || lc.includes("key") || lc.includes("password"))
    return { kind: "secret", required: true }
  if (lc.includes("url") || lc.includes("_url"))
    return { kind: "url", required: true }
  return { kind: "other", required: true }
}

async function main() {
  const json = process.argv.includes("--json")
  const results = []
  let failed = false

  for (const app of APPS) {
    const appDir = join(root, "apps", app.name)
    const templateFile = join(appDir, ".env.template")
    const envFile = join(appDir, ".env")
    const template = parseEnv(templateFile)
    const env = parseEnv(envFile)
    const keys = Object.keys(template)
    const checks = keys.map((k) => {
      const has = Object.prototype.hasOwnProperty.call(env, k)
      const val = env[k]
      const status = !has
        ? "MISSING"
        : isPlaceholder(val)
          ? "PLACEHOLDER"
          : "OK"
      if (status !== "OK") failed = true
      return { key: k, status, ...classify(k, val), present: has }
    })
    results.push({ app: app.name, templateCount: keys.length, present: Object.keys(env).length, checks })
  }

  if (json) {
    console.log(JSON.stringify({ ok: !failed, results }, null, 2))
    process.exit(failed ? 1 : 0)
  }

  console.log("PromptShop env check")
  console.log("=".repeat(40))
  for (const r of results) {
    console.log(`\n[${r.app}] template keys: ${r.templateCount}, live .env vars: ${r.present}`)
    for (const c of r.checks) {
      const icon = c.status === "OK" ? "[OK]" : c.status === "MISSING" ? "[!!]" : "[??]"
      console.log(`  ${icon} ${c.key}`)
    }
  }
  console.log("\n" + "=".repeat(40))
  if (failed) {
    console.log("RESULT: FAIL - missing/placeholder env vars. Create apps/*/.env from .env.template.")
    process.exit(1)
  }
  console.log("RESULT: PASS - all env vars present.")
}

main().catch((e) => {
  console.error("env check error:", e.message)
  process.exit(2)
})