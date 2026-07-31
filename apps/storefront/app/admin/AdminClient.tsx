"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { formatPrice } from "@/lib/format"

type Product = {
  id: string
  title: string
  description: string | null
  handle: string
  variants: { id: string; prices: { id: string; amount: number; currency_code: string }[] }[]
}

type Order = {
  id: string
  display_id: number
  status: string
  payment_status: string
  total: number
  currency_code: string
  items: { title: string; quantity: number; total: number }[]
}

type AgentStatus = {
  name: string
  state: "running" | "done" | "failed"
  startedAt?: string
  durationMs?: number
  attempts?: number
}

const AGENT_LABELS: Record<string, string> = {
  brandAgent: "Naming your brand…",
  productAgent: "Writing product copy…",
  promoAgent: "Setting up promo…",
}

export function AdminClient() {
  const [products, setProducts] = useState<Product[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)

  const [description, setDescription] = useState("")
  const [generating, setGenerating] = useState(false)
  const [agents, setAgents] = useState<AgentStatus[]>([])
  const [result, setResult] = useState<{ brandName: string; tagline: string; promoCode: string; products: { title: string; price: number }[] } | null>(null)
  const [genError, setGenError] = useState<string | null>(null)

  const [savingId, setSavingId] = useState<string | null>(null)
  const [saveMsg, setSaveMsg] = useState<{ id: string; text: string; ok: boolean } | null>(null)

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const [drafts, setDrafts] = useState<Record<string, { title: string; price: string }>>({})

  const loadData = useCallback(async () => {
    try {
      const [pRes, oRes] = await Promise.all([
        fetch("/api/admin/products", { cache: "no-store" }),
        fetch("/api/admin/orders", { cache: "no-store" }),
      ])
      const p = (await pRes.json()) as { products?: Product[]; error?: string }
      const o = (await oRes.json()) as { orders?: Order[]; error?: string }
      if (p.products) setProducts(p.products)
      if (o.orders) setOrders(o.orders)
      if (p.error || o.error) setLoadError(p.error ?? o.error ?? null)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  // ---- generate -----------------------------------------------------------

  async function generate() {
    if (!description.trim() || generating) return
    setGenerating(true)
    setGenError(null)
    setResult(null)
    setAgents([
      { name: "brandAgent", state: "running" },
      { name: "productAgent", state: "running" },
      { name: "promoAgent", state: "running" },
    ])

    // poll the REAL backend logs for per-agent progress
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch("/api/admin/generate-status", { cache: "no-store" })
        const data = (await res.json()) as { agents: AgentStatus[] }
        setAgents(data.agents)
      } catch {
        // ignore transient poll errors
      }
    }, 1200)

    try {
      const res = await fetch("/api/admin/generate-store", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ businessDescription: description }),
      })
      const data = (await res.json()) as {
        brandName?: string
        tagline?: string
        promoCode?: string
        products?: { title: string; price: number }[]
        error?: string
      }
      if (!res.ok || !data.brandName) throw new Error(data.error ?? "Generation failed")
      setResult({
        brandName: data.brandName,
        tagline: data.tagline ?? "",
        promoCode: data.promoCode ?? "",
        products: data.products ?? [],
      })
      await loadData() // refresh products + orders
    } catch (err) {
      setGenError(err instanceof Error ? err.message : String(err))
    } finally {
      if (pollRef.current) clearInterval(pollRef.current)
      pollRef.current = null
      setGenerating(false)
    }
  }

  // ---- inline edit --------------------------------------------------------

  function draftFor(p: Product) {
    const d = drafts[p.id]
    if (d) return d
    const priceCents = p.variants[0]?.prices[0]?.amount ?? 0
    return { title: p.title, price: (priceCents / 100).toFixed(2) }
  }

  async function saveProduct(p: Product) {
    setSavingId(p.id)
    setSaveMsg(null)
    try {
      const d = draftFor(p)
      const variant = p.variants[0]
      const price = variant?.prices[0]
      if (!variant || !price) throw new Error("Product has no priceable variant")

      const titleRes = await fetch(`/api/admin/products/${p.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: d.title }),
      })
      if (!titleRes.ok) {
        const t = (await titleRes.json()) as { error?: string }
        throw new Error(t.error ?? "Title save failed")
      }

      const amountCents = Math.round(parseFloat(d.price) * 100)
      if (!Number.isFinite(amountCents) || amountCents <= 0) {
        throw new Error("Invalid price")
      }
      const priceRes = await fetch(`/api/admin/products/${p.id}/price`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ variantId: variant.id, priceId: price.id, amountCents }),
      })
      if (!priceRes.ok) {
        const t = (await priceRes.json()) as { error?: string }
        throw new Error(t.error ?? "Price save failed")
      }

      setSaveMsg({ id: p.id, text: "Saved ✓", ok: true })
      await loadData()
    } catch (err) {
      setSaveMsg({ id: p.id, text: err instanceof Error ? err.message : "Save failed", ok: false })
    } finally {
      setSavingId(null)
    }
  }

  return (
    <div className="space-y-12">
      {/* ---- 1. Generate a new store ---- */}
      <section>
        <h2 className="mb-3 text-xl font-semibold text-gray-900">
          Generate a new store
        </h2>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe what you sell — e.g. handmade ceramic mugs"
          rows={3}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-[var(--brand-primary)] focus:outline-none"
        />
        <button
          type="button"
          onClick={generate}
          disabled={generating || !description.trim()}
          className="mt-3 rounded-lg bg-[var(--brand-primary)] px-6 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          {generating ? "Generating…" : "Generate"}
        </button>

        {/* live per-agent status — real timing from the backend logs */}
        {generating && (
          <div className="mt-5 space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-4">
            {agents.map((a) => (
              <div key={a.name} className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2">
                  {a.state === "done" ? (
                    <span className="text-green-600">✓</span>
                  ) : a.state === "failed" ? (
                    <span className="text-red-600">✗</span>
                  ) : (
                    <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--brand-secondary)]" />
                  )}
                  {AGENT_LABELS[a.name] ?? a.name}
                </span>
                <span className="font-mono text-xs text-gray-500">
                  {a.state === "running" && "working…"}
                  {a.state === "done" && a.durationMs != null && `${a.durationMs}ms${a.attempts ? ` (${a.attempts + 1} attempts)` : ""}`}
                  {a.state === "failed" && "failed"}
                </span>
              </div>
            ))}
          </div>
        )}

        {result && (
          <div className="mt-5 rounded-xl border border-green-200 bg-green-50 p-4">
            <p className="font-semibold text-green-800">
              Store generated: {result.brandName}
            </p>
            <p className="text-sm text-green-700">{result.tagline}</p>
            <ul className="mt-3 space-y-1 text-sm text-green-800">
              {result.products.map((p) => (
                <li key={p.title}>
                  • {p.title} — {formatPrice(p.price)}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-green-700">
              Promo code: <span className="font-mono font-semibold">{result.promoCode}</span>
            </p>
          </div>
        )}
        {genError && <p className="mt-3 text-sm text-red-600">{genError}</p>}
      </section>

      {/* ---- 2. Products ---- */}
      <section>
        <h2 className="mb-3 text-xl font-semibold text-gray-900">Products</h2>
        {products.length === 0 ? (
          <p className="text-sm text-gray-500">No products yet.</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-gray-200">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Price (USD)</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {products.map((p) => {
                  const d = draftFor(p)
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-3">
                        <input
                          value={d.title}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [p.id]: { ...d, title: e.target.value },
                            }))
                          }
                          className="w-full rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1">
                          <span className="text-gray-500">$</span>
                          <input
                            value={d.price}
                            inputMode="decimal"
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [p.id]: { ...d, price: e.target.value },
                              }))
                            }
                            className="w-24 rounded border border-gray-300 px-2 py-1 text-sm focus:outline-none"
                          />
                        </div>
                      </td>
                      <td className="max-w-xs px-4 py-3">
                        <p className="line-clamp-2 text-xs text-gray-500">
                          {p.description}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={savingId === p.id}
                          onClick={() => void saveProduct(p)}
                          className="rounded-lg bg-[var(--brand-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                        >
                          {savingId === p.id ? "Saving…" : "Save"}
                        </button>
                        {saveMsg?.id === p.id && (
                          <span className={`ml-2 text-xs ${saveMsg.ok ? "text-green-600" : "text-red-600"}`}>
                            {saveMsg.text}
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ---- 3. Orders ---- */}
      <section>
        <h2 className="mb-3 text-xl font-semibold text-gray-900">Orders</h2>
        {orders.length === 0 ? (
          <p className="text-sm text-gray-500">No orders yet.</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-gray-200">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3">
                      <span className="font-medium text-gray-900">#{o.display_id}</span>
                      <span className="ml-2 font-mono text-xs text-gray-400">
                        {o.id.slice(-8)}
                      </span>
                    </td>
                    <td className="px-4 py-3 capitalize">{o.status}</td>
                    <td className="px-4 py-3 capitalize">{o.payment_status}</td>
                    <td className="px-4 py-3">
                      {o.items.map((i) => (
                        <p key={i.title} className="text-xs text-gray-600">
                          {i.title} × {i.quantity}
                        </p>
                      ))}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-gray-900">
                      {formatPrice(o.total, o.currency_code)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {loadError && <p className="text-sm text-red-600">{loadError}</p>}
    </div>
  )
}
