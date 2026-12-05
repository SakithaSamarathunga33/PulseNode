"use client"

import { cloneElement, isValidElement, useCallback, useEffect, useRef } from "react"
import { createPortal } from "react-dom"
import { motion } from "motion/react"
import { useTooltip } from "@/components/interior/tooltip-group"
import { usePopover, type PopoverAlign, type PopoverSide } from "@/components/interior/popover"
import { cn } from "@/lib/utils"

type Handler<E> = ((event: E) => void) | undefined
type TriggerProps = React.HTMLAttributes<HTMLElement> & { ref?: React.Ref<HTMLElement> }

function chain<E>(theirs: Handler<E>, ours: (event: E) => void) {
  return (event: E) => { theirs?.(event); ours(event) }
}

/** Assigns one node to several refs (callback or object). */
export function mergeRefs<T>(...refs: (React.Ref<T> | undefined)[]) {
  return (node: T | null) => {
    for (const ref of refs) {
      if (typeof ref === "function") ref(node)
      else if (ref) (ref as React.RefObject<T | null>).current = node
    }
  }
}

/**
 * Tooltip on any focusable element: `<Tip content="Refresh"><Button …/></Tip>`.
 * Timing comes from the interior `TooltipGroup` in Providers (moving between tips skips the delay);
 * the bubble is portalled and placed with interior `usePopover`, so overflow-hidden parents can't clip it.
 * Opens on hover and on keyboard focus, closes on Escape / pointer-down. The child must accept a ref
 * and pointer/focus handlers (Button, Link, span with tabIndex…); its own handlers keep running.
 */
export function Tip({ content, side = "top", align = "center", disabled, className, children }: {
  content: React.ReactNode
  side?: PopoverSide
  align?: PopoverAlign
  disabled?: boolean
  /** Bubble classes, e.g. `max-w-sm break-all font-mono`. */
  className?: string
  children: React.ReactElement
}) {
  const off = disabled || content == null || content === ""
  const { open, tooltipId, triggerProps } = useTooltip({ disabled: off, track: false })
  const shown = open && !off
  const dismiss = useRef(triggerProps.onKeyDown)
  dismiss.current = triggerProps.onKeyDown
  // WCAG 1.4.13: Escape hides a hover-opened tip even when the trigger doesn't have focus.
  useEffect(() => {
    if (!shown) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss.current({ key: "Escape" } as React.KeyboardEvent<HTMLElement>)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [shown])
  const { anchorRef, floatingRef, panelRef } = usePopover<HTMLElement>({ open: shown, side, align, offset: 6, arrowSize: 0 })
  const child = isValidElement<TriggerProps>(children) ? children : null
  const childRef = child?.props.ref
  const ref = useCallback((node: HTMLElement | null) => mergeRefs(anchorRef, childRef)(node), [anchorRef, childRef])
  if (!child) return children

  const p = child.props
  const described = [p["aria-describedby"], shown ? tooltipId : null].filter(Boolean).join(" ")
  const trigger = cloneElement(child, {
    ref,
    "aria-describedby": described || undefined,
    onPointerEnter: chain(p.onPointerEnter, triggerProps.onPointerEnter),
    onPointerLeave: chain(p.onPointerLeave, triggerProps.onPointerLeave),
    onPointerDown: chain(p.onPointerDown, triggerProps.onPointerDown),
    onPointerCancel: chain(p.onPointerCancel, triggerProps.onPointerCancel),
    onFocus: chain(p.onFocus, triggerProps.onFocus),
    onBlur: chain(p.onBlur, triggerProps.onBlur),
    onKeyDown: chain(p.onKeyDown, triggerProps.onKeyDown),
  })

  return (
    <>
      {trigger}
      {shown && createPortal(
        <div ref={floatingRef} className="pointer-events-none fixed top-0 left-0 z-50">
          <motion.div
            ref={panelRef}
            role="tooltip"
            id={tooltipId}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.12, ease: [0.23, 1, 0.32, 1] }}
            className="w-max rounded-md border bg-popover px-2 py-1 text-xs font-medium text-popover-foreground shadow-pop"
          >
            {/* usePopover writes an inline max-width on the panel, so the width limit lives on this inner box. */}
            <div className={cn("max-w-xs", className)}>{content}</div>
          </motion.div>
        </div>,
        document.body,
      )}
    </>
  )
}
