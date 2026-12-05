"use client"

import { API_BASE } from "@/lib/api"
import { useState, useEffect, useCallback, useRef, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ArrowRight, Eye, EyeOff, Loader2, Lock, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Banner } from "@/components/pn/Banner"
import { Field } from "@/components/pn/Field"
import { PasswordStrength, defaultPasswordRules, type PasswordRule } from "@/components/interior/password-strength"
import { BorderBeam } from "@/components/magicui/border-beam"

const GO_API = API_BASE

interface AuthStatus {
  enabled: boolean
  loggedIn: boolean
  setupRequired?: boolean
}

/** The server's rule (8+ characters) first; the rest only grade strength. */
const MIN_PASSWORD = 8
const SETUP_RULES: PasswordRule[] = [
  { id: "length", label: `${MIN_PASSWORD} characters or more`, test: v => v.length >= MIN_PASSWORD },
  ...defaultPasswordRules.filter(r => r.id !== "length"),
]

// Only follow same-origin paths after login. A raw `next` would allow
// `javascript:` URLs (XSS in the panel origin) or `//evil.com` (open redirect).
function safeNext(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/"
  return next
}

function LoginForm() {
  const router = useRouter()
  const params = useSearchParams()
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [confirm,  setConfirm]  = useState("")
  const [token,    setToken]    = useState("")
  const [setup,    setSetup]    = useState(false)
  const [error,    setError]    = useState("")
  const [loading,  setLoading]  = useState(false)
  const [checking, setChecking] = useState(true)
  const [unreachable, setUnreachable] = useState(false)
  const [showPw,   setShowPw]   = useState(false)
  const tokenRef = useRef<HTMLInputElement>(null)
  const userRef = useRef<HTMLInputElement>(null)

  const checkStatus = useCallback(() => {
    setChecking(true)
    setUnreachable(false)
    fetch(`${GO_API}/api/auth/status`, { cache: "no-store" })
      .then(r => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json() as Promise<AuthStatus>
      })
      .then(d => {
        if (!d.enabled || d.loggedIn) {
          router.replace(safeNext(params.get("next")))
        } else {
          setSetup(!!d.setupRequired)
          setChecking(false)
        }
      })
      .catch(() => { setUnreachable(true); setChecking(false) })
  }, [router, params])

  useEffect(() => { checkStatus() }, [checkStatus])

  // autoFocus replacement: the first field once the form is shown.
  useEffect(() => {
    if (checking || unreachable) return
    ;(setup ? tokenRef : userRef).current?.focus()
    tokenRef.current?.setAttribute("spellcheck", "false")
    userRef.current?.setAttribute("spellcheck", "false")
  }, [checking, unreachable, setup])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    if (setup && password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters`)
      return
    }
    if (setup && password !== confirm) {
      setError("Passwords do not match")
      return
    }
    setLoading(true)
    try {
      if (setup) {
        const res = await fetch(`${GO_API}/api/auth/setup`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password, setup_token: token.trim() }),
        })
        if (!res.ok) {
          const b = await res.json().catch(() => ({})) as { error?: string }
          setError(b.error ?? "Could not create the admin account")
          return
        }
      }
      const res = await fetch(`${GO_API}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      })
      if (!res.ok) {
        const b = await res.json().catch(() => ({})) as { error?: string }
        setError(b.error ?? "Login failed")
        return
      }
      // Hard navigation so middleware re-runs server-side with the freshly-set
      // session cookie. A client-side router.replace can race the new cookie and
      // bounce straight back to /login.
      window.location.href = safeNext(params.get("next"))
    } catch {
      setError("Could not reach server")
    } finally {
      setLoading(false)
    }
  }

  if (checking) {
    return (
      <div className="grid min-h-screen place-items-center bg-background text-foreground">
        <div role="status"><Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden /><span className="sr-only">Loading</span></div>
      </div>
    )
  }

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center gap-7 bg-background p-4 text-foreground">
      <div aria-hidden className="login-grid pointer-events-none absolute inset-0" />

      <div className="relative z-10 flex flex-col items-center gap-1.5 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logodark-removebg-preview.png" alt="PulseNode" className="theme-logo-dark mx-auto h-14 w-auto" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-removebg-preview.png" alt="PulseNode" className="theme-logo-light mx-auto h-14 w-auto" />
        <span className="text-xs text-muted-foreground">vps · console</span>
      </div>

      <div className="relative z-10 w-full max-w-[380px] overflow-hidden rounded-xl border bg-card shadow-pop motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 duration-500">
        <div className="space-y-1 px-5 pt-5 pb-1.5">
          <h1 className="text-lg font-semibold">{setup ? "Create your admin account" : "Sign in"}</h1>
          <p className="text-ui text-muted-foreground">
            {setup ? "First-run setup. This account becomes the administrator." : "Sign in to your PulseNode dashboard."}
          </p>
        </div>

        {unreachable ? (
          <div className="space-y-4 px-5 pt-4 pb-5">
            <Banner tone="danger">Server unreachable. Check that PulseNode is running, then try again.</Banner>
            <Button type="button" size="lg" variant="outline" className="w-full" onClick={checkStatus}>
              <RefreshCw /> Retry
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3 px-5 pt-4 pb-5">
            {error && <Banner tone="danger">{error}</Banner>}

            {setup && (
              <div>
                <Field
                  id="setup-token"
                  label="Setup token"
                  value={token}
                  onChange={setToken}
                  inputRef={tokenRef}
                  autoComplete="off"
                  required
                  className="[&_input]:font-mono"
                />
                <p className="text-xs text-muted-foreground">
                  Find it on the server: <code className="font-mono">docker compose logs go-api | grep setup_token</code>
                </p>
              </div>
            )}

            <Field
              id="username"
              label="Username"
              value={username}
              onChange={setUsername}
              inputRef={userRef}
              autoComplete="username"
              required
            />

            <div>
              <div className="relative">
                <Field
                  id="password"
                  label="Password"
                  type={showPw ? "text" : "password"}
                  value={password}
                  onChange={setPassword}
                  autoComplete={setup ? "new-password" : "current-password"}
                  validate={setup ? v => (v.length < MIN_PASSWORD ? `At least ${MIN_PASSWORD} characters` : null) : undefined}
                  required
                  className="[&_input]:pr-10"
                />
                {/* Sits inside the 40px input box, which starts 20px down (room for the raised label). */}
                <Button
                  type="button" variant="ghost" size="icon-sm"
                  onClick={() => setShowPw(v => !v)}
                  aria-label={showPw ? "Hide password" : "Show password"}
                  aria-pressed={showPw}
                  className="absolute top-6 right-1 text-muted-foreground"
                >
                  {showPw ? <EyeOff /> : <Eye />}
                </Button>
              </div>
              {setup && <PasswordStrength value={password} rules={SETUP_RULES} />}
            </div>

            {setup && (
              <Field
                id="confirm"
                label="Confirm password"
                type={showPw ? "text" : "password"}
                value={confirm}
                onChange={setConfirm}
                autoComplete="new-password"
                validate={v => (v && v !== password ? "Passwords do not match" : null)}
                required
              />
            )}

            <Button type="submit" size="lg" className="mt-1 w-full" disabled={loading}>
              {loading ? <Loader2 className="animate-spin" /> : <ArrowRight />}
              {loading ? (setup ? "Creating…" : "Signing in…") : setup ? "Create account & sign in" : "Sign in"}
            </Button>
          </form>
        )}

        <div className="flex items-center gap-1.5 border-t bg-muted/40 px-5 py-3 text-xs text-muted-foreground">
          <Lock className="size-3" aria-hidden />
          {setup ? "Login protection turns on as soon as the account exists." : "Login protection is enabled on this dashboard."}
        </div>
        <BorderBeam size={120} duration={14} borderWidth={1} />
      </div>

      <p className="relative z-10 text-xs text-muted-foreground">Infrastructure at a glance.</p>
    </main>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="grid min-h-screen place-items-center bg-background text-foreground">
        <div role="status"><Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden /><span className="sr-only">Loading</span></div>
      </div>
    }>
      <LoginForm />
    </Suspense>
  )
}
