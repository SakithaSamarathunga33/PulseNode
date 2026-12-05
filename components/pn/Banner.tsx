"use client"

import { AlertCircle, CheckCircle2, Info, TriangleAlert, type LucideIcon } from "lucide-react"
import { CollapsibleBanner } from "@/components/interior/collapsible-banner"
import { cn } from "@/lib/utils"

export type BannerTone = "info" | "success" | "warning" | "danger" | "neutral"

const TONE: Record<BannerTone, { icon: LucideIcon; ink: string; edge: string }> = {
  info: { icon: Info, ink: "text-info", edge: "border-info/35!" },
  success: { icon: CheckCircle2, ink: "text-success", edge: "border-success/35!" },
  warning: { icon: TriangleAlert, ink: "text-warning", edge: "border-warning/40!" },
  danger: { icon: AlertCircle, ink: "text-danger", edge: "border-danger/40!" },
  neutral: { icon: Info, ink: "text-muted-foreground", edge: "" },
}

/**
 * Page-level notice (replaces shadcn Alert), built on interior `collapsible-banner`.
 *   <Banner tone="danger" title="Could not load images" action={<Button …>Retry</Button>}>The Docker API did not respond.</Banner>
 *   <Banner tone="danger">{error}</Banner>           // no title: the message is the headline
 * With a title and a body the title folds the body (Escape folds too). Tone always comes with an icon,
 * never colour alone. Danger banners are announced (role="alert") unless `role` says otherwise.
 */
export function Banner({
  tone = "info", title, children, action, icon: Icon, dismissible = false, onDismiss, role, className,
}: {
  tone?: BannerTone
  title?: React.ReactNode
  /** Description / body. Without a title it becomes the headline. */
  children?: React.ReactNode
  /** Buttons under the body (e.g. Retry). */
  action?: React.ReactNode
  /** Overrides the tone's default icon. */
  icon?: LucideIcon
  dismissible?: boolean
  onDismiss?: () => void
  role?: "alert" | "status" | "none"
  className?: string
}) {
  const t = TONE[tone]
  const Glyph = Icon ?? t.icon
  const headline = title ?? children
  const body = title != null && children != null
    ? <div className="text-ui leading-relaxed text-muted-foreground">{children}</div>
    : undefined
  const live = role ?? (tone === "danger" ? "alert" : "none")
  return (
    <div role={live === "none" ? undefined : live}>
      <CollapsibleBanner
        title={headline}
        icon={<Glyph aria-hidden className={cn("size-4", t.ink)} />}
        action={action}
        dismissible={dismissible}
        onDismiss={onDismiss}
        className={cn(t.edge, className)}
        titleClassName="break-words"
      >
        {body}
      </CollapsibleBanner>
    </div>
  )
}
