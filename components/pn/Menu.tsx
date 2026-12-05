"use client"

import { cloneElement, isValidElement, useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import Link from "next/link"
import { AnimatePresence, motion } from "motion/react"
import type { LucideIcon } from "lucide-react"
import { usePopover, type PopoverAlign, type PopoverSide } from "@/components/interior/popover"
import { mergeRefs } from "@/components/pn/Tip"
import { cn } from "@/lib/utils"

export type MenuItem = {
  label: React.ReactNode
  /** Second line under the label (e.g. "SIGKILL · force terminate"). */
  description?: React.ReactNode
  icon?: LucideIcon
  /** Extra icon classes, e.g. `text-warning`. Destructive items colour the icon already. */
  iconClassName?: string
  onSelect?: () => void
  /** Renders the item as a Next link instead of a button. */
  href?: string
  destructive?: boolean
  disabled?: boolean
}
export type MenuSeparator = { separator: true }
export type MenuHeading = { heading: React.ReactNode; className?: string }
export type MenuEntry = MenuItem | MenuSeparator | MenuHeading

const isSeparator = (e: MenuEntry): e is MenuSeparator => "separator" in e
const isHeading = (e: MenuEntry): e is MenuHeading => "heading" in e
const noopSubscribe = () => () => {}

type TriggerProps = {
  ref?: React.Ref<HTMLElement>
  onClick?: (e: React.MouseEvent<HTMLElement>) => void
  onKeyDown?: (e: React.KeyboardEvent<HTMLElement>) => void
}

/**
 * Action menu (replaces shadcn DropdownMenu), placed with interior `usePopover`.
 * `trigger` is any button element (e.g. `<Button variant="ghost" size="icon" aria-label="More actions" />`);
 * it gets aria-haspopup/expanded. Falsy entries in `items` are skipped, so `cond && {...}` works.
 * Keyboard: Enter/Space/ArrowDown open on the first item, ArrowUp on the last; arrows/Home/End move,
 * Enter/Space select, Escape closes and returns focus to the trigger, Tab closes.
 */
export function Menu({ trigger, items, label, side = "bottom", align = "end", className }: {
  trigger: React.ReactElement
  items: (MenuEntry | false | null | undefined | "" | 0)[]
  /** Accessible name of the menu, e.g. "Account menu". */
  label: string
  side?: PopoverSide
  align?: PopoverAlign
  /** Panel classes, typically a width such as `w-52`. */
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false)
  const start = useRef<"first" | "last">("first")
  const menuId = useId()
  const { anchorRef, floatingRef, panelRef } = usePopover<HTMLElement>({ open, side, align, offset: 6, arrowSize: 0 })
  const entries = items.filter((e): e is MenuEntry => !!e)

  const enabled = () =>
    Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])

  const close = useCallback((refocus: boolean) => {
    setOpen(false)
    if (refocus) anchorRef.current?.focus({ preventScroll: true })
  }, [anchorRef])

  // Focus the first (or last) enabled item once the panel is mounted.
  useEffect(() => {
    if (!open) return
    const list = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])
    const target = start.current === "last" ? list[list.length - 1] : list[0]
    ;(target ?? panelRef.current)?.focus({ preventScroll: true })
  }, [open, panelRef])

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (panelRef.current?.contains(t) || anchorRef.current?.contains(t)) return
      close(false)
    }
    document.addEventListener("pointerdown", onDown, true)
    return () => document.removeEventListener("pointerdown", onDown, true)
  }, [open, close, panelRef, anchorRef])

  const openAt = (where: "first" | "last") => { start.current = where; setOpen(true) }

  const onMenuKey = (e: React.KeyboardEvent) => {
    const list = enabled()
    const i = list.indexOf(document.activeElement as HTMLElement)
    const go = (n: number) => list[(n + list.length) % list.length]?.focus()
    if (e.key === "ArrowDown") { e.preventDefault(); go(i + 1) }
    else if (e.key === "ArrowUp") { e.preventDefault(); go(i < 0 ? -1 : i - 1) }
    else if (e.key === "Home") { e.preventDefault(); go(0) }
    else if (e.key === "End") { e.preventDefault(); go(-1) }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(true) }
    else if (e.key === "Tab") close(true) // back on the trigger first, so Tab continues from there
  }

  const select = (item: MenuItem) => {
    if (item.disabled) return
    close(true)
    item.onSelect?.()
  }

  const t = isValidElement<TriggerProps>(trigger) ? trigger : null
  const anchor = t && cloneElement(t, {
    ref: mergeRefs(anchorRef, t.props.ref),
    "aria-haspopup": "menu",
    "aria-expanded": open,
    "aria-controls": open ? menuId : undefined,
    onClick: (e: React.MouseEvent<HTMLElement>) => {
      t.props.onClick?.(e)
      if (open) close(false)
      else openAt("first")
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      t.props.onKeyDown?.(e)
      if (e.key === "ArrowDown") { e.preventDefault(); openAt("first") }
      else if (e.key === "ArrowUp") { e.preventDefault(); openAt("last") }
    },
  } as TriggerProps & Record<string, unknown>)

  const row = "flex w-full min-h-8 cursor-default items-center gap-2 rounded-md px-2 py-1 text-left text-sm outline-none select-none focus:bg-accent [&_svg]:size-4 [&_svg]:shrink-0"

  return (
    <>
      {anchor}
      {mounted && createPortal(
        <AnimatePresence>
          {open && (
            <div
              key="menu"
              ref={floatingRef}
              data-popover-layer
              className="fixed top-0 left-0 z-50"
              onBlurCapture={e => {
                const next = e.relatedTarget as Node | null
                if (next && !panelRef.current?.contains(next) && !anchorRef.current?.contains(next)) close(false)
              }}
            >
              <motion.div
                ref={panelRef}
                id={menuId}
                role="menu"
                aria-label={label}
                tabIndex={-1}
                onKeyDown={onMenuKey}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.1 } }}
                transition={{ duration: 0.14, ease: [0.23, 1, 0.32, 1] }}
                className={cn("min-w-40 rounded-lg border bg-popover p-1 text-popover-foreground shadow-pop outline-none", className)}
              >
                {entries.map((entry, i) => {
                  if (isSeparator(entry)) return <div key={i} role="separator" className="-mx-1 my-1 h-px bg-border" />
                  if (isHeading(entry)) {
                    return <div key={i} role="presentation" className={cn("truncate px-2 py-1 text-xs font-medium text-muted-foreground", entry.className)}>{entry.heading}</div>
                  }
                  const Icon = entry.icon
                  const body = (
                    <>
                      {Icon && <Icon aria-hidden className={cn(entry.destructive ? "text-danger" : "text-muted-foreground", entry.iconClassName)} />}
                      {entry.description ? (
                        <span className="flex min-w-0 flex-col">
                          <span className="font-medium">{entry.label}</span>
                          <span className="text-xs text-muted-foreground">{entry.description}</span>
                        </span>
                      ) : <span className="min-w-0 truncate">{entry.label}</span>}
                    </>
                  )
                  const cls = cn(row, entry.destructive && "text-danger focus:bg-danger/10", entry.disabled && "opacity-50")
                  const common = {
                    role: "menuitem" as const,
                    tabIndex: -1,
                    "aria-disabled": entry.disabled || undefined,
                    className: cls,
                    onPointerMove: (e: React.PointerEvent<HTMLElement>) => { if (!entry.disabled) e.currentTarget.focus({ preventScroll: true }) },
                    // Buttons handle Enter/Space natively; links only Enter, so Space clicks them.
                    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
                      if (e.key === " " && entry.href) { e.preventDefault(); e.currentTarget.click() }
                    },
                  }
                  return entry.href && !entry.disabled ? (
                    <Link key={i} href={entry.href} {...common} onClick={() => select(entry)}>{body}</Link>
                  ) : (
                    <button key={i} type="button" {...common} onClick={() => select(entry)}>{body}</button>
                  )
                })}
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  )
}
