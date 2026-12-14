"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, CheckCircle2, ChevronRight, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { navItems } from "@/config/navigation";
import { MobileNav } from "@/components/mobile-nav";
import { ProfileMenu } from "@/components/profile-menu";
import { ThemeToggle } from "@/components/theme-provider";
import { DEMO_MODE, apiGet } from "@/lib/api-client";
import { getAuthToken } from "@/lib/auth";
import { formatINRCompact, formatRelative } from "@/lib/format";
import type { DashboardData } from "@/types/dashboard";

export function AppHeader() {
  const pathname = usePathname();
  const current = navItems.find(
    (item) => pathname === item.href || pathname.startsWith(item.href + "/")
  );
  const [recentEvents, setRecentEvents] = React.useState<DashboardData["activity"]>([]);
  const [merchantName, setMerchantName] = React.useState<string>("RecoverIQ Merchant");

  const loadNotifications = React.useCallback(() => {
    if (DEMO_MODE || !getAuthToken()) return;
    apiGet<DashboardData>("/api/dashboard")
      .then((d) => setRecentEvents((d.activity ?? []).slice(0, 5)))
      .catch(() => {});
  }, []);

  React.useEffect(() => {
    loadNotifications();
    const handler = () => loadNotifications();
    const profileHandler = (e: Event) => {
      const detail = (e as CustomEvent<{ businessName?: string }>).detail;
      if (detail?.businessName) setMerchantName(detail.businessName);
    };
    try {
      const raw = window.localStorage.getItem("recoveriq:user-profile");
      if (raw) {
        const parsed = JSON.parse(raw) as { businessName?: string };
        if (parsed.businessName) setMerchantName(parsed.businessName);
      }
    } catch {
      // ignore
    }
    window.addEventListener("recoveriq:payment-captured", handler);
    window.addEventListener("recoveriq:auth-changed", handler);
    window.addEventListener("recoveriq:profile-updated", profileHandler);
    return () => {
      window.removeEventListener("recoveriq:payment-captured", handler);
      window.removeEventListener("recoveriq:auth-changed", handler);
      window.removeEventListener("recoveriq:profile-updated", profileHandler);
    };
  }, [loadNotifications]);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60 md:px-6">
      <MobileNav />

      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
        <Link
          href="/overview"
          className="hidden text-muted-foreground transition-colors hover:text-foreground sm:inline"
        >
          RecoverIQ
        </Link>
        {current ? (
          <>
            <ChevronRight className="hidden size-4 shrink-0 text-muted-foreground/50 sm:inline" />
            <span className="truncate font-medium text-foreground">
              {current.label}
            </span>
          </>
        ) : null}
      </nav>

      <div className="ml-auto flex items-center gap-2">
        <div className="hidden items-center gap-2 rounded-lg border bg-muted/30 px-2.5 py-1 text-xs font-medium sm:inline-flex">
          <Store className="size-3.5 text-muted-foreground" />
          <span className="max-w-[11rem] truncate">{merchantName}</span>
        </div>

        {DEMO_MODE ? (
          <span className="hidden items-center gap-1.5 rounded-full border border-status-pending/30 bg-status-pending/10 px-2.5 py-1 text-xs font-medium text-status-pending md:inline-flex">
            <span className="size-1.5 rounded-full bg-status-pending" />
            DEMO MODE
          </span>
        ) : (
          <span className="hidden items-center gap-1.5 rounded-full border border-status-recovered/30 bg-status-recovered/10 px-2.5 py-1 text-xs font-medium text-status-recovered md:inline-flex">
            <span className="size-1.5 animate-pulse rounded-full bg-status-recovered" />
            LIVE ENGINE
          </span>
        )}

        <DropdownMenu onOpenChange={(open) => { if (open) loadNotifications(); }}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Notifications"
              className="relative"
            >
              <Bell />
              <span className="absolute right-2.5 top-2.5 size-1.5 rounded-full bg-status-recovered ring-2 ring-background" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel className="flex items-center justify-between">
              <span>Recent recovery events</span>
              <Link href="/audit-logs" className="text-xs font-normal text-primary hover:underline">
                Audit trail
              </Link>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {recentEvents.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                No recent recovery events yet.
              </div>
            ) : (
              recentEvents.map((ev) => (
                <DropdownMenuItem key={ev.id} asChild className="cursor-pointer">
                  <Link href="/recovery-center" className="flex items-start gap-2.5 py-2">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-status-recovered" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{ev.title}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {ev.merchant}
                        {ev.amountPaise ? ` · ${formatINRCompact(ev.amountPaise)}` : ""} · {formatRelative(ev.timestamp)}
                      </p>
                    </div>
                  </Link>
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <ThemeToggle />

        <ProfileMenu />
      </div>
    </header>
  );
}
