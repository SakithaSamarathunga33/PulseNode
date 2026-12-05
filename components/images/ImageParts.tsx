"use client"

import { Check, Copy } from "lucide-react"
import type { DockerImage } from "@/lib/types"
import {
  Docker, GitHubDark, PostgreSQL, MySQL, MariaDB, Redis, MongoDB, ClickHouse, Elastic,
} from "developer-icons"
import { StatusDot } from "@/components/pn/StatusDot"
import { SortableTable, type SortableColumn } from "@/components/interior/sortable-table"
import { cn } from "@/lib/utils"
import { Truncate } from "@/components/pn/Truncate"

/* ── Registry / image icon ───────────────────────────────────────────── */
type DeveloperIcon = React.ComponentType<React.SVGProps<SVGSVGElement> & { size?: number }>

const IMAGE_ICON_MAP: Array<[RegExp, DeveloperIcon]> = [
  [/postgres/i, PostgreSQL], [/mysql/i, MySQL], [/mariadb/i, MariaDB], [/redis/i, Redis],
  [/mongo/i, MongoDB], [/clickhouse/i, ClickHouse], [/elastic/i, Elastic], [/ghcr\.io/i, GitHubDark],
]

export function RegistryIcon({ repo }: { repo: string }) {
  for (const [re, Icon] of IMAGE_ICON_MAP) {
    if (re.test(repo)) return <Icon size={20} className={Icon === GitHubDark ? "shrink-0 theme-dark-surface-icon" : "shrink-0"} />
  }
  return <Docker size={20} className="shrink-0" />
}

export function parseMb(s: string): number {
  const n = parseFloat(s)
  if (!Number.isFinite(n)) return 0
  if (s.includes("GB")) return n * 1024
  return n
}

export const fmtMb = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${Math.round(mb)} MB`)
export const shortDigest = (id: string) => id.replace("sha256:", "").slice(0, 12)
export const imageKey = (img: DockerImage, i: number) => `${img.id}-${img.repo}-${img.tag}-${i}`

export type SortKey = "repo" | "size" | "layers" | "vulns"
export type Sort = { key: SortKey; dir: 1 | -1 }

const total = (v: DockerImage["vulns"]) => v.crit + v.high + v.med + v.low
export const sortValue: Record<SortKey, (i: DockerImage) => string | number> = {
  repo: i => `${i.repo}:${i.tag}`,
  size: i => parseMb(i.size),
  layers: i => i.layers,
  vulns: i => i.vulns.crit * 1_000_000 + i.vulns.high * 10_000 + i.vulns.med * 100 + i.vulns.low,
}

const SEG: { key: keyof DockerImage["vulns"]; letter: string; name: string; bar: string; text: string }[] = [
  { key: "crit", letter: "C", name: "critical", bar: "bg-[var(--sev-bar-crit)]", text: "text-[var(--sev-crit-fg)]" },
  { key: "high", letter: "H", name: "high", bar: "bg-[var(--sev-bar-high)]", text: "text-[var(--sev-high-fg)]" },
  { key: "med", letter: "M", name: "medium", bar: "bg-[var(--sev-bar-med)]", text: "text-[var(--sev-med-fg)]" },
  { key: "low", letter: "L", name: "low", bar: "bg-[var(--sev-bar-low)]", text: "text-[var(--sev-low-fg)]" },
]

/** Stacked severity bar with C/H/M/L counts underneath; a quiet dash when there are no findings. */
export function VulnCell({ v }: { v: DockerImage["vulns"] }) {
  const t = total(v)
  if (t === 0) return <span className="font-mono text-xs text-muted-foreground" title="No known findings">—</span>
  const label = SEG.map(s => `${v[s.key]} ${s.name}`).join(", ")
  return (
    <div className="flex w-[150px] flex-col gap-1.5" role="img" aria-label={label} title={label}>
      <div className="flex h-1.5 gap-px overflow-hidden rounded-sm bg-muted">
        {SEG.filter(s => v[s.key] > 0).map(s => (
          <span key={s.key} className={s.bar} style={{ width: `${(v[s.key] / t) * 100}%` }} />
        ))}
      </div>
      <div className="flex gap-2 text-2xs tabular-nums">
        {SEG.filter(s => v[s.key] > 0).map(s => (
          <span key={s.key} className={cn("font-semibold", s.text)}>{v[s.key]}<span className="font-medium text-muted-foreground"> {s.letter}</span></span>
        ))}
      </div>
    </div>
  )
}

export function UsedBy({ used }: { used: number }) {
  return used > 0 ? (
    <span className="inline-flex items-center gap-1.5 text-xs text-foreground">
      <span className="text-success"><StatusDot tone="ok" /></span>{used} container{used > 1 ? "s" : ""}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <StatusDot tone="off" />Unused
    </span>
  )
}

function CopyDigest({ id, copied, onCopy, label }: { id: string; copied: boolean; onCopy: (id: string) => void; label: string }) {
  return (
    <button
      type="button" onClick={() => onCopy(id)} aria-label={label} title="Copy digest"
      className="inline-flex items-center gap-1.5 rounded-sm font-mono text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2"
    >
      {shortDigest(id)}
      {copied ? <Check className="size-3 text-success" /> : <Copy className="size-3" />}
    </button>
  )
}

type Common = { rows: DockerImage[]; copied: string | null; onCopy: (id: string) => void }
type Keyed = { img: DockerImage; key: string }

/** Stable row ids (no index, so sorting animates); a repeated id/repo/tag gets a suffix. */
function keyRows(rows: DockerImage[]): Keyed[] {
  const seen = new Map<string, number>()
  return rows.map(img => {
    const base = `${img.id}-${img.repo}-${img.tag}`
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    return { img, key: n ? `${base}-${n}` : base }
  })
}

/** Desktop table on interior `sortable-table`; the page owns the sort (and its toggle). */
export function ImageTable({ rows, copied, onCopy, sort, onSort }: Common & { sort: Sort; onSort: (k: SortKey) => void }) {
  const by = (k: SortKey) => (r: Keyed) => sortValue[k](r.img)
  const columns: SortableColumn<Keyed>[] = [
    {
      id: "repo", header: "Repository", width: "minmax(0,1.4fr)", value: by("repo"),
      cell: ({ img }) => (
        <div className="flex min-w-0 items-center gap-2">
          <RegistryIcon repo={img.repo} />
          <Truncate mono text={img.repo} className="text-xs" />
        </div>
      ),
    },
    { id: "tag", header: "Tag", width: "minmax(0,0.8fr)", sortable: false, cell: ({ img }) => <Truncate mono text={img.tag} className="text-xs" /> },
    {
      id: "digest", header: "Digest", width: "132px", sortable: false,
      cell: ({ img }) => <CopyDigest id={img.id} copied={copied === img.id} onCopy={onCopy} label={`Copy digest of ${img.repo}:${img.tag}`} />,
    },
    { id: "size", header: "Size", width: "96px", align: "end", numeric: true, value: by("size"), cell: ({ img }) => <span className="font-medium text-foreground">{img.size}</span> },
    { id: "layers", header: "Layers", width: "80px", align: "end", numeric: true, value: by("layers"), cell: ({ img }) => img.layers },
    { id: "vulns", header: "Vulnerabilities", width: "168px", value: by("vulns"), cell: ({ img }) => <VulnCell v={img.vulns} /> },
    { id: "used", header: "Used by", width: "128px", sortable: false, cell: ({ img }) => <UsedBy used={img.used} /> },
    { id: "created", header: "Created", width: "120px", sortable: false, cell: ({ img }) => img.created },
  ]
  return (
    <SortableTable
      label="Images"
      className="min-w-[1000px]"
      rows={keyRows(rows)}
      columns={columns}
      getRowId={r => r.key}
      getRowLabel={r => `${r.img.repo}:${r.img.tag}`}
      rowHeight={52}
      sort={{ columnId: sort.key, direction: sort.dir > 0 ? "asc" : "desc" }}
      onSortChange={next => onSort((next?.columnId ?? sort.key) as SortKey)}
    />
  )
}

export function ImageCards({ rows, copied, onCopy }: Common) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-card" aria-label="Images">
      {rows.map((img, i) => (
        <li key={imageKey(img, i)} className="space-y-3 p-4">
          <div className="flex items-center gap-2">
            <RegistryIcon repo={img.repo} />
            <Truncate mono text={img.repo} className="flex-1 text-xs font-medium" />
            <Truncate mono text={img.tag} className="max-w-[40%] text-xs text-muted-foreground" />
          </div>
          <VulnCell v={img.vulns} />
          <dl className="grid grid-cols-3 gap-2 text-xs">
            <div><dt className="text-muted-foreground">Size</dt><dd className="font-medium tabular-nums">{img.size}</dd></div>
            <div><dt className="text-muted-foreground">Layers</dt><dd className="tabular-nums">{img.layers}</dd></div>
            <div><dt className="text-muted-foreground">Created</dt><dd>{img.created}</dd></div>
          </dl>
          <div className="flex items-center justify-between gap-2">
            <UsedBy used={img.used} />
            <CopyDigest id={img.id} copied={copied === img.id} onCopy={onCopy} label={`Copy digest of ${img.repo}:${img.tag}`} />
          </div>
        </li>
      ))}
    </ul>
  )
}
