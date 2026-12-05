"use client"

import { useState } from "react"
import { Minus, Plus } from "lucide-react"
import { useNumberStepper } from "@/components/interior/number-stepper"
import { cn } from "@/lib/utils"

/**
 * Number input: interior `number-stepper` (−/+ with press-and-hold, ArrowUp/Down) around a typed input,
 * because the stock stepper can't be typed into (ports jump 3000 → 8080, a 45s duration is 9 clicks away).
 * Digits only; the value is clamped to min/max on blur, and an emptied field reverts to the last value.
 *   <NumberField id="r-dur" label="For (seconds)" min={0} step={5} value={n} onChange={setN} />
 * `bare` drops the built-in label, for wrappers that render their own `<label htmlFor={id}>`.
 * `size="sm"` is the h-8 control height, for rows of Selects and buttons; the default lines up with `pn/Field`.
 */
export function NumberField({ id, label, value, onChange, min, max, step = 1, bare, size = "default", mono, className }: {
  id: string
  label: string
  /** null shows an empty field (e.g. a port not chosen yet). */
  value: number | null
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  bare?: boolean
  size?: "default" | "sm"
  mono?: boolean
  className?: string
}) {
  const [draft, setDraft] = useState<string | null>(null) // the typed text while focused
  const { hold, nudge, atMin, atMax } = useNumberStepper({
    value: value ?? min ?? 0,
    onValueChange: v => { setDraft(null); onChange(v) },
    min, max, step,
  })
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n))
  const sm = size === "sm"
  const key = cn(
    "grid shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 aria-disabled:opacity-40 [&_svg]:size-3.5",
    sm ? "size-6" : "size-8",
  )
  return (
    <div className={cn("w-full", className)}>
      {!bare && <label htmlFor={id} className="block h-5 text-xs leading-5 text-muted-foreground">{label}</label>}
      <div className={cn(
        "flex items-center gap-1 border border-input px-1 focus-within:border-ring focus-within:ring-3",
        sm ? "h-8 rounded-lg bg-transparent focus-within:ring-ring/50"
          : "h-10 rounded-[10px] bg-card shadow-card focus-within:ring-ring/25 dark:bg-background/50",
      )}>
        <button type="button" tabIndex={-1} aria-label={`Decrease ${label}`} aria-disabled={atMin || undefined} {...hold(-1)} className={key}>
          <Minus aria-hidden />
        </button>
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          value={draft ?? (value === null ? "" : String(value))}
          onChange={e => {
            const digits = e.target.value.replace(/[^0-9]/g, "")
            setDraft(digits)
            if (digits !== "") onChange(Number(digits))
          }}
          onBlur={() => {
            setDraft(null)
            if (value !== null && clamp(value) !== value) onChange(clamp(value))
          }}
          onKeyDown={e => {
            if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); nudge(e.key === "ArrowUp" ? 1 : -1) }
          }}
          className={cn("h-full min-w-0 flex-1 bg-transparent text-center text-ui tabular-nums outline-none", mono && "font-mono")}
        />
        <button type="button" tabIndex={-1} aria-label={`Increase ${label}`} aria-disabled={atMax || undefined} {...hold(1)} className={key}>
          <Plus aria-hidden />
        </button>
      </div>
    </div>
  )
}
