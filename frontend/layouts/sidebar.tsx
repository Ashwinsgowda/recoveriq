import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface SidebarNavItem {
  label: string;
  href: string;
  icon?: LucideIcon;
  active?: boolean;
}

interface SidebarProps extends React.HTMLAttributes<HTMLElement> {
  brand?: { name: string; icon?: LucideIcon };
  nav?: SidebarNavItem[];
  footer?: React.ReactNode;
}

/**
 * Sidebar is the dark navy navigation shell. Colors come from the centralized
 * sidebar tokens in `app/globals.css`, so no colors are hardcoded here.
 */
function Sidebar({ brand, nav, footer, className, ...props }: SidebarProps) {
  const BrandIcon = brand?.icon;

  return (
    <aside
      className={cn(
        "flex h-full w-64 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground",
        className
      )}
      {...props}
    >
      <div className="flex h-16 items-center gap-2.5 border-b border-sidebar-border px-6">
        {BrandIcon ? (
          <BrandIcon className="size-6 text-sidebar-primary" />
        ) : null}
        <span className="text-lg font-semibold tracking-tight">
          {brand?.name}
        </span>
      </div>

      {nav && nav.length > 0 ? (
        <nav
          className="flex-1 space-y-1 overflow-y-auto p-3"
          aria-label="Sidebar navigation"
        >
          {nav.map((item, index) => {
            const ItemIcon = item.icon;
            return (
              <a
                key={`${item.href}-${index}`}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  item.active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
                )}
              >
                {ItemIcon ? (
                  <ItemIcon
                    className={cn(
                      "size-4 shrink-0",
                      item.active
                        ? "text-sidebar-primary"
                        : "text-sidebar-foreground/60"
                    )}
                  />
                ) : null}
                {item.label}
              </a>
            );
          })}
        </nav>
      ) : null}

      {footer ? (
        <div className="border-t border-sidebar-border p-3">{footer}</div>
      ) : null}
    </aside>
  );
}

export { Sidebar, type SidebarProps, type SidebarNavItem };
