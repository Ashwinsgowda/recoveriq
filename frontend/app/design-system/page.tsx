"use client";

import * as React from "react";
import {
  CheckCircle2,
  Database,
  Download,
  FileText,
  Inbox,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Settings,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PrimaryButton } from "@/components/ui/primary-button";
import { StatusBadge } from "@/components/ui/status-badge";
import { MetricCard } from "@/components/ui/metric-card";
import { DataCard } from "@/components/ui/data-card";
import { PageHeader } from "@/components/ui/page-header";
import { SectionHeader } from "@/components/ui/section-header";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingState } from "@/components/ui/loading-state";
import { ErrorState } from "@/components/ui/error-state";
import { SearchInput } from "@/components/ui/search-input";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Sidebar, type SidebarNavItem } from "@/layouts/sidebar";

const navItems: SidebarNavItem[] = [
  { label: "Dashboard", href: "#", icon: LayoutDashboard, active: true },
  { label: "Recoveries", href: "#", icon: TrendingUp },
  { label: "Transactions", href: "#", icon: Wallet },
  { label: "Reports", href: "#", icon: FileText },
  { label: "Settings", href: "#", icon: Settings },
];

const recoveries = [
  { id: "REC-10293", merchant: "Globex Corp", status: "recovered", amount: "$12,480" },
  { id: "REC-10292", merchant: "Initech LLC", status: "pending", amount: "$3,210" },
  { id: "REC-10291", merchant: "Umbrella Inc", status: "failed", amount: "$890" },
] as const;

const swatches = [
  { name: "Primary", className: "bg-primary", hex: "#10b981" },
  { name: "Recovered", className: "bg-status-recovered", hex: "#10b981" },
  { name: "Failed", className: "bg-status-failed", hex: "#ef4444" },
  { name: "Pending", className: "bg-status-pending", hex: "#f59e0b" },
  { name: "Muted", className: "bg-muted-foreground", hex: "#71717a" },
  { name: "Sidebar", className: "bg-sidebar", hex: "#0f172a" },
];

function Section({
  id,
  title,
  description,
  children,
}: {
  id?: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="space-y-4">
      <SectionHeader title={title} description={description} />
      <div className="rounded-xl border bg-card p-4 text-card-foreground">
        {children}
      </div>
    </section>
  );
}

function Swatch({
  name,
  className,
  hex,
}: {
  name: string;
  className: string;
  hex: string;
}) {
  return (
    <div className="space-y-2">
      <div className={cn("h-16 rounded-lg border", className)} />
      <div className="space-y-0.5">
        <p className="text-sm font-medium">{name}</p>
        <p className="font-mono text-xs text-muted-foreground">{hex}</p>
      </div>
    </div>
  );
}

export default function DesignSystemPage() {
  const [search, setSearch] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [dangerOpen, setDangerOpen] = React.useState(false);

  return (
    <main className="mx-auto w-full max-w-5xl space-y-10 p-6 sm:p-10">
      <PageHeader
        title="Design System"
        description="Reusable components, tokens and patterns for the RecoverIQ product."
        actions={
          <>
            <Button variant="outline" size="sm">
              <RefreshCw /> Refresh
            </Button>
            <PrimaryButton size="sm" icon={Download}>
              Export
            </PrimaryButton>
          </>
        }
      />

      <Section
        id="colors"
        title="Colors"
        description="Centralized semantic tokens for status, brand and surfaces."
      >
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {swatches.map((s) => (
            <Swatch key={s.name} {...s} />
          ))}
        </div>
      </Section>

      <Section
        id="typography"
        title="Typography"
        description="Font sizes and weights used across the product."
      >
        <div className="space-y-4">
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Display
            </p>
            <p className="text-3xl font-semibold tracking-tight">
              Recovered $284,920
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Heading
            </p>
            <p className="text-xl font-semibold tracking-tight">
              Revenue recovery overview
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Body
            </p>
            <p className="text-sm">
              RecoverIQ automates failed-payment recovery across every channel.
            </p>
          </div>
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Muted
            </p>
            <p className="text-sm text-muted-foreground">Updated 2 minutes ago</p>
          </div>
        </div>
      </Section>

      <Section
        id="buttons"
        title="Buttons"
        description="Primary actions use the brand color; variants cover secondary actions."
      >
        <div className="flex flex-wrap items-center gap-3">
          <PrimaryButton icon={Plus}>New recovery</PrimaryButton>
          <PrimaryButton icon={Download} iconPosition="right">
            Export
          </PrimaryButton>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button disabled>Disabled</Button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <PrimaryButton size="sm">Small</PrimaryButton>
          <PrimaryButton size="default">Default</PrimaryButton>
          <PrimaryButton size="lg">Large</PrimaryButton>
          <Button size="icon" variant="outline" aria-label="Refresh">
            <RefreshCw />
          </Button>
        </div>
      </Section>

      <Section
        id="badges"
        title="Badges and status"
        description="StatusBadge maps a recovery state to color and label."
      >
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status="recovered" />
          <StatusBadge status="pending" />
          <StatusBadge status="failed" />
          <StatusBadge status="neutral" label="draft" />
          <Badge>Default</Badge>
          <Badge variant="secondary">Secondary</Badge>
          <Badge variant="outline">Outline</Badge>
          <Badge variant="destructive">Destructive</Badge>
        </div>
      </Section>

      <Section
        id="metrics"
        title="Metric cards"
        description="KPIs with icon, value and a directional trend."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <MetricCard
            title="Recovered revenue"
            value="$284,920"
            icon={TrendingUp}
            trend={{ value: "+12.5%", direction: "up", label: "vs last month" }}
          />
          <MetricCard
            title="Active merchants"
            value="1,284"
            icon={Users}
            trend={{ value: "-2.1%", direction: "down", label: "vs last month" }}
          />
          <MetricCard
            title="Pending review"
            value="142"
            icon={Database}
            trend={{ value: "+8", direction: "neutral", label: "since yesterday" }}
          />
        </div>
      </Section>

      <Section
        id="data-card"
        title="Data card"
        description="A container for tables, lists and chart sections."
      >
        <DataCard
          title="Recent recoveries"
          description="Latest revenue recovered this week"
          action={<Button variant="outline" size="sm">View all</Button>}
        >
          <div className="divide-y">
            {recoveries.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between py-3"
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-medium">{r.merchant}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {r.id}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={r.status} />
                  <span className="text-sm font-medium tabular-nums">
                    {r.amount}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </DataCard>
      </Section>

      <Section
        id="headers"
        title="Headers"
        description="PageHeader for page tops, SectionHeader for sub-sections."
      >
        <div className="space-y-6">
          <PageHeader
            title="Revenue recovery"
            description="Track and orchestrate recovered revenue across merchants."
            actions={
              <PrimaryButton size="sm" icon={Plus}>
                New recovery
              </PrimaryButton>
            }
          />
          <SectionHeader
            title="This week"
            description="Recoveries processed in the last 7 days."
            action={<Button variant="ghost" size="sm">Filter</Button>}
          />
        </div>
      </Section>

      <Section
        id="states"
        title="States"
        description="Empty, loading and error views for data areas."
      >
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-lg border">
            <EmptyState
              icon={Inbox}
              title="No recoveries yet"
              description="New recoveries will appear here once they run."
              action={
                <PrimaryButton size="sm" icon={Plus}>
                  New recovery
                </PrimaryButton>
              }
            />
          </div>
          <div className="rounded-lg border">
            <LoadingState label="Loading recoveries" />
          </div>
          <div className="rounded-lg border">
            <ErrorState
              title="Failed to load"
              description="We could not fetch your recoveries."
              action={
                <Button size="sm" variant="outline">
                  <RefreshCw /> Retry
                </Button>
              }
            />
          </div>
        </div>
      </Section>

      <Section
        id="filters"
        title="Filters"
        description="Search and date range controls for lists."
      >
        <div className="space-y-4">
          <div className="max-w-sm">
            <SearchInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch("")}
              placeholder="Search merchants, recoveries"
            />
          </div>
          <DateRangeFilter
            from={from}
            to={to}
            onFromChange={setFrom}
            onToChange={setTo}
            onClear={() => {
              setFrom("");
              setTo("");
            }}
          />
        </div>
      </Section>

      <Section
        id="dialog"
        title="Confirmation dialog"
        description="Confirm an action or a destructive change."
      >
        <div className="flex flex-wrap gap-3">
          <PrimaryButton onClick={() => setConfirmOpen(true)} icon={CheckCircle2}>
            Confirm action
          </PrimaryButton>
          <Button variant="destructive" onClick={() => setDangerOpen(true)}>
            <X /> Cancel recovery
          </Button>
        </div>
        <ConfirmationDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          title="Run recovery now?"
          description="This will retry 142 pending payments across all connected merchants."
          confirmLabel="Run recovery"
          onConfirm={() => setConfirmOpen(false)}
        />
        <ConfirmationDialog
          open={dangerOpen}
          onOpenChange={setDangerOpen}
          variant="danger"
          title="Cancel this recovery?"
          description="The selected recovery will be stopped. Customers will not be charged again."
          confirmLabel="Yes, cancel"
          cancelLabel="Keep running"
          onConfirm={() => setDangerOpen(false)}
        />
      </Section>

      <Section
        id="sidebar"
        title="Sidebar"
        description="Dark navy navigation shell for the application."
      >
        <div className="overflow-hidden rounded-xl border">
          <div className="h-[440px]">
            <Sidebar
              brand={{ name: "RecoverIQ", icon: Wallet }}
              nav={navItems}
              footer={
                <div className="px-2 text-xs text-sidebar-foreground/60">
                  RecoverIQ v0.1.0
                </div>
              }
            />
          </div>
        </div>
      </Section>
    </main>
  );
}
