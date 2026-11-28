import Link from "next/link";
import { TrendingUp } from "lucide-react";
import { AppShell } from "@/layouts/app-shell";
import { Button } from "@/components/ui/button";
import { siteConfig } from "@/config/site";

export default function HomePage() {
  return (
    <AppShell>
      <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
        <div className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <TrendingUp className="size-6" />
        </div>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          {siteConfig.name}
        </h1>
        <p className="max-w-xl text-balance text-muted-foreground">
          {siteConfig.description}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild>
            <Link href="/overview">Open app</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/design-system">Design system</Link>
          </Button>
        </div>
      </main>
    </AppShell>
  );
}
