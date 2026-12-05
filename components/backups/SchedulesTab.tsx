"use client"

import { CalendarClock, Loader2, Pencil, Play, Plus, Trash2 } from "lucide-react"
import { Pill } from "@/components/dashboard/Pill"
import { EmptyState } from "@/components/pn/EmptyState"
import { Button } from "@/components/ui/button"
import { SortableTable, type SortableColumn } from "@/components/interior/sortable-table"
import { SpringSwitch } from "@/components/interior/spring-switch"
import { Tip } from "@/components/pn/Tip"
import { absTime, frequencyText, isPanel, relTime, targetText, toMs, type Destination, type Schedule } from "./shared"
import { Truncate } from "@/components/pn/Truncate"

export function runTone(status?: string | null): "ok" | "bad" | "info" | "outline" {
  return status === "success" ? "ok" : status === "failed" ? "bad" : status === "running" ? "info" : "outline"
}
export function runLabel(status?: string | null) {
  return status === "success" ? "Succeeded" : status === "failed" ? "Failed" : status === "running" ? "Running" : "No runs yet"
}

type Props = {
  schedules: Schedule[]
  destinations: Destination[]
  runningIds: Set<string>
  onNew: () => void
  onEdit: (s: Schedule) => void
  onDelete: (s: Schedule) => void
  onRun: (s: Schedule) => void
  onToggle: (s: Schedule, enabled: boolean) => void
}

function destNames(s: Schedule, destinations: Destination[]) {
  const names = (s.destinationIds ?? []).map(id => destinations.find(d => d.id === id)?.name ?? "removed destination")
  return names.length ? names.join(", ") : "—"
}

function RowActions({ s, running, onEdit, onDelete, onRun }: { s: Schedule; running: boolean } & Pick<Props, "onEdit" | "onDelete" | "onRun">) {
  return (
    <div className="flex items-center justify-end gap-0.5">
      <Tip content={running ? "Running…" : "Run now"}>
        <Button variant="ghost" size="icon-sm" aria-label={`Run ${s.name} now`} disabled={running} onClick={() => onRun(s)}>
          {running ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
        </Button>
      </Tip>
      <Button variant="ghost" size="icon-sm" aria-label={`Edit ${s.name}`} onClick={() => onEdit(s)}><Pencil className="size-4" /></Button>
      <Button variant="ghost" size="icon-sm" aria-label={`Delete ${s.name}`} onClick={() => onDelete(s)}><Trash2 className="size-4 text-danger" /></Button>
    </div>
  )
}

function LastRun({ s, running }: { s: Schedule; running: boolean }) {
  const status = running ? "running" : s.lastStatus
  return (
    <div className="flex flex-col items-start gap-0.5">
      <Pill tone={runTone(status)} dot>{runLabel(status)}</Pill>
      {s.lastRunAt ? <span className="text-xs text-muted-foreground" title={absTime(s.lastRunAt)}>{relTime(s.lastRunAt)}</span> : null}
    </div>
  )
}

export function SchedulesTab({ schedules, destinations, runningIds, onNew, onEdit, onDelete, onRun, onToggle }: Props) {
  const columns: SortableColumn<Schedule>[] = [
    {
      id: "name", header: "Schedule", width: "minmax(0,1.3fr)", value: s => s.name,
      cell: s => (
        <div className="min-w-0">
          <Truncate text={s.name} className="text-sm font-medium" />
          <p className="truncate text-xs font-normal text-muted-foreground">keep {s.retention} · {s.encrypt ? "encrypted" : "not encrypted"}</p>
        </div>
      ),
    },
    {
      id: "target", header: "Backs up", value: s => targetText(s.target, s.targetName),
      cell: s => <span className="text-sm text-foreground">{isPanel(s.target) ? "Panel" : <Truncate mono text={targetText(s.target, s.targetName)} className="text-ui" />}</span>,
    },
    { id: "when", header: "When", value: s => frequencyText(s), cell: s => <span className="text-sm text-foreground">{frequencyText(s)}</span> },
    { id: "stored", header: "Stored in", value: s => destNames(s, destinations), cell: s => <Truncate text={destNames(s, destinations)} className="text-sm" /> },
    { id: "last", header: "Last run", value: s => toMs(s.lastRunAt), cell: s => <div className="py-1"><LastRun s={s} running={runningIds.has(s.id)} /></div> },
    {
      id: "next", header: "Next run", value: s => (s.enabled ? toMs(s.nextRunAt) : null),
      cell: s => <span className="text-sm" title={absTime(s.nextRunAt)}>{s.enabled ? relTime(s.nextRunAt) : "paused"}</span>,
    },
    {
      id: "enabled", header: "Enabled", width: "96px", value: s => (s.enabled ? 1 : 0),
      cell: s => <div className="py-1"><SpringSwitch checked={s.enabled} onCheckedChange={v => onToggle(s, v)} label={`Enable schedule ${s.name}`} /></div>,
    },
    {
      id: "actions", header: "Actions", width: "112px", align: "end", sortable: false,
      cell: s => <div className="py-1"><RowActions s={s} running={runningIds.has(s.id)} onEdit={onEdit} onDelete={onDelete} onRun={onRun} /></div>,
    },
  ]

  if (schedules.length === 0) {
    return (
      <EmptyState
        icon={CalendarClock} title="No backup schedules yet"
        description="Create a schedule to back up the panel or a database automatically and copy it off the server."
        action={<Button onClick={onNew}><Plus className="size-4" /> New schedule</Button>}
      />
    )
  }
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <SortableTable
          label="Backup schedules"
          rows={schedules}
          columns={columns}
          getRowId={s => s.id}
          rowHeight={60}
          className="min-w-[900px]"
        />
      </div>

      <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-card md:hidden">
        {schedules.map(s => {
          const running = runningIds.has(s.id)
          return (
            <li key={s.id} className="flex flex-col gap-3 py-4">
                <div className="flex items-start justify-between gap-3 px-4">
                  <div className="min-w-0">
                    <Truncate text={s.name} className="text-sm font-medium" />
                    <Truncate text={targetText(s.target, s.targetName)} className="text-xs text-muted-foreground" />
                  </div>
                  <SpringSwitch checked={s.enabled} onCheckedChange={v => onToggle(s, v)} label={`Enable schedule ${s.name}`} />
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 px-4 text-xs">
                  <div><dt className="text-muted-foreground">When</dt><dd className="text-sm">{frequencyText(s)}</dd></div>
                  <div><dt className="text-muted-foreground">Keep</dt><dd className="text-sm">{s.retention} · {s.encrypt ? "encrypted" : "plain"}</dd></div>
                  <div><dt className="text-muted-foreground">Last run</dt><dd><LastRun s={s} running={running} /></dd></div>
                  <div><dt className="text-muted-foreground">Next run</dt><dd className="text-sm">{s.enabled ? relTime(s.nextRunAt) : "paused"}</dd></div>
                  <div className="col-span-2"><dt className="text-muted-foreground">Stored in</dt><dd className="text-sm break-words">{destNames(s, destinations)}</dd></div>
                </dl>
                <div className="px-3"><RowActions s={s} running={running} onEdit={onEdit} onDelete={onDelete} onRun={onRun} /></div>
            </li>
          )
        })}
      </ul>
    </>
  )
}
