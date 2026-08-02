#!/usr/bin/env node
/**
 * PromptShop one-command setup (cross-platform, Node).
 *
 * Boots the repo from zero on any OS: verifies env, installs deps if
 * missing, runs DB migrations + seed, and prints the run instructions.
 * Never rebuilds or force-updates existing installs.
 *
 * Usage:
 *   node scripts/setup.mjs             # standard
 *   node scripts/setup.mjs --skip-deps  # env + db only
 */
import { execSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { spawnSync } from "node:child_process"

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, "..")

const pm = detectPm()

function detectPm() {
  try {
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
    if (pkg.packageManager) return pkg.packageManager.split("@")[0]
  } catch {
    /* ignore, fall back to lockfile */
  }
  for (const f of ["npm-shrinkwrap", "yarn", "stylelint"]) {
    if (existsSync(join(root, `${f}.json`))) continue
  }
  if (existsSync(join(root, "package-lock.json"))) return "npm"
  if (existsSync(join(root, "yarn.lock"))) return "yarn"
  if (existsSync(join(root, "pnpm-lock.yaml"))) return "pnpm"
  return "npm"
}

function run(cmd, args, opts = {}) {
  console.log(`\n> ${cmd} ${args.join(" ")}`)
  const r = spawnSync(cmd, args, { stdio: "inherit", cwd: opts.cwd || root, shell: false })
  if (r.status !== 0 && !opts.tolerateFail) {
    console.error("FAILED:", cmd, r.status)
    process.exit(r.status ?? 1)
  }
  return r.status
}

async function main() {
  const skipDb = process.argv.includes("--skip-db")
  console.log("PromptShop setup")
  console.log("=".repeat(40))
  console.log(`package manager: ${default}`)

  // 1. Env gate — fail fast with clear message.
  const envCheck = run("node", ["scripts/check-env.mjs"], { tolerateFail: true })
  if (envCheck !== 0) {
    console.error("\nEnv not ready. Create apps/backend/.env and apps/storefront/.env from .env.template, then re-run.")
    process.exit(1)
  }

  // 1b. Install deps only if node_modules missing.
  if (!existsSync(join(root, "node_modules"))) {
    console.log("\n[setup] installing dependencies...")
    run(default, ["install"])
  } else {
    console.log("\n[setup] node_modules present, skipping install.")
  }

  if (skipDb) {
    console.log("\n[setup] --skip-db: not touching database, skipped migrations/seed.")
    console.log("Done. Start with: npm run dev")
    return
  }

  // 2. Migrate + seed backend (turbo tasks run from repo root).
  console.log("\n[setup] preparing database...")
  run("npm", ["run", "backend:seed"])

  console.log("\n" + "=".repeat(40))
  console.log("Setup complete.")
  console.log("  Backend  : npm run backend:dev   (http://localhost:9000)")
  console.log("  Storefront: npm run storefront:dev (http://localhost:3000)")
}

main().catch((e) => {
  console.error("setup error:", e.message)
  process.exit(1)
})