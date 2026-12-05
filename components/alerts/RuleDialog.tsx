"use client"

import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Modal } from "@/components/interior/modal"
import { Banner } from "@/components/pn/Banner"
import { Field as TextField } from "@/components/pn/Field"
import { NumberField } from "@/components/pn/NumberField"
import { Select } from "@/components/pn/Select"
import { Field } from "./Field"
import { CHANNEL_META, METRICS, errMsg, metricOf, sendJSON, type Channel, type Rule } from "./shared"

const METRIC_ITEMS = METRICS.map(m => ({ value: m.value, label: m.label }))
const SEVERITY_ITEMS: { value: Rule["severity"]; label: string }[] = [
  { value: "critical", label: "Critical" }, { value: "warning", label: "Warning" }, { value: "info", label: "Info" },
]
const OPERATOR_ITEMS = [
  { value: ">", label: "above" }, { value: ">=", label: "at least" }, { value: "<", label: "below" }, { value: "<=", label: "at most" },
]

export function RuleDialog({ value, channels, onClose, onSaved }: {
  value: Rule | "new" | null; channels: Channel[]; onClose: () => void; onSaved: (r: Rule) => void
}) {
  const editing = value && value !== "new" ? value : null
  const [form, setForm] = useState<Rule>(blankRule())
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (value) { setForm(value === "new" ? blankRule() : { ...value }); setErr(null) }
  }, [value])

  const metric = metricOf(form.metric)
  const set = <K extends keyof Rule>(k: K, v: Rule[K]) => setForm(f => ({ ...f, [k]: v }))

  async function save() {
    setSaving(true); setErr(null)
    try {
      const body = {
        name: form.name, metric: form.metric, operator: form.operator, threshold: Number(form.threshold),
        duration: Number(form.duration), severity: form.severity, target: form.target, channelIds: form.channelIds,
        cooldown: Number(form.cooldown), enabled: form.enabled,
      }
      const saved = editing
        ? await sendJSON<Rule>("PATCH", `/api/alerts/rules/${editing.id}`, body)
        : await sendJSON<Rule>("POST", "/api/alerts/rules", body)
      toast.success(editing ? "Rule updated" : "Rule created")
      onSaved(saved)
    } catch (e) { setErr(errMsg(e, "Could not save rule")) } finally { setSaving(false) }
  }

  return (
    <Modal
      open={!!value}
      onClose={onClose}
      title={editing ? "Edit rule" : "New alert rule"}
      description={metric?.hint}
      initialFocusRef={nameRef}
      maxWidth={512}
      maxHeight="90svh"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || !form.name.trim()}>
            {saving && <Loader2 className="size-4 animate-spin" />} {editing ? "Save" : "Create rule"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <TextField id="r-name" label="Name" value={form.name} onChange={v => set("name", v)} inputRef={nameRef} hint="e.g. High CPU" />
        <div className="grid grid-cols-2 gap-3">
          <Field id="r-metric" label="Watch">
            <Select id="r-metric" label="Watch" items={METRIC_ITEMS} value={form.metric} onChange={v => set("metric", v)} />
          </Field>
          <Field id="r-sev" label="Severity">
            <Select id="r-sev" label="Severity" items={SEVERITY_ITEMS} value={form.severity} onChange={v => set("severity", v)} />
          </Field>
        </div>
        {metric?.percent ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field id="r-op" label="When">
              <Select id="r-op" label="When" items={OPERATOR_ITEMS} value={form.operator} onChange={v => set("operator", v)} />
            </Field>
            <Field id="r-threshold" label="Threshold (%)">
              <NumberField id="r-threshold" label="Threshold (%)" bare size="sm" min={0} max={100} value={Number(form.threshold)} onChange={v => set("threshold", v)} />
            </Field>
            <Field id="r-duration" label="For (seconds)">
              <NumberField id="r-duration" label="For (seconds)" bare size="sm" min={0} step={5} value={Number(form.duration)} onChange={v => set("duration", v)} />
            </Field>
          </div>
        ) : (
          <TextField
            id="r-target"
            label={form.metric === "deploy.failed" ? "Project (blank = any)" : "Container name (blank = any)"}
            value={form.target === "*" ? "" : form.target}
            onChange={v => set("target", v)}
            className="[&_input]:font-mono"
          />
        )}
        <Field id="r-cooldown" label="Cooldown (seconds)" hint="After an alert resolves, wait this long before it can fire again. Prevents flapping.">
          <NumberField id="r-cooldown" label="Cooldown (seconds)" bare size="sm" min={0} step={30} value={Number(form.cooldown)} onChange={v => set("cooldown", v)} className="sm:max-w-48" />
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Notify</legend>
          {channels.length === 0 ? (
            <p className="text-xs text-muted-foreground">No channels yet. Add one in the Channels tab; until then alerts only appear here.</p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">Leave all unchecked to notify every enabled channel.</p>
              {channels.map(c => (
                <label key={c.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox" className="size-4 accent-[var(--primary)]"
                    checked={form.channelIds.includes(c.id)}
                    onChange={e => set("channelIds", e.target.checked ? [...form.channelIds, c.id] : form.channelIds.filter(x => x !== c.id))}
                  />
                  {c.name} <span className="text-xs text-muted-foreground">{CHANNEL_META[c.type]?.label}</span>
                </label>
              ))}
            </>
          )}
        </fieldset>
        {err && <Banner tone="danger">{err}</Banner>}
      </div>
    </Modal>
  )
}

function blankRule(): Rule {
  return { id: "", name: "", metric: "host.cpu", operator: ">", threshold: 90, duration: 60, severity: "warning", target: "", channelIds: [], cooldown: 300, enabled: true }
}
