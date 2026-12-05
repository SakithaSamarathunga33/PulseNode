"use client"

import { API_BASE, nodeApi } from "@/lib/api"
import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Bell, LogOut, RefreshCw, Search, Server, Settings } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Separator } from "@/components/ui/separator"
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Menu } from "@/components/pn/Menu"
import { Tip } from "@/components/pn/Tip"
import { ThemeSwitcher } from "@/components/ThemeSwitcher"
import { useCommandMenu } from "@/components/CommandMenu"
import { routeInfo } from "@/lib/nav"
import { getSocket } from "@/lib/socket"

const GO_API = API_BASE

/**
 * Pulse rail: the top bar's bottom hairline. Every live system:metrics frame re-keys the
 * accent segment, restarting its sweep. Kept separate so only this span re-renders per frame.
 */
function PulseRail() {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    try {
      const socket = getSocket()
      const onMetrics = () => setTick(t => t + 1)
      socket.on("system:metrics", onMetrics)
      return () => { socket.off("system:metrics", onMetrics) }
    } catch { return undefined } // socket unavailable during SSR
  }, [])
  return (
    <span aria-hidden className="pointer-events-none absolute inset-x-0 -bottom-px h-px overflow-hidden">
      {tick > 0 && <span key={tick} className="pulse-rail-seg absolute inset-y-0 left-0 block" />}
    </span>
  )
}

export function Topbar() {
  const pathname = usePathname()
  const info = routeInfo(pathname)
  const { open: openSearch } = useCommandMenu()
  const [authEnabled, setAuthEnabled] = useState(false)
  const [username, setUsername] = useState("")
  const [hostName, setHostName] = useState("")

  // The sign-out menu is only shown when login protection is configured.
  useEffect(() => {
    nodeApi.get<{ enabled?: boolean; username?: string }>("/api/auth/status")
      .then(({ data: d }) => { setAuthEnabled(!!d.enabled); setUsername(d.username ?? "") })
      .catch(() => {})
    nodeApi.get<{ name?: string }>("/api/host")
      .then(({ data: d }) => { if (d?.name) setHostName(d.name) })
      .catch(() => {})
  }, [])

  async function logout() {
    try { await fetch(`${GO_API}/api/auth/logout`, { method: "POST" }) }
    finally { window.location.href = "/login" } // hard navigation so middleware sees the cleared cookie
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur-md supports-[backdrop-filter]:bg-background/75 sm:px-4">
      <PulseRail />
      <SidebarTrigger className="-ml-1 hidden md:inline-flex" />
      <Separator orientation="vertical" className="mx-1 hidden h-5 sm:block" />
      <Breadcrumb className="hidden sm:block">
        <BreadcrumbList>
          {hostName && (
            <>
              <BreadcrumbItem className="gap-1.5 text-muted-foreground"><Server className="size-3.5" />{hostName}</BreadcrumbItem>
              <BreadcrumbSeparator />
            </>
          )}
          {info && (
            <>
              <BreadcrumbItem className="text-muted-foreground">{info.group}</BreadcrumbItem>
              <BreadcrumbSeparator />
            </>
          )}
          <BreadcrumbItem>
            <BreadcrumbPage>{info?.title ?? info?.label ?? "PulseNode"}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        <Tip content="Search (Ctrl K)">
          <Button variant="ghost" size="icon" aria-label="Search pages and actions" aria-keyshortcuts="Control+K Meta+K" onClick={() => openSearch()}>
            <Search className="size-4" />
          </Button>
        </Tip>
        <ThemeSwitcher />
        <Tip content="Refresh">
          <Button variant="ghost" size="icon" aria-label="Refresh page" onClick={() => window.location.reload()}>
            <RefreshCw className="size-4" />
          </Button>
        </Tip>
        <Tip content="Alerts">
          <Button variant="ghost" size="icon" aria-label="Alerts" nativeButton={false} render={<Link href="/alerts" />}>
            <Bell className="size-4" />
          </Button>
        </Tip>
        <Menu
          label="Account menu"
          className="w-48"
          trigger={
            <Button variant="ghost" size="icon" className="ml-1 rounded-full" aria-label="Account menu">
              <span className="grid size-7 place-items-center rounded-full border bg-[linear-gradient(140deg,var(--muted),var(--card))] text-2xs font-semibold text-foreground shadow-card">
                {username.trim().slice(0, 2).toUpperCase() || "?"}
              </span>
            </Button>
          }
          items={[
            username && { heading: username },
            username && { separator: true },
            { label: "Settings", icon: Settings, href: "/settings" },
            authEnabled && { label: "Sign out", icon: LogOut, onSelect: logout },
          ]}
        />
      </div>
    </header>
  )
}
