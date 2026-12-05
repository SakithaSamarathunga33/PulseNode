"use client"

import { useRef, useState } from "react"
import { Loader2, Trash2 } from "lucide-react"
import { Modal } from "@/components/interior/modal"
import { HoldToConfirm } from "@/components/interior/hold-to-confirm"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/pn/Field"

/**
 * Permanent delete on interior `modal`: the project name has to be typed, then the
 * interior `hold-to-confirm` button is held (mouse, touch, Space or Enter) to delete.
 */
export function DeleteProjectDialog({ name, detail, loading, onConfirm, onClose }: {
  name: string
  detail?: string
  loading?: boolean
  onConfirm: () => void | Promise<void>
  onClose: () => void
}) {
  const [typed, setTyped] = useState("")
  const inputRef = useRef<HTMLInputElement>(null)
  const ok = typed === name
  const close = () => { if (!loading) onClose() }
  return (
    <Modal
      open
      onClose={close}
      closeOnEscape={!loading}
      closeOnBackdrop={!loading}
      initialFocusRef={inputRef}
      title={
        <span className="flex items-center gap-3">
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-danger/12 text-danger"><Trash2 className="size-4" /></span>
          Delete project?
        </span>
      }
      description="Containers, images and routes are removed, along with the project's deployment history. The repository is untouched."
      footer={
        <>
          <Button variant="outline" disabled={loading} onClick={close}>Cancel</Button>
          <HoldToConfirm className="h-8!" disabled={!ok || loading} confirmLabel="Deleting…" onConfirm={() => void onConfirm()}>
            <span className="inline-flex items-center gap-2">
              {loading && <Loader2 aria-hidden className="size-4 animate-spin" />}
              Hold to delete
            </span>
          </HoldToConfirm>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <ul className="divide-y rounded-lg border bg-muted/40 py-1">
          <li className="flex flex-col gap-px px-3 py-1 font-mono">
            <span className="text-ui font-medium break-all">{name}</span>
            {detail && <span className="text-xs break-all text-muted-foreground">{detail}</span>}
          </li>
        </ul>
        <p className="text-sm font-medium text-danger">This action cannot be undone.</p>
        <Field
          id="delete-project-confirm"
          label={`Type ${name} to confirm`}
          value={typed}
          onChange={setTyped}
          autoComplete="off"
          inputRef={inputRef}
        />
      </div>
    </Modal>
  )
}
