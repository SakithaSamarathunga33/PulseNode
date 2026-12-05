"use client"

import { useState } from "react"
import { KeyRound, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Pill } from "@/components/dashboard/Pill"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { PasswordStrength } from "@/components/interior/password-strength"
import { Field } from "@/components/pn/Field"
import { api, errMsg } from "./shared"

const DOCS = "https://github.com/SakithaSamarathunga33/PulseNode/blob/main/docs/backups.md"
const MIN = 12

/** Set / change the passphrase that encrypts backups, with the disaster-recovery summary. */
export function PassphraseCard({ set, onSaved }: { set: boolean; onSaved: () => void }) {
  const [pass, setPass] = useState("")
  const [again, setAgain] = useState("")
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const tooShort = pass.length > 0 && pass.length < MIN
  const mismatch = again.length > 0 && pass !== again
  const valid = pass.length >= MIN && pass === again

  async function save() {
    setSaving(true); setErr(null)
    try {
      await api.post("/api/backups/passphrase", { passphrase: pass })
      toast.success(set ? "Passphrase changed" : "Passphrase set")
      setPass(""); setAgain("")
      onSaved()
    } catch (e) { setErr(errMsg(e, "Could not save the passphrase")) } finally { setSaving(false) }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="size-4 text-[var(--hue)]" /> Backup passphrase
          <Pill tone={set ? "ok" : "warn"} dot>{set ? "Set" : "Not set"}</Pill>
        </CardTitle>
        <CardDescription>
          The panel backup is encrypted with this passphrase. If you lose it the backup cannot be restored.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-start"
          onSubmit={e => { e.preventDefault(); if (valid && !saving) void save() }}
        >
          <Field
            id="bp-pass" type="password" label={set ? "New passphrase" : "Passphrase"} value={pass} onChange={setPass} autoComplete="new-password"
            error={tooShort ? `Use at least ${MIN} characters.` : null} hint={`At least ${MIN} characters.`}
          />
          <Field
            id="bp-again" type="password" label="Repeat passphrase" value={again} onChange={setAgain} autoComplete="new-password"
            error={mismatch ? "The two passphrases do not match." : null}
          />
          <Button type="submit" className="sm:mt-6" disabled={!valid || saving}>
            {saving && <Loader2 className="size-4 animate-spin" />} {set ? "Change passphrase" : "Set passphrase"}
          </Button>
        </form>
        <PasswordStrength value={pass} />
        {err && <p role="alert" className="text-sm font-medium text-danger">{err}</p>}
        {set && (
          <p className="text-xs text-muted-foreground">
            Changing it does not re-encrypt existing backups. Keep the old passphrase for as long as you keep those backups.
          </p>
        )}

        <details className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <summary className="cursor-pointer font-medium">If the server is lost: how to recover</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>Install PulseNode on a new server.</li>
            <li>Download the latest panel backup from an off-site destination (or the History tab).</li>
            <li>Restore it with your passphrase. That brings back settings, encryption keys and the database.</li>
            <li>Restore database backups from the History tab.</li>
          </ol>
          <p className="mt-2 text-xs text-muted-foreground">
            Full steps:{" "}
            <a href={DOCS} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-2">docs/backups.md</a>.
            Keep the passphrase somewhere other than this server.
          </p>
        </details>
      </CardContent>
    </Card>
  )
}
