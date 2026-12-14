"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Lock, ShieldCheck, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeToggle } from "@/components/theme-provider";
import { apiPost } from "@/lib/api-client";
import { setAuthSession, type AuthUser } from "@/lib/auth";

interface LoginApiResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: AuthUser;
}

const ROLE_PRESETS = [
  {
    role: "admin",
    label: "Admin",
    email: "admin@recoveriq.com",
    password: "recoveriq-admin",
    scope: "Full control + settings mutations",
  },
  {
    role: "operator",
    label: "Operator",
    email: "operator@recoveriq.com",
    password: "recoveriq-ops",
    scope: "Execute recoveries, batch & UPI QR",
  },
  {
    role: "viewer",
    label: "Viewer",
    email: "viewer@recoveriq.com",
    password: "recoveriq-view",
    scope: "Read-only dashboards & audit trail",
  },
] as const;

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = React.useState("admin@recoveriq.com");
  const [password, setPassword] = React.useState("recoveriq-admin");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function submitLogin(loginEmail: string, loginPassword: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await apiPost<LoginApiResponse>("/api/auth/login", {
        email: loginEmail,
        password: loginPassword,
      });
      setAuthSession({
        accessToken: res.access_token,
        user: res.user,
      });
      router.replace("/overview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to sign in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-background p-4">
      <div className="mb-4 flex w-full max-w-md items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <TrendingUp className="size-4" />
          </span>
          <span className="text-sm font-semibold">RecoverIQ</span>
        </div>
        <ThemeToggle />
      </div>

      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <Lock className="size-4 text-primary" />
            Sign in to RecoverIQ
          </CardTitle>
          <CardDescription>
            Role-based access controls recovery execution, Razorpay UPI QR generation, and merchant settings.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitLogin(email, password);
            }}
            className="space-y-3"
          >
            <div className="space-y-1.5">
              <label htmlFor="login-email" className="text-xs font-medium">
                Email
              </label>
              <Input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="text-xs font-medium">
                Password
              </label>
              <Input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            {error ? (
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {error}
              </p>
            ) : null}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Signing in..." : "Sign in"}
            </Button>
          </form>

          <div className="space-y-2 border-t pt-4">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <ShieldCheck className="size-3.5 text-primary" />
              Quick Role Accounts (Local / Demo RBAC)
            </p>
            <div className="grid gap-2">
              {ROLE_PRESETS.map((preset) => (
                <button
                  key={preset.role}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setEmail(preset.email);
                    setPassword(preset.password);
                    void submitLogin(preset.email, preset.password);
                  }}
                  className="flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors hover:border-primary/40 hover:bg-muted/40"
                >
                  <div>
                    <p className="font-medium">{preset.email}</p>
                    <p className="text-[11px] text-muted-foreground">{preset.scope}</p>
                  </div>
                  <Badge variant="outline" className="uppercase text-[10px]">
                    {preset.label}
                  </Badge>
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
