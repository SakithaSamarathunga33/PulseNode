"use client"

import { useState } from "react"
import { CircleCheck, CircleX, History, Loader2, RotateCcw, ScrollText, User, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/pn/EmptyState"
import { Tip } from "@/components/pn/Tip"
import { Pill } from "@/components/dashboard/Pill"
import { SortableTable, type SortableColumn } from "@/components/interior/sortable-table"
import { LoadMore } from "@/components/interior/load-more"
import { DeployDurationChart } from "@/components/projects/DeployDurationChart"
import { age, duration, isBusyStatus, type Deployment } from "@/components/projects/project-ui"
import { cn } from "@/lib/utils"

const PAGE = 15

const seconds = (d: Deployment) =>
  d.StartedAt ? ((d.FinishedAt ? new Date(d.FinishedAt).getTime() : Date.now()) - new Date(d.StartedAt).getTime()) / 1000 : null

function StatusCell({ dep }: { dep: Deployment }) {
  const ok = dep.Status === "success"
  const failed = dep.Status === "failed"
  const Icon = ok ? CircleCheck : failed ? CircleX : Loader2
  return (
    <Pill tone={ok ? "ok" : failed ? "bad" : "info"}>
      <Icon className={cn("size-3", !ok && !failed && "animate-spin")} aria-hidden />
      {ok ? "Succeeded" : failed ? "Failed" : dep.Status === "queued" ? "Queued" : "Building"}
    </Pill>
  )
}

/**
 * Deployment history (newest first) on interior `sortable-table`, with a build-duration chart on top and
 * interior `load-more` past the first page. Rollback needs a stored ImageTag.
 */
export function DeploymentHistory({ deployments, rolling, onViewLogs, onRollback }: {
  deployments: Deployment[]
  rolling: string | null
  onViewLogs: (id: string) => void
  onRollback: (dep: Deployment) => void
}) {
  const [limit, setLimit] = useState(PAGE)
  if (deployments.length === 0) {
    return <EmptyState icon={History} title="No deployments yet" description="Deployments appear here after the first deploy." />
  }
  const currentDep = deployments.find(d => d.Status === "success")
  const rows = deployments.slice(0, limit)

  const columns: SortableColumn<Deployment>[] = [
    { id: "status", header: "Status", width: "112px", value: d => d.Status, cell: d => <StatusCell dep={d} /> },
    {
      id: "commit",
      header: "Commit",
      width: "minmax(160px, 1fr)", // sha + "Current" pill
      value: d => d.CommitMsg,
      cell: d => {
        const sha = d.CommitSHA ? d.CommitSHA.slice(0, 7) : ""
        return (
          <span className="flex min-w-0 flex-col">
            <span className="flex min-w-0 items-center gap-2">
              {sha && <span className="font-mono text-xs text-foreground">{sha}</span>}
              {currentDep?.ID === d.ID && <Pill tone="acc">Current</Pill>}
            </span>
            <span className="truncate text-xs font-normal text-muted-foreground">
              {d.CommitMsg || (isBusyStatus(d.Status) ? "Deployment in progress" : "")}
            </span>
          </span>
        )
      },
    },
    {
      id: "trigger",
      header: "Trigger",
      width: "88px",
      value: d => d.Trigger || "manual",
      cell: d => {
        const trigger = d.Trigger || "manual"
        const Icon = trigger === "auto" ? Zap : trigger === "rollback" ? RotateCcw : User
        return <span className="inline-flex items-center gap-1 text-xs capitalize"><Icon className="size-3" aria-hidden />{trigger}</span>
      },
    },
    { id: "started", header: "Started", width: "92px", numeric: true, value: d => new Date(d.CreatedAt).getTime(), cell: d => <span className="text-xs">{age(d.CreatedAt)}</span> },
    { id: "duration", header: "Duration", width: "96px", numeric: true, value: seconds, cell: d => <span className="text-xs">{duration(d) || "—"}</span> },
    {
      id: "actions",
      header: "Actions",
      width: "136px",
      align: "end",
      sortable: false,
      cell: d => {
        const sha = d.CommitSHA ? d.CommitSHA.slice(0, 7) : ""
        const canRollback = d.Status === "success" && currentDep?.ID !== d.ID && Boolean(d.ImageTag)
        return (
          <span className="inline-flex items-center justify-end gap-1">
            <Tip content="View logs">
              <Button variant="ghost" size="icon-sm" aria-label={`View logs for ${sha || d.ID.slice(0, 7)}`} onClick={() => onViewLogs(d.ID)}>
                <ScrollText className="size-3.5" />
              </Button>
            </Tip>
            {canRollback && (
              <Tip content="Redeploy this build's image (zero-downtime)">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={rolling !== null}
                  onClick={() => onRollback(d)}
                >
                  <RotateCcw className={cn("size-3.5", rolling === d.ID && "animate-spin")} />
                  {rolling === d.ID ? "Rolling…" : <>Roll back<span className="sr-only"> to {sha || d.ID.slice(0, 7)}</span></>}
                </Button>
              </Tip>
            )}
          </span>
        )
      },
    },
  ]

  return (
    <div className="space-y-3">
      <DeployDurationChart deployments={deployments} />
      <div className="overflow-x-auto">
        <SortableTable
          label="Deployments"
          rows={rows}
          columns={columns}
          getRowId={d => d.ID}
          getRowLabel={d => d.CommitSHA ? d.CommitSHA.slice(0, 7) : d.ID.slice(0, 10)}
          rowHeight={52}
          className="min-w-[40rem]"
        />
      </div>
      {deployments.length > PAGE && (
        <LoadMore
          auto={false}
          hasMore={limit < deployments.length}
          onLoad={() => setLimit(n => n + PAGE)}
          labels={{ idle: `Show ${Math.min(PAGE, deployments.length - limit)} more`, end: "All deployments shown" }}
        />
      )}
    </div>
  )
}
