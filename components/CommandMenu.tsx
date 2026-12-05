"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { AnimatePresence, motion } from "motion/react"
import { CommandPalette, type CommandItem } from "@/components/interior/command-palette"
import { useModal } from "@/components/interior/modal"
import { NAV_GROUPS, SETTINGS_ITEM } from "@/lib/nav"

type Ctx = { open: (query?: string) => void }
const Ctx = createContext<Ctx>({ open: () => {} })
export const useCommandMenu = () => useContext(Ctx)

type Entry = CommandItem & { run: () => void }

/** Modal shell (interior `useModal`: focus trap, Escape, backdrop, focus return) around the interior palette. */
function PaletteDialog({ open, onClose, query, entries }: {
  open: boolean
  onClose: () => void
  query: string
  entries: Entry[]
}) {
  const { target, titleId, overlayProps, panelProps } = useModal({ open, onClose })
  if (!target) return null
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="palette"
          {...overlayProps}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.12 } }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]"
        >
          <div aria-hidden className="absolute inset-0 bg-background/70 backdrop-blur-sm" />
          <motion.div
            {...panelProps}
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 36, mass: 0.9 }}
            className="relative flex w-full max-w-[540px] justify-center outline-none"
          >
            <h2 id={titleId} className="sr-only">Search pages and actions</h2>
            <CommandPalette
              items={entries}
              initialQuery={query}
              onSelect={item => entries.find(e => e.id === item.id)?.run()}
              onDismiss={onClose}
              label="Search pages and actions"
              placeholder="Search pages and actions…"
              emptyLabel="Nothing found."
              maxRows={8}
              className="w-full"
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    target,
  )
}

/** ⌘K / Ctrl+K palette: jump to any page, create a project, switch theme. `open(query)` opens it pre-filled. */
export function CommandMenuProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState({ open: false, query: "" })
  const router = useRouter()
  const { setTheme } = useTheme()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setState(s => ({ open: !s.open, query: "" }))
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  const close = useCallback(() => setState(s => ({ ...s, open: false })), [])

  const entries = useMemo<Entry[]>(() => {
    const act = (fn: () => void) => () => { close(); fn() }
    const go = (href: string) => act(() => router.push(href))
    const pages = [...NAV_GROUPS, { label: "System", items: [SETTINGS_ITEM] }].flatMap(group =>
      group.items.map(item => ({
        id: `page:${item.href}`,
        label: item.label,
        hint: group.label,
        keywords: [...item.keywords, item.description].join(" "),
        run: go(item.href),
      })),
    )
    return [
      { id: "new-project", label: "New project", hint: "Action", keywords: "deploy create new project", run: go("/projects/new") },
      { id: "refresh", label: "Refresh page", hint: "Action", keywords: "reload", run: act(() => window.location.reload()) },
      { id: "theme-light", label: "Light theme", hint: "Action", keywords: "theme", run: act(() => setTheme("light")) },
      { id: "theme-dark", label: "Dark theme", hint: "Action", keywords: "theme", run: act(() => setTheme("dark")) },
      { id: "theme-system", label: "System theme", hint: "Action", keywords: "theme", run: act(() => setTheme("system")) },
      ...pages,
      // The sidebar owns its Ctrl+B handler on window; replay that shortcut rather than reaching into its context.
      { id: "toggle-sidebar", label: "Collapse or expand the sidebar", hint: "Tip", keywords: "sidebar collapse", shortcut: ["Ctrl", "B"],
        run: act(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "b", ctrlKey: true }))) },
    ]
  }, [router, setTheme, close])

  const value = useMemo<Ctx>(() => ({ open: (query = "") => setState({ open: true, query }) }), [])

  return (
    <Ctx.Provider value={value}>
      {children}
      <PaletteDialog open={state.open} onClose={close} query={state.query} entries={entries} />
    </Ctx.Provider>
  )
}
