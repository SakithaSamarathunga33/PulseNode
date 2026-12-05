"use client"

import { ArchiveRestore, CheckCircle2, CircleAlert, Download, History, Lock, LockOpen, Trash2 } from "lucide-react"
import { Pill } from "@/components/dashboard/Pill"
import { EmptyState } from "@/components/pn/EmptyState"
import { Button } from "@/components/ui/button"
import { Select } from "@/components/pn/Select"
import { SortableTable, type SortableColumn } from "@/components/interior/sortable-table"
import { API_BASE } from "@/lib/api"
import { RecentRuns } from "./RecentRuns"
import { runLabel, runTone } from "./SchedulesTab"
import { absTime, fmtSize, isPanel, relTime, targetText, toMs, type HistoryEntry, type Schedule } from "./shared"
import { Truncate } from "@/components/pn/Truncate"

type Props = {
  history: HistoryEntry[]
  schedules: Schedule[]
  filter: string
  onFilter: (id: string) => void
  onDelete: (h: HistoryEntry) => void
  onRestore: (h: HistoryEntry) => void
}

const canRestore = (h: HistoryEntry) => h.status === "success" && !isPanel(h.target)
const canDownload = (h: HistoryEntry) => h.status === "success"

function duration(h: HistoryEntry) {
  const a = toMs(h.startedAt), b = toMs(h.finishedAt)
  if (a === null || b === null || b < a) return null
  const s = Math.round((b - a) / 1000)
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
}

/** Copies per destination. `inline` lays them out on one line for the fixed-height table rows. */
function Files({ h, inline }: { h: HistoryEntry; inline?: boolean }) {
  const files = Array.isArray(h.files) ? h.files : []
  if (files.length === 0) return <span className="text-sm text-muted-foreground">—</span>
  return (
    <ul className={inline ? "flex min-w-0 flex-wrap gap-x-3 gap-y-0.5" : "flex flex-col gap-0.5"}>
      {files.map(f => (
        <li key={f.destinationId + f.name} className={`flex items-center gap-1.5 text-xs ${f.ok ? "text-muted-foreground" : "text-danger"}`}>
          {f.ok ? <CheckCircle2 className="size-3.5 shrink-0 text-success" /> : <CircleAlert className="size-3.5 shrink-0" />}
          <Truncate text={`${f.destinationName}${f.ok ? "" : ` — ${f.error || "copy failed"}`}`} tip={f.ok ? f.name : undefined} />
        </li>
      ))}
    </ul>
  )
}

function Actions({ h, onDelete, onRestore }: { h: HistoryEntry } & Pick<Props, "onDelete" | "onRestore">) {
  return (
    <div className="flex items-center justify-end gap-0.5">
      {canDownload(h) && (
        <Button
          variant="ghost" size="icon-sm" aria-label={`Download backup from ${absTime(h.startedAt)}`}
          nativeButton={false} render={<a href={`${API_BASE}/api/backups/history/${h.id}/download`} download />}
        ><Download className="size-4" /></Button>
      )}
      {canRestore(h) && (
        <Button variant="ghost" size="icon-sm" aria-label={`Restore ${h.targetName || "database"} from ${absTime(h.startedAt)}`} onClick={() => onRestore(h)}>
          <ArchiveRestore className="size-4" />
        </Button>
      )}
      <Button variant="ghost" size="icon-sm" aria-label={`Delete backup from ${absTime(h.startedAt)}`} disabled={h.status === "running"} onClick={() => onDelete(h)}>
        <Trash2 className="size-4 text-danger" />
      </Button>
    </div>
  )
}

function Encryption({ h }: { h: HistoryEntry }) {
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${h.encrypted ? "text-muted-foreground" : "text-warning"}`}>
      {h.encrypted ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
      {h.encrypted ? "Encrypted" : "Not encrypted"}
    </span>
  )
}

export function HistoryTab({ history, schedules, filter, onFilter, onDelete, onRestore }: Props) {
  const filterBar = schedules.length > 1 || filter ? (
    <div className="flex items-center gap-2">
      <span aria-hidden className="text-xs text-muted-foreground">Schedule</span>
      <Select
        label="Schedule"
        className="min-w-44"
        value={filter}
        onChange={onFilter}
        items={[{ value: "", label: "All schedules" }, ...schedules.map(s => ({ value: s.id, label: s.name }))]}
      />
    </div>
  ) : null

  const columns: SortableColumn<HistoryEntry>[] = [
    {
      id: "started", header: "Started", value: h => toMs(h.startedAt),
      cell: h => (
        <div className="min-w-0">
          <span className="block text-sm">{absTime(h.startedAt)}</span>
          <span className="block truncate text-xs font-normal text-muted-foreground">{relTime(h.startedAt)}{duration(h) ? ` · took ${duration(h)}` : ""}</span>
        </div>
      ),
    },
    {
      id: "backup", header: "Backup", width: "minmax(0,1.3fr)", value: h => h.scheduleName,
      cell: h => (
        <div className="min-w-0">
          <Truncate text={h.scheduleName} className="text-sm font-medium text-foreground" />
          <Truncate mono text={targetText(h.target, h.targetName)} className="text-xs" />
        </div>
      ),
    },
    {
      id: "status", header: "Status", value: h => h.status,
      cell: h => (
        <div className="flex min-w-0 flex-col items-start gap-1">
          <Pill tone={runTone(h.status)} dot>{runLabel(h.status)}</Pill>
          {h.status === "success" && <Encryption h={h} />}
          {h.status === "failed" && h.error && <Truncate text={h.error} className="max-w-full text-xs text-danger" />}
        </div>
      ),
    },
    { id: "size", header: "Size", width: "96px", align: "end", numeric: true, value: h => h.sizeBytes, cell: h => <span className="font-mono text-xs">{fmtSize(h.sizeBytes)}</span> },
    { id: "copies", header: "Copies", width: "minmax(0,1.2fr)", sortable: false, cell: h => <Files h={h} inline /> },
    { id: "actions", header: "Actions", width: "112px", align: "end", sortable: false, cell: h => <div className="py-1"><Actions h={h} onDelete={onDelete} onRestore={onRestore} /></div> },
  ]

  if (history.length === 0) {
    return (
      <div className="space-y-3">
        {filterBar}
        <EmptyState
          icon={History} title={filter ? "No backups for this schedule yet" : "No backups yet"}
          description="Finished and running backups show up here. Use Run now on a schedule to make the first one."
        />
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {filterBar}
      {history.length >= 2 && <RecentRuns history={history} />}
      <div className="hidden overflow-x-auto md:block">
        <SortableTable
          label="Backup history"
          rows={history}
          columns={columns}
          getRowId={h => h.id}
          rowHeight={72}
          className="min-w-[900px]"
        />
      </div>

      <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-card md:hidden">
        {history.map(h => (
          <li key={h.id} className="flex flex-col gap-3 py-4">
              <div className="flex items-start justify-between gap-3 px-4">
                <div className="min-w-0">
                  <Truncate text={h.scheduleName} className="text-sm font-medium" />
                  <Truncate mono text={targetText(h.target, h.targetName)} className="text-xs text-muted-foreground" />
                </div>
                <Pill tone={runTone(h.status)} dot>{runLabel(h.status)}</Pill>
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 px-4 text-xs">
                <div><dt className="text-muted-foreground">Started</dt><dd className="text-sm">{absTime(h.startedAt)}</dd></div>
                <div><dt className="text-muted-foreground">Size</dt><dd className="font-mono text-sm tabular-nums">{fmtSize(h.sizeBytes)}</dd></div>
                {h.status === "success" && <div className="col-span-2"><Encryption h={h} /></div>}
                {h.status === "failed" && h.error && <div className="col-span-2 text-sm break-words text-danger">{h.error}</div>}
                <div className="col-span-2"><dt className="mb-0.5 text-muted-foreground">Copies</dt><dd><Files h={h} /></dd></div>
              </dl>
              <div className="px-3"><Actions h={h} onDelete={onDelete} onRestore={onRestore} /></div>
          </li>
        ))}
      </ul>
    </div>
  )
}
