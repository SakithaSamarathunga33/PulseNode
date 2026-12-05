// Shared, ref-counted `inert` for Modal and Drawer. Each layer used to save and restore its siblings'
// `inert` on its own, so two overlapping layers closed in the "wrong" order left the app inert forever.

type Entry = { count: number; wasInert: boolean }
const entries = new Map<Element, Entry>()

/** The sonner toaster stays usable under a dialog (toasts can carry actions and a close button). */
const KEEP_LIVE = 'section[aria-label^="Notifications"], [data-sonner-toaster]'

/**
 * Makes every child of `parent` inert except the one that is or contains `keep` (and the toaster).
 * Returns the release function; an element is restored only when the last layer holding it lets go,
 * and never if it was already inert before any layer touched it.
 */
export function inertSiblings(keep: Element, parent: Element): () => void {
  const held: Element[] = []
  for (const child of Array.from(parent.children)) {
    if (child === keep || child.contains(keep) || child.matches(KEEP_LIVE)) continue
    const entry = entries.get(child)
    if (entry) entry.count += 1
    else {
      entries.set(child, { count: 1, wasInert: child.hasAttribute("inert") })
      child.setAttribute("inert", "")
    }
    held.push(child)
  }
  return () => {
    for (const child of held) {
      const entry = entries.get(child)
      if (!entry) continue
      entry.count -= 1
      if (entry.count > 0) continue
      entries.delete(child)
      if (!entry.wasInert) child.removeAttribute("inert")
    }
  }
}
