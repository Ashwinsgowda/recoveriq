"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { getAuthSession, type AuthSession } from "@/lib/auth";
import { LoadingState } from "@/components/ui/loading-state";

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [session, setSession] = React.useState<AuthSession | null | undefined>(undefined);

  React.useEffect(() => {
    const sync = () => {
      const current = getAuthSession();
      setSession(current);
      if (!current) {
        router.replace("/login");
      }
    };
    sync();
    window.addEventListener("recoveriq:auth-changed", sync);
    return () => window.removeEventListener("recoveriq:auth-changed", sync);
  }, [router]);

  if (session === undefined || session === null) {
    return (
      <div className="py-16">
        <LoadingState label="Checking session…" />
      </div>
    );
  }

  return <>{children}</>;
}
