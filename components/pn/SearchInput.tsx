import { Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/**
 * Search box with a leading icon. Pass value/onChange like a normal input.
 * `shortcut` shows its focus key (e.g. "/") inside the right edge and keeps the text clear of it.
 */
export function SearchInput({ className, shortcut, ...props }: React.ComponentProps<"input"> & { shortcut?: string }) {
  return (
    <div className={cn("relative w-full max-w-xs", className)}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" className={cn("pl-8 text-ellipsis", shortcut && "sm:pr-8")} aria-label={props["aria-label"] ?? props.placeholder ?? "Search"} {...props} />
      {shortcut && (
        <kbd aria-hidden className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border bg-muted px-1.5 font-mono text-2xs text-muted-foreground sm:block">{shortcut}</kbd>
      )}
    </div>
  )
}
