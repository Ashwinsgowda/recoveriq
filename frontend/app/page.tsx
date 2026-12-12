import Link from "next/link";
import {
  ArrowRight,
  Bot,
  CreditCard,
  Languages,
  QrCode,
  Receipt,
  Repeat,
  ScrollText,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { AppShell } from "@/layouts/app-shell";
import { ThemeToggle } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const WORKFLOW_STEPS = [
  { step: "01", title: "Detect", detail: "Flags payment degradation, checkout drop-off, failed renewals & overdue B2B invoices." },
  { step: "02", title: "Diagnose", detail: "Scores recovery probability and identifies NPCI/issuer/liquidity root cause." },
  { step: "03", title: "Policy Gate", detail: "Enforces max retries, cooldowns, consent & fraud hard-stop rules." },
  { step: "04", title: "Intervene", detail: "Runs smart mandate retries, Hinglish voice/WhatsApp nudges, or Razorpay UPI QR." },
  { step: "05", title: "Verify & Audit", detail: "Counts verified captures only and writes immutable audit trail records." },
];

const TRACK_DIRECTIONS = [
  {
    icon: Sparkles,
    title: "Payment Degradation → Recovery",
    desc: "Root-cause diagnosis, deterministic policy eligibility, and bounded execution.",
    href: "/recovery-center",
    tag: "Core Loop",
  },
  {
    icon: QrCode,
    title: "Checkout Drop-off + Razorpay UPI QR",
    desc: "Single-use fixed-amount UPI QR codes with HMAC-verified webhook capture.",
    href: "/transactions",
    tag: "UPI QR",
  },
  {
    icon: Languages,
    title: "Hinglish Voice & WhatsApp Recovery",
    desc: "Localized Hinglish payment nudges gated by customer consent & DND rules.",
    href: "/recovery-center",
    tag: "Hinglish AI",
  },
  {
    icon: Repeat,
    title: "Mandate Retry & Subscription Recovery",
    desc: "Smart retry sequencing for past-due eMandate, card, and UPI autopay renewals.",
    href: "/subscriptions",
    tag: "Subscriptions",
  },
  {
    icon: Receipt,
    title: "B2B Receivables & Promise-to-Pay",
    desc: "Automated invoice chaser, aging buckets, promise-to-pay tracker & ledger settlement.",
    href: "/receivables",
    tag: "Receivables",
  },
  {
    icon: ScrollText,
    title: "Measured Batch Recovery & Audit Trail",
    desc: "Run bounded batches with stopping rules and inspect every decision in audit logs.",
    href: "/audit-logs",
    tag: "Compliance",
  },
];

export default function HomePage() {
  return (
    <AppShell>
      <main className="mx-auto max-w-6xl space-y-10 p-6 md:p-10">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-card via-card to-primary/10 p-8 md:p-10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="border-primary/30 bg-primary/10 text-primary">
                <TrendingUp className="mr-1 size-3.5" />
                Razorpay Buildathon · Track 03
              </Badge>
              <Badge variant="outline" className="gap-1.5">
                <span className="size-2 animate-pulse rounded-full bg-status-recovered" />
                Live Recovery Engine Active
              </Badge>
            </div>
            <ThemeToggle />
          </div>

          <h1 className="mt-4 max-w-3xl text-3xl font-semibold tracking-tight sm:text-5xl">
            Find revenue that&apos;s slipping away and win it back.
          </h1>
          <p className="mt-3 max-w-2xl text-base text-muted-foreground">
            RecoverIQ closes the loop from payment degradation and checkout abandonment to overdue B2B receivables—diagnosing root causes, enforcing compliant stopping rules, executing bounded multi-channel interventions, and proving measured recovery in an immutable audit trail.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/overview">
                Open Live Revenue Overview
                <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/recovery-center">
                <Bot className="size-4" />
                Launch Recovery Center
              </Link>
            </Button>
            <Button asChild size="lg" variant="ghost">
              <Link href="/analytics">
                <ShieldCheck className="size-4" />
                View Lift & Analytics
              </Link>
            </Button>
          </div>
        </section>

        {/* Closed-loop pipeline */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Bounded Closed-Loop Recovery Workflow
            </h2>
            <span className="text-xs text-muted-foreground">
              Zero duplicate charges · Deterministic policy gates
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {WORKFLOW_STEPS.map((w) => (
              <div
                key={w.step}
                className="rounded-xl border bg-card p-4 transition-all hover:border-primary/40 hover:shadow-sm"
              >
                <span className="font-mono text-xs font-semibold text-primary">
                  STEP {w.step}
                </span>
                <p className="mt-1 font-semibold">{w.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {w.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Track 03 directions */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Interactive Recovery Modules
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TRACK_DIRECTIONS.map((d) => {
              const Icon = d.icon;
              return (
                <Link key={d.title} href={d.href} className="group block">
                  <Card className="h-full transition-all group-hover:border-primary/40 group-hover:shadow-md">
                    <CardHeader className="flex-row items-start justify-between gap-2 pb-2">
                      <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Icon className="size-4" />
                      </span>
                      <Badge variant="secondary" className="text-[11px]">
                        {d.tag}
                      </Badge>
                    </CardHeader>
                    <CardContent className="space-y-1.5">
                      <CardTitle className="flex items-center justify-between text-base">
                        {d.title}
                        <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                      </CardTitle>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {d.desc}
                      </p>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Quick stats footer */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-muted/30 px-6 py-4 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <CreditCard className="size-4 text-primary" />
            <span>Integer-paise ledger · Verified captures only · Razorpay UPI QR ready</span>
          </div>
          <Link href="/ai-agents" className="font-medium text-primary hover:underline">
            Inspect 5 specialized AI agents →
          </Link>
        </section>
      </main>
    </AppShell>
  );
}
