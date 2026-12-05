"use client"

import { FileText, MoreHorizontal, Play, RotateCcw, Square, Terminal, Trash2 } from "lucide-react"
import type { Container } from "@/lib/types"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { SortableTable, type SortableColumn } from "@/components/interior/sortable-table"
import { StatusTag, type TagState } from "@/components/interior/status-tag"
import { ProgressBar } from "@/components/dashboard/ProgressBar"
import { Menu } from "@/components/pn/Menu"
import { Tip } from "@/components/pn/Tip"
import { ImageIcon } from "./ImageIcon"
import { Truncate } from "@/components/pn/Truncate"
import { Panel } from "@/components/pn/Panel"
import { shortId, splitImage } from "./utils"

export type SortKey = "name" | "image" | "state" | "cpu" | "ram"
export type Sort = { key: SortKey; dir: 1 | -1 }

export type RowHandlers = {
  onLogs: (c: Container) => void
  onTerm: (c: Container) => void
  onRestart: (c: Container) => void
  onStart: (c: Container) => void
  onStop: (c: Container) => void
  onRemove: (c: Container) => void
}

type Busy = Record<string, boolean>
const isBusy = (b: Busy, id: string) => ["start", "stop", "restart", "remove"].some(k => b[`${k}-${id}`])

const STATE_TAG: Record<string, TagState> = {
  running: { label: "Running", tone: "green" },
  exited: { label: "Exited", tone: "red", kind: "failed" },
  paused: { label: "Paused", tone: "amber" },
  stopped: { label: "Stopped", tone: "neutral" },
  busy: { label: "Working…", tone: "info", kind: "busy" },
}

/** Container state on interior `status-tag`: text plus a shape (dot, cross, spinner), never colour alone. */
export function StatePill({ state, busy }: { state: string; busy?: boolean }) {
  const key = busy ? "busy" : state
  const states = STATE_TAG[key] ? STATE_TAG : { ...STATE_TAG, [key]: { label: state, tone: "neutral" as const } }
  return <StatusTag state={key} states={states} sizeClassName="h-6 gap-1.5 px-2 text-xs" />
}

function UsageCell({ pct, running, label }: { pct: number; running: boolean; label: string }) {
  return (
    <div className="inline-flex items-center justify-end gap-2">
      <span className="min-w-11 text-right font-mono text-xs tabular-nums">{running ? `${pct.toFixed(1)}%` : "—"}</span>
      <ProgressBar value={running ? pct : 0} label={label} className="w-12" />
    </div>
  )
}

/** Logs stays one click away; the other actions live in a menu so the row fits without a sticky column. */
function RowActions({ c, busy, h }: { c: Container; busy: Busy; h: RowHandlers }) {
  const running = c.state === "running"
  const working = isBusy(busy, c.id)
  return (
    <div className="flex justify-end gap-1">
      <Tip content="Logs">
        <Button variant="ghost" size="icon-sm" aria-label={`Logs for ${c.name}`} onClick={() => h.onLogs(c)}>
          <FileText className="size-4" />
        </Button>
      </Tip>
      <Menu
        label={`Actions for ${c.name}`}
        className="w-48"
        trigger={<Button variant="ghost" size="icon-sm" aria-label={`More actions for ${c.name}`}><MoreHorizontal className="size-4" /></Button>}
        items={[
          { heading: c.name, className: "font-mono" },
          { label: running ? "Open terminal" : "Terminal (not running)", icon: Terminal, disabled: !running, onSelect: () => h.onTerm(c) },
          { label: "Restart", icon: RotateCcw, disabled: working, onSelect: () => h.onRestart(c) },
          running
            ? { label: "Stop", icon: Square, disabled: working, onSelect: () => h.onStop(c) }
            : { label: "Start", icon: Play, disabled: working, onSelect: () => h.onStart(c) },
          { separator: true },
          { label: "Remove", icon: Trash2, destructive: true, disabled: working, onSelect: () => h.onRemove(c) },
        ]}
      />
    </div>
  )
}

const SORT_VALUE: Record<SortKey, (c: Container) => string | number> = {
  name: c => c.name.toLowerCase(), image: c => c.image.toLowerCase(), state: c => c.state, cpu: c => c.cpu, ram: c => c.ram,
}

/** Desktop table on interior `sortable-table`: selection, sortable columns, row actions. Sorting is owned by the page. */
export function ContainerTable({
  rows, selected, onToggle, onToggleAll, sort, onSort, busy, handlers,
}: {
  rows: Container[]
  selected: Record<string, boolean>
  onToggle: (id: string, v: boolean) => void
  onToggleAll: (v: boolean) => void
  sort: Sort
  onSort: (k: SortKey) => void
  busy: Busy
  handlers: RowHandlers
}) {
  const allChecked = rows.length > 0 && rows.every(r => selected[r.id])
  const columns: SortableColumn<Container>[] = [
    {
      id: "select", width: "24px", sortable: false,
      header: <Checkbox checked={allChecked} onCheckedChange={v => onToggleAll(!!v)} aria-label="Select all visible containers" />,
      cell: c => <Checkbox checked={!!selected[c.id]} onCheckedChange={v => onToggle(c.id, !!v)} aria-label={`Select ${c.name}`} />,
    },
    {
      id: "name", header: "Name", width: "minmax(0,1.2fr)", value: SORT_VALUE.name,
      cell: c => (
        <div className="flex min-w-0 flex-col">
          <Truncate text={c.name} className="font-medium text-foreground" />
          <span className="font-mono text-2xs text-muted-foreground">{shortId(c.id)}</span>
        </div>
      ),
    },
    {
      id: "image", header: "Image", width: "minmax(0,1.6fr)", value: SORT_VALUE.image,
      cell: c => {
        const { repo, tag } = splitImage(c.image)
        return (
          <div className="flex min-w-0 items-center gap-2">
            <ImageIcon image={c.image} />
            <Truncate mono text={repo} tip={c.image} className="text-xs" />
            <span className="shrink-0 rounded border bg-muted px-1 font-mono text-2xs">{tag}</span>
          </div>
        )
      },
    },
    {
      id: "ports", header: "Ports", width: "minmax(0,1fr)", sortable: false,
      cell: c => (
        <Truncate
          mono
          text={c.ports}
          className="text-xs"
          tip={<span className="block space-y-0.5">{c.ports.split(/,\s*/).map(p => <span key={p} className="block">{p}</span>)}</span>}
        />
      ),
    },
    { id: "state", header: "State", width: "112px", value: SORT_VALUE.state, cell: c => <StatePill state={c.state} busy={isBusy(busy, c.id)} /> },
    { id: "uptime", header: "Uptime", width: "96px", sortable: false, numeric: true, value: c => c.uptime },
    { id: "created", header: "Created", width: "104px", sortable: false, value: c => c.created },
    {
      id: "cpu", header: "CPU", width: "116px", align: "end", numeric: true, value: SORT_VALUE.cpu,
      cell: c => <UsageCell pct={c.cpu} running={c.state === "running"} label={`${c.name} CPU usage`} />,
    },
    {
      id: "ram", header: "RAM", width: "116px", align: "end", numeric: true, value: SORT_VALUE.ram,
      cell: c => <UsageCell pct={c.ram} running={c.state === "running"} label={`${c.name} memory usage`} />,
    },
    { id: "actions", header: "Actions", width: "72px", align: "end", sortable: false, cell: c => <RowActions c={c} busy={busy} h={handlers} /> },
  ]
  return (
    <div className="overflow-x-auto">
      <SortableTable
        label="Containers"
        className="min-w-[1080px]"
        rows={rows}
        columns={columns}
        getRowId={c => c.id}
        getRowLabel={c => c.name}
        getRowClassName={c => (selected[c.id] ? "bg-primary/8" : "")}
        rowHeight={52}
        sort={{ columnId: sort.key, direction: sort.dir > 0 ? "asc" : "desc" }}
        // The table asks for asc → desc → original; the page keeps its own toggle (CPU/RAM start descending).
        onSortChange={next => onSort((next?.columnId ?? sort.key) as SortKey)}
      />
    </div>
  )
}

/** Phone layout: one panel of divided rows (not a card per container) with the essentials and touch-sized actions. */
export function ContainerCards({
  rows, busy, handlers,
}: { rows: Container[]; busy: Busy; handlers: RowHandlers }) {
  return (
    <Panel className="overflow-hidden rounded-xl">
      <ul className="divide-y" aria-label="Containers">
      {rows.map(c => {
        const { repo, tag } = splitImage(c.image)
        const running = c.state === "running"
        const working = isBusy(busy, c.id)
        return (
          <li key={c.id} className="flex flex-col gap-3 p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-semibold">{c.name}</span>
                <Truncate mono text={`${repo}:${tag}`} tip={c.image} className="text-2xs text-muted-foreground" />
              </div>
              <StatePill state={c.state} busy={working} />
            </div>
            <dl className="m-0 grid grid-cols-3 gap-2">
              {[["CPU", running ? `${c.cpu.toFixed(1)}%` : "—"], ["RAM", running ? `${c.ram.toFixed(1)}%` : "—"], ["Uptime", c.uptime]].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-2xs text-muted-foreground">{k}</dt>
                  <dd className="m-0 text-sm font-medium tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="flex gap-1.5">
              <Button variant="outline" size="lg" className="flex-1" onClick={() => handlers.onLogs(c)}><FileText className="size-3.5" /> Logs</Button>
              <Button variant="outline" size="lg" className="flex-1" disabled={working} onClick={() => handlers.onRestart(c)}><RotateCcw className="size-3.5" /> Restart</Button>
              <Button
                variant="outline" size="icon-lg" disabled={working} aria-label={`${running ? "Stop" : "Start"} ${c.name}`}
                onClick={() => (running ? handlers.onStop(c) : handlers.onStart(c))}
              >
                {running ? <Square className="size-4" /> : <Play className="size-4" />}
              </Button>
              <Button
                variant="outline" size="icon-lg" disabled={working} aria-label={`Remove ${c.name}`}
                className="text-danger hover:text-danger" onClick={() => handlers.onRemove(c)}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          </li>
        )
      })}
      </ul>
    </Panel>
  )
}
