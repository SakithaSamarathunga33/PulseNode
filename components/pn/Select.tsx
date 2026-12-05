"use client"

import { useLayoutEffect, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import { Check, ChevronDown } from "lucide-react"
import { useDropdown, type DropdownItem } from "@/components/interior/dropdown"
import { usePopover } from "@/components/interior/popover"
import { mergeRefs } from "@/components/pn/Tip"
import { cn } from "@/lib/utils"

const noopSubscribe = () => () => {}

/**
 * The app's one value picker (replaces shadcn Select) on the interior `dropdown` hook. The ready-made interior
 * `Dropdown` always shows its label on the trigger; a select has to show the chosen value, so this
 * renders its own h-8 trigger and list. The list is portalled and placed with interior `usePopover` (like `Menu`),
 * so a Modal's or table's overflow can't clip it. Escape closes the list without also closing a surrounding Modal.
 *   <Select label="Severity" items={[{ value: "all", label: "All severities" }, …]} value={v} onChange={setV} />
 */
export function Select<V extends string>({ items, value, onChange, label, id, className, placeholder = "Select…", disabled, mono }: {
  items: (DropdownItem & { value: V })[]
  value: V
  onChange: (value: V) => void
  /** Accessible name, e.g. "Severity". Announced together with the selected value. */
  label: string
  id?: string
  className?: string
  /** Shown on the trigger when `value` matches no item. */
  placeholder?: string
  disabled?: boolean
  /** Monospace values (branches, ids). */
  mono?: boolean
}) {
  const { open, activeIndex, selectedIndex, selectedItem, rootRef, triggerProps, listProps, getItemProps } =
    useDropdown({ items, value, onChange: v => onChange(v as V), disabled })
  const shown = selectedItem?.label ?? placeholder
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false)
  const { anchorRef, floatingRef, panelRef } = usePopover<HTMLButtonElement>({ open, side: "bottom", align: "start", offset: 4, arrowSize: 0 })

  // The list is at least as wide as the trigger, as it was when it lived under it.
  useLayoutEffect(() => {
    if (open && panelRef.current && anchorRef.current) panelRef.current.style.minWidth = `${anchorRef.current.offsetWidth}px`
  }, [open, panelRef, anchorRef])

  return (
    <div
      ref={rootRef}
      className={cn("relative min-w-0", className)}
      // The list handles Escape itself; stop it here so a Modal's document listener doesn't close too.
      onKeyDown={e => { if (e.key === "Escape" && open) e.stopPropagation() }}
    >
      <button
        {...triggerProps}
        ref={mergeRefs(triggerProps.ref, anchorRef)}
        id={id}
        aria-label={`${label}: ${shown}`}
        className="flex h-8 w-full items-center gap-2 rounded-lg border border-input bg-transparent px-3 text-left text-sm outline-none hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
      >
        <span className={cn("min-w-0 flex-1 truncate", !selectedItem && "text-muted-foreground", mono && "font-mono text-xs")}>{shown}</span>
        <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && mounted && createPortal(
        // data-popover-layer: a Modal lets focus move here instead of pulling it back to the dialog.
        <div ref={floatingRef} data-popover-layer className="fixed top-0 left-0 z-50"><div ref={panelRef}>
          <ul
          {...listProps}
          aria-label={label}
          className="max-h-60 min-w-full overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-pop outline-none"
        >
          {items.map((item, i) => (
            <li
              key={item.value}
              {...getItemProps(i)}
              className={cn(
                "flex h-8 cursor-default items-center gap-2 rounded-md px-2 text-sm whitespace-nowrap select-none",
                i === activeIndex && !item.disabled && "bg-accent",
                item.disabled && "opacity-50",
              )}
            >
              <span className={cn("min-w-0 flex-1 truncate", mono && "font-mono text-xs")}>{item.label}</span>
              {item.hint && <span className="text-xs text-muted-foreground">{item.hint}</span>}
              <Check aria-hidden className={cn("size-4 shrink-0", i === selectedIndex ? "opacity-100" : "opacity-0")} />
            </li>
          ))}
          </ul>
        </div></div>,
        document.body,
      )}
    </div>
  )
}
