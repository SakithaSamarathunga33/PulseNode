"use client"

import { useEffect, useState } from "react"
import { Loader2, RotateCcw } from "lucide-react"
import { Modal } from "@/components/interior/modal"
import { Select } from "@/components/pn/Select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Banner } from "@/components/pn/Banner"
import { ConfirmDialog } from "@/components/pn/ConfirmDialog"
import { nodeApi, API_BASE } from "@/lib/api"
import type { Database, DbSchemaResult } from "@/lib/types"
import { Truncate } from "@/components/pn/Truncate"

const DEFAULT = "__default__"

export function RestoreDialog({ db, onClose }: { db: Database; onClose: () => void }) {
  const [dbs,     setDbs]     = useState<string[]>([])
  const [selDb,   setSelDb]   = useState("")
  const [file,    setFile]    = useState<File | null>(null)
  const [loading, setLoading] = useState(false)
  const [error,   setError]   = useState("")
  const [output,  setOutput]  = useState("")
  const [done,    setDone]    = useState(false)
  const [confirming, setConfirming] = useState(false)
  const isRedis = db.engine?.toLowerCase() === "redis"

  useEffect(() => {
    nodeApi.get<DbSchemaResult>(`/api/database/${db.name}/schema`)
      .then(({ data }) => setDbs(data.databases ?? []))
      .catch(() => {})
  }, [db.name])

  const restore = async () => {
    if (!file) return
    setLoading(true); setError(""); setOutput("")
    try {
      const form = new FormData()
      form.append("file", file)
      if (selDb) form.append("database", selDb)
      const r = await fetch(`${API_BASE}/api/database/${encodeURIComponent(db.name)}/restore`, { method: "POST", body: form })
      const d = await r.json()
      if (!r.ok) { setError(d.error + (d.output ? "\n" + d.output : "")); return }
      setOutput(d.output || "Restore complete.")
      setDone(true)
    } catch (err) { setError(String(err)) }
    finally { setLoading(false) }
  }

  return (
    <>
    <Modal
      open
      onClose={() => { if (!loading) onClose() }}
      showClose={!loading}
      maxWidth={448}
      maxHeight="90vh"
      title={<span className="flex items-center gap-2"><RotateCcw className="size-4 text-[var(--hue,var(--primary))]" /> Restore</span>}
      description={<>Restore a backup file into <span className="font-mono text-foreground">{db.name}</span>. Existing data may be overwritten.</>}
      footer={done ? (
        <Button onClick={onClose}>Done</Button>
      ) : (
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button onClick={() => setConfirming(true)} disabled={!file || loading}>
            {loading ? <><Loader2 className="animate-spin" /> Restoring…</> : <><RotateCcw /> Restore</>}
          </Button>
        </>
      )}
    >
      <div className="flex flex-col gap-4">
        {isRedis && (
          <Banner tone="warning" role="status">Redis restore will stop the container, replace dump.rdb, then restart it.</Banner>
        )}

        {!done && (
          <div className="space-y-3">
            {dbs.length > 1 && !isRedis && (
              <div className="space-y-1.5">
                <span aria-hidden className="block text-sm font-medium">Target database</span>
                <Select
                  label="Target database"
                  value={selDb || DEFAULT}
                  onChange={v => setSelDb(v === DEFAULT ? "" : v)}
                  items={[{ value: DEFAULT, label: "Default database" }, ...dbs.map(d => ({ value: d, label: d }))]}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <label htmlFor="restore-file" className="block text-sm font-medium">
                Backup file <span className="font-normal text-muted-foreground">(.sql · .archive · .rdb)</span>
              </label>
              <Input
                id="restore-file"
                type="file"
                accept=".sql,.archive,.rdb,.dump,.gz"
                onChange={e => setFile(e.target.files?.[0] ?? null)}
                className="h-auto py-1.5 text-xs"
              />
              {file && (
                <p className="flex gap-1 text-xs tabular-nums text-muted-foreground">
                  <Truncate mono text={file.name} />
                  <span className="shrink-0 font-mono">· {(file.size / 1024 / 1024).toFixed(2)} MB</span>
                </p>
              )}
            </div>
          </div>
        )}

        {error && (
          <Banner tone="danger"><pre className="whitespace-pre-wrap font-mono text-xs">{error}</pre></Banner>
        )}

        {done && (
          <Banner tone="success" role="status" title="Restore complete">
            {output && <pre className="max-h-24 overflow-y-auto whitespace-pre-wrap font-mono text-xs text-muted-foreground">{output.slice(0, 400)}</pre>}
          </Banner>
        )}
      </div>
    </Modal>
    <ConfirmDialog
      open={confirming}
      onOpenChange={setConfirming}
      icon={RotateCcw}
      tone="danger"
      title={`Restore ${db.name}?`}
      items={[{ primary: `${db.name}${selDb ? ` · ${selDb}` : ""}`, secondary: file ? `from ${file.name}` : undefined }]}
      note="Existing data in the target is replaced. This action cannot be undone."
      confirmLabel="Restore"
      onConfirm={() => { setConfirming(false); void restore() }}
    />
    </>
  )
}
