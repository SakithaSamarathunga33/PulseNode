"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  AlertTriangle, ArrowUpRight, CheckCircle2, DatabaseBackup, Download, ExternalLink, Loader2, LogOut,
  RefreshCw, RotateCcw, Settings, Shield, Undo2, Zap,
} from "lucide-react"
import { toast } from "sonner"
import { PageHeader, PageBody } from "@/components/pn/PageHeader"
import { ConfirmDialog } from "@/components/pn/ConfirmDialog"
import { Pill } from "@/components/dashboard/Pill"
import { Button } from "@/components/ui/button"
import { API_BASE, nodeApi } from "@/lib/api"
import { Banner } from "@/components/pn/Banner"
import { Field } from "@/components/pn/Field"
import { ProgressBar } from "@/components/interior/progress-bar"
import { TaskSteps } from "@/components/interior/task-steps"
import { PasswordStrength, defaultPasswordRules, type PasswordRule } from "@/components/interior/password-strength"
import { Truncate } from "@/components/pn/Truncate"
import { Panel } from "@/components/pn/Panel"

const GO_API = API_BASE

interface VersionInfo {
  current: string
  latest: string | null
  hasUpdate: boolean
  releaseUrl: string | null
  changelog: string | null
}

interface SnapshotInfo { name: string; size: number; createdAt: string }

type UpdatePhase = "idle" | "preflight" | "snapshot" | "pulling" | "building" | "switching" | "done" | "rolled_back" | "failed"

interface UpdateStatus {
  running: boolean
  log: string[] // Go sends null when empty — always read with ?.
  error: string | null
  startedAt: string | null
  // Persisted by the backend, so they survive the container restart:
  phase?: UpdatePhase
  rolledBack?: boolean
  rollbackHealthy?: boolean
  finishedAt?: string | null
  fromVersion?: string
  toVersion?: string
  imageTag?: string
  snapshotPath?: string
  schemaChanged?: boolean
  snapshots?: SnapshotInfo[]
}

function fmtBytes(n: number) {
  return n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`
}

interface AuthStatus { enabled: boolean; loggedIn: boolean; username?: string }

function LogLine({ line }: { line: string }) {
  if (line.startsWith("::")) {
    const msg = line.replace(/^::[^:]+:: /, "")
    return <p className="pt-1 text-xs font-semibold text-[var(--t-sys)]">{msg}</p>
  }
  if (line.startsWith("✓"))  return <p className="font-mono text-xs text-[var(--t-ok)]">{line}</p>
  if (line.startsWith("⚠"))  return <p className="font-mono text-xs text-[var(--t-warn)]">{line}</p>
  if (line.startsWith("✕"))  return <p className="font-mono text-xs text-[var(--t-err)]">{line}</p>
  if (/^\[.*\]/.test(line))  return <p className="font-mono text-2xs leading-tight text-[var(--t-dim)]">{line}</p>
  if (/^(web|go-api|caddy)\s+(Pull|Push|Build|Pulling|Pushing|Building)/.test(line))
    return <p className="font-mono text-xs text-[var(--t-sys)]">{line}</p>
  return <p className="font-mono text-xs text-[var(--t-fg)]">{line}</p>
}

/** Dark log well (terminal tokens), shared by the live update log and the last updater log. */
function LogWell({ lines, label, className, endRef }: { lines: string[]; label: string; className?: string; endRef?: React.Ref<HTMLDivElement> }) {
  return (
    <div role="log" aria-label={label} className={`space-y-0.5 overflow-y-auto rounded-lg border border-[var(--t-border)] bg-[var(--t-bg)] px-3 py-3 ${className ?? "max-h-72"}`}>
      {lines.map((l, i) => <LogLine key={i} line={l} />)}
      {endRef && <div ref={endRef} />}
    </div>
  )
}

const MIN_PASSWORD = 8
/** The server's rule (8+ characters) first; the rest only grade strength. */
const PASSWORD_RULES: PasswordRule[] = [
  { id: "length", label: `${MIN_PASSWORD} characters or more`, test: v => v.length >= MIN_PASSWORD },
  ...defaultPasswordRules.filter(r => r.id !== "length"),
]
const minLength = (v: string) => (v.length < MIN_PASSWORD ? `At least ${MIN_PASSWORD} characters` : null)

/** Updater phases in order, shown as steps while an update runs (the backend reports `phase`). */
const UPDATE_STEPS = [
  { id: "preflight", label: "Check the release" },
  { id: "snapshot", label: "Snapshot the database" },
  { id: "pulling", label: "Pull the new version" },
  { id: "building", label: "Build images" },
  { id: "switching", label: "Swap containers and verify" },
]
const stepIndex = (phase?: UpdatePhase) => {
  if (phase === "done") return UPDATE_STEPS.length
  const i = UPDATE_STEPS.findIndex(s => s.id === phase)
  return i < 0 ? 0 : i
}

export default function SettingsPage() {
  const [version,      setVersion]      = useState<VersionInfo | null>(null)
  const [status,       setStatus]       = useState<UpdateStatus | null>(null)
  const [checking,     setChecking]     = useState(false)
  const [checkedAt,    setCheckedAt]    = useState<number | null>(null)
  const [loadError,    setLoadError]    = useState(false)
  const [updating,     setUpdating]     = useState(false)
  const [countdown,    setCountdown]    = useState(0)
  const [reconnecting, setReconnecting] = useState(false)
  const [restoreTarget, setRestoreTarget] = useState<SnapshotInfo | null>(null)
  const [restoring,     setRestoring]     = useState(false)
  const logEndRef = useRef<HTMLDivElement>(null)
  // Boot id of the backend we are currently talking to. After an update we reload
  // only once this changes, which proves the container restarted with new code.
  const bootIdRef = useRef<number | null>(null)
  const HEALTH_URL = `${GO_API.replace(/\/go$/, "")}/health`

  // ── Security state ─────────────────────────────────────────────────────────
  const [authStatus,  setAuthStatus]  = useState<AuthStatus | null>(null)
  const [secLoading,  setSecLoading]  = useState(false)
  const [secError,    setSecError]    = useState("")
  const [secSuccess,  setSecSuccess]  = useState("")
  const [newUsername, setNewUsername] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPwd,  setConfirmPwd]  = useState("")
  const [curPassword, setCurPassword] = useState("")
  const [chgPassword, setChgPassword] = useState("")
  const [chgConfirm,  setChgConfirm]  = useState("")

  const fetchVersion = useCallback(async () => {
    setChecking(true)
    try {
      const { data } = await nodeApi.get<VersionInfo>("/api/system/version")
      setVersion(data)
      setCheckedAt(Date.now())
      setLoadError(false)
    } catch { setLoadError(true) }
    finally { setChecking(false) }
  }, [])

  const fetchStatus = useCallback(async () => {
    try {
      const { data } = await nodeApi.get<UpdateStatus>("/api/system/update/status")
      setStatus(data)
    } catch { /* go-api temporarily offline during update */ }
  }, [])

  const fetchAuthStatus = useCallback(async () => {
    try {
      const { data } = await nodeApi.get<AuthStatus>("/api/auth/status")
      setAuthStatus(data)
    } catch { setLoadError(true) }
  }, [])

  useEffect(() => { fetchVersion() }, [fetchVersion])
  // The last update's outcome is persisted server-side: show it after the restart.
  useEffect(() => { fetchStatus() }, [fetchStatus])
  useEffect(() => { fetchAuthStatus() }, [fetchAuthStatus])

  useEffect(() => {
    if (!updating) return
    // Self-scheduling (not setInterval) so a slow or restarting backend never
    // stacks overlapping requests or lets an older response overwrite a newer one.
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      await fetchStatus()
      if (!cancelled) timer = setTimeout(tick, 1500)
    }
    timer = setTimeout(tick, 1500)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [updating, fetchStatus])

  // The updater keeps verifying the new version (up to ~2 min) after the page has
  // reloaded onto it; keep asking until it has recorded its verdict.
  const verifying = !updating && status?.phase === "switching"
  useEffect(() => {
    if (!verifying) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = async () => {
      await fetchStatus()
      if (!cancelled) timer = setTimeout(tick, 4000)
    }
    timer = setTimeout(tick, 4000)
    return () => { cancelled = true; clearTimeout(timer) }
  }, [verifying, fetchStatus])

  // Auto-scroll log to bottom whenever new lines arrive
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [status?.log?.length])

  // Capture the backend's boot id on mount so we have a baseline to compare against
  // once an update restarts the container.
  useEffect(() => {
    fetch(HEALTH_URL, { cache: "no-store" })
      .then(r => (r.ok ? r.json() : null))
      .then((d: { startedAt?: number } | null) => { if (d?.startedAt != null) bootIdRef.current = d.startedAt })
      .catch(() => { /* ignore */ })
  }, [HEALTH_URL])

  // Cosmetic "restart expected in ~Ns" countdown shown in the progress UI. It does
  // NOT trigger the reload — the reload is driven purely by detecting a real restart.
  useEffect(() => {
    if (!updating) return
    setCountdown(180)
    const tick = setInterval(() => setCountdown(c => (c <= 1 ? 0 : c - 1)), 1000)
    return () => clearInterval(tick)
  }, [updating])

  // Reload only once the backend has actually restarted with the new code. Docker
  // builds the new image while the OLD container keeps serving, so /health stays up
  // the whole time — waiting for the boot id to CHANGE avoids reloading the old
  // version. A failed probe means the container is mid-restart (reconnecting UI).
  const watching = updating || restoring
  useEffect(() => {
    if (!watching) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let sawOutage = false // backend went unreachable at least once → it is restarting
    const startedProbingAt = Date.now()
    const MAX_WAIT = 8 * 60 * 1000 // hard cap — source builds on small VPSes can be slow

    const probe = async () => {
      if (cancelled) return
      try {
        const res = await fetch(HEALTH_URL, { cache: "no-store" })
        if (res.ok) {
          const d = await res.json().catch(() => null) as { startedAt?: number } | null
          const boot = d?.startedAt ?? null
          if (boot != null) {
            if (bootIdRef.current == null) bootIdRef.current = boot        // establish baseline
            else if (boot !== bootIdRef.current) { window.location.reload(); return } // new code live
          } else if (sawOutage) {
            // Backend doesn't report a boot id (pre-update version) but we saw it go
            // down and come back — that recovery is itself proof of a restart.
            window.location.reload(); return
          }
          setReconnecting(false)
        }
      } catch {
        sawOutage = true
        setReconnecting(true) // backend unreachable → container is restarting
      }
      if (Date.now() - startedProbingAt > MAX_WAIT) { window.location.reload(); return }
      if (!cancelled) timer = setTimeout(probe, 2500)
    }
    timer = setTimeout(probe, 5000) // brief grace before the first probe
    return () => { cancelled = true; clearTimeout(timer) }
  }, [watching, HEALTH_URL])

  async function handleUpdate() {
    setUpdating(true)
    setStatus({ running: true, log: ["Sending update command..."], error: null, startedAt: new Date().toISOString() })
    try {
      const res = await fetch(`${GO_API}/api/system/update`, { method: "POST" })
      if (!res.ok) {
        const b = await res.json().catch(() => ({}))
        setStatus(s => ({ ...s!, error: b.error || "Failed to start update", running: false }))
        setUpdating(false)
      }
    } catch { /* Node-api going down is expected during update */ }
  }

  async function handleRestore() {
    if (!restoreTarget) return
    try {
      const res = await fetch(`${GO_API}/api/system/update/restore-snapshot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshot: restoreTarget.name, confirm: "restore" }),
      })
      const b = await res.json().catch(() => ({})) as { error?: string; restarting?: boolean }
      if (!res.ok) { toast.error(b.error || "Could not restore the snapshot"); return }
      setRestoreTarget(null)
      setRestoring(true)
      toast.success(b.restarting === false
        ? "Snapshot staged — restart the go-api container to apply it."
        : "Snapshot staged — PulseNode is restarting to apply it.")
    } catch { toast.error("Could not reach the server") }
  }

  async function handleEnableLogin(e: React.FormEvent) {
    e.preventDefault()
    setSecError(""); setSecSuccess(""); setSecLoading(true)
    if (newPassword.length < MIN_PASSWORD) { setSecError(`Password must be at least ${MIN_PASSWORD} characters`); setSecLoading(false); return }
    if (newPassword !== confirmPwd) { setSecError("Passwords do not match"); setSecLoading(false); return }
    try {
      const res = await fetch(`${GO_API}/api/auth/setup`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: newUsername, password: newPassword }),
      })
      if (!res.ok) { const b = await res.json().catch(() => ({})) as { error?: string }; setSecError(b.error ?? "Failed"); return }
      setSecSuccess("Login protection enabled!")
      setNewUsername(""); setNewPassword(""); setConfirmPwd("")
      await fetchAuthStatus()
    } catch { setSecError("Request failed") } finally { setSecLoading(false) }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault()
    setSecError(""); setSecSuccess(""); setSecLoading(true)
    if (chgPassword.length < MIN_PASSWORD) { setSecError(`Password must be at least ${MIN_PASSWORD} characters`); setSecLoading(false); return }
    if (chgPassword !== chgConfirm) { setSecError("Passwords do not match"); setSecLoading(false); return }
    try {
      const res = await fetch(`${GO_API}/api/auth/setup`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: authStatus?.username ?? "", password: chgPassword, current_password: curPassword }),
      })
      if (!res.ok) { const b = await res.json().catch(() => ({})) as { error?: string }; setSecError(b.error ?? "Failed"); return }
      setSecSuccess("Password updated!")
      setCurPassword(""); setChgPassword(""); setChgConfirm("")
    } catch { setSecError("Request failed") } finally { setSecLoading(false) }
  }

  async function handleLogout() {
    await fetch(`${GO_API}/api/auth/logout`, { method: "POST" }).catch(() => {})
    window.location.href = "/login"
  }

  const checkedAgo = (() => {
    if (checkedAt == null) return ""
    const m = Math.round((Date.now() - checkedAt) / 60000)
    return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`
  })()
  const pct = Math.max(5, Math.min(100, ((90 - countdown) / 90) * 100))

  return (
    <>
      <PageHeader icon={Settings} title="Settings" description="Version, updates and dashboard access." />
      <PageBody>
        {loadError && !updating && (
          <Banner
            tone="danger"
            title="Could not reach the PulseNode API"
            action={
              <Button variant="outline" size="sm" onClick={() => { setLoadError(false); fetchVersion(); fetchAuthStatus() }}>
                <RefreshCw className="size-3.5" />Retry
              </Button>
            }
          >
            Version and account details may be missing or out of date.
          </Banner>
        )}

        <div className="grid items-start gap-5 xl:grid-cols-2">
          {/* Left column: Version + Updates */}
          <div className="min-w-0 space-y-4">
            <Panel
              role="region"
              aria-labelledby="st-ver"
              className={`overflow-hidden rounded-xl ${updating ? "border-warning/40" : ""}`}
            >
              <div className="flex items-center justify-between gap-2 border-b p-4">
                <h2 id="st-ver" className="flex items-center gap-2 text-sm font-semibold">
                  {updating
                    ? <Loader2 className="size-4 animate-spin text-[var(--hue)]" aria-hidden />
                    : <Zap className="size-4 text-[var(--hue)]" aria-hidden />}
                  {updating ? (reconnecting ? "Reconnecting…" : "Updating PulseNode") : "Version"}
                </h2>
                {!updating && (
                  <Button variant="ghost" size="sm" onClick={fetchVersion} disabled={checking}>
                    <RefreshCw className={checking ? "animate-spin" : ""} />
                    {checking ? "Checking…" : "Check for updates"}
                  </Button>
                )}
              </div>

              {!updating && (
                <>
                  <div className="grid grid-cols-2 gap-px bg-border">
                    <div className="bg-card p-4">
                      <p className="text-ui text-muted-foreground">Installed</p>
                      <Truncate mono text={version ? `v${version.current}` : ""} className="mt-1 text-xl font-semibold tabular-nums" />
                    </div>
                    <div className="bg-card p-4">
                      <p className="text-ui text-muted-foreground">Latest</p>
                      {version?.latest ? (
                        <Truncate mono text={`v${version.latest}`} className={`mt-1 text-xl font-semibold tabular-nums ${version.hasUpdate ? "text-warning" : "text-success"}`} />
                      ) : (
                        <p className="mt-1 font-mono text-xl font-semibold tabular-nums">{checking ? "…" : "—"}</p>
                      )}
                    </div>
                  </div>

                  {version && !version.hasUpdate && (
                    <div role="status" className="flex items-center gap-2 bg-success/10 p-4">
                      <CheckCircle2 className="size-4 text-success" aria-hidden />
                      <span className="text-ui font-medium">You&apos;re on the latest version.</span>
                      {checkedAgo && <span className="ml-auto text-xs text-muted-foreground">checked {checkedAgo}</span>}
                    </div>
                  )}

                  {version?.hasUpdate && (
                    <>
                      <div role="status" className="flex items-center gap-2 border-b bg-warning/10 p-4">
                        <ArrowUpRight className="size-4 text-warning" aria-hidden />
                        <span className="text-ui font-semibold">Update available: v{version.latest}</span>
                        {checkedAgo && <span className="ml-auto text-xs text-muted-foreground">checked {checkedAgo}</span>}
                      </div>
                      {version.changelog && (
                        <div className="space-y-2 p-4">
                          <p className="text-ui font-semibold">What&apos;s new</p>
                          <pre className="max-h-48 overflow-y-auto font-sans text-ui leading-relaxed whitespace-pre-wrap text-muted-foreground">
                            {version.changelog}
                          </pre>
                          {version.releaseUrl && (
                            <a href={version.releaseUrl} target="_blank" rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-ui text-primary underline underline-offset-2">
                              Release notes <ExternalLink className="size-3" />
                            </a>
                          )}
                        </div>
                      )}
                      <div className="flex justify-end border-t bg-muted/40 px-4 py-3">
                        <Button onClick={handleUpdate}><Download /> Update to v{version.latest}</Button>
                      </div>
                    </>
                  )}
                </>
              )}

              {updating && (
                <div className="space-y-3 p-4" aria-live="polite">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold">{reconnecting ? "Restarting dashboard" : "Updating PulseNode"}</span>
                    {!reconnecting && countdown > 0 && (
                      <span className="text-xs text-muted-foreground tabular-nums">Restart expected in ~{countdown}s</span>
                    )}
                  </div>
                  {/* Cosmetic, from the countdown; indeterminate while the container restarts. */}
                  <ProgressBar
                    value={reconnecting ? null : Math.round(pct)}
                    label="Update progress"
                    pendingLabel="Restarting"
                    completeLabel="Restart due"
                  />
                  {/* Only for a running update: a finished one's persisted phase would show a stale run. */}
                  {status?.running && status.phase && status.phase !== "idle" && (
                    <TaskSteps label="Update steps" steps={UPDATE_STEPS} current={stepIndex(status.phase)} failed={!!status.error} />
                  )}
                  {status && (status.log?.length ?? 0) > 0 && (
                    <LogWell lines={status.log} label="Update log" className="h-[220px]" endRef={logEndRef} />
                  )}
                  {status?.error && (
                    <Banner tone="danger">{status.error}</Banner>
                  )}
                  {reconnecting ? (
                    <p className="text-sm text-muted-foreground">
                      Waiting for the dashboard to come back online… This may take up to 2 minutes while Docker rebuilds images.
                    </p>
                  ) : !status?.error && (
                    <div role="alert" className="flex items-center gap-2 rounded-lg bg-warning/10 px-3 py-3 text-ui font-medium">
                      <Loader2 className="size-4 animate-spin text-warning" aria-hidden />
                      The dashboard is restarting. Do not close this tab.
                    </div>
                  )}
                </div>
              )}
            </Panel>

            {verifying && (
              <Banner tone="info" icon={Loader2} role="status" title="Verifying the new version…">
                PulseNode is checking that the update is healthy and will roll back by itself if it is not.
              </Banner>
            )}

            {restoring && (
              <Banner tone="info" icon={Loader2} role="status" title="Restoring the database snapshot…">
                PulseNode is restarting to apply it. This page reloads when it is back.
              </Banner>
            )}

            {!updating && status && (status.phase === "done" || status.phase === "rolled_back" || status.phase === "failed") && (
              <Panel role="region" aria-labelledby="st-last" className="overflow-hidden rounded-xl">
                <div className="flex items-center justify-between gap-2 border-b p-4">
                  <h2 id="st-last" className="flex items-center gap-2 text-sm font-semibold">
                    <Undo2 className="size-4 text-[var(--hue)]" aria-hidden /> Last update
                  </h2>
                  {status.finishedAt && (
                    <span className="text-xs text-muted-foreground">{new Date(status.finishedAt).toLocaleString()}</span>
                  )}
                </div>
                <div className="space-y-3 p-4">
                  {status.phase === "done" && (
                    <Banner
                      tone="success"
                      title={`Updated${status.fromVersion ? ` from v${status.fromVersion}` : ""}${status.toVersion ? ` to v${status.toVersion}` : ""}`}
                    >
                      The new version passed its health check
                      {status.imageTag ? <> and is pinned to <code className="font-mono">{status.imageTag}</code></> : null}.
                    </Banner>
                  )}
                  {status.phase === "rolled_back" && (
                    <Banner
                      tone="danger"
                      icon={AlertTriangle}
                      title={status.rollbackHealthy
                        ? `The update${status.toVersion ? ` to v${status.toVersion}` : ""} failed and was rolled back`
                        : "The update failed and the rollback is not healthy either"}
                    >
                      {status.error}
                      {status.rollbackHealthy
                        ? " The previous version is running again with your data untouched."
                        : " Check the containers on the server (docker compose ps / logs)."}
                    </Banner>
                  )}
                  {status.phase === "failed" && (
                    <Banner tone="danger" icon={AlertTriangle} title="The update did not start">
                      {status.error} Nothing was changed.
                    </Banner>
                  )}
                  {status.phase === "rolled_back" && status.schemaChanged && (
                    <p className="text-sm text-muted-foreground">
                      The failed version changed the database layout. The previous version still ran against the live
                      database; restore a snapshot below only if it misbehaves.
                    </p>
                  )}
                  {status.log && status.log.length > 0 && (
                    <details>
                      <summary className="cursor-pointer text-sm font-medium">Updater log</summary>
                      <LogWell lines={status.log} label="Updater log" className="mt-2 max-h-72" />
                    </details>
                  )}
                </div>
              </Panel>
            )}

            {!updating && status?.snapshots && status.snapshots.length > 0 && (
              <Panel role="region" aria-labelledby="st-snap" className="overflow-hidden rounded-xl">
                <div className="space-y-1 border-b p-4">
                  <h2 id="st-snap" className="flex items-center gap-2 text-sm font-semibold">
                    <DatabaseBackup className="size-4 text-[var(--hue)]" aria-hidden /> Database snapshots
                  </h2>
                  <p className="text-sm text-muted-foreground">Taken automatically before every update; the newest {status.snapshots.length} are kept.</p>
                </div>
                <ul className="divide-y">
                  {status.snapshots.map(sn => (
                    <li key={sn.name} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{new Date(sn.createdAt).toLocaleString()}</p>
                        <Truncate mono text={`${sn.name} · ${fmtBytes(sn.size)}`} className="text-xs text-muted-foreground" />
                      </div>
                      <Button variant="outline" size="sm" onClick={() => setRestoreTarget(sn)} disabled={restoring}>
                        <RotateCcw /> Restore…
                      </Button>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

            {!updating && (
              <section aria-labelledby="st-how" className="space-y-3 pt-1">
                <h2 id="st-how" className="text-sm font-semibold">How updates work</h2>
                <ol className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-x-4 gap-y-3">
                  {[
                    ["01", "Check and snapshot", "Confirms the release's images are published and saves a database snapshot."],
                    ["02", "Pull", "git pull, then the pinned images, or a source build."],
                    ["03", "Swap", "A separate helper swaps the containers, so it survives the dashboard restarting."],
                    ["04", "Verify", "The new version must pass its health check, or the previous one is put back."],
                    ["05", "Reconnect", "The dashboard reloads when the new version is up."],
                  ].map(([n, t, d]) => (
                    <li key={n} className="flex flex-col gap-1 border-t pt-3">
                      <span className="font-mono text-xs text-muted-foreground tabular-nums">{n}</span>
                      <span className="text-ui font-medium">{t}</span>
                      <span className="text-ui leading-snug text-muted-foreground">{d}</span>
                    </li>
                  ))}
                </ol>
                <p className="text-xs text-muted-foreground">
                  Only available when installed via <code className="font-mono">install.sh</code> (git clone required).
                </p>
              </section>
            )}
          </div>

          {/* Right column: Security */}
          <Panel role="region" aria-labelledby="st-sec" className="min-w-0 overflow-hidden rounded-xl">
            <div className="flex items-center justify-between gap-2 border-b p-4">
              <h2 id="st-sec" className="flex items-center gap-2 text-sm font-semibold">
                <Shield className="size-4 text-[var(--hue)]" aria-hidden /> Security
              </h2>
              {authStatus?.enabled && <Pill tone="ok" dot>Protected · {authStatus.username}</Pill>}
              {authStatus && !authStatus.enabled && <Pill tone="outline" dot>Off</Pill>}
            </div>

            <div className="space-y-5 p-4">
              {secError && <Banner tone="danger" icon={AlertTriangle}>{secError}</Banner>}
              {secSuccess && <Banner tone="success" role="status">{secSuccess}</Banner>}

              {authStatus && !authStatus.enabled && (
                <form onSubmit={handleEnableLogin} className="space-y-3">
                  <Banner tone="danger" icon={AlertTriangle}>
                    Anyone who can reach this URL can access the dashboard. Set a username and password to lock it down.
                  </Banner>
                  <Field id="new-username" label="Username" autoComplete="username" value={newUsername} onChange={setNewUsername} required />
                  <div>
                    <Field id="new-password" label="Password" type="password" autoComplete="new-password" value={newPassword} onChange={setNewPassword} validate={minLength} required />
                    <PasswordStrength value={newPassword} rules={PASSWORD_RULES} />
                  </div>
                  <Field
                    id="confirm-password" label="Confirm password" type="password" autoComplete="new-password" value={confirmPwd} onChange={setConfirmPwd}
                    validate={v => (v && v !== newPassword ? "Passwords do not match" : null)} required
                  />
                  <Button type="submit" disabled={secLoading || !newUsername || !newPassword || !confirmPwd}>
                    {secLoading ? <Loader2 className="animate-spin" /> : <Shield />}
                    {secLoading ? "Enabling…" : "Enable login protection"}
                  </Button>
                </form>
              )}

              {authStatus?.enabled && (
                <form onSubmit={handleChangePassword} className="space-y-3">
                  <h3 className="text-ui font-semibold">Change password</h3>
                  <Field id="cur-password" label="Current password" type="password" autoComplete="current-password" value={curPassword} onChange={setCurPassword} required />
                  <div>
                    <Field id="chg-password" label="New password" type="password" autoComplete="new-password" value={chgPassword} onChange={setChgPassword} validate={minLength} required />
                    <PasswordStrength value={chgPassword} rules={PASSWORD_RULES} />
                  </div>
                  <Field id="chg-confirm" label="Confirm new password" type="password" autoComplete="new-password" value={chgConfirm} onChange={setChgConfirm} required />
                  {chgConfirm && chgPassword !== chgConfirm && (
                    <p role="alert" className="text-xs text-danger">Passwords do not match.</p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" disabled={secLoading || !curPassword || !chgPassword || !chgConfirm}>
                      {secLoading ? <Loader2 className="animate-spin" /> : null}
                      {secLoading ? "Updating…" : "Change password"}
                    </Button>
                    <Button type="button" variant="outline" onClick={handleLogout}>
                      <LogOut /> Sign out
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </Panel>
        </div>
      </PageBody>

      <ConfirmDialog
        open={restoreTarget !== null}
        onOpenChange={o => { if (!o) setRestoreTarget(null) }}
        title="Restore this database snapshot?"
        icon={DatabaseBackup}
        items={restoreTarget ? [{ primary: new Date(restoreTarget.createdAt).toLocaleString(), secondary: restoreTarget.name }] : undefined}
        note="Everything written since this snapshot is replaced. The current database is saved first as a new snapshot, and PulseNode restarts to apply the restore."
        confirmLabel="Restore snapshot"
        onConfirm={handleRestore}
      />
    </>
  )
}
