"use client"

import { useEffect, useRef, useState } from "react"
import { CheckCircle2, CircleAlert, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Modal } from "@/components/interior/modal"
import { Select } from "@/components/pn/Select"
import { SpringSwitch } from "@/components/interior/spring-switch"
import { Field } from "@/components/pn/Field"
import { api, errMsg, type DestType, type Destination, type TestResult } from "./shared"

/** A labelled switch row (the whole row toggles; the switch carries the accessible name). */
export function SwitchRow({ label, hint, checked, onChange, ariaLabel }: {
  label: React.ReactNode; hint?: React.ReactNode; checked: boolean; onChange: (v: boolean) => void; ariaLabel: string
}) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
      <span>{label}{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</span>
      <SpringSwitch checked={checked} onCheckedChange={onChange} label={ariaLabel} />
    </label>
  )
}

const TYPES = [
  { value: "local", label: "Local folder" },
  { value: "s3", label: "S3-compatible (S3, R2, B2, MinIO…)" },
]

type Form = {
  name: string; type: DestType; enabled: boolean
  dir: string
  endpoint: string; region: string; bucket: string; prefix: string
  accessKey: string; secretKey: string
  useSSL: boolean; pathStyle: boolean
}

const blank = (): Form => ({
  name: "", type: "local", enabled: true, dir: "",
  endpoint: "", region: "", bucket: "", prefix: "", accessKey: "", secretKey: "", useSSL: true, pathStyle: false,
})

const fromDest = (d: Destination): Form => ({
  name: d.name, type: d.type, enabled: d.enabled, dir: d.dir ?? "",
  endpoint: d.endpoint ?? "", region: d.region ?? "", bucket: d.bucket ?? "", prefix: d.prefix ?? "",
  accessKey: "", secretKey: "", useSSL: d.useSSL ?? true, pathStyle: d.pathStyle ?? false,
})

/** Create / edit a backup destination (local folder or S3-compatible bucket). */
export function DestinationDialog({ value, onClose, onSaved }: {
  value: Destination | "new" | null
  onClose: () => void
  onSaved: (d: Destination) => void
}) {
  const editing = value && value !== "new" ? value : null
  const [form, setForm] = useState<Form>(blank())
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (value) { setForm(value === "new" ? blank() : fromDest(value)); setErr(null); setTest(null) }
  }, [value])

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm(f => ({ ...f, [k]: v }))

  // Blank credentials on edit mean "keep the stored ones": never send them.
  function body() {
    const b: Record<string, unknown> = { name: form.name.trim(), type: form.type, enabled: form.enabled }
    if (form.type === "local") b.dir = form.dir.trim()
    else {
      Object.assign(b, {
        endpoint: form.endpoint.trim(), region: form.region.trim(), bucket: form.bucket.trim(), prefix: form.prefix.trim(),
        useSSL: form.useSSL, pathStyle: form.pathStyle,
      })
      if (form.accessKey) b.accessKey = form.accessKey
      if (form.secretKey) b.secretKey = form.secretKey
    }
    return b
  }

  async function save() {
    setSaving(true); setErr(null)
    try {
      const saved = editing
        ? await api.patch<Destination>(`/api/backups/destinations/${editing.id}`, body())
        : await api.post<Destination>("/api/backups/destinations", body())
      toast.success(editing ? "Destination updated" : "Destination added")
      onSaved(saved)
    } catch (e) { setErr(errMsg(e, "Could not save destination")) } finally { setSaving(false) }
  }

  async function runTest() {
    setTesting(true); setTest(null); setErr(null)
    try {
      // For an existing destination the id lets the server reuse stored credentials.
      const r = await api.post<TestResult>("/api/backups/destinations/test", editing ? { ...body(), id: editing.id } : body())
      const ok = r.ok !== false
      setTest({ ok, text: (ok ? r.message : r.error ?? r.message) || (ok ? "Connection works." : "The test failed.") })
    } catch (e) { setTest({ ok: false, text: errMsg(e, "The test failed.") }) } finally { setTesting(false) }
  }

  const s3 = form.type === "s3"
  const valid = form.name.trim() !== "" && (s3 ? form.endpoint.trim() !== "" && form.bucket.trim() !== "" : form.dir.trim() !== "")

  return (
    <Modal
      open={!!value}
      onClose={onClose}
      initialFocusRef={nameRef}
      maxWidth={512}
      maxHeight="90svh"
      title={editing ? "Edit destination" : "Add backup destination"}
      description="Where finished backups are stored. A local folder lives on this server, so it does not protect you if the server is lost. Add an S3-compatible bucket for off-site copies."
      footer={
        <>
          <Button variant="outline" onClick={runTest} disabled={testing || saving || !valid}>
            {testing && <Loader2 className="size-4 animate-spin" />} Test connection
          </Button>
          <Button onClick={save} disabled={saving || !valid}>
            {saving && <Loader2 className="size-4 animate-spin" />} {editing ? "Save changes" : "Add destination"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field id="d-name" inputRef={nameRef} label="Name" value={form.name} onChange={v => set("name", v)} hint="For example: Off-site bucket" required />
          <div className="space-y-1.5 pt-1">
            <span aria-hidden className="block text-xs text-muted-foreground">Type</span>
            <Select
              label="Type"
              value={form.type}
              onChange={v => { set("type", v as DestType); setTest(null) }}
              items={TYPES}
            />
          </div>
        </div>

        {!s3 && (
          <Field
            id="d-dir" label="Folder on the server" value={form.dir} onChange={v => set("dir", v)} required
            hint="Absolute path in the data volume, e.g. /var/lib/pulsenode/backups"
          />
        )}

        {s3 && (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field id="d-endpoint" label="Endpoint" value={form.endpoint} onChange={v => set("endpoint", v)} required hint="Host only, e.g. s3.eu-central-1.amazonaws.com" />
              <Field id="d-region" label="Region (optional)" value={form.region} onChange={v => set("region", v)} hint="e.g. eu-central-1" />
              <Field id="d-bucket" label="Bucket" value={form.bucket} onChange={v => set("bucket", v)} required />
              <Field id="d-prefix" label="Folder prefix (optional)" value={form.prefix} onChange={v => set("prefix", v)} hint="e.g. pulsenode/" />
              <Field
                id="d-ak" label="Access key" value={form.accessKey} onChange={v => set("accessKey", v)} autoComplete="off"
                hint={editing?.accessKeyHint ? `Saved: ${editing.accessKeyHint}. Leave blank to keep it.` : undefined}
              />
              <Field
                id="d-sk" label="Secret key" type="password" value={form.secretKey} onChange={v => set("secretKey", v)} autoComplete="new-password"
                hint={editing?.secretSet ? "Saved. Leave blank to keep the saved secret." : undefined}
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <SwitchRow label="Use HTTPS" checked={form.useSSL} onChange={v => set("useSSL", v)} ariaLabel="Use HTTPS" />
              <SwitchRow label="Path-style addressing" checked={form.pathStyle} onChange={v => set("pathStyle", v)} ariaLabel="Path-style addressing" />
            </div>
            {editing && (
              <p className="text-xs text-muted-foreground">
                If you change the endpoint or bucket you must enter the secret key again, so a saved secret is never sent to a new place.
              </p>
            )}
          </>
        )}

        <SwitchRow label="Enabled" checked={form.enabled} onChange={v => set("enabled", v)} ariaLabel="Destination enabled" />

        {test && (
          <div role="status" className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${test.ok ? "text-success" : "text-danger"}`}>
            {test.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />}
            <span className="min-w-0 break-words">{test.text}</span>
          </div>
        )}
        {err && <p role="alert" className="text-sm font-medium text-danger">{err}</p>}
      </div>
    </Modal>
  )
}
