"use client"

import { isValidElement } from "react"
import { StatusTag, type TagTone } from "@/components/interior/status-tag"
import { cn } from "@/lib/utils"
import { StatusDot, type StatusShape } from "@/components/pn/StatusDot"

interface PillProps {
  children: React.ReactNode
  tone?: "ok" | "bad" | "warn" | "info" | "acc" | "outline"
  dot?: boolean
  className?: string
}

const TONE: Record<NonNullable<PillProps["tone"]>, TagTone> = {
  ok: "green", bad: "red", warn: "amber", info: "info", acc: "blue", outline: "neutral",
}

/** Plain text of a node, so the tag's state key changes only when the visible words do. */
function textOf(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (Array.isArray(node)) return node.map(textOf).join("")
  if (isValidElement<{ children?: React.ReactNode }>(node)) return textOf(node.props.children)
  return ""
}

/** Status badge on interior `status-tag`. Tone carries meaning (ok/warn/bad/info), so pair it with text — never colour alone. */
export function Pill({ children, tone = "outline", dot, className }: PillProps) {
  const label = (
    <span className="inline-flex items-center gap-1">
      {dot && <StatusDot tone={tone === "outline" ? "off" : (tone as StatusShape)} />}
      {children}
    </span>
  )
  const key = `${tone}:${textOf(children)}`
  return (
    <StatusTag
      state={key}
      states={{ [key]: { label, tone: TONE[tone] } }}
      sizeClassName={cn("h-5 shrink-0 gap-1 px-2 text-2xs ring-1 ring-current/15 ring-inset", tone === "outline" && "ring-border", className)}
    />
  )
}
