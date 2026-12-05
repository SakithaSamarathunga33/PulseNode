"use client"

import { useRef } from "react"
import { Loader2 } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import { Modal } from "@/components/interior/modal"
import { HoldToConfirm } from "@/components/interior/hold-to-confirm"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * Confirmation for destructive or risky actions (remove, kill, delete, rollback), on interior `modal`.
 * Replaces window.confirm(); `target` shows what will be affected. With tone "danger" (the default)
 * the confirm button is interior `hold-to-confirm`: press and hold (mouse, touch, Space or Enter).
 * Focus starts on Cancel, Escape and the backdrop cancel, and focus returns to the opener.
 */
export function ConfirmDialog({
  open, onOpenChange, title, description, target, items, note, confirmLabel = "Confirm", tone = "danger",
  icon: Icon, loading, onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: React.ReactNode
  target?: React.ReactNode
  /** What will be affected: a primary line (name) and a secondary line (image, subnet…) each. */
  items?: { primary: string; secondary?: string }[]
  /** Consequence line under the list, coloured by tone (e.g. "This action cannot be undone."). */
  note?: React.ReactNode
  confirmLabel?: string
  tone?: "danger" | "warning" | "default"
  icon?: LucideIcon
  loading?: boolean
  onConfirm: () => void | Promise<void>
}) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  const media = tone === "danger" ? "bg-danger/12 text-danger" : tone === "warning" ? "bg-warning/12 text-warning" : "bg-primary/12 text-primary"
  const label = (
    <span className="inline-flex items-center gap-2">
      {loading && <Loader2 aria-hidden className="size-4 animate-spin" />}
      {confirmLabel}
    </span>
  )
  const hasBody = !!target || (items && items.length > 0) || !!note
  return (
    <Modal
      open={open}
      onClose={() => onOpenChange(false)}
      initialFocusRef={cancelRef}
      title={
        <span className="flex items-center gap-3">
          {Icon && <span aria-hidden className={cn("grid size-8 shrink-0 place-items-center rounded-lg", media)}><Icon className="size-4" /></span>}
          {title}
        </span>
      }
      description={description}
      footer={
        <>
          <Button ref={cancelRef} variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          {tone === "danger" ? (
            <HoldToConfirm className="h-8!" disabled={loading} confirmLabel={confirmLabel} onConfirm={() => void onConfirm()}>
              {label}
            </HoldToConfirm>
          ) : (
            <Button disabled={loading} onClick={() => void onConfirm()}>{label}</Button>
          )}
        </>
      }
    >
      {hasBody && (
        <div className="flex flex-col gap-3">
          {target && <div className="rounded-lg border bg-background/60 px-3 py-2 font-mono text-xs break-all">{target}</div>}
          {items && items.length > 0 && (
            <ul className="max-h-48 divide-y overflow-auto rounded-lg border bg-muted/40 py-1">
              {items.map(it => (
                <li key={it.primary + (it.secondary ?? "")} className="flex flex-col gap-px px-3 py-1 font-mono">
                  <span className="text-ui font-medium break-all">{it.primary}</span>
                  {it.secondary && <span className="text-xs break-all text-muted-foreground">{it.secondary}</span>}
                </li>
              ))}
            </ul>
          )}
          {note && (
            <p className={tone === "danger" ? "text-sm font-medium text-danger" : tone === "warning" ? "text-sm font-medium text-warning" : "text-sm text-muted-foreground"}>
              {note}
            </p>
          )}
        </div>
      )}
    </Modal>
  )
}
