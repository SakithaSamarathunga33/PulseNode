"use client"

import { useState, useEffect, useMemo, useCallback, useRef } from "react"
import { toast } from "sonner"
import {
  ShieldCheck, ShieldAlert, AlertTriangle, Info, Package, Play, Eye, Download, RotateCcw,
  CheckCircle2, XCircle, Loader2, ScanSearch, CircleSlash, BarChart3,
} from "lucide-react"
import { nodeApi } from "@/lib/api"
import type { Scan } from "@/lib/types"
import { useSlashFocus } from "@/lib/use-slash-focus"
import { PageHeader, PageBody } from "@/components/pn/PageHeader"
import { SearchInput } from "@/components/pn/SearchInput"
import { EmptyState } from "@/components/pn/EmptyState"
import { SummaryStrip } from "@/components/pn/SummaryStrip"
import { Pill } from "@/components/dashboard/Pill"
import { VulnBar } from "@/components/dashboard/VulnBar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Banner } from "@/components/pn/Banner"
import { Field } from "@/components/pn/Field"
import { Tip } from "@/components/pn/Tip"
import { Modal } from "@/components/interior/modal"
import { Drawer } from "@/components/interior/drawer"
import { SkeletonSwap } from "@/components/interior/skeleton-swap"
import { SortableTable, useSortableRows, type SortableColumn, type SortState } from "@/components/interior/sortable-table"
import { Pagination } from "@/components/interior/pagination"
import { Truncate } from "@/components/pn/Truncate"
import { BarChart } from "@/components/charts/bar-chart"
import { Bar } from "@/components/charts/bar"
import { BarXAxis } from "@/components/charts/bar-x-axis"
import { Grid } from "@/components/charts/grid"
import { ChartTooltip } from "@/components/charts/tooltip"
import { Panel } from "@/components/pn/Panel"

type ScanRow = Omit<Scan, "status"> & { status: Scan["status"] | "unavailable"; message?: string }

function StatusPill({ status }: { status: ScanRow["status"] }) {
  switch (status) {
    case "done":
      return <Pill tone="ok"><CheckCircle2 className="size-3" />Succeeded</Pill>
    case "failed":
      return <Pill tone="bad"><XCircle className="size-3" />Failed</Pill>
    case "unavailable":
      return <Pill tone="warn"><CircleSlash className="size-3" />Unavailable</Pill>
    case "running":
      return <Pill tone="info"><Loader2 className="size-3 animate-spin" />Running</Pill>
    default:
      return <Pill tone="outline">{status}</Pill>
  }
}

const SEVERITIES = [
  { key: "crit", label: "Critical", color: "var(--sev-bar-crit)" },
  { key: "high", label: "High", color: "var(--sev-bar-high)" },
  { key: "med", label: "Medium", color: "var(--sev-bar-med)" },
  { key: "low", label: "Low", color: "var(--sev-bar-low)" },
] as const

function SevTile({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="inline-flex items-center gap-1.5 text-ui text-muted-foreground">
        <span aria-hidden className="size-2 rounded-full" style={{ background: color }} />{label}
      </p>
      <p className="mt-0.5 text-metric leading-tight font-semibold tabular-nums">{value}</p>
    </div>
  )
}

const CHART_IMAGES = 8
const LABEL_MAX = 14
/** "ghcr.io/org/app:1.2.3" → "app:1.2.3", clipped so x-axis labels do not overlap. */
const shortImage = (ref: string) => {
  const name = ref.split("/").pop() || ref
  return name.length > LABEL_MAX ? `${name.slice(0, LABEL_MAX - 1)}…` : name
}
const CHART_MARGIN = { top: 8, right: 4, bottom: 34, left: 4 }

/** Open findings of the most exposed images (newest finished scan each), stacked by severity. */
function FindingsByImage({ rows }: { rows: ScanRow[] }) {
  const data = useMemo(
    () => [...rows]
      .filter(s => total(s) > 0)
      .sort((a, b) => b.crit - a.crit || b.high - a.high || total(b) - total(a))
      .slice(0, CHART_IMAGES)
      .map(s => ({ name: shortImage(s.image), image: s.image, crit: s.crit, high: s.high, med: s.med, low: s.low }))
      // Band keys must be unique; fall back to the full reference when two short names collide.
      .map((d, _, all) => (all.filter(o => o.name === d.name).length > 1 ? { ...d, name: d.image } : d)),
    [rows],
  )
  if (data.length === 0) return null
  return (
    <Panel role="region" aria-labelledby="sh-chart" className="space-y-3 rounded-xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="sh-chart" className="inline-flex items-center gap-2 text-sm font-semibold">
          <BarChart3 className="size-4 text-[var(--hue)]" strokeWidth={1.75} aria-hidden />Open findings by image
        </h2>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-ui text-muted-foreground" aria-label="Legend">
          {SEVERITIES.map(s => (
            <li key={s.key} className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-[2px]" style={{ background: s.color }} />{s.label}
            </li>
          ))}
        </ul>
      </div>
      {/* Same counts as the Findings column in the table below. */}
      <div aria-hidden>
        <BarChart data={data} xDataKey="name" stacked aspectRatio="auto" className="h-[200px]" margin={CHART_MARGIN} barGap={0.4} animationDuration={600}>
          <Grid horizontal numTicksRows={3} strokeOpacity={0.7} />
          {SEVERITIES.map(s => <Bar key={s.key} dataKey={s.key} fill={s.color} lineCap={2} />)}
          <BarXAxis />
          <ChartTooltip rows={p => [
            { color: "transparent", label: String(p.image ?? ""), value: "" },
            ...SEVERITIES.map(s => ({ color: s.color, label: s.label, value: Number(p[s.key] ?? 0) })),
          ]} />
        </BarChart>
      </div>
    </Panel>
  )
}

const total = (s: ScanRow) => s.crit + s.high + s.med + s.low

/** Row actions: view report, download the recorded result, re-scan the image. */
function RowActions({ scan, busy, onView, onDownload, onRescan }: {
  scan: ScanRow; busy: boolean
  onView: () => void; onDownload: () => void; onRescan: () => void
}) {
  const btn = (label: string, icon: React.ReactNode, onClick: () => void, disabled?: boolean) => (
    <Tip content={label}>
      <Button variant="ghost" size="icon-sm" aria-label={`${label} ${scan.id}`} disabled={disabled}
        onClick={e => { e.stopPropagation(); onClick() }}>
        {icon}
      </Button>
    </Tip>
  )
  return (
    <div className="flex justify-end gap-0.5">
      {btn("View report", <Eye className="size-4" />, onView)}
      {btn("Download JSON", <Download className="size-4" />, onDownload)}
      {btn("Re-scan", <RotateCcw className="size-4" />, onRescan, busy)}
    </div>
  )
}

const PAGE_SIZE = 25
/** Placeholder id of the in-flight scan's row (the server runs one scan at a time). */
const RUNNING_ID = "__running__"

/** Sort keys, shared by the table and the pre-pagination sort. */
const SCAN_VALUE: Record<string, (s: ScanRow) => string | number> = {
  id: s => s.id,
  image: s => s.image,
  scanner: s => s.scanner,
  status: s => s.status,
  started: s => s.started,
  duration: s => s.duration,
  findings: s => s.crit * 1e9 + s.high * 1e6 + s.med * 1e3 + s.low,
}
const scanValue = (s: ScanRow, id: string) => SCAN_VALUE[id]?.(s)
const scanId = (s: ScanRow) => s.id

/** Reserved placeholder while a section loads (interior skeleton-swap). */
function Loading({ height }: { height: number }) {
  return <SkeletonSwap ready={false} reserve={height} lines={Math.max(1, Math.floor(height / 28))} lineHeight={28}>{null}</SkeletonSwap>
}

export default function ScanHistoryPage() {
  const [selectedScan, setSelectedScan] = useState<ScanRow | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [sort, setSort] = useState<SortState | null>(null)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [scans, setScans] = useState<ScanRow[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [scanner, setScanner] = useState<{ trivy: boolean; syft: boolean } | null>(null)
  const [scanModalOpen, setScanModalOpen] = useState(false)
  const [scanTarget, setScanTarget] = useState("")
  /** Image currently being scanned (the server runs one scan at a time). */
  const [scanning, setScanning] = useState<string | null>(null)
  const [scanError, setScanError] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const targetRef = useRef<HTMLInputElement>(null)
  useSlashFocus(searchRef)

  const loadScans = useCallback(() => {
    return nodeApi.get<ScanRow[]>("/security/scans")
      .then(({ data }) => { setScans(Array.isArray(data) ? data : []); setLoadError(null) })
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : "Could not load scans"))
  }, [])

  useEffect(() => {
    loadScans()
    nodeApi.get<{ trivy: boolean; syft: boolean }>("/security/status").then(({ data }) => setScanner(data)).catch(() => {})
  }, [loadScans])

  useEffect(() => {
    if (!scanModalOpen) { setScanTarget(""); setScanError(null) }
  }, [scanModalOpen])

  /** Runs one scan. Resolves true when it produced a result; surfaces failures via toast or the dialog. */
  async function runScan(image: string, fromDialog: boolean) {
    const target = image.trim()
    if (!target || scanning) return
    setScanning(target)
    setScanError(null)
    try {
      const res = await nodeApi.post<ScanRow>("/security/scan", { target })
      if (res.status === "unavailable" || res.status === "failed") {
        const msg = res.message ?? (res.status === "unavailable" ? "The scanner is not available in this PulseNode image." : "The scan failed.")
        if (fromDialog) setScanError(msg); else toast.error(`Scan of ${target}: ${msg}`)
        if (res.status === "failed") void loadScans()
        return
      }
      toast.success(`Scan finished for ${target}`)
      if (fromDialog) setScanModalOpen(false)
      void loadScans()
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "scan failed"
      if (fromDialog) setScanError(msg); else toast.error(`Scan of ${target}: ${msg}`)
    } finally {
      setScanning(null)
    }
  }

  function download(scan: ScanRow) {
    const blob = new Blob([JSON.stringify(scan, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${scan.id}.json`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`${scan.id}.json downloaded`)
  }

  const list = useMemo(() => scans ?? [], [scans])
  const succeeded = list.filter(s => s.status === "done").length
  const failed = list.filter(s => s.status === "failed").length

  // Open findings = the newest finished scan of each image (the list is newest first).
  const open = useMemo(() => {
    const latest = new Map<string, ScanRow>()
    for (const s of list) if (s.status === "done" && !latest.has(s.image)) latest.set(s.image, s)
    const rows = [...latest.values()]
    const sum = (k: "crit" | "high" | "med" | "low") => rows.reduce((a, s) => a + s[k], 0)
    const affected = (k: "crit" | "high" | "med" | "low") => rows.filter(s => s[k] > 0).length
    return { rows, crit: sum("crit"), high: sum("high"), med: sum("med"), low: sum("low"), ac: affected("crit"), ah: affected("high"), am: affected("med"), al: affected("low") }
  }, [list])

  const filteredScans = useMemo(() => {
    const q = search.trim().toLowerCase()
    return list.filter(s => !q || s.id.toLowerCase().includes(q) || s.image.toLowerCase().includes(q))
  }, [list, search])

  function openSheet(scan: ScanRow) { setSelectedScan(scan); setSheetOpen(true) }

  const runningRow = scanning && (!search || scanning.toLowerCase().includes(search.trim().toLowerCase())) ? scanning : null

  // Sort the whole filtered list, then page it; the in-flight scan stays pinned on top of page 1.
  const { ordered } = useSortableRows({ rows: filteredScans, getRowId: scanId, getValue: scanValue, sort })
  const pageCount = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const pageRows = ordered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map(o => o.row)
  const tableRows: ScanRow[] = runningRow && currentPage === 1
    ? [{ id: RUNNING_ID, image: runningRow, scanner: "Trivy", started: "just now", duration: "—", status: "running", crit: 0, high: 0, med: 0, low: 0 }, ...pageRows]
    : pageRows

  const columns: SortableColumn<ScanRow>[] = [
    {
      id: "id", header: "Scan ID", width: "minmax(0,0.9fr)", value: SCAN_VALUE.id,
      cell: s => s.id === RUNNING_ID
        ? <span className="font-mono text-xs text-muted-foreground">—</span>
        : (
          <button type="button" onClick={() => openSheet(s)} className="max-w-full truncate rounded-sm font-mono text-xs text-muted-foreground underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">
            {s.id}
          </button>
        ),
    },
    { id: "image", header: "Image", width: "minmax(0,1.6fr)", value: SCAN_VALUE.image, cell: s => <Truncate mono text={s.image} className="text-xs text-foreground" /> },
    { id: "scanner", header: "Scanner", width: "96px", value: SCAN_VALUE.scanner, cell: s => <span className="text-xs">{s.scanner}</span> },
    { id: "status", header: "Status", width: "136px", value: SCAN_VALUE.status, cell: s => <StatusPill status={s.status} /> },
    { id: "started", header: "Started", width: "minmax(0,0.8fr)", value: SCAN_VALUE.started, cell: s => <Truncate text={s.started} /> },
    { id: "duration", header: "Duration", width: "88px", align: "end", numeric: true, value: SCAN_VALUE.duration, cell: s => <span className="font-mono">{s.duration}</span> },
    {
      id: "findings", header: "Findings", width: "minmax(0,1fr)", value: SCAN_VALUE.findings,
      cell: s => s.id === RUNNING_ID
        ? <span className="text-xs">Scanning…</span>
        : total(s) > 0
          ? <VulnBar v={{ crit: s.crit, high: s.high, med: s.med, low: s.low }} />
          : <Truncate text={s.status === "done" ? "No findings" : s.message ?? ""} className="text-xs text-muted-foreground" />,
    },
    {
      id: "actions", header: "Actions", width: "112px", align: "end", sortable: false,
      cell: s => s.id === RUNNING_ID ? null : (
        <RowActions scan={s} busy={!!scanning}
          onView={() => openSheet(s)} onDownload={() => download(s)} onRescan={() => void runScan(s.image, false)} />
      ),
    },
  ]

  return (
    <>
      <PageHeader
        icon={ShieldCheck}
        title="Scan History"
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span><b className="font-semibold text-foreground tabular-nums">{list.length}</b> scans</span>
            <span aria-hidden className="text-border">·</span>
            <span><b className="font-semibold text-success tabular-nums">{succeeded}</b> succeeded</span>
            <span aria-hidden className="text-border">·</span>
            <span><b className={failed > 0 ? "font-semibold text-danger tabular-nums" : "font-semibold text-foreground tabular-nums"}>{failed}</b> failed</span>
          </span>
        }
        actions={
          <Button onClick={() => setScanModalOpen(true)} disabled={!!scanning}>
            {scanning ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
            {scanning ? "Scanning…" : "Scan now"}
          </Button>
        }
      />
      <PageBody>
        {loadError && (
          <Banner
            tone="danger"
            title="Could not load scan history"
            action={<Button variant="outline" size="xs" onClick={() => void loadScans()}>Retry</Button>}
          >
            {loadError}
          </Banner>
        )}
        {scanner && !scanner.trivy && (
          <Banner tone="warning" icon={CircleSlash} title="Vulnerability scanner not installed">
            This PulseNode image has no Trivy, so scans cannot run. Update PulseNode to get the built-in scanner. No results are ever estimated.
          </Banner>
        )}

        {scans === null && !loadError ? (
          <Loading height={112} />
        ) : (
          <SummaryStrip
            aria-label="Open findings by severity"
            items={[
              { label: "Critical", icon: ShieldAlert, value: open.crit, meta: `${open.ac} images affected`, tone: open.crit > 0 ? "bad" : undefined },
              { label: "High", icon: AlertTriangle, value: open.high, meta: `${open.ah} images affected`, tone: open.high > 0 ? "warn" : undefined },
              { label: "Medium", icon: Info, value: open.med, meta: `${open.am} images affected` },
              { label: "Low", icon: Info, value: open.low, meta: `${open.al} images affected` },
            ]}
          />
        )}

        {scans !== null && <FindingsByImage rows={open.rows} />}

        <section aria-labelledby="sh-table" className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="sh-table" className="text-lg font-semibold">Scans</h2>
            <div className="relative w-full max-w-[280px]">
              <SearchInput
                shortcut="/"
                ref={searchRef}
                className="max-w-none"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search image or scan ID"
                aria-label="Search scans"
              />
            </div>
          </div>

          {scans === null && !loadError ? (
            <Loading height={192} />
          ) : filteredScans.length === 0 && !runningRow ? (
            <EmptyState
              icon={ScanSearch}
              title={list.length === 0 ? "No scans yet" : "No scans match your search"}
              description={list.length === 0 ? "Run a scan to check an image for vulnerabilities." : "Try a different scan ID or image."}
              action={list.length === 0 ? <Button onClick={() => setScanModalOpen(true)}>Scan now</Button> : undefined}
            />
          ) : (
            <>
              <Card className="gap-0 py-0 md:hidden">
                <ul className="divide-y" aria-label="Scans">
                  {runningRow && currentPage === 1 && (
                    <li className="space-y-2 p-4">
                      <div className="flex items-center gap-2">
                        <Package className="size-3.5 shrink-0 text-muted-foreground" />
                        <Truncate mono text={runningRow} className="flex-1 text-xs" />
                        <StatusPill status="running" />
                      </div>
                      <p className="text-xs text-muted-foreground">Scanning…</p>
                    </li>
                  )}
                  {pageRows.map(scan => (
                    <li key={scan.id} className="space-y-3 p-4">
                      <div className="flex items-center gap-2">
                        <Package className="size-3.5 shrink-0 text-muted-foreground" />
                        <Truncate mono text={scan.image} className="flex-1 text-xs" />
                        <StatusPill status={scan.status} />
                      </div>
                      {total(scan) > 0
                        ? <VulnBar v={{ crit: scan.crit, high: scan.high, med: scan.med, low: scan.low }} />
                        : <p className="text-xs text-muted-foreground">{scan.status === "done" ? "No findings" : scan.message ?? "—"}</p>}
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="font-mono">{scan.id}</span>
                        <span>{scan.started} · <span className="font-mono tabular-nums">{scan.duration}</span></span>
                      </div>
                      <RowActions scan={scan} busy={!!scanning}
                        onView={() => openSheet(scan)} onDownload={() => download(scan)} onRescan={() => void runScan(scan.image, false)} />
                    </li>
                  ))}
                </ul>
              </Card>

              <div className="hidden overflow-x-auto md:block">
                <SortableTable
                  label="Scans"
                  rows={tableRows}
                  columns={columns}
                  getRowId={scanId}
                  getRowLabel={s => s.image}
                  sort={sort}
                  onSortChange={next => { setSort(next); setPage(1) }}
                  rowHeight={52}
                  className="min-w-[1080px]"
                />
              </div>
              {pageCount > 1 && (
                <div className="flex justify-center">
                  <Pagination label="Scan pages" count={pageCount} page={currentPage} onPageChange={setPage} />
                </div>
              )}
            </>
          )}
        </section>
      </PageBody>

      <Drawer
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title="Scan report"
        description={selectedScan ? `${selectedScan.id} · ${selectedScan.image}` : "—"}
        width={448}
        bodyClassName="px-4 py-4"
      >
        {selectedScan && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill status={selectedScan.status} />
              <span className="text-xs text-muted-foreground">
                {selectedScan.scanner} · {selectedScan.started} · <span className="font-mono tabular-nums">{selectedScan.duration}</span>
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {SEVERITIES.map(sv => <SevTile key={sv.key} label={sv.label} value={selectedScan[sv.key]} color={sv.color} />)}
            </div>
            {selectedScan.message && (
              <Banner tone={selectedScan.status === "failed" ? "danger" : "neutral"}>
                <span className="font-mono text-xs break-words">{selectedScan.message}</span>
              </Banner>
            )}
            <p className="text-xs text-muted-foreground">PulseNode keeps the severity counts of each scan, not the individual CVEs. Re-scan to refresh them.</p>
            <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
              <Button variant="outline" disabled={!!scanning}
                onClick={() => { setSheetOpen(false); void runScan(selectedScan.image, false) }}>
                <RotateCcw className="size-4" />Re-scan
              </Button>
              <Button onClick={() => download(selectedScan)}><Download className="size-4" />Export report</Button>
            </div>
          </div>
        )}
      </Drawer>

      <Modal
        open={scanModalOpen}
        onClose={() => setScanModalOpen(false)}
        title="Scan an image"
        description="Trivy checks OS packages and language dependencies against current advisories. Only one scan runs at a time."
        initialFocusRef={targetRef}
        footer={
          <>
            <Button variant="outline" onClick={() => setScanModalOpen(false)}>Cancel</Button>
            <Button type="submit" form="scan-form" disabled={!!scanning || !scanTarget.trim()}>
              {scanning && <Loader2 className="size-4 animate-spin" />}
              Start scan
            </Button>
          </>
        }
      >
        {/* A form so Enter in the field starts the scan, as before. */}
        <form id="scan-form" className="space-y-2" onSubmit={e => { e.preventDefault(); void runScan(scanTarget, true) }}>
          <Field
            id="scan-target"
            label="Image reference"
            value={scanTarget}
            onChange={setScanTarget}
            inputRef={targetRef}
            hint="e.g. nginx:latest"
            className="[&_input]:font-mono"
          />
          {scanError && <Banner tone="danger">{scanError}</Banner>}
        </form>
      </Modal>
    </>
  )
}
