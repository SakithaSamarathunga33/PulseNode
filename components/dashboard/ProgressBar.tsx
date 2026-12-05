"use client"

import { useSegmentMeter } from "@/components/interior/segment-meter"
import { cn } from "@/lib/utils"

interface ProgressBarProps {
  value: number
  tone?: "ok" | "warn" | "bad" | "info" | ""
  className?: string
  /** What is being measured, e.g. "CPU usage" — read by screen readers. */
  label?: string
}

const FILL = {
  ok: "bg-success", warn: "bg-warning", bad: "bg-danger", info: "bg-info", "": "bg-primary",
} as const

const SEGMENTS = 20

/**
 * Thin capacity meter on interior `segment-meter` (its hook; the full widget is too tall for table rows).
 * With no tone it turns amber at 60% and red at 80% (same thresholds as toneFor across the app).
 */
export function ProgressBar({ value, tone = "", className, label = "Usage" }: ProgressBarProps) {
  const pct = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0
  const { filled } = useSegmentMeter({ value: pct, max: 100, segments: SEGMENTS, warnAt: 0.6, overAt: 0.8 })
  const t = tone || (pct >= 80 ? "bad" : pct >= 60 ? "warn" : "ok")
  return (
    <div
      role="meter" aria-label={label} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}
      aria-valuetext={`${Math.round(pct)} percent`}
      className={cn("grid h-1.5 gap-px", className)}
      style={{ gridTemplateColumns: `repeat(${SEGMENTS}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <span
          key={i}
          aria-hidden
          className={cn("rounded-[1px] transition-colors duration-300", i < filled ? FILL[t as keyof typeof FILL] : "bg-muted")}
        />
      ))}
    </div>
  )
}
