"use client"

import { useRef, useState } from "react"
import { Trash2 } from "lucide-react"
import { Modal } from "@/components/interior/modal"
import { HoldToConfirm } from "@/components/interior/hold-to-confirm"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/pn/Field"
import type { Database } from "@/lib/types"

/** Permanent delete: the user must type the database name, then hold the button to confirm. */
export function DeleteDialog({ db, onConfirm, onClose }: {
  db: Database; onConfirm: () => void; onClose: () => void
}) {
  const [typed, setTyped] = useState("")
  const cancelRef = useRef<HTMLButtonElement>(null)
  const ok = typed === db.name
  return (
    <Modal
      open
      onClose={onClose}
      initialFocusRef={cancelRef}
      title={
        <span className="flex items-center gap-3">
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-danger/12 text-danger"><Trash2 className="size-4" /></span>
          Delete database?
        </span>
      }
      description="The container and all its data will be permanently removed."
      footer={
        <>
          <Button ref={cancelRef} variant="outline" onClick={onClose}>Cancel</Button>
          <HoldToConfirm className="h-8!" disabled={!ok} confirmLabel="Deleting" onConfirm={() => { onConfirm(); onClose() }}>
            Delete database
          </HoldToConfirm>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <ul className="divide-y rounded-lg border bg-muted/40 py-1">
          <li className="flex flex-col gap-px px-3 py-1 font-mono">
            <span className="text-ui font-medium break-all">{db.name}</span>
            <span className="text-xs break-all text-muted-foreground">
              {db.engine}{db.version ? ` ${db.version}` : ""} · {db.size} · {db.host}:{db.port}
            </span>
          </li>
        </ul>
        <p className="text-sm font-medium text-danger">This action cannot be undone.</p>
        <Field
          label={`Type ${db.name} to confirm`}
          value={typed}
          onChange={setTyped}
          autoComplete="off"
          name="delete-db-confirm"
        />
      </div>
    </Modal>
  )
}
