"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { navItems } from "@/config/navigation";
import { DEMO_MODE } from "@/lib/api-client";

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}

export function AppSidebar() {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex">
      <div className="flex h-16 items-center gap-2.5 border-b border-sidebar-border px-5">
        <span className="flex size-9 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
          <TrendingUp className="size-5" />
        </span>
        <div className="leading-tight">
          <span className="block text-sm font-semibold tracking-tight text-sidebar-foreground">
            RecoverIQ
          </span>
          <span className="block text-xs text-sidebar-foreground/50">
            Revenue Recovery
          </span>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Primary">
        {navItems.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150",
                active
                  ? "text-sidebar-accent-foreground"
                  : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
              )}
            >
              {active ? (
                <motion.span
                  layoutId="sidebar-active-pill"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  className="absolute inset-0 -z-10 rounded-lg bg-sidebar-accent"
                />
              ) : null}
              <Icon
                className={cn(
                  "size-4 shrink-0 transition-transform duration-150 group-hover:scale-105",
                  active
                    ? "text-sidebar-primary"
                    : "text-sidebar-foreground/60 group-hover:text-sidebar-accent-foreground"
                )}
              />
              {item.label}
              {active ? (
                <motion.span
                  layoutId="sidebar-active-dot"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  className="ml-auto size-1.5 rounded-full bg-sidebar-primary"
                />
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-sidebar-border p-3">
        <div className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs">
          <span
            className={cn(
              "size-2 rounded-full",
              DEMO_MODE ? "bg-status-pending" : "animate-pulse bg-status-recovered"
            )}
          />
          <span className="text-sidebar-foreground/70">
            {DEMO_MODE ? "Demo mode" : "Live recovery engine"}
          </span>
        </div>
      </div>
    </aside>
  );
}
