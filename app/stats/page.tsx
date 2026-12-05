"use client"

import { useState, useRef, useEffect } from "react"
import { ArrowDownRight, ArrowUpRight, BarChart3, Cpu, HardDrive, MemoryStick, Network, Server, Trash2 } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { nodeApi } from "@/lib/api"
import { clearBuildCache } from "@/lib/build-cache"
import { EMPTY_HOST } from "@/components/containers/utils"
import { getSocket } from "@/lib/socket"
import type { HostInfo, SystemMetrics } from "@/lib/types"
import { Banner } from "@/components/pn/Banner"
import { HoldToConfirm } from "@/components/interior/hold-to-confirm"
import { SkeletonSwap } from "@/components/interior/skeleton-swap"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { SummaryStrip } from "@/components/pn/SummaryStrip"
import { ProgressBar } from "@/components/dashboard/ProgressBar"
import { TimeSeriesChart } from "@/components/dashboard/TimeSeriesChart"
import { PageHeader, PageBody } from "@/components/pn/PageHeader"
import { LiveBadge } from "@/components/pn/LiveBadge"
import { ChartCard } from "@/components/stats/ChartCard"
import { ClearCacheDialog } from "@/components/stats/ClearCacheDialog"
import { Truncate } from "@/components/pn/Truncate"

type PyMetrics = {
  cpu: number; ram: number; disk: number
  diskRead: number; diskWrite: number
  netIn: number; netOut: number; ts: number
}

const C1 = "var(--chart-1)", C2 = "var(--chart-2)", C3 = "var(--chart-3)"
const tone = (pct: number) => (pct >= 80 ? "bad" : pct >= 60 ? "warn" : undefined) as "bad" | "warn" | undefined

/** Change between the start and end of the in-memory history window. */
function Trend({ data, unit, extra }: { data: number[]; unit: string; extra?: string }) {
  const head = data.slice(0, 6)
  const first = head.length ? head.reduce((x, y) => x + y, 0) / head.length : 0
  const d = (data[data.length - 1] ?? 0) - first
  const Icon = d >= 0 ? ArrowUpRight : ArrowDownRight
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex items-center gap-0.5 font-medium text-foreground"><Icon className="size-3" />{d >= 0 ? "+" : ""}{d.toFixed(1)}{unit}</span>
      <span>vs. start of window{extra ? ` · ${extra}` : ""}</span>
    </span>
  )
}

function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5">
      <dt className="shrink-0 text-xs text-muted-foreground">{k}</dt>
      <dd className="min-w-0 truncate text-right font-mono text-xs tabular-nums">{typeof v === "string" ? <Truncate text={v} /> : v}</dd>
    </div>
  )
}

function LegendRow({ color, label, value, pct }: { color: string; label: string; value: string; pct: number }) {
  return (
    <div className="flex items-center justify-between text-xs">
      <span className="flex items-center gap-2 text-muted-foreground">
        <span aria-hidden className="size-2 rounded-full ring-1 ring-inset ring-border" style={{ background: color }} />{label}
      </span>
      <span className="flex items-center gap-2">
        <span className="font-mono tabular-nums">{value}</span>
        <span className="w-10 text-right font-mono tabular-nums text-muted-foreground">{pct.toFixed(1)}%</span>
      </span>
    </div>
  )
}

/** Card title with the area-hue icon, matching the Dashboard cards. */
function PanelTitle({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <CardTitle className="inline-flex items-center gap-2 text-sm font-semibold">
      <Icon className="size-4 text-[var(--hue)]" strokeWidth={1.75} />{children}
    </CardTitle>
  )
}

function Headline({ value, unit }: { value: React.ReactNode; unit: string }) {
  return (
    <p className="flex items-baseline gap-1.5">
      <span className="text-metric leading-none font-semibold tracking-tight tabular-nums">{value}</span>
      <span className="text-sm text-muted-foreground">{unit}</span>
    </p>
  )
}

const HISTORY_LEN = 180

function pushHistory(arr: number[], val: number): number[] {
  const next = [...arr, val]
  if (next.length > HISTORY_LEN) next.shift()
  return next
}


export default function StatsPage() {
  const [host, setHost]             = useState<HostInfo>(EMPTY_HOST)
  const [hostState, setHostState] = useState<"loading" | "ok" | "error">("loading")
  const [cpuHist,      setCpuHist]      = useState<number[]>([0, 0])
  const [ramHist,      setRamHist]      = useState<number[]>([0, 0])
  const [diskHist,     setDiskHist]     = useState<number[]>([0, 0])
  const [diskReadHist, setDiskReadHist] = useState<number[]>([0])
  const [diskWriteHist,setDiskWriteHist]= useState<number[]>([0])
  const [netHist,      setNetHist]      = useState<number[]>([0, 0])
  const [netTxHist,    setNetTxHist]    = useState<number[]>([0, 0])
  const [cacheOpen,  setCacheOpen]  = useState(false)
  const [cacheLines, setCacheLines] = useState<string[]>([])
  const [cacheState, setCacheState] = useState<"idle" | "running" | "done" | "error">("idle")
  const readerRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null)

  const handleClearCache = () => {
    setCacheLines([])
    setCacheOpen(true)
    return clearBuildCache({
      onLine: line => setCacheLines(prev => [...prev, line]),
      onState: setCacheState,
      readerRef: readerRef,
    })
  }

  const handleCacheDialogClose = () => {
    readerRef.current?.cancel()
    readerRef.current = null
    setCacheOpen(false)
    setCacheState("idle")
    setCacheLines([])
  }

  useEffect(() => {
    nodeApi.get<HostInfo>("/api/host")
      .then(({ data }) => { setHost(data); setHostState("ok") })
      .catch(() => setHostState("error"))

    // Seed charts with real historical data from Python psutil
    nodeApi.get<PyMetrics[]>("/metrics/history")
      .then(({ data }) => {
        if (data.length > 0) {
          setCpuHist(data.map(d => d.cpu))
          setRamHist(data.map(d => d.ram))
          setDiskHist(data.map(d => d.disk))
          setDiskReadHist(data.map(d => d.diskRead  ?? 0))
          setDiskWriteHist(data.map(d => d.diskWrite ?? 0))
          setNetHist(data.map(d => d.netIn))
          setNetTxHist(data.map(d => d.netOut))
        }
      })
      .catch(() => {})

    const socket = getSocket()
    const handler = (m: SystemMetrics) => {
      setCpuHist(prev        => pushHistory(prev, m.cpu))
      setRamHist(prev        => pushHistory(prev, m.ram))
      setDiskHist(prev       => pushHistory(prev, m.disk))
      setDiskReadHist(prev   => pushHistory(prev, m.diskRead  ?? 0))
      setDiskWriteHist(prev  => pushHistory(prev, m.diskWrite ?? 0))
      setNetHist(prev        => pushHistory(prev, m.netIn))
      setNetTxHist(prev      => pushHistory(prev, m.netOut))
      setHost(prev => ({
        ...prev,
        cpu: { ...prev.cpu, usage: Math.round(m.cpu * 10) / 10 },
        memory: { ...prev.memory, pct: Math.round(m.ram * 10) / 10 },
        disk: { ...prev.disk, pct: Math.round(m.disk * 10) / 10 },
      }))
    }
    socket.on("system:metrics", handler)
    return () => { socket.off("system:metrics", handler) }
  }, [])

  // Memory breakdown — real values only (no cached/buffers data is collected)
  const memUsed  = host.memory.used
  const memTotal = host.memory.total
  const memFree  = Math.max(0, memTotal - memUsed)
  const usedPct  = memTotal > 0 ? (memUsed / memTotal) * 100 : 0
  const freePct  = memTotal > 0 ? (memFree / memTotal) * 100 : 0
  const lastRead  = diskReadHist[diskReadHist.length - 1] ?? 0
  const lastWrite = diskWriteHist[diskWriteHist.length - 1] ?? 0

  return (
    <>
      <PageHeader
        icon={BarChart3}
        title="Host analytics"
        description={`${host.name} · ${host.region} · ${host.ip}`}
        actions={<LiveBadge>Live</LiveBadge>}
      />
      <PageBody>
        {hostState === "error" && (
          <Banner tone="danger" title="Could not load host details">The host API did not respond, so values below may be zero or out of date.</Banner>
        )}
        <SkeletonSwap ready={hostState !== "loading"} className="h-auto! overflow-visible!" lines={2} lineHeight={56} barHeight={40}>
        <SummaryStrip
          aria-label="Current values"
          items={[
            { label: "CPU", icon: Cpu, value: host.cpu.usage, unit: "%", meta: <Trend data={cpuHist} unit=" pts" />, tone: tone(host.cpu.usage) },
            { label: "Memory", icon: MemoryStick, value: host.memory.pct, unit: "%", meta: <Trend data={ramHist} unit=" pts" extra={`${host.memory.used}/${host.memory.total} ${host.memory.unit}`} />, tone: tone(host.memory.pct) },
            { label: "Disk", icon: HardDrive, value: host.disk.pct, unit: "%", meta: <Trend data={diskHist} unit=" pts" extra={`${host.disk.free} ${host.disk.unit} free`} />, tone: tone(host.disk.pct) },
            { label: "Network", icon: Network, value: host.network.rx, unit: `${host.network.unit} in`, meta: <Trend data={netHist} unit={` ${host.network.unit}`} extra={`TX ${host.network.tx}`} /> },
          ]}
        />
        </SkeletonSwap>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ChartCard icon={Cpu} title="CPU usage" value={host.cpu.usage} unit="%" live legend={[{ label: "CPU %", color: C1 }]}>
            <TimeSeriesChart unit="%" max={100} series={[{ label: "CPU", values: cpuHist, color: C1 }]} />
          </ChartCard>

          <ChartCard icon={MemoryStick} title="Memory usage" value={host.memory.pct} unit="%" live legend={[{ label: "Memory %", color: C2 }]}>
            <TimeSeriesChart unit="%" max={100} series={[{ label: "Memory", values: ramHist, color: C2 }]} />
          </ChartCard>

          <ChartCard
            icon={HardDrive}
            title="Disk I/O"
            value={`R ${lastRead.toFixed(1)} · W ${lastWrite.toFixed(1)}`}
            unit="MB/s"
            legend={[{ label: "Read", color: C1 }, { label: "Write", color: C3 }]}
          >
            <TimeSeriesChart
              unit=" MB/s"
              series={[
                { label: "Read", values: diskReadHist, color: C1 },
                { label: "Write", values: diskWriteHist, color: C3 },
              ]}
            />
          </ChartCard>

          <ChartCard
            icon={Network}
            title="Network"
            value={`↓ ${host.network.rx} · ↑ ${host.network.tx}`}
            unit={host.network.unit}
            legend={[{ label: "RX (in)", color: C1 }, { label: "TX (out)", color: C3 }]}
          >
            <TimeSeriesChart
              unit={` ${host.network.unit}`}
              decimals={0}
              series={[
                { label: "RX", values: netHist, color: C1 },
                { label: "TX", values: netTxHist, color: C3 },
              ]}
            />
          </ChartCard>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader><PanelTitle icon={Server}>Host info</PanelTitle></CardHeader>
            <CardContent>
              <dl className="divide-y">
                <KV k="Hostname" v={host.name} />
                <KV k="Distro" v={host.distro} />
                <KV k="Kernel" v={host.kernel} />
                <KV k="Uptime" v={host.uptime} />
                <KV k="IP" v={host.ip} />
                <KV k="Region" v={host.region} />
                <KV k="CPU model" v={host.cpu.model} />
                <KV k="Swap" v={`${host.swap.used}/${host.swap.total} GB (${host.swap.pct}%)`} />
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><PanelTitle icon={MemoryStick}>Memory breakdown</PanelTitle></CardHeader>
            <CardContent className="space-y-4">
              <Headline value={host.memory.used} unit={`/ ${host.memory.total} ${host.memory.unit}`} />
              <div className="h-2 overflow-hidden rounded-full bg-muted ring-1 ring-inset ring-border/60" role="img" aria-label={`Memory ${usedPct.toFixed(0)}% used, ${freePct.toFixed(0)}% free`}>
                <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${usedPct}%`, background: C2 }} />
              </div>
              <div className="space-y-2">
                <LegendRow color={C2} label="Used" value={`${memUsed} ${host.memory.unit}`} pct={usedPct} />
                <LegendRow color="var(--muted)" label="Free" value={`${memFree.toFixed(1)} ${host.memory.unit}`} pct={freePct} />
              </div>
              <div className="border-t pt-4">
                <p className="mb-2 text-ui text-muted-foreground">Swap</p>
                <div className="flex items-center gap-3">
                  <ProgressBar value={host.swap.pct} label="Swap usage" className="flex-1" />
                  <span className="font-mono text-xs tabular-nums">{host.swap.used}/{host.swap.total} GB</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><PanelTitle icon={HardDrive}>Disk</PanelTitle></CardHeader>
            <CardContent className="space-y-4">
              <Headline value={`${host.disk.pct}%`} unit="used" />
              <ProgressBar value={host.disk.pct} label="Disk usage" className="h-2" />
              <dl className="grid grid-cols-3 gap-4">
                {[
                  { label: "Used", val: host.disk.used },
                  { label: "Free", val: host.disk.free },
                  { label: "Total", val: host.disk.total },
                ].map(item => (
                  <div key={item.label} className="min-w-0">
                    <dt className="text-xs text-muted-foreground">{item.label}</dt>
                    <dd className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums">{item.val} <span className="text-xs font-normal text-muted-foreground">{host.disk.unit}</span></dd>
                  </div>
                ))}
              </dl>
              <dl className="divide-y border-t pt-2">
                <KV k="Read rate" v={`${lastRead.toFixed(1)} MB/s`} />
                <KV k="Write rate" v={`${lastWrite.toFixed(1)} MB/s`} />
              </dl>
              {/* Destructive, so press and hold to start it; the dialog then streams the output. */}
              <HoldToConfirm
                className="h-8! w-full"
                confirmLabel="Clearing…"
                onConfirm={() => void handleClearCache()}
                disabled={cacheState === "running"}
              >
                <span className="inline-flex items-center gap-2"><Trash2 aria-hidden className="size-3.5" />Hold to clear build cache</span>
              </HoldToConfirm>
            </CardContent>
          </Card>
        </div>

        <ClearCacheDialog open={cacheOpen} lines={cacheLines} state={cacheState} onClose={handleCacheDialogClose} />
      </PageBody>
    </>
  )
}
