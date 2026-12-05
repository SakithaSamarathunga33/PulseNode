"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import {
  Bell, BellOff, Send, Siren, CheckCircle2, Check, BellRing, Flame, Eye, Plus, Pencil, Trash2,
} from "lucide-react"
import { nodeApi } from "@/lib/api"
import { getSocket } from "@/lib/socket"
import { useSlashFocus } from "@/lib/use-slash-focus"
import { PageHeader, PageBody } from "@/components/pn/PageHeader"
import { SearchInput } from "@/components/pn/SearchInput"
import { Segmented } from "@/components/pn/Segmented"
import { ViewNav } from "@/components/pn/ViewNav"
import { EmptyState } from "@/components/pn/EmptyState"
import { SummaryStrip } from "@/components/pn/SummaryStrip"
import { ConfirmDialog } from "@/components/pn/ConfirmDialog"
import { Pill } from "@/components/dashboard/Pill"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { SpringSwitch } from "@/components/interior/spring-switch"
import { SkeletonSwap } from "@/components/interior/skeleton-swap"
import { SortableTable, useSortableRows, type SortableColumn, type SortState } from "@/components/interior/sortable-table"
import { Pagination } from "@/components/interior/pagination"
import { Banner } from "@/components/pn/Banner"
import { Select } from "@/components/pn/Select"
import { cn } from "@/lib/utils"
import { Truncate } from "@/components/pn/Truncate"
import { RuleDialog } from "@/components/alerts/RuleDialog"
import { ChannelDialog } from "@/components/alerts/ChannelDialog"
import { AlertsChart } from "@/components/alerts/AlertsChart"
import {
  CHANNEL_META, HISTORY_LIMIT, SEV, errMsg, metricOf, patch, type AlertEvent, type Channel, type Rule,
} from "@/components/alerts/shared"

type Tab = "history" | "rules" | "channels"
type StateFilter = "all" | "firing" | "ack" | "resolved"
type SevFilter = "all" | "critical" | "warning" | "info"
type RangeFilter = "1h" | "24h" | "7d" | "all"

const SEV_FILTERS: { value: SevFilter; label: string }[] = [
  { value: "all", label: "All severities" }, { value: "critical", label: "Critical" },
  { value: "warning", label: "Warning" }, { value: "info", label: "Info" },
]
const RANGE_FILTERS: { value: RangeFilter; label: string }[] = [
  { value: "1h", label: "Last hour" }, { value: "24h", label: "Last 24 hours" },
  { value: "7d", label: "Last 7 days" }, { value: "all", label: "All time" },
]
const RANGE_MS: Record<RangeFilter, number> = { "1h": 3600e3, "24h": 86400e3, "7d": 7 * 86400e3, all: Infinity }
const SEV_RANK = { critical: 3, warning: 2, info: 1 } as const
const PAGE_SIZE = 25

/** Severity as a status tag: icon + word, never colour alone. */
function SevLabel({ severity }: { severity: AlertEvent["severity"] }) {
  const m = SEV[severity] ?? SEV.info
  return <Pill tone={m.tone}><m.icon className="size-3" aria-hidden />{m.label}</Pill>
}

/** Sort keys of the history table, shared by the table and the pre-pagination sort. */
const HISTORY_VALUE: Record<string, (a: AlertEvent) => string | number> = {
  severity: a => SEV_RANK[a.severity] ?? 0,
  rule: a => a.rule,
  target: a => a.target,
  message: a => a.message,
  time: a => new Date(a.firedAt).getTime() || 0,
  state: a => a.state,
}
const historyValue = (a: AlertEvent, id: string) => HISTORY_VALUE[id]?.(a)
const alertId = (a: AlertEvent) => String(a.id)

/** Reserved placeholder while a section loads (interior skeleton-swap). */
function Loading({ height }: { height: number }) {
  return <SkeletonSwap ready={false} reserve={height} lines={Math.max(1, Math.floor(height / 28))} lineHeight={28}>{null}</SkeletonSwap>
}

function ago(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000))
  if (s < 60) return "just now"
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

function ruleExpr(r: Rule): string {
  const m = metricOf(r.metric)
  if (!m?.percent) return (m?.label ?? r.metric) + (r.target && r.target !== "*" ? ` · ${r.target}` : "")
  return `${r.metric} ${r.operator} ${r.threshold}%${r.duration ? ` for ${r.duration >= 60 ? `${Math.round(r.duration / 60)}m` : `${r.duration}s`}` : ""}`
}

function StatePill({ state }: { state: string }) {
  if (state === "firing") return <Pill tone="bad" dot>Firing</Pill>
  if (state === "ack") return <Pill tone="warn" dot>Acknowledged</Pill>
  if (state === "resolved") return <Pill tone="ok" dot>Resolved</Pill>
  return <Pill tone="outline">{state}</Pill>
}

export default function AlertsPage() {
  const [tab, setTab] = useState<Tab>("history")
  const [events, setEvents] = useState<AlertEvent[] | null>(null)
  const [rules, setRules] = useState<Rule[] | null>(null)
  const [channels, setChannels] = useState<Channel[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [muteUntil, setMuteUntil] = useState(0)
  const [stateFilter, setStateFilter] = useState<StateFilter>("all")
  const [search, setSearch] = useState("")
  const [sevFilter, setSevFilter] = useState<SevFilter>("all")
  const [rangeFilter, setRangeFilter] = useState<RangeFilter>("7d")
  const searchRef = useRef<HTMLInputElement>(null)
  const loadingRef = useRef(false)
  useSlashFocus(searchRef)
  const [ruleDialog, setRuleDialog] = useState<Rule | "new" | null>(null)
  const [channelDialog, setChannelDialog] = useState<Channel | "new" | null>(null)
  const [confirm, setConfirm] = useState<{ kind: "rule" | "channel"; id: string; name: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [historySort, setHistorySort] = useState<SortState | null>(null)
  const [page, setPage] = useState(1)

  const load = useCallback(async () => {
    if (loadingRef.current) return
    loadingRef.current = true
    try {
      const [ev, ru, ch, mu] = await Promise.all([
        nodeApi.get<AlertEvent[]>(`/api/alerts/history?limit=${HISTORY_LIMIT}`),
        nodeApi.get<Rule[]>("/api/alerts/rules"),
        nodeApi.get<Channel[]>("/api/alerts/channels"),
        nodeApi.get<{ until: number }>("/api/alerts/mute"),
      ])
      setEvents(Array.isArray(ev.data) ? ev.data : [])
      setRules(Array.isArray(ru.data) ? ru.data : [])
      setChannels(Array.isArray(ch.data) ? ch.data : [])
      setMuteUntil(mu.data?.until ?? 0)
      setError(null)
    } catch (e) {
      setError(errMsg(e, "Could not load alerts"))
    } finally {
      loadingRef.current = false
    }
  }, [])

  useEffect(() => {
    load()
    const id = setInterval(() => { if (!document.hidden) load() }, 30000)
    return () => clearInterval(id)
  }, [load])

  useEffect(() => {
    const socket = getSocket()
    const upsert = (ev: AlertEvent) =>
      setEvents(prev => {
        if (!prev) return prev
        return prev.some(e => e.id === ev.id) ? prev.map(e => (e.id === ev.id ? ev : e)) : [ev, ...prev]
      })
    socket.on("alert:new", upsert)
    socket.on("alert:update", upsert)
    return () => { socket.off("alert:new", upsert); socket.off("alert:update", upsert) }
  }, [])

  const muted = muteUntil * 1000 > Date.now()
  const list = useMemo(() => events ?? [], [events])
  const firing = list.filter(a => a.state === "firing").length
  const ack = list.filter(a => a.state === "ack").length
  const resolved = list.filter(a => a.state === "resolved").length

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const limit = RANGE_MS[rangeFilter]
    return list.filter(a =>
      (stateFilter === "all" || a.state === stateFilter) &&
      (sevFilter === "all" || a.severity === sevFilter) &&
      (limit === Infinity || Date.now() - new Date(a.firedAt).getTime() <= limit) &&
      (!q || a.rule.toLowerCase().includes(q) || a.target.toLowerCase().includes(q) || a.message.toLowerCase().includes(q)))
  }, [list, stateFilter, sevFilter, rangeFilter, search])
  const resetFilters = () => { setSearch(""); setStateFilter("all"); setSevFilter("all"); setRangeFilter("7d") }

  // Sort the whole filtered list, then page it, so a sort is never limited to the visible page.
  const { ordered } = useSortableRows({ rows: filtered, getRowId: alertId, getValue: historyValue, sort: historySort })
  const pageCount = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const pageRows = ordered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map(o => o.row)

  async function act(id: number, action: "ack" | "resolve") {
    try {
      const ev = await nodeApi.post<AlertEvent>(`/api/alerts/history/${id}/${action}`)
      setEvents(prev => prev && prev.map(e => (e.id === ev.id ? ev : e)))
    } catch (e) { toast.error(errMsg(e, "Action failed")) }
  }

  async function ackAll() {
    try {
      await nodeApi.post("/api/alerts/ack-all")
      setEvents(prev => prev && prev.map(a => (a.state === "firing" ? { ...a, state: "ack" } : a)))
      toast.success("All firing alerts acknowledged")
    } catch (e) { toast.error(errMsg(e, "Could not acknowledge")) }
  }

  async function toggleMute() {
    try {
      const r = await nodeApi.post<{ until: number }>("/api/alerts/mute", { minutes: muted ? 0 : 60 })
      setMuteUntil(r.until)
      toast.success(muted ? "Notifications resumed" : "Notifications muted for 1 hour")
    } catch (e) { toast.error(errMsg(e, "Could not change mute")) }
  }

  async function toggleRule(rule: Rule, enabled: boolean) {
    setRules(prev => prev && prev.map(r => (r.id === rule.id ? { ...r, enabled } : r)))
    try {
      await patch(`/api/alerts/rules/${rule.id}`, { enabled })
    } catch (e) {
      setRules(prev => prev && prev.map(r => (r.id === rule.id ? { ...r, enabled: !enabled } : r)))
      toast.error(errMsg(e, "Could not update rule"))
    }
  }

  async function toggleChannel(ch: Channel, enabled: boolean) {
    setChannels(prev => prev && prev.map(c => (c.id === ch.id ? { ...c, enabled } : c)))
    try {
      await patch(`/api/alerts/channels/${ch.id}`, { enabled })
    } catch (e) {
      setChannels(prev => prev && prev.map(c => (c.id === ch.id ? { ...c, enabled: !enabled } : c)))
      toast.error(errMsg(e, "Could not update channel"))
    }
  }

  async function testChannel(ch: Channel) {
    try {
      await nodeApi.post(`/api/alerts/channels/${ch.id}/test`)
      toast.success(`Test sent to ${ch.name}`)
    } catch (e) { toast.error(errMsg(e, "Test failed")) }
  }

  async function doDelete() {
    if (!confirm) return
    setBusy(true)
    try {
      await nodeApi.delete(`/api/alerts/${confirm.kind === "rule" ? "rules" : "channels"}/${confirm.id}`)
      if (confirm.kind === "rule") setRules(prev => prev && prev.filter(r => r.id !== confirm.id))
      else setChannels(prev => prev && prev.filter(c => c.id !== confirm.id))
      toast.success(`${confirm.kind === "rule" ? "Rule" : "Channel"} deleted`)
      setConfirm(null)
    } catch (e) { toast.error(errMsg(e, "Delete failed")) } finally { setBusy(false) }
  }

  const loading = events === null && !error
  const channelName = (id: string) => channels?.find(c => c.id === id)?.name ?? "deleted channel"
  const notifies = (r: Rule) => (r.channelIds.length === 0 ? "all channels" : r.channelIds.map(channelName).join(", "))
  const forText = (r: Rule) => (r.duration >= 60 ? `${Math.round(r.duration / 60)}m` : `${r.duration}s`)

  const historyColumns: SortableColumn<AlertEvent>[] = [
    { id: "severity", header: "Severity", width: "120px", value: HISTORY_VALUE.severity, cell: a => <SevLabel severity={a.severity} /> },
    { id: "rule", header: "Alert", width: "minmax(0,1.2fr)", value: HISTORY_VALUE.rule, cell: a => <Truncate text={a.rule} className="font-medium" /> },
    { id: "target", header: "Target", width: "minmax(0,0.8fr)", value: HISTORY_VALUE.target, cell: a => <Truncate mono text={a.target} className="text-xs" /> },
    { id: "message", header: "Detail", width: "minmax(0,1.4fr)", value: HISTORY_VALUE.message, cell: a => <Truncate text={a.message} className="text-xs" /> },
    {
      id: "time", header: "Time", width: "96px", value: HISTORY_VALUE.time,
      cell: a => <span title={new Date(a.firedAt).toLocaleString()}>{ago(a.firedAt)}</span>,
    },
    { id: "state", header: "State", width: "136px", value: HISTORY_VALUE.state, cell: a => <StatePill state={a.state} /> },
    {
      id: "actions", header: "Actions", width: "152px", align: "end", sortable: false,
      cell: a => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="xs" disabled={a.state !== "firing"} onClick={() => act(a.id, "ack")} aria-label={`Acknowledge ${a.rule}`}>Ack</Button>
          <Button variant="outline" size="xs" disabled={a.state === "resolved"} onClick={() => act(a.id, "resolve")} aria-label={`Resolve ${a.rule}`}>Resolve</Button>
        </div>
      ),
    },
  ]

  const ruleColumns: SortableColumn<Rule>[] = [
    {
      id: "on", header: "On", width: "64px", sortable: false,
      cell: r => <SpringSwitch checked={r.enabled} onCheckedChange={v => toggleRule(r, v)} label={`Enable rule ${r.name}`} />,
    },
    {
      id: "rule", header: "Rule", width: "minmax(0,1fr)", value: r => r.name,
      cell: r => (
        <span className="flex min-w-0 flex-col">
          <Truncate text={r.name} className="font-medium text-foreground" />
          {metricOf(r.metric)?.percent && r.duration > 0 && <span className="text-2xs text-muted-foreground">for {forText(r)}</span>}
        </span>
      ),
    },
    {
      id: "condition", header: "Condition", width: "minmax(0,1.2fr)", value: ruleExpr,
      cell: r => <Truncate mono text={ruleExpr(r)} className="w-fit max-w-full rounded bg-muted px-2 py-0.5 text-xs text-foreground" />,
    },
    { id: "severity", header: "Severity", width: "112px", value: r => SEV_RANK[r.severity] ?? 0, cell: r => <Pill tone={SEV[r.severity]?.tone ?? "info"}>{SEV[r.severity]?.label ?? r.severity}</Pill> },
    { id: "notifies", header: "Notifies", width: "minmax(0,1fr)", value: notifies, cell: r => <Truncate text={notifies(r)} /> },
    {
      id: "actions", header: "Actions", width: "80px", align: "end", sortable: false,
      cell: r => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${r.name}`} onClick={() => setRuleDialog(r)}><Pencil className="size-4" /></Button>
          <Button variant="ghost" size="icon-sm" aria-label={`Delete ${r.name}`} onClick={() => setConfirm({ kind: "rule", id: r.id, name: r.name })}><Trash2 className="size-4 text-danger" /></Button>
        </div>
      ),
    },
  ]

  const channelColumns: SortableColumn<Channel>[] = [
    {
      id: "on", header: "On", width: "64px", sortable: false,
      cell: c => <SpringSwitch checked={c.enabled} onCheckedChange={v => toggleChannel(c, v)} label={`Enable channel ${c.name}`} />,
    },
    {
      id: "name", header: "Channel", width: "minmax(0,1fr)", value: c => c.name,
      cell: c => {
        const meta = CHANNEL_META[c.type] ?? CHANNEL_META.webhook
        return (
          <span className="flex min-w-0 items-center gap-3">
            <meta.icon className="size-4 shrink-0 text-[var(--hue)]" aria-hidden />
            <span className="flex min-w-0 flex-col">
              <Truncate text={c.name} className="font-medium text-foreground" />
              <Truncate text={`${meta.label}${c.summary ? ` · ${c.summary}` : ""}`} className="text-xs text-muted-foreground" />
            </span>
          </span>
        )
      },
    },
    { id: "type", header: "Type", width: "120px", value: c => (CHANNEL_META[c.type] ?? CHANNEL_META.webhook).label },
    {
      id: "actions", header: "Actions", width: "232px", align: "end", sortable: false,
      cell: c => channelActions(c),
    },
  ]

  function channelActions(ch: Channel) {
    return (
      <div className="flex items-center justify-end gap-1">
        <Button variant="outline" size="xs" onClick={() => testChannel(ch)}><Send className="size-3" /> Test</Button>
        <Button variant="ghost" size="xs" onClick={() => setChannelDialog(ch)}><Pencil className="size-3" /> Edit</Button>
        <Button variant="ghost" size="xs" className="text-danger" onClick={() => setConfirm({ kind: "channel", id: ch.id, name: ch.name })}><Trash2 className="size-3" /> Delete</Button>
      </div>
    )
  }

  return (
    <>
      <PageHeader
        icon={Siren}
        title="Alerts"
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span><b className={cn("font-semibold tabular-nums", firing ? "text-danger" : "text-foreground")}>{firing}</b> firing</span>
            <span aria-hidden className="text-border">·</span>
            <span><b className={cn("font-semibold tabular-nums", ack ? "text-warning" : "text-foreground")}>{ack}</b> acknowledged</span>
            <span aria-hidden className="text-border">·</span>
            <span><b className="font-semibold text-foreground tabular-nums">{resolved}</b> resolved</span>
            <span aria-hidden className="text-border">·</span>
            <span><b className="font-semibold text-foreground tabular-nums">{rules?.length ?? 0}</b> rules</span>
          </span>
        }
        actions={
          <>
            <Button variant="outline" onClick={toggleMute}>
              <BellOff className="size-4" /> {muted ? "Unmute notifications" : "Mute 1h"}
            </Button>
            <Button variant="outline" onClick={ackAll} disabled={firing === 0}>
              <Check className="size-4" /> Acknowledge all
            </Button>
          </>
        }
      >
        <ViewNav<Tab>
          aria-label="Alerts view"
          value={tab}
          onChange={setTab}
          options={[
            { value: "history", label: events ? `History · ${list.length}` : "History" },
            { value: "rules", label: rules ? `Rules · ${rules.length}` : "Rules" },
            { value: "channels", label: channels ? `Channels · ${channels.length}` : "Channels" },
          ]}
        />
      </PageHeader>

      <PageBody>
        {error && (
          <Banner
            tone="danger"
            title="Could not load alerts"
            action={<Button size="xs" variant="outline" onClick={load}>Retry</Button>}
          >
            {error}
          </Banner>
        )}
        {muted && (
          <Banner tone="neutral" icon={BellOff} title="Notifications are muted">
            Alerts are still recorded; nothing is sent until {new Date(muteUntil * 1000).toLocaleTimeString()}.
          </Banner>
        )}

        {loading ? (
          <Loading height={112} />
        ) : events && (
          <SummaryStrip
            items={[
              { label: "Firing", icon: Flame, value: firing, meta: "active alerts", tone: firing ? "bad" : undefined },
              { label: "Acknowledged", icon: Eye, value: ack, meta: "under review", tone: ack ? "warn" : undefined },
              { label: "Resolved", icon: CheckCircle2, value: resolved, meta: "cleared alerts" },
              { label: "Rules enabled", icon: BellRing, value: rules?.filter(r => r.enabled).length ?? 0, unit: `of ${rules?.length ?? 0}`, meta: `${channels?.filter(c => c.enabled).length ?? 0} channels active` },
            ]}
          />
        )}

        {tab === "history" && (
          <section aria-label="Alert history" className="min-w-0 space-y-3">
            {events && events.length > 0 && <AlertsChart events={events} />}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full max-w-[280px]">
                <SearchInput
                  shortcut="/"
                  ref={searchRef}
                  className="max-w-none"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search title or target"
                  aria-label="Search alerts"
                />
              </div>
              <Segmented<StateFilter>
                aria-label="Filter by state"
                value={stateFilter}
                onChange={setStateFilter}
                options={[
                  { value: "all", label: "All" }, { value: "firing", label: "Firing" },
                  { value: "ack", label: "Ack" }, { value: "resolved", label: "Resolved" },
                ]}
              />
              <Select label="Severity" items={SEV_FILTERS} value={sevFilter} onChange={setSevFilter} className="w-[150px]" />
              <Select label="Time range" items={RANGE_FILTERS} value={rangeFilter} onChange={setRangeFilter} className="w-[150px]" />
              <span className="ml-auto text-xs text-muted-foreground tabular-nums">{filtered.length} of {list.length}</span>
            </div>

            {loading ? (
              <Loading height={224} />
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={Bell}
                title={list.length === 0 ? "No alerts yet" : "No alerts match your filter."}
                description={list.length === 0
                  ? (rules?.length ? "Nothing has triggered. Alerts appear here the moment a rule fires." : "Create a rule to start watching your server.")
                  : "Try a different search, state, severity or time range."}
                action={list.length === 0
                  ? (!rules?.length ? <Button onClick={() => { setTab("rules"); setRuleDialog("new") }}><Plus className="size-4" /> New rule</Button> : undefined)
                  : <Button variant="outline" size="sm" onClick={resetFilters}>Clear filters</Button>}
              />
            ) : (
              <>
                <Card className="gap-0 py-0 md:hidden">
                <ul className="divide-y" aria-label="Alerts">
                  {pageRows.map(alert => (
                    <li key={alert.id} className={cn("space-y-2 p-4", alert.state === "firing" && "bg-danger/5")}>
                      <div className="flex items-center gap-2">
                        <SevLabel severity={alert.severity} />
                        <span className="ml-auto"><StatePill state={alert.state} /></span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium break-words">
                          {alert.rule}{alert.target && alert.target !== "host" && <span className="font-normal text-muted-foreground"> — {alert.target}</span>}
                        </p>
                        <p className="mt-0.5 text-xs break-words text-muted-foreground">{alert.message}</p>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-muted-foreground" title={new Date(alert.firedAt).toLocaleString()}>{ago(alert.firedAt)}</span>
                        <div className="flex items-center gap-1">
                          <Button variant="outline" size="xs" disabled={alert.state !== "firing"} onClick={() => act(alert.id, "ack")} aria-label={`Acknowledge ${alert.rule}`}>Ack</Button>
                          <Button variant="outline" size="xs" disabled={alert.state === "resolved"} onClick={() => act(alert.id, "resolve")} aria-label={`Resolve ${alert.rule}`}>
                            <Check className="size-3" /> Resolve
                          </Button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
                </Card>

                <div className="hidden overflow-x-auto md:block">
                  <SortableTable
                    label="Alert history"
                    rows={pageRows}
                    columns={historyColumns}
                    getRowId={alertId}
                    getRowLabel={a => a.rule}
                    sort={historySort}
                    onSortChange={next => { setHistorySort(next); setPage(1) }}
                    rowHeight={52}
                    className="min-w-[1000px]"
                  />
                </div>
                {pageCount > 1 && (
                  <div className="flex justify-center">
                    <Pagination label="Alert history pages" count={pageCount} page={currentPage} onPageChange={setPage} />
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {tab === "rules" && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Rules</h2>
              {rules?.length !== 0 && <Button onClick={() => setRuleDialog("new")}><Plus className="size-4" /> New rule</Button>}
            </div>
            {rules === null ? (
              <Loading height={160} />
            ) : rules.length === 0 ? (
              <EmptyState
                icon={BellRing} title="No rules yet"
                description="Rules watch CPU, memory, disk, containers and deployments, and raise an alert when something is wrong."
                action={<Button onClick={() => setRuleDialog("new")}><Plus className="size-4" /> New rule</Button>}
              />
            ) : (
              <>
              <Card className="gap-0 py-0 md:hidden">
              <ul className="divide-y" aria-label="Rules">
                {rules.map(rule => (
                  <li key={rule.id} className="space-y-2 p-4">
                    <div className="flex items-center gap-2">
                      <Truncate text={rule.name} className="flex-1 text-sm font-medium" />
                      <Pill tone={SEV[rule.severity]?.tone ?? "info"}>{SEV[rule.severity]?.label ?? rule.severity}</Pill>
                    </div>
                    <code className="block overflow-x-auto rounded bg-muted px-2 py-1 font-mono text-xs">{ruleExpr(rule)}</code>
                    <p className="text-xs text-muted-foreground">Notifies {notifies(rule)}</p>
                    <div className="flex items-center justify-between">
                      <SpringSwitch checked={rule.enabled} onCheckedChange={v => toggleRule(rule, v)} label={`Enable rule ${rule.name}`} />
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon-sm" aria-label={`Edit ${rule.name}`} onClick={() => setRuleDialog(rule)}><Pencil className="size-4" /></Button>
                        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${rule.name}`} onClick={() => setConfirm({ kind: "rule", id: rule.id, name: rule.name })}><Trash2 className="size-4 text-danger" /></Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              </Card>
              <div className="hidden overflow-x-auto md:block">
                <SortableTable
                  label="Alert rules"
                  rows={rules}
                  columns={ruleColumns}
                  getRowId={r => r.id}
                  getRowLabel={r => r.name}
                  rowHeight={56}
                  className="min-w-[860px]"
                />
              </div>
              </>
            )}
          </>
        )}

        {tab === "channels" && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Notification channels</h2>
              {channels?.length !== 0 && <Button onClick={() => setChannelDialog("new")}><Plus className="size-4" /> Add channel</Button>}
            </div>
            {channels === null ? (
              <Loading height={160} />
            ) : channels.length === 0 ? (
              <EmptyState
                icon={Send} title="No notification channels"
                description="Add Slack, Discord, Telegram, email or a webhook so alerts reach you when you are not looking at the panel."
                action={<Button onClick={() => setChannelDialog("new")}><Plus className="size-4" /> Add channel</Button>}
              />
            ) : (
              <>
              <Card className="gap-0 py-0 md:hidden">
                <ul className="divide-y" aria-label="Notification channels">
                  {channels.map(ch => {
                    const meta = CHANNEL_META[ch.type] ?? CHANNEL_META.webhook
                    return (
                      <li key={ch.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                        <SpringSwitch checked={ch.enabled} onCheckedChange={v => toggleChannel(ch, v)} label={`Enable channel ${ch.name}`} />
                        <meta.icon className="size-4 shrink-0 text-[var(--hue)]" aria-hidden />
                        <div className="min-w-0 flex-1 basis-48">
                          <Truncate text={ch.name} className="text-sm font-medium" />
                          <Truncate text={`${meta.label}${ch.summary ? ` · ${ch.summary}` : ""}`} className="text-xs text-muted-foreground" />
                        </div>
                        {channelActions(ch)}
                      </li>
                    )
                  })}
                </ul>
              </Card>
              <div className="hidden overflow-x-auto md:block">
                <SortableTable
                  label="Notification channels"
                  rows={channels}
                  columns={channelColumns}
                  getRowId={c => c.id}
                  getRowLabel={c => c.name}
                  rowHeight={56}
                  className="min-w-[720px]"
                />
              </div>
              </>
            )}
          </>
        )}
      </PageBody>

      <RuleDialog
        value={ruleDialog} channels={channels ?? []}
        onClose={() => setRuleDialog(null)}
        onSaved={r => { setRules(prev => { const p = prev ?? []; return p.some(x => x.id === r.id) ? p.map(x => (x.id === r.id ? r : x)) : [r, ...p] }); setRuleDialog(null) }}
      />
      <ChannelDialog
        value={channelDialog}
        onClose={() => setChannelDialog(null)}
        onSaved={c => { setChannels(prev => { const p = prev ?? []; return p.some(x => x.id === c.id) ? p.map(x => (x.id === c.id ? c : x)) : [c, ...p] }); setChannelDialog(null) }}
      />
      <ConfirmDialog
        open={!!confirm} onOpenChange={o => { if (!o) setConfirm(null) }}
        title={`Delete ${confirm?.kind ?? ""}?`} items={confirm ? [{ primary: confirm.name }] : undefined}
        note="This cannot be undone." confirmLabel="Delete" loading={busy} onConfirm={doDelete}
      />
    </>
  )
}
