"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, ChevronDown, ChevronRight, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { navItems } from "@/config/navigation";
import { MobileNav } from "@/components/mobile-nav";
import { ProfileMenu } from "@/components/profile-menu";

export function AppHeader() {
  const pathname = usePathname();
  const current = navItems.find(
    (item) => pathname === item.href || pathname.startsWith(item.href + "/")
  );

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
        <Button
          variant="outline"
          size="sm"
          className="hidden gap-2 sm:inline-flex"
          aria-label="Select merchant"
        >
          <Store className="size-4 text-muted-foreground" />
          <span className="max-w-[10rem] truncate">All merchants</span>
          <ChevronDown className="size-4 text-muted-foreground" />
        </Button>

        <span className="hidden items-center gap-1.5 rounded-full border border-status-pending/30 bg-status-pending/10 px-2.5 py-1 text-xs font-medium text-status-pending md:inline-flex">
          <span className="size-1.5 rounded-full bg-status-pending" />
          TEST MODE
        </span>

        <Button
          variant="ghost"
          size="icon"
          aria-label="Notifications"
          className="relative"
        >
          <Bell />
          <span className="absolute right-2.5 top-2.5 size-1.5 rounded-full bg-status-failed ring-2 ring-background" />
        </Button>

        <ProfileMenu />
      </div>
    </header>
  );
}
