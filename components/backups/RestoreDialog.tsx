"use client"

import { useRef, useState } from "react"
import { ArchiveRestore, Loader2 } from "lucide-react"
import { Modal } from "@/components/interior/modal"
import { HoldToConfirm } from "@/components/interior/hold-to-confirm"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/pn/Field"
import { absTime, fmtSize, targetText, type HistoryEntry } from "./shared"

/** Restoring overwrites the live database: the user must type its name, then hold the button to confirm. */
export function RestoreDialog({ entry, busy, onConfirm, onClose }: {
  entry: HistoryEntry; busy: boolean; onConfirm: () => void | Promise<void>; onClose: () => void
}) {
  const name = entry.targetName || entry.target.replace(/^db:/, "")
  const [typed, setTyped] = useState("")
  const cancelRef = useRef<HTMLButtonElement>(null)
  const ok = typed === name
  const close = () => { if (!busy) onClose() }
  return (
    <Modal
      open
      onClose={close}
      showClose={!busy}
      initialFocusRef={cancelRef}
      title={
        <span className="flex items-center gap-3">
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-warning/12 text-warning"><ArchiveRestore className="size-4" /></span>
          Restore this backup?
        </span>
      }
      description={`The database is replaced by the backup. Everything written since ${absTime(entry.startedAt)} is lost.`}
      footer={
        <>
          <Button ref={cancelRef} variant="outline" disabled={busy} onClick={close}>Cancel</Button>
          <HoldToConfirm className="h-8!" disabled={!ok || busy} confirmLabel="Restoring" onConfirm={() => void onConfirm()}>
            <span className="inline-flex items-center gap-2">
              {busy && <Loader2 aria-hidden className="size-4 animate-spin" />} Restore database
            </span>
          </HoldToConfirm>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <ul className="divide-y rounded-lg border bg-muted/40 py-1">
          <li className="flex flex-col gap-px px-3 py-1 font-mono">
            <span className="text-ui font-medium break-all">{targetText(entry.target, entry.targetName)}</span>
            <span className="text-xs break-all text-muted-foreground">{entry.scheduleName} · {absTime(entry.startedAt)} · {fmtSize(entry.sizeBytes)}{entry.encrypted ? " · encrypted" : ""}</span>
          </li>
        </ul>
        <p className="text-sm font-medium text-warning">This replaces the live data and cannot be undone.</p>
        <Field label={`Type ${name} to confirm`} value={typed} onChange={setTyped} autoComplete="off" name="restore-confirm" />
      </div>
    </Modal>
  )
}
