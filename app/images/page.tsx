"use client"

import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import { toast } from "sonner"
import { nodeApi } from "@/lib/api"
import type { DockerImage } from "@/lib/types"
import { useTimeouts } from "@/lib/use-timeouts"
import { PageHeader, PageBody } from "@/components/pn/PageHeader"
import { SearchInput } from "@/components/pn/SearchInput"
import { EmptyState } from "@/components/pn/EmptyState"
import { SummaryStrip } from "@/components/pn/SummaryStrip"
import { ConfirmDialog } from "@/components/pn/ConfirmDialog"
import {
  ImageCards, ImageTable, fmtMb, parseMb, shortDigest, sortValue, type Sort, type SortKey,
} from "@/components/images/ImageParts"
import { ImageCharts } from "@/components/images/ImageCharts"
import { Banner } from "@/components/pn/Banner"
import { Field } from "@/components/pn/Field"
import { Modal } from "@/components/interior/modal"
import { SkeletonSwap } from "@/components/interior/skeleton-swap"
import { Button } from "@/components/ui/button"
import {
  Check, Download, HardDrive, Layers, Loader2, PackageSearch, RefreshCw, ShieldAlert, Trash2,
} from "lucide-react"

const PULL_EXAMPLES = ["nginx:latest", "postgres:16-alpine", "redis:7-alpine"]

export default function ImagesPage() {
  const [search, setSearch] = useState("")
  const [unusedOnly, setUnusedOnly] = useState(false)
  const [sort, setSort] = useState<Sort>({ key: "size", dir: -1 })
  const [images, setImages] = useState<DockerImage[]>([])
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [pruneOpen, setPruneOpen] = useState(false)
  const [pruning, setPruning] = useState(false)
  const [pullOpen, setPullOpen] = useState(false)
  const [pullImage, setPullImage] = useState("")
  const [pulling, setPulling] = useState(false)
  const [pullError, setPullError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const pullRef = useRef<HTMLInputElement>(null)
  const later = useTimeouts()

  const fetchImages = useCallback(() => {
    nodeApi.get<DockerImage[]>("/api/docker/images")
      .then(({ data }) => { setImages(Array.isArray(data) ? data : []); setLoadError(false) })
      .catch(() => setLoadError(true))
      .finally(() => setLoaded(true))
  }, [])

  useEffect(() => { fetchImages() }, [fetchImages])

  // "/" focuses the search box (unless you are already typing somewhere).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return
      e.preventDefault()
      searchRef.current?.focus()
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  const handlePrune = useCallback(async () => {
    setPruning(true)
    try {
      const res = await nodeApi.post<{ reclaimedMB: string }>("/api/docker/images/prune")
      toast.success(`Pruned unused images · ${res.reclaimedMB} MB reclaimed`)
      setPruneOpen(false)
      fetchImages()
    } catch (e: unknown) {
      toast.error(`Error: ${e instanceof Error ? e.message : "prune failed"}`)
    } finally {
      setPruning(false)
    }
  }, [fetchImages])

  const handlePull = useCallback(async () => {
    const ref = pullImage.trim()
    if (!ref) return
    setPulling(true)
    setPullError(null)
    try {
      await nodeApi.post("/api/docker/pull", { image: ref })
      toast.success(`Pulled ${ref} successfully`)
      fetchImages()
      setPullOpen(false)
    } catch (e: unknown) {
      setPullError(e instanceof Error ? e.message : "pull failed")
    } finally {
      setPulling(false)
    }
  }, [pullImage, fetchImages])

  useEffect(() => {
    if (!pullOpen) { setPullImage(""); setPullError(null); setPulling(false) }
  }, [pullOpen])

  const copyDigest = useCallback((id: string) => {
    navigator.clipboard?.writeText(id).then(
      () => { setCopied(id); toast.success("Digest copied"); later(() => setCopied(c => (c === id ? null : c)), 1500) },
      () => toast.error("Could not copy"),
    )
  }, [later])

  const onSort = (key: SortKey) =>
    setSort(s => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === "repo" ? 1 : -1 }))

  const stats = useMemo(() => {
    const totalMb = images.reduce((s, i) => s + parseMb(i.size), 0)
    const unused = images.filter(i => i.used === 0)
    const vt = images.reduce(
      (a, i) => ({ crit: a.crit + i.vulns.crit, high: a.high + i.vulns.high, med: a.med + i.vulns.med, low: a.low + i.vulns.low }),
      { crit: 0, high: 0, med: 0, low: 0 },
    )
    const layers = images.map(i => i.layers)
    return {
      totalMb, unused,
      reclaimMb: unused.reduce((s, i) => s + parseMb(i.size), 0),
      vt, findings: vt.crit + vt.high + vt.med + vt.low,
      avgLayers: layers.length ? layers.reduce((a, b) => a + b, 0) / layers.length : 0,
      maxLayers: layers.length ? Math.max(...layers) : 0,
    }
  }, [images])

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const get = sortValue[sort.key]
    return images
      .filter(i => (!unusedOnly || i.used === 0) && (!q || `${i.repo}:${i.tag}`.toLowerCase().includes(q)))
      .sort((a, b) => { const x = get(a), y = get(b); return (x > y ? 1 : x < y ? -1 : 0) * sort.dir })
  }, [images, search, unusedOnly, sort])

  const { totalMb, unused, reclaimMb, vt, findings, avgLayers, maxLayers } = stats

  return (
    <>
      <PageHeader
        icon={Layers}
        title="Images"
        description={`${images.length} images · ${fmtMb(totalMb)} · ${unused.length} unused`}
        actions={
          <>
            <Button variant="outline" onClick={() => setPruneOpen(true)} disabled={pruning || unused.length === 0}>
              <Trash2 className="size-4" />Prune unused
            </Button>
            <Button onClick={() => setPullOpen(true)}>
              <Download className="size-4" />Pull image
            </Button>
          </>
        }
      />
      <PageBody>
        {loadError && (
          <Banner
            tone="danger" title="Could not load images"
            action={<Button size="sm" variant="outline" onClick={fetchImages}><RefreshCw className="size-3.5" />Retry</Button>}
          >
            The Docker API did not respond. The list may be out of date.
          </Banner>
        )}

        <SkeletonSwap ready={loaded} className="h-auto! overflow-visible!" lines={2} lineHeight={56} barHeight={40}>
          <SummaryStrip
            items={[
              { label: "Total", icon: Layers, value: images.length, unit: "images", meta: `${unused.length} unused` },
              { label: "Disk", icon: HardDrive, value: (totalMb / 1024).toFixed(2), unit: "GB", meta: `${(reclaimMb / 1024).toFixed(2)} GB reclaimable` },
              { label: "Vulnerabilities", icon: ShieldAlert, value: findings, unit: "findings", meta: `${vt.crit} critical · ${vt.high} high`, tone: vt.crit > 0 ? "bad" : vt.high > 0 ? "warn" : undefined },
              { label: "Average layers", icon: Layers, value: avgLayers.toFixed(1), unit: "per image", meta: `max ${maxLayers}` },
            ]}
          />
        </SkeletonSwap>

        <SkeletonSwap ready={loaded} className="h-auto! overflow-visible!" lines={4} lineHeight={56} barHeight={40}>
          {loaded && images.length > 0 && <ImageCharts images={images} />}
        </SkeletonSwap>

        <section aria-label="Image list" className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput
              ref={searchRef}
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search repository or tag"
              aria-label="Search images"
              className="max-w-[320px]"
            />
            <Button
              variant={unusedOnly ? "secondary" : "outline"} aria-pressed={unusedOnly}
              onClick={() => setUnusedOnly(v => !v)}
            >
              {unusedOnly && <Check className="size-3.5" />}Unused only
            </Button>
            <span className="ml-auto text-xs text-muted-foreground">{rows.length} shown</span>
          </div>

          <SkeletonSwap ready={loaded} className="h-auto! overflow-visible!" lines={5} lineHeight={44} barHeight={28} label="Images">
          {!loaded ? null : rows.length === 0 ? (
            <EmptyState
              icon={PackageSearch}
              title={images.length === 0 ? "No images yet" : "No images match the current filter"}
              description={images.length === 0 ? "Pull an image to get started." : "Try a different repository or tag, or clear “Unused only”."}
              action={images.length === 0 ? <Button onClick={() => setPullOpen(true)}>Pull image</Button> : undefined}
            />
          ) : (
            <>
              <div className="md:hidden"><ImageCards rows={rows} copied={copied} onCopy={copyDigest} /></div>
              <div className="hidden overflow-x-auto md:block">
                <ImageTable rows={rows} copied={copied} onCopy={copyDigest} sort={sort} onSort={onSort} />
              </div>
            </>
          )}
          </SkeletonSwap>
        </section>
      </PageBody>

      <ConfirmDialog
        open={pruneOpen}
        onOpenChange={setPruneOpen}
        title={`Prune ${unused.length} unused image${unused.length === 1 ? "" : "s"}?`}
        icon={Trash2}
        items={unused.map(i => ({ primary: `${i.repo}:${i.tag}`, secondary: `${i.size} · ${shortDigest(i.id)}` }))}
        note={`Frees about ${fmtMb(reclaimMb)}. This action cannot be undone.`}
        confirmLabel="Prune images"
        loading={pruning}
        onConfirm={handlePrune}
      />

      <Modal
        open={pullOpen}
        onClose={() => { if (!pulling) setPullOpen(false) }}
        closeOnEscape={!pulling}
        closeOnBackdrop={!pulling}
        initialFocusRef={pullRef}
        title={<span className="flex items-center gap-2"><Download className="size-4" />Pull image</span>}
        description="Enter a full image reference to pull onto this host."
        footer={
          <>
            <Button variant="outline" disabled={pulling} onClick={() => setPullOpen(false)}>Cancel</Button>
            <Button onClick={handlePull} disabled={pulling || !pullImage.trim()}>
              {pulling && <Loader2 className="size-4 animate-spin" />}
              {pulling ? "Pulling…" : "Pull"}
            </Button>
          </>
        }
      >
        {/* A form so Enter in the field pulls, like the old onKeyDown handler. */}
        <form className="space-y-3" onSubmit={e => { e.preventDefault(); handlePull() }}>
          <Field
            label="Image reference"
            name="image"
            autoComplete="off"
            inputRef={pullRef}
            value={pullImage}
            disabled={pulling}
            onChange={setPullImage}
            hint="e.g. node:20-alpine or ghcr.io/org/app:tag"
            error={pullError}
          />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Examples:</span>
            {PULL_EXAMPLES.map(ex => (
              <button
                key={ex} type="button" disabled={pulling} onClick={() => setPullImage(ex)}
                className="rounded-md border bg-muted px-2 py-0.5 font-mono text-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                {ex}
              </button>
            ))}
          </div>
          {pulling && (
            <p className="flex items-center gap-2 text-xs break-all text-muted-foreground" role="status">
              <Loader2 className="size-3.5 shrink-0 animate-spin" />Pulling {pullImage.trim()} — large images can take a minute.
            </p>
          )}
        </form>
      </Modal>
    </>
  )
}
