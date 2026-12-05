"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { AlertTriangle, Loader2, Network, Power, PowerOff, RefreshCw, Save } from "lucide-react"
import { toast } from "sonner"
import { Pill } from "@/components/dashboard/Pill"
import { ConfirmDialog } from "@/components/pn/ConfirmDialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SkeletonSwap } from "@/components/interior/skeleton-swap"
import { Banner } from "@/components/pn/Banner"
import { Field } from "@/components/pn/Field"
import { API_BASE, nodeApi, type ApiError } from "@/lib/api"
import { Truncate } from "@/components/pn/Truncate"

type ProxyMode = "managed" | "external" | "none"

type ProxyStatus = {
  mode: ProxyMode
  running: boolean
  container: string
  network: string
  httpPort: number
  httpsPort: number
  acmeEmail: string
  enabled: boolean
  error: string
  conflict: string
}

const POLL_MS = 10_000
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function normalize(d: Record<string, unknown> | null): ProxyStatus {
  const mode = d?.mode === "managed" || d?.mode === "external" ? d.mode : "none"
  // `conflict` is documented as a message; tolerate a bare boolean too.
  const conflict = typeof d?.conflict === "string" ? d.conflict : d?.conflict === true ? "A port needed by the proxy is already in use." : ""
  return {
    mode,
    running: Boolean(d?.running),
    container: typeof d?.container === "string" ? d.container : "",
    network: typeof d?.network === "string" ? d.network : "",
    httpPort: typeof d?.httpPort === "number" && d.httpPort > 0 ? d.httpPort : 80,
    httpsPort: typeof d?.httpsPort === "number" && d.httpsPort > 0 ? d.httpsPort : 443,
    acmeEmail: typeof d?.acmeEmail === "string" ? d.acmeEmail : "",
    enabled: Boolean(d?.enabled),
    error: typeof d?.error === "string" ? d.error : "",
    conflict,
  }
}

/** Mutation helper: surfaces the backend's message (error or message field) on non-2xx. */
async function send(method: "POST" | "PATCH", path: string, body?: unknown): Promise<{ ok: boolean; status: number; message: string }> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    if (res.ok) return { ok: true, status: res.status, message: "" }
    if (res.status === 401 && window.location.pathname !== "/login") window.location.href = "/login"
    const d = await res.json().catch(() => null)
    const message = (typeof d?.error === "string" && d.error) || (typeof d?.message === "string" && d.message) || `Request failed (${res.status})`
    return { ok: false, status: res.status, message }
  } catch {
    return { ok: false, status: 0, message: "Could not reach the PulseNode API" }
  }
}

function describe(s: ProxyStatus) {
  if (s.mode === "external") return { label: "External Traefik detected", tone: "info" as const }
  if (s.mode === "managed" && s.running) return { label: "Running via PulseNode", tone: "ok" as const }
  if (s.mode === "managed" && s.enabled) return { label: "Not running", tone: "warn" as const }
  return { label: "Not running", tone: "bad" as const }
}

export function ProxyCard() {
  const [status, setStatus] = useState<ProxyStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [action, setAction] = useState<"" | "enable" | "disable" | "save">("")
  const [actionError, setActionError] = useState("")
  const [confirmDisable, setConfirmDisable] = useState(false)
  const inFlight = useRef(false)
  const mounted = useRef(true)

  const load = useCallback(async () => {
    if (inFlight.current) return
    inFlight.current = true
    try {
      const { data } = await nodeApi.get<Record<string, unknown> | null>("/api/proxy/status")
      if (!mounted.current) return
      setStatus(normalize(data))
      setLoadError(null)
    } catch (e) {
      if (!mounted.current) return
      setLoadError((e as ApiError).status === 404
        ? "The proxy API is not available on this PulseNode version yet."
        : e instanceof Error ? e.message : "Could not load proxy status")
    } finally {
      inFlight.current = false
      if (mounted.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    void load()
    const id = setInterval(() => { void load() }, POLL_MS)
    return () => { mounted.current = false; clearInterval(id) }
  }, [load])

  const retry = () => { setLoading(true); void load() }

  const email = draft ?? status?.acmeEmail ?? ""
  const emailTrim = email.trim()
  const emailInvalid = emailTrim !== "" && !EMAIL_RE.test(emailTrim)
  const dirty = status !== null && emailTrim !== status.acmeEmail

  const run = async (kind: "enable" | "disable" | "save", fn: () => ReturnType<typeof send>, okMsg: string) => {
    setAction(kind)
    setActionError("")
    const r = await fn()
    if (!mounted.current) return
    setAction("")
    if (!r.ok) { setActionError(r.message); return }
    toast.success(okMsg)
    if (kind === "save") setDraft(null)
    await load()
  }

  const saveEmail = () => run("save", () => send("PATCH", "/api/proxy/settings", { acmeEmail: emailTrim }), "ACME email saved")
  const enable = () => run("enable", () => send("POST", "/api/proxy/enable", emailTrim && !emailInvalid ? { acmeEmail: emailTrim } : {}), "Built-in proxy enabled")
  const disable = () => run("disable", () => send("POST", "/api/proxy/disable"), "Built-in proxy disabled")

  const busy = action !== ""
  const d = status ? describe(status) : null
  const external = status?.mode === "external"
  const managedOn = status?.mode === "managed" && (status.enabled || status.running)

  return (
    <section aria-labelledby="dm-proxy">
      <Card>
        <CardHeader>
          <CardTitle id="dm-proxy" className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <Network className="size-4 text-[var(--hue)]" strokeWidth={1.75} aria-hidden />Built-in proxy
            {d && <Pill tone={d.tone} dot>{d.label}</Pill>}
          </CardTitle>
          <CardDescription className="text-ui">
            PulseNode runs its own Traefik to route and secure your apps when none is installed. Needs ports 80 and 443 free on this server.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading && !status ? (
            <SkeletonSwap
              ready={false}
              label="Proxy status"
              reserve={68}
              skeleton={<div className="space-y-2"><div className="h-6 w-48 rounded-md bg-muted" /><div className="h-9 w-full max-w-md rounded-lg bg-muted" /></div>}
            >
              {null}
            </SkeletonSwap>
          ) : (
            <>
              {loadError && (
                <Banner
                  tone="danger"
                  title="Could not load proxy status"
                  action={<Button variant="outline" size="sm" onClick={retry}><RefreshCw className="size-3.5" />Retry</Button>}
                >
                  {loadError}
                </Banner>
              )}
              {status && (
                <>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
                    <div><dt className="text-ui text-muted-foreground">Ports</dt><dd className="mt-0.5 font-mono tabular-nums">{status.httpPort} / {status.httpsPort}</dd></div>
                    <div className="min-w-0"><dt className="text-ui text-muted-foreground">Container</dt><dd className="mt-0.5"><Truncate mono text={status.container || "—"} /></dd></div>
                    <div className="min-w-0"><dt className="text-ui text-muted-foreground">Network</dt><dd className="mt-0.5"><Truncate mono text={status.network || "—"} /></dd></div>
                    <div><dt className="text-ui text-muted-foreground">Auto-start</dt><dd className="mt-0.5">{status.mode === "managed" ? (status.enabled ? "On" : "Off") : "—"}</dd></div>
                  </dl>

                  {external && (
                    <Banner tone="neutral" icon={AlertTriangle}>
                      An external Traefik is already routing this server, so PulseNode&apos;s built-in proxy stays off. Apps are exposed through that Traefik.
                    </Banner>
                  )}
                  {status.conflict && (
                    <Banner tone="danger" icon={AlertTriangle} title="Port conflict">{status.conflict}</Banner>
                  )}
                  {status.error && (
                    <Banner tone="danger">{status.error}</Banner>
                  )}
                  {actionError && (
                    <Banner tone="danger" role="alert">{actionError}</Banner>
                  )}

                  <form
                    onSubmit={e => { e.preventDefault(); if (dirty && !emailInvalid && !busy) void saveEmail() }}
                    className="flex max-w-md items-start gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <Field
                        id="proxy-acme-email"
                        label="ACME email (Let's Encrypt)"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        value={email}
                        onChange={setDraft}
                        disabled={external}
                        error={emailInvalid ? "Enter a valid email address." : null}
                        hint="Used for certificate expiry notices. Optional, but recommended."
                      />
                    </div>
                    <Button type="submit" variant="outline" className="mt-5 h-10" disabled={external || busy || !dirty || emailInvalid}>
                      {action === "save" ? <Loader2 className="animate-spin" /> : <Save />}Save
                    </Button>
                  </form>

                  {!external && (
                    <div className="flex flex-wrap gap-2">
                      {(!managedOn || !status.running) && (
                        <Button onClick={() => void enable()} disabled={busy || emailInvalid}>
                          {action === "enable" ? <Loader2 className="animate-spin" /> : <Power />}
                          {status.mode === "managed" ? "Start proxy" : "Enable built-in proxy"}
                        </Button>
                      )}
                      {managedOn && (
                        <Button variant="outline" onClick={() => setConfirmDisable(true)} disabled={busy} className="text-danger hover:text-danger">
                          {action === "disable" ? <Loader2 className="animate-spin" /> : <PowerOff />}Disable
                        </Button>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmDisable}
        onOpenChange={setConfirmDisable}
        icon={PowerOff}
        title="Disable the built-in proxy?"
        description="PulseNode will stop its Traefik container."
        note="Deployed apps will become unreachable from outside until a proxy is running again."
        tone="warning"
        confirmLabel="Disable proxy"
        onConfirm={async () => { setConfirmDisable(false); await disable() }}
      />
    </section>
  )
}
