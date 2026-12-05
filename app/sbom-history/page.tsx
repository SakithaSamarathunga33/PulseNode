"use client"

import { useState, useEffect, useMemo, useRef, useCallback } from "react"
import { toast } from "sonner"
import { FileCode2, Package, Layers, ScrollText, CircleSlash, Download, PieChart as PieIcon } from "lucide-react"
import { nodeApi } from "@/lib/api"
import type { SBOM } from "@/lib/types"
import { useSlashFocus } from "@/lib/use-slash-focus"
import { PageHeader, PageBody } from "@/components/pn/PageHeader"
import { SearchInput } from "@/components/pn/SearchInput"
import { EmptyState } from "@/components/pn/EmptyState"
import { SummaryStrip } from "@/components/pn/SummaryStrip"
import { Button } from "@/components/ui/button"
import { Banner } from "@/components/pn/Banner"
import { Select } from "@/components/pn/Select"
import { SkeletonSwap } from "@/components/interior/skeleton-swap"
import { SortableTable, type SortableColumn } from "@/components/interior/sortable-table"
import { Truncate } from "@/components/pn/Truncate"
import { PieChart } from "@/components/charts/pie-chart"
import { PieSlice } from "@/components/charts/pie-slice"
import { PieCenter } from "@/components/charts/pie-center"
import { Panel } from "@/components/pn/Panel"

const ECOSYSTEMS = [
  { key: "go", label: "Go", color: "var(--eco-go)" },
  { key: "npm", label: "npm", color: "var(--eco-npm)" },
  { key: "deb", label: "Debian", color: "var(--eco-deb)" },
  { key: "other", label: "Other", color: "var(--eco-other)" },
] as const

type EcoKey = (typeof ECOSYSTEMS)[number]["key"]
const FILTERS: { value: "all" | EcoKey; label: string }[] = [{ value: "all", label: "All ecosystems" }, ...ECOSYSTEMS.map(e => ({ value: e.key, label: e.label }))]

/** Reserved placeholder while a section loads (interior skeleton-swap). */
function Loading({ height }: { height: number }) {
  return <SkeletonSwap ready={false} reserve={height} lines={Math.max(1, Math.floor(height / 28))} lineHeight={28}>{null}</SkeletonSwap>
}

function EcosystemBar({ eco }: { eco: SBOM["ecosystem"] }) {
  const total = eco.go + eco.npm + eco.deb + eco.other || 1
  const present = ECOSYSTEMS.filter(e => eco[e.key] > 0)
  return (
    <div className="space-y-2">
      <div
        className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-muted" role="img"
        aria-label={ECOSYSTEMS.map(e => `${e.label} ${eco[e.key]}`).join(", ")}
      >
        {present.map(e => <span key={e.key} style={{ flex: `${eco[e.key] / total} 0 0`, background: e.color }} />)}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {present.map(e => (
          <span key={e.key} className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-[2px]" style={{ background: e.color }} />
            {e.label} <span className="tabular-nums">{eco[e.key].toLocaleString()}</span>
          </span>
        ))}
      </div>
    </div>
  )
}

/** Packages per ecosystem summed across every SBOM, as a Bklit donut beside a legend with counts and shares. */
function EcosystemSplit({ sboms }: { sboms: SBOM[] }) {
  const slices = useMemo(
    () => ECOSYSTEMS.map(e => ({ label: e.label, value: sboms.reduce((a, s) => a + (s.ecosystem[e.key] ?? 0), 0), color: e.color })),
    [sboms],
  )
  const total = slices.reduce((a, s) => a + s.value, 0)
  if (total === 0) return null
  return (
    <Panel role="region" aria-labelledby="sb-split" className="grid gap-4 rounded-xl p-4 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)] sm:items-center">
      <h2 id="sb-split" className="inline-flex items-center gap-2 text-sm font-semibold sm:col-span-2">
        <PieIcon className="size-4 text-[var(--hue)]" strokeWidth={1.75} aria-hidden />Packages by ecosystem
      </h2>
      {/* The legend carries the same numbers. */}
      <div aria-hidden className="mx-auto w-[160px]">
        <PieChart data={slices} size={160} innerRadius={52} padAngle={0.02} cornerRadius={3} hoverOffset={6}>
          {slices.map((s, i) => <PieSlice key={s.label} index={i} showGlow={false} hoverEffect="grow" />)}
          <PieCenter defaultLabel="Packages" />
        </PieChart>
      </div>
      <ul className="grid gap-x-6 gap-y-2 text-ui sm:grid-cols-2">
        {slices.map(s => (
          <li key={s.label} className="flex items-center justify-between gap-3 border-b pb-2 last:border-b-0 sm:[&:nth-last-child(2)]:border-b-0">
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <span aria-hidden className="size-2 rounded-full" style={{ background: s.color }} />{s.label}
            </span>
            <span className="font-mono tabular-nums">
              {s.value.toLocaleString()}
              <span className="ml-2 text-muted-foreground">{Math.round((s.value / total) * 100)}%</span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

export default function SBOMHistoryPage() {
  const [list, setList] = useState<SBOM[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [syft, setSyft] = useState<boolean | null>(null)
  const [search, setSearch] = useState("")
  const [eco, setEco] = useState<"all" | EcoKey>("all")
  const searchRef = useRef<HTMLInputElement>(null)
  useSlashFocus(searchRef)

  const load = useCallback(() => {
    setError(null)
    nodeApi.get<SBOM[]>("/security/sboms")
      .then(({ data }) => setList(Array.isArray(data) ? data : []))
      .catch((e: unknown) => { setError(e instanceof Error ? e.message : "Could not load SBOMs"); setList(l => l ?? []) })
  }, [])

  useEffect(() => {
    load()
    nodeApi.get<{ syft: boolean }>("/security/status").then(({ data }) => setSyft(data.syft)).catch(() => {})
  }, [load])

  const sboms = useMemo(() => list ?? [], [list])
  const totalPackages = sboms.reduce((a, s) => a + s.packages, 0)
  const totalLicenses = sboms.reduce((a, s) => a + s.licenses, 0)
  const largest = sboms.reduce<SBOM | null>((m, s) => (!m || s.packages > m.packages ? s : m), null)

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return sboms.filter(s => (eco === "all" || s.ecosystem[eco] > 0) && (!q || s.image.toLowerCase().includes(q)))
  }, [sboms, search, eco])

  function download(s: SBOM) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(s, null, 2)], { type: "application/json" }))
    const a = document.createElement("a")
    a.href = url
    a.download = `${s.image.replace(/[/:]/g, "_")}.sbom-summary.json`
    a.click()
    URL.revokeObjectURL(url)
    toast.success("SBOM summary downloaded")
  }

  const loading = list === null

  const columns: SortableColumn<SBOM>[] = [
    {
      id: "image", header: "Image", width: "minmax(0,1.6fr)", value: s => s.image,
      cell: s => (
        <span className="flex min-w-0 flex-col">
          <Truncate mono text={s.image} className="text-ui font-medium" />
          <span className="truncate text-xs font-normal text-muted-foreground">Generated {s.generated} · <span className="font-mono">{s.format}</span></span>
        </span>
      ),
    },
    { id: "packages", header: "Packages", width: "104px", align: "end", numeric: true, value: s => s.packages, cell: s => <span className="font-mono font-semibold text-foreground">{s.packages.toLocaleString()}</span> },
    { id: "licenses", header: "Licenses", width: "96px", align: "end", numeric: true, value: s => s.licenses, cell: s => <span className="font-mono">{s.licenses.toLocaleString()}</span> },
    { id: "ecosystems", header: "Ecosystems", width: "minmax(0,1.2fr)", sortable: false, cell: s => <EcosystemBar eco={s.ecosystem} /> },
    {
      id: "actions", header: "Actions", width: "168px", align: "end", sortable: false,
      cell: s => (
        <Button variant="outline" size="sm" onClick={() => download(s)}>
          <Download className="size-3.5" />Export summary
        </Button>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        icon={FileCode2}
        title="Software bills of materials"
        description={
          <span>
            <b className="font-semibold text-foreground tabular-nums">{sboms.length}</b> images ·{" "}
            <b className="font-semibold text-foreground tabular-nums">{totalPackages.toLocaleString()}</b> packages tracked · generated with <span className="font-mono text-xs">syft</span>
          </span>
        }
      />
      <PageBody>
        {error && (
          <Banner tone="danger" title="Could not load SBOMs" action={<Button variant="outline" size="xs" onClick={load}>Retry</Button>}>
            {error}
          </Banner>
        )}
        {syft === false && (
          <Banner tone="warning" icon={CircleSlash} title="SBOM generator not installed">
            This PulseNode image has no Syft, so SBOMs cannot be generated. Update PulseNode to get it. Package counts are never estimated.
          </Banner>
        )}

        {loading ? (
          <Loading height={112} />
        ) : (
          <SummaryStrip
            items={[
              { label: "SBOMs", icon: FileCode2, value: sboms.length, meta: "one per image" },
              { label: "Packages", icon: Package, value: totalPackages.toLocaleString(), meta: "across all images" },
              { label: "Licenses", icon: ScrollText, value: totalLicenses.toLocaleString(), meta: "summed per image" },
              { label: "Largest image", icon: Layers, value: (largest?.packages ?? 0).toLocaleString(), unit: "packages", meta: <Truncate mono text={largest?.image ?? ""} /> },
            ]}
          />
        )}

        {!loading && <EcosystemSplit sboms={sboms} />}

        <section aria-labelledby="sb-table" className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="sb-table" className="mr-auto text-lg font-semibold">Images</h2>
            <div className="relative w-full max-w-[300px]">
              <SearchInput
                shortcut="/"
                ref={searchRef}
                className="max-w-none"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search image"
                aria-label="Search images"
              />
            </div>
            <Select label="Ecosystem" items={FILTERS} value={eco} onChange={setEco} className="w-[170px]" />
          </div>

          {loading ? (
            <Loading height={192} />
          ) : sboms.length === 0 ? (
            <EmptyState icon={FileCode2} title="No SBOMs yet" description="SBOMs appear here once generated for an image." />
          ) : shown.length === 0 ? (
            <EmptyState icon={FileCode2} title="No SBOMs match the current filters" description="Try a different image name or ecosystem." />
          ) : (
            <div className="overflow-x-auto">
              <SortableTable
                label="SBOMs"
                rows={shown}
                columns={columns}
                getRowId={s => s.image}
                getRowLabel={s => s.image}
                rowHeight={64}
                className="min-w-[860px]"
              />
            </div>
          )}
        </section>
      </PageBody>
    </>
  )
}
