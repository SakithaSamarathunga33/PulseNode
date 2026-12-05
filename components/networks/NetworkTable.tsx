"use client"

import { ShieldOff } from "lucide-react"
import type { DockerNetwork } from "@/lib/types"
import { Card } from "@/components/ui/card"
import { SortableTable, type SortableColumn } from "@/components/interior/sortable-table"
import { Truncate } from "@/components/pn/Truncate"

export const SYSTEM_NETWORKS = new Set(["bridge", "host", "none"])
export const isSystem = (n: DockerNetwork) => SYSTEM_NETWORKS.has(n.name)

export type SortKey = "name" | "driver" | "containers"
export type Sort = { key: SortKey; dir: 1 | -1 }

export const sortValue: Record<SortKey, (n: DockerNetwork) => string | number> = {
  name: n => n.name, driver: n => n.driver, containers: n => n.containers,
}

const Tag = ({ children }: { children: React.ReactNode }) => (
  <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-px text-2xs text-muted-foreground">{children}</span>
)

// Plain metadata, so muted text rather than a badge.
const Driver = ({ d }: { d: string }) => <span className="font-mono text-xs text-muted-foreground">{d}</span>

function Flags({ net }: { net: DockerNetwork }) {
  return (
    <>
      {isSystem(net) && <Tag>system</Tag>}
      {net.internal && <Tag><ShieldOff className="size-3" />internal</Tag>}
      {net.attachable && <Tag>attachable</Tag>}
    </>
  )
}

const COLUMNS: SortableColumn<DockerNetwork>[] = [
  {
    id: "name", header: "Name", width: "minmax(0,1.6fr)", value: sortValue.name,
    cell: net => (
      <span className="flex min-w-0 items-center gap-2">
        <Truncate mono text={net.name} className="text-xs font-medium" />
        <Flags net={net} />
      </span>
    ),
  },
  { id: "driver", header: "Driver", width: "96px", value: sortValue.driver, cell: net => <Driver d={net.driver} /> },
  { id: "scope", header: "Scope", width: "80px", sortable: false, value: net => net.scope },
  { id: "subnet", header: "Subnet", width: "minmax(0,1fr)", sortable: false, cell: net => <Truncate mono text={net.subnet} className="text-xs" /> },
  { id: "gateway", header: "Gateway", width: "minmax(0,1fr)", sortable: false, cell: net => <Truncate mono text={net.gateway} className="text-xs" /> },
  {
    id: "containers", header: "Containers", width: "104px", align: "end", numeric: true, value: sortValue.containers,
    cell: net => <span className="font-semibold text-foreground">{net.containers}</span>,
  },
]

/** Desktop table on interior `sortable-table`; the page owns the sort (and its toggle). */
export function NetworkTable({ rows, sort, onSort }: { rows: DockerNetwork[]; sort: Sort; onSort: (k: SortKey) => void }) {
  return (
    <SortableTable
      label="Docker networks"
      className="min-w-[820px]"
      rows={rows}
      columns={COLUMNS}
      getRowId={net => net.name}
      rowHeight={52}
      sort={{ columnId: sort.key, direction: sort.dir > 0 ? "asc" : "desc" }}
      onSortChange={next => onSort((next?.columnId ?? sort.key) as SortKey)}
    />
  )
}

export function NetworkCards({ rows }: { rows: DockerNetwork[] }) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
    <ul className="divide-y" aria-label="Networks">
      {rows.map(net => (
        <li key={net.name} className="space-y-2 p-4">
          <div className="flex items-center gap-2">
            <Truncate mono text={net.name} className="flex-1 text-xs font-medium" />
            <Driver d={net.driver} />
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            <div><dt className="text-muted-foreground">Scope</dt><dd>{net.scope}</dd></div>
            <div><dt className="text-muted-foreground">Containers</dt><dd className="font-semibold tabular-nums">{net.containers}</dd></div>
            <div className="min-w-0"><dt className="text-muted-foreground">Subnet</dt><dd><Truncate mono text={net.subnet} /></dd></div>
            <div className="min-w-0"><dt className="text-muted-foreground">Gateway</dt><dd><Truncate mono text={net.gateway} /></dd></div>
          </dl>
          <div className="flex flex-wrap gap-1"><Flags net={net} /></div>
        </li>
      ))}
    </ul>
    </Card>
  )
}
