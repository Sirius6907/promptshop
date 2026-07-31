import fs from "node:fs"
import path from "node:path"
import { NextResponse } from "next/server"

/**
 * GET /api/admin/generate-status
 *
 * Tails the backend's dev log (stdout redirected to apps/backend/backend-dev.log)
 * and returns the REAL per-agent state of the Phase 2 orchestrator:
 *   { agents: { name, state: "running"|"done"|"failed", startedAt?, durationMs?, attempts? }[] }
 * The orchestrator logs start/end/duration per agent (see generate-store.ts) —
 * this surfaces those lines. No fake timers, no backend code changes.
 */

const LOG_PATH = path.join(process.cwd(), "..", "backend", "backend-dev.log")

const AGENTS = ["brandAgent", "productAgent", "promoAgent"] as const

type AgentState = {
  name: string
  state: "running" | "done" | "failed"
  startedAt?: string
  durationMs?: number
  attempts?: number
}

export async function GET() {
  let content = ""
  try {
    content = fs.readFileSync(LOG_PATH, "utf8")
  } catch {
    return NextResponse.json({
      agents: AGENTS.map((name) => ({ name, state: "running" as const })),
      logAvailable: false,
    })
  }

  // strip ANSI color codes
  const clean = content.replace(/\x1b\[[0-9;]*m/g, "")
  const lines = clean
    .split(/\r?\n/)
    .filter((l) => l.includes("[generate-store]"))

  const agents: AgentState[] = AGENTS.map((name) => {
    const own = lines.filter((l) => l.includes(`[${name}]`))
    const started = [...own].reverse().find((l) => l.includes("start="))
    const ended = [...own].reverse().find((l) => l.includes("end="))
    const attempts = own.filter((l) => l.includes("attempt 1 invalid")).length

    if (ended && started) {
      const durationMs = Number(ended.match(/duration=(\d+)ms/)?.[1] ?? NaN)
      return {
        name,
        state: ended.includes("failed") ? ("failed" as const) : ("done" as const),
        startedAt: started.match(/start=([\dT:.Z-]+)/)?.[1],
        durationMs: Number.isNaN(durationMs) ? undefined : durationMs,
        attempts,
      }
    }
    if (started) {
      return {
        name,
        state: "running" as const,
        startedAt: started.match(/start=([\dT:.Z-]+)/)?.[1],
        attempts,
      }
    }
    return { name, state: "running" as const }
  })

  return NextResponse.json({ agents, logAvailable: true })
}
