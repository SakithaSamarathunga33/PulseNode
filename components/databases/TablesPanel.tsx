"use client"

import { useTimeouts } from "@/lib/use-timeouts"
import { useEffect, useState } from "react"
import { Check, Copy, PlugZap, Table2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Select } from "@/components/pn/Select"
import { SkeletonSwap } from "@/components/interior/skeleton-swap"
import { SortableTable, type SortableColumn } from "@/components/interior/sortable-table"
import { SearchInput } from "@/components/pn/SearchInput"
import { Pill } from "@/components/dashboard/Pill"
import { nodeApi, API_BASE } from "@/lib/api"
import { copyText } from "@/lib/utils"
import type { Database, DbSchemaResult } from "@/lib/types"
import { TableDataDialog } from "./TableDataDialog"
import { Truncate } from "@/components/pn/Truncate"

function ConnectionStringPanel({ dbName, database }: { dbName: string; database?: string }) {
  const [uri, setUri] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const later = useTimeouts()

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    const qs = database ? `?database=${encodeURIComponent(database)}` : ""
    fetch(`${API_BASE}/api/database/${encodeURIComponent(dbName)}/connection-string${qs}`)
      .then(res => res.json())
      .then(data => {
        if (!cancelled) setUri(data.connectionString || null)
      })
      .catch(() => {
        if (!cancelled) setUri(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [dbName, database])

  async function copy() {
    if (!uri) return
    const ok = await copyText(uri)
    if (ok) {
      setCopied(true)
      setCopyFailed(false)
      later(() => setCopied(false), 1600)
    } else {
      setCopyFailed(true)
      later(() => setCopyFailed(false), 2600)
    }
  }

  return (
    <section className="space-y-2" aria-labelledby={`conn-${dbName}`}>
      <h3 id={`conn-${dbName}`} className="flex items-center gap-2 text-sm font-semibold">
        <PlugZap className="size-4 text-[var(--hue)]" /> Connection string
      </h3>
      <SkeletonSwap ready={!loading} lines={1} lineHeight={32} barHeight={28} label="Connection string">
      <div className="flex items-center gap-2">
        {!loading && uri && (
          <>
            <div className="min-w-0 flex-1 overflow-x-auto rounded-md border bg-muted/40">
              <code className="block whitespace-nowrap px-2 py-1.5 font-mono text-xs">{uri}</code>
            </div>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={copy}
              aria-label="Copy connection string"
              title={copyFailed ? "Copy failed — select the text and copy manually" : "Copy"}
              className={copyFailed ? "text-danger" : copied ? "text-success" : undefined}
            >
              {copied ? <Check /> : copyFailed ? <X /> : <Copy />}
            </Button>
          </>
        )}
        {!loading && !uri && <span className="text-sm text-danger">Could not build connection string.</span>}
      </div>
      </SkeletonSwap>
    </section>
  )
}

type TableRowData = { name: string; rows: number; totalSize?: string; indexSize?: string }
type SlowRow = { key: string; query: string; duration: number }

const SLOW_COLUMNS: SortableColumn<SlowRow>[] = [
  { id: "query", header: "Query", value: q => q.query, cell: q => <Truncate mono text={q.query} className="text-xs" /> },
  { id: "duration", header: "Duration", width: "96px", align: "end", numeric: true, value: q => q.duration, cell: q => <span className="font-mono text-xs">{q.duration}ms</span> },
]

/** Overview tab: browse all tables (click to view data), connection string and slow queries. */
export function TablesPanel({ db }: { db: Database }) {
  const [dbs,        setDbs]        = useState<string[]>([])
  const [selectedDb, setSelectedDb] = useState("")
  const [tables,     setTables]     = useState<Array<{ name: string; rows: number }>>([])
  const [loading,    setLoading]    = useState(true)
  const [filter,     setFilter]     = useState("")
  const [openTable,  setOpenTable]  = useState<string | null>(null)

  // Fetch databases list on mount
  useEffect(() => {
    nodeApi.get<DbSchemaResult>(`/api/database/${db.name}/schema`)
      .then(({ data }) => {
        // Go serialises empty slices as null; treat a missing list as empty.
        const databases = Array.isArray(data?.databases) ? data.databases : []
        const tableList = Array.isArray(data?.tables) ? data.tables : []
        setDbs(databases)
        const first = databases[0] || ""
        setSelectedDb(first)
        if (tableList.length) { setTables(tableList); setLoading(false) }
        else if (!first) setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [db.name])

  // Re-fetch tables when selected DB changes
  useEffect(() => {
    if (!selectedDb) return
    setLoading(true)
    nodeApi.get<DbSchemaResult>(`/api/database/${db.name}/schema?database=${encodeURIComponent(selectedDb)}`)
      .then(({ data }) => setTables(Array.isArray(data?.tables) ? data.tables : []))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [db.name, selectedDb])

  // Merge size info from Python if available (Python has totalSize/indexSize, schema API has rows)
  const displayTables = tables.map(t => {
    const pyRow = db.tables?.find(p => p.name === t.name)
    return { ...t, totalSize: pyRow?.totalSize, indexSize: pyRow?.indexSize }
  })

  const tableColumns: SortableColumn<TableRowData>[] = [
    {
      id: "name", header: "Name", value: t => t.name,
      cell: t => (
        <button
          type="button"
          onClick={() => setOpenTable(t.name)}
          title={`View data · SELECT * FROM ${t.name} LIMIT 100`}
          className="block max-w-full truncate rounded-sm text-left font-mono text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {t.name}
        </button>
      ),
    },
    { id: "rows", header: "Rows", width: "96px", align: "end", numeric: true, value: t => t.rows, cell: t => <span className="font-mono text-xs">{t.rows.toLocaleString()}</span> },
    { id: "size", header: "Size", width: "96px", align: "end", sortable: false, value: t => t.totalSize ?? "-", cell: t => <span className="font-mono text-xs">{t.totalSize ?? "-"}</span> },
  ]

  const needle = filter.trim().toLowerCase()
  const visibleTables = needle
    ? displayTables.filter(t => t.name.toLowerCase().includes(needle))
    : displayTables

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(260px,380px)]">
      <section className="min-w-0 space-y-2" aria-labelledby={`tables-${db.name}`}>
        <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
          <h3 id={`tables-${db.name}`} className="flex items-center gap-2 text-sm font-semibold">
            <Table2 className="size-4 text-[var(--hue)]" /> Tables
            <span className="font-mono text-xs font-normal tabular-nums text-muted-foreground">{displayTables.length} objects</span>
          </h3>
          {dbs.length > 1 && (
            <Select
              label="Database"
              className="min-w-32"
              value={selectedDb}
              onChange={setSelectedDb}
              items={dbs.map(d => ({ value: d, label: d }))}
            />
          )}
        </div>
        {!loading && displayTables.length > 0 && (
          <SearchInput
            value={filter}
            onChange={e => setFilter(e.target.value)}
            placeholder="Filter tables…"
            aria-label="Filter tables"
            className="max-w-none"
          />
        )}

        <SkeletonSwap ready={!loading} lines={4} lineHeight={40} barHeight={32} className="h-auto!" label="Tables">
        {!loading && visibleTables.length > 0 && (
          <SortableTable
            label={`Tables in ${selectedDb || db.name}`}
            rows={visibleTables}
            columns={tableColumns}
            getRowId={t => t.name}
            rowHeight={36}
            maxHeight={320}
          />
        )}

        {!loading && displayTables.length > 0 && visibleTables.length === 0 && (
          <p className="py-3 text-sm text-muted-foreground">No tables match “{filter}”.</p>
        )}

        {!loading && displayTables.length === 0 && (
          <p className="py-3 text-sm text-muted-foreground">
            {db.engine === "redis" ? "Redis has no tables." : "No tables found in this database."}
          </p>
        )}
        </SkeletonSwap>
      </section>

      <div className="min-w-0 space-y-5">
        <ConnectionStringPanel dbName={db.name} database={selectedDb} />
        <section className="space-y-2" aria-labelledby={`slow-${db.name}`}>
          <div className="flex items-center justify-between gap-2">
            <h3 id={`slow-${db.name}`} className="text-sm font-semibold">Slow queries</h3>
            {db.slow > 0
              ? <Pill tone="warn" dot>{db.slow} flagged</Pill>
              : <span className="text-xs tabular-nums text-muted-foreground">0 flagged</span>}
          </div>
          {db.slowQueries && db.slowQueries.length > 0 ? (
            <SortableTable
              label={`Slow queries on ${db.name}`}
              rows={db.slowQueries.map((q, i) => ({ key: `${q.timestamp}-${i}`, query: q.query, duration: q.duration }))}
              columns={SLOW_COLUMNS}
              getRowId={q => q.key}
              rowHeight={36}
              maxHeight={160}
            />
          ) : (
            <p className="text-sm text-muted-foreground">No slow queries reported.</p>
          )}
        </section>
      </div>

      {openTable && (
        <TableDataDialog
          db={db}
          database={selectedDb}
          table={openTable}
          onClose={() => setOpenTable(null)}
        />
      )}
    </div>
  )
}
