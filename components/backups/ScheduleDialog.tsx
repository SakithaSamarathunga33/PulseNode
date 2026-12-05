"use client"

import { useEffect, useRef, useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Modal } from "@/components/interior/modal"
import type { DropdownItem } from "@/components/interior/dropdown"
import { Select } from "@/components/pn/Select"
import { NumberField } from "@/components/pn/NumberField"
import { Field } from "@/components/pn/Field"
import { SwitchRow } from "./DestinationDialog"
import { api, asArray, errMsg, isPanel, WEEKDAYS, type Destination, type Frequency, type ManagedDb, type Schedule } from "./shared"

type Form = {
  name: string; target: string; frequency: Frequency; hour: number; weekday: number; retention: number
  destinationIds: string[]; encrypt: boolean; notifyOnSuccess: boolean; enabled: boolean
}

const blank = (destinations: Destination[]): Form => ({
  name: "", target: "panel", frequency: "daily", hour: 3, weekday: 0, retention: 7,
  destinationIds: destinations.filter(d => d.enabled).slice(0, 1).map(d => d.id),
  encrypt: true, notifyOnSuccess: false, enabled: true,
})

const fromSchedule = (s: Schedule): Form => ({
  name: s.name, target: s.target, frequency: s.frequency, hour: s.hour ?? 3, weekday: s.weekday ?? 0,
  retention: s.retention || 7, destinationIds: [...(s.destinationIds ?? [])],
  encrypt: s.encrypt, notifyOnSuccess: s.notifyOnSuccess, enabled: s.enabled,
})

const FREQUENCIES: DropdownItem[] = [
  { value: "hourly", label: "Every hour" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
]
const DAYS: DropdownItem[] = WEEKDAYS.map((d, i) => ({ value: String(i), label: d }))
const HOURS: DropdownItem[] = Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, "0")}:00` }))

/** Visible caption above a Select (the Select carries its own accessible name). */
function Caption({ children }: { children: React.ReactNode }) {
  return <span aria-hidden className="block text-xs text-muted-foreground">{children}</span>
}

/** Create / edit a backup schedule. */
export function ScheduleDialog({ value, destinations, passphraseSet, onClose, onSaved, onAddDestination }: {
  value: Schedule | "new" | null
  destinations: Destination[]
  passphraseSet: boolean
  onClose: () => void
  onSaved: (s: Schedule) => void
  onAddDestination: () => void
}) {
  const editing = value && value !== "new" ? value : null
  const [form, setForm] = useState<Form>(blank(destinations))
  const [dbs, setDbs] = useState<ManagedDb[] | null>(null)
  const [dbErr, setDbErr] = useState(false)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!value) return
    setForm(value === "new" ? blank(destinations) : fromSchedule(value))
    setErr(null)
    let live = true
    setDbErr(false)
    api.get<ManagedDb[]>("/api/databases/managed")
      .then(d => { if (live) setDbs(asArray<ManagedDb>(d)) })
      .catch(() => { if (live) { setDbs([]); setDbErr(true) } })
    return () => { live = false }
    // destinations only seeds a NEW schedule's default; re-running on every refresh would reset the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => ({ ...f, [k]: v }))
  const toggleDest = (id: string, on: boolean) =>
    setForm(f => ({ ...f, destinationIds: on ? [...f.destinationIds, id] : f.destinationIds.filter(x => x !== id) }))

  const targetKnown = isPanel(form.target) || (dbs ?? []).some(d => `db:${d.id}` === form.target)
  const valid = form.name.trim() !== "" && form.destinationIds.length > 0 && form.retention >= 1
    && (isPanel(form.target) || form.target.startsWith("db:"))

  async function save() {
    setSaving(true); setErr(null)
    try {
      const body = {
        name: form.name.trim(), target: form.target, frequency: form.frequency,
        hour: Number(form.hour), weekday: Number(form.weekday), retention: Number(form.retention),
        destinationIds: form.destinationIds, encrypt: form.encrypt, notifyOnSuccess: form.notifyOnSuccess, enabled: form.enabled,
      }
      const saved = editing
        ? await api.patch<Schedule>(`/api/backups/schedules/${editing.id}`, body)
        : await api.post<Schedule>("/api/backups/schedules", body)
      toast.success(editing ? "Schedule updated" : "Schedule created")
      onSaved(saved)
    } catch (e) { setErr(errMsg(e, "Could not save schedule")) } finally { setSaving(false) }
  }

  const targets: DropdownItem[] = [
    { value: "panel", label: "Panel (settings, keys, database)" },
    ...(!targetKnown && !isPanel(form.target) ? [{ value: form.target, label: editing?.targetName || form.target }] : []),
    ...(dbs ?? []).map(d => ({ value: `db:${d.id}`, label: `Database · ${d.name} (${d.engine})` })),
  ]
  const dropdown = (label: string, value: string, items: DropdownItem[], onChange: (v: string) => void) => (
    <div className="space-y-1.5">
      <Caption>{label}</Caption>
      <Select label={label} value={value} onChange={onChange} items={items} />
    </div>
  )

  return (
    <Modal
      open={!!value}
      onClose={onClose}
      initialFocusRef={nameRef}
      maxWidth={512}
      maxHeight="90svh"
      title={editing ? "Edit schedule" : "New backup schedule"}
      description="Backs up automatically on a timer, copies the result to every destination you pick and keeps only the newest copies."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || !valid}>
            {saving && <Loader2 className="size-4 animate-spin" />} {editing ? "Save changes" : "Create schedule"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field id="s-name" inputRef={nameRef} label="Name" value={form.name} onChange={v => set("name", v)} hint="For example: Nightly panel backup" required />

        <div className="space-y-1.5">
          {dropdown("What to back up", form.target, targets, v => set("target", v))}
          {dbErr && <p className="text-xs text-muted-foreground">Could not load your databases. You can still back up the panel.</p>}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {dropdown("How often", form.frequency, FREQUENCIES, v => set("frequency", v as Frequency))}
          {form.frequency === "weekly" && dropdown("Day", String(form.weekday), DAYS, v => set("weekday", Number(v)))}
          {form.frequency !== "hourly" && dropdown("At (server time)", String(form.hour), HOURS, v => set("hour", Number(v)))}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="sch-retention" className="block text-xs text-muted-foreground">Keep the newest</label>
          <div className="flex items-center gap-2">
            <NumberField id="sch-retention" label="Backups to keep" bare size="sm" min={1} max={365} value={form.retention} onChange={v => set("retention", v)} className="w-36" />
            <span className="text-sm text-muted-foreground">backups</span>
          </div>
          <p className="text-xs text-muted-foreground">Older copies are deleted from every destination after each successful run.</p>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Store in</legend>
          {destinations.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No destinations yet.{" "}
              <button type="button" className="font-medium text-primary underline underline-offset-2" onClick={() => { onClose(); onAddDestination() }}>Add one first</button>.
            </p>
          ) : destinations.map(d => (
            <label key={d.id} className="flex items-center gap-2 text-sm">
              <Checkbox checked={form.destinationIds.includes(d.id)} onCheckedChange={v => toggleDest(d.id, v === true)} aria-label={`Store in ${d.name}`} />
              <span className="font-medium">{d.name}</span>
              <span className="text-xs text-muted-foreground">{d.type === "s3" ? "S3" : "local"}{d.enabled ? "" : " · disabled"}</span>
            </label>
          ))}
        </fieldset>

        <div className="space-y-2">
          <SwitchRow label="Encrypt backups" hint="Uses the panel passphrase." checked={form.encrypt} onChange={v => set("encrypt", v)} ariaLabel="Encrypt backups" />
          {isPanel(form.target) && !form.encrypt && (
            <p role="alert" className="text-xs font-medium text-warning">A panel backup contains your encryption keys and stored secrets. Anyone who gets an unencrypted copy gets all of them.</p>
          )}
          {form.encrypt && !passphraseSet && (
            <p role="alert" className="text-xs font-medium text-warning">No passphrase is set yet. Set one on this page before this schedule can run.</p>
          )}
          <SwitchRow label="Notify on success" hint="Failures are always reported through your alert channels." checked={form.notifyOnSuccess} onChange={v => set("notifyOnSuccess", v)} ariaLabel="Notify on success" />
          <SwitchRow label="Enabled" checked={form.enabled} onChange={v => set("enabled", v)} ariaLabel="Schedule enabled" />
        </div>
        {err && <p role="alert" className="text-sm font-medium text-danger">{err}</p>}
      </div>
    </Modal>
  )
}
