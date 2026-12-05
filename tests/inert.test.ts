import { describe, expect, it } from "vitest"
import { inertSiblings } from "@/components/interior/inert"

/** Just enough of Element for inertSiblings (the suite runs in node, without a DOM). */
function el(name: string, opts: { inert?: boolean; toaster?: boolean } = {}) {
  const attrs = new Set<string>(opts.inert ? ["inert"] : [])
  const node = {
    name,
    children: [] as unknown[],
    contains: (other: unknown) => other === node,
    matches: () => !!opts.toaster,
    hasAttribute: (a: string) => attrs.has(a),
    setAttribute: (a: string) => { attrs.add(a) },
    removeAttribute: (a: string) => { attrs.delete(a) },
  }
  return node
}

function setup() {
  const app = el("app"), toaster = el("toaster", { toaster: true }), pre = el("pre", { inert: true })
  const modalA = el("modalA"), modalB = el("modalB")
  const body = { children: [app, toaster, pre, modalA, modalB] } as unknown as Element
  return { app, toaster, pre, modalA, modalB, body }
}
const asEl = (x: unknown) => x as Element

describe("inertSiblings", () => {
  it("makes siblings inert except the kept layer and the toaster", () => {
    const { app, toaster, modalA, modalB, body } = setup()
    const release = inertSiblings(asEl(modalA), body)
    expect(app.hasAttribute("inert")).toBe(true)
    expect(modalB.hasAttribute("inert")).toBe(true)
    expect(modalA.hasAttribute("inert")).toBe(false)
    expect(toaster.hasAttribute("inert")).toBe(false)
    release()
    expect(app.hasAttribute("inert")).toBe(false)
  })

  it("keeps the app inert until the last of two overlapping layers closes, in either order", () => {
    const { app, modalA, modalB, body } = setup()
    const releaseA = inertSiblings(asEl(modalA), body)
    const releaseB = inertSiblings(asEl(modalB), body)
    releaseA() // the first layer closes while the second is still open
    expect(app.hasAttribute("inert")).toBe(true)
    expect(modalA.hasAttribute("inert")).toBe(true)
    releaseB()
    expect(app.hasAttribute("inert")).toBe(false)
    expect(modalA.hasAttribute("inert")).toBe(false)
  })

  it("leaves an element that was already inert inert", () => {
    const { pre, modalA, body } = setup()
    inertSiblings(asEl(modalA), body)()
    expect(pre.hasAttribute("inert")).toBe(true)
  })
})
