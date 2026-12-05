"use client"

import { useState, useEffect, useCallback } from "react"
import { nodeApi } from "@/lib/api"
import { SkeletonSwap } from "@/components/interior/skeleton-swap"
import { Banner } from "@/components/pn/Banner"
import { LiveBadge } from "@/components/pn/LiveBadge"
import { ProgressBar } from "@/components/dashboard/ProgressBar"
import { cn } from "@/lib/utils"
import type { Database, DbMetricItem, DbMetrics } from "@/lib/types"

function MetricCard({ item }: { item: DbMetricItem }) {
  const valueColor =
    item.tone === "ok"   ? "text-success" :
    item.tone === "warn" ? "text-warning" :
    item.tone === "bad"  ? "text-danger"  :
    "text-foreground"

  return (
    <div className="flex min-w-0 flex-col gap-1.5 bg-card px-3 py-3">
      <div className="truncate text-ui text-muted-foreground">{item.label}</div>
      <div className={cn("truncate text-xl font-semibold tabular-nums", valueColor)} title={String(item.value)}>
        {String(item.value)}
      </div>
    </div>
  )
}

/** Connections used vs the engine's default limit (from the backend, not the server's real max), as a neutral meter. */
function ConnectionMeter({ db }: { db: Database }) {
  const pct = db.maxConns > 0 ? (db.conns / db.maxConns) * 100 : 0
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-ui">
        <span className="text-muted-foreground">Connections used</span>
        <span className="font-mono tabular-nums">
          {db.conns}<span className="text-muted-foreground"> / {db.maxConns} default · {Math.round(pct)}%</span>
        </span>
      </div>
      <ProgressBar value={pct} tone="info" label={`${db.name} connections used of the engine default limit`} />
    </div>
  )
}

export function DatabaseMetricsPanel({ db }: { db: Database; onClose?: () => void }) {
  const [metrics, setMetrics] = useState<DbMetrics | null>(null)
  const [error,   setError]   = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const fetchMetrics = useCallback(() => {
    nodeApi
      .get<DbMetrics>(`/api/database/${db.name}/metrics`)
      .then(({ data }) => { setMetrics(data); setError(null) })
      .catch(err => setError(err instanceof Error ? err.message : "Failed to load metrics"))
      .finally(() => setLoading(false))
  }, [db.name])

  useEffect(() => {
    fetchMetrics()
    const timer = setInterval(() => { if (!document.hidden) fetchMetrics() }, 5000)
    return () => clearInterval(timer)
  }, [fetchMetrics])

  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-3">
        {!loading && !error ? <LiveBadge>Live</LiveBadge> : <span className="text-xs font-medium text-muted-foreground">Metrics</span>}
        <span className="text-xs text-muted-foreground">refreshes every 5s</span>
      </div>

      <div className="space-y-3 p-3">
        <ConnectionMeter db={db} />
        {error && <Banner tone="danger">{error}</Banner>}
        <SkeletonSwap
          ready={!loading}
          label="Database metrics"
          className="h-auto!"
          skeleton={
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {Array.from({ length: 5 }, (_, i) => <div key={i} className="h-[72px] rounded-lg bg-muted" />)}
            </div>
          }
        >
        {metrics && (
          // One hairline-split strip (like SummaryStrip), not a card per metric inside this panel.
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3 lg:grid-cols-5">
            {(Array.isArray(metrics.metrics) ? metrics.metrics : []).map((m, i) => (
              <MetricCard key={i} item={m} />
            ))}
          </div>
        )}
        </SkeletonSwap>
      </div>
    </div>
  )
}
