import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { getNavItem } from "@/config/navigation";

/**
 * PagePlaceholder renders a consistent "coming soon" page for each route,
 * driven by the shared navigation config. Page-specific content lives in each
 * route file, never in the shared layout.
 */
export function PagePlaceholder({ href }: { href: string }) {
  const item = getNavItem(href);

  return (
    <div className="space-y-6">
      <PageHeader
        title={item?.label ?? "Page"}
        description={item?.description}
      />
      <div className="rounded-xl border bg-card p-6 text-card-foreground">
        <EmptyState
          icon={item?.icon}
          title="Coming soon"
          description={
            item
              ? `The ${item.label} workspace is being built. This page confirms the route is wired up.`
              : "This page is being built."
          }
        />
      </div>
    </div>
  );
}
