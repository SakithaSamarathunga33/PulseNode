"use client"

import { useCallback, useEffect, useState } from "react"
import { ChevronLeft, ChevronRight, Download, Table2 } from "lucide-react"
import { Modal } from "@/components/interior/modal"
import { SkeletonSwap } from "@/components/interior/skeleton-swap"
import { Button } from "@/components/ui/button"
import { Banner } from "@/components/pn/Banner"
import { nodeApi } from "@/lib/api"
import type { Database, DbQueryResult } from "@/lib/types"
import { ResultTable } from "@/components/dashboard/DatabaseQueryEditor"
import { Truncate } from "@/components/pn/Truncate"

// Read-only data viewer with pagination (100 rows / page)
const PAGE_SIZE = 100

function exportResultCsv(result: DbQueryResult, name: string) {
  const esc = (v: unknown) => JSON.stringify(v ?? "")
  const header = result.columns.map(esc).join(",")
  const body   = result.rows.map(r => r.map(esc).join(",")).join("\n")
  const blob   = new Blob([header + "\n" + body], { type: "text/csv" })
  const url    = URL.createObjectURL(blob)
  const a      = document.createElement("a")
  a.href = url; a.download = `${name}.csv`; a.click()
  URL.revokeObjectURL(url)
}

export function TableDataDialog({ db, database, table, onClose }: {
  db: Database; database: string; table: string; onClose: () => void
}) {
  const [page,    setPage]    = useState(0)
  const [result,  setResult]  = useState<DbQueryResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error,   setError]   = useState<string | null>(null)

  const fetchPage = useCallback((p: number) => {
    const offset = p * PAGE_SIZE
    const q = db.engine === "redis"   ? "KEYS *"
             : db.engine === "mongodb" ? `${table} {}`
             : `SELECT * FROM ${table} LIMIT ${PAGE_SIZE} OFFSET ${offset};`
    let cancelled = false
    setLoading(true); setError(null); setResult(null)
    nodeApi.post<DbQueryResult>(`/api/database/${db.name}/query`, {
      query: q, database: database || undefined, force: false,
    })
      .then(res => { if (!cancelled) setResult(res) })
      .catch((err: unknown) => { if (!cancelled) setError((err as { message?: string })?.message || "Query failed") })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [db.name, db.engine, database, table])

  useEffect(() => fetchPage(page), [fetchPage, page])

  // For non-SQL engines, pagination doesn't apply
  const isPaginatable = db.engine !== "redis" && db.engine !== "mongodb"
  const hasNextPage   = isPaginatable && (result?.rowCount ?? 0) >= PAGE_SIZE
  const hasPrevPage   = page > 0
  const rowStart      = page * PAGE_SIZE + 1
  const rowEnd        = page * PAGE_SIZE + (result?.rowCount ?? 0)

  const goNext = () => setPage(p => p + 1)
  const goPrev = () => setPage(p => Math.max(0, p - 1))

  const canExport = !!result && result.columns.length > 0

  return (
    <Modal
      open
      onClose={onClose}
      maxWidth={1600}
      maxHeight="90vh"
      title={
        <span className="flex items-center gap-2">
          <Table2 className="size-4 shrink-0 text-[var(--hue,var(--primary))]" />
          <Truncate mono text={table} />
        </span>
      }
      description={
        <span className="flex flex-wrap items-center gap-2">
          <Truncate text={`${database ? `${database} · ` : ""}${db.name}`} className="max-w-full" />
          {result && (
            <span className="font-mono text-xs tabular-nums">
              {result.rowCount} row{result.rowCount !== 1 ? "s" : ""} · {result.columns.length} col{result.columns.length !== 1 ? "s" : ""} · {result.durationMs}ms
            </span>
          )}
        </span>
      }
      footer={(canExport || (isPaginatable && !error)) && (
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          {isPaginatable && !error ? (
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              {loading
                ? "Loading…"
                : result && result.rowCount > 0
                  ? `Rows ${rowStart}–${rowEnd}`
                  : page === 0 ? "No rows" : "No more rows"}
            </span>
          ) : <span />}
          <div className="flex flex-wrap items-center gap-2">
            {canExport && (
              <Button size="sm" variant="outline" onClick={() => { if (result) exportResultCsv(result, table) }}>
                <Download /> Export CSV
              </Button>
            )}
            {isPaginatable && !error && (
              <>
                <Button size="sm" variant="outline" onClick={goPrev} disabled={!hasPrevPage || loading} aria-label="Previous page">
                  <ChevronLeft /> Prev
                </Button>
                <span className="min-w-14 text-center text-xs tabular-nums text-muted-foreground">Page {page + 1}</span>
                <Button size="sm" variant="outline" onClick={goNext} disabled={!hasNextPage || loading} aria-label="Next page">
                  Next <ChevronRight />
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    >
      {/* Body — scrolls both axes inside the dialog */}
      <div className="min-w-0 overflow-hidden rounded-lg border">
        <SkeletonSwap
          ready={!loading}
          label="Table data"
          className="h-auto! min-h-40"
          skeleton={
            <div className="space-y-2 p-4">
              {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-6 rounded-md bg-muted" />)}
            </div>
          }
        >
          {error && (
            <div className="p-3">
              <Banner tone="danger"><span className="break-all font-mono text-xs">{error}</span></Banner>
            </div>
          )}
          {result && (
            result.columns.length === 0 ? (
              <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">No rows to display.</div>
            ) : (
              <ResultTable result={result} fullscreen scrollClassName="max-h-[calc(90vh-14rem)]" />
            )
          )}
        </SkeletonSwap>
      </div>
    </Modal>
  )
}
