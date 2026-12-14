"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown, LifeBuoy, LogOut, Settings, User } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { DEMO_MODE } from "@/lib/api-client";
import {
  clearAuthSession,
  getAuthSession,
  hasMinRole,
  type UserRole,
} from "@/lib/auth";
import { fetchSettings, saveSettingsSection } from "@/lib/api-services/settings-api";

const STORAGE_KEY = "recoveriq:user-profile";

export interface UserProfileState {
  displayName: string;
  businessName: string;
  email: string;
  phone: string;
}

const DEFAULT_PROFILE: UserProfileState = {
  displayName: "Alex Morgan",
  businessName: "RecoverIQ Merchant",
  email: "alex@recoveriq.com",
  phone: "+91 98765 43210",
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "RQ";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ProfileMenu() {
  const router = useRouter();
  const [profile, setProfile] = React.useState<UserProfileState>(DEFAULT_PROFILE);
  const [draft, setDraft] = React.useState<UserProfileState>(DEFAULT_PROFILE);
  const [profileOpen, setProfileOpen] = React.useState(false);
  const [supportOpen, setSupportOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [savedNotice, setSavedNotice] = React.useState(false);
  const [userRole, setUserRole] = React.useState<UserRole>("viewer");

  React.useEffect(() => {
    const syncProfile = () => {
      const auth = getAuthSession();
      if (auth?.user) {
        setUserRole(auth.user.role);
      }

      let local: Partial<UserProfileState> = {};
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) local = JSON.parse(raw) as Partial<UserProfileState>;
      } catch {
        // ignore malformed localStorage
      }

      const mergedLocal: UserProfileState = {
        displayName: local.displayName?.trim() || auth?.user?.name || DEFAULT_PROFILE.displayName,
        businessName: local.businessName?.trim() || DEFAULT_PROFILE.businessName,
        email: local.email?.trim() || auth?.user?.email || DEFAULT_PROFILE.email,
        phone: local.phone?.trim() || DEFAULT_PROFILE.phone,
      };
      setProfile(mergedLocal);
      setDraft(mergedLocal);

      if (!DEMO_MODE && auth?.accessToken) {
        fetchSettings()
          .then((s) => {
            const next: UserProfileState = {
              displayName: local.displayName?.trim() || auth.user.name || DEFAULT_PROFILE.displayName,
              businessName: s.merchantProfile.businessName || mergedLocal.businessName,
              email: s.merchantProfile.contactEmail || mergedLocal.email,
              phone: s.merchantProfile.contactPhone || mergedLocal.phone,
            };
            setProfile(next);
            setDraft(next);
            window.dispatchEvent(
              new CustomEvent("recoveriq:profile-updated", { detail: next }),
            );
          })
          .catch(() => {
            // keep local/default state if API unreachable
          });
      }
    };

    syncProfile();
    window.addEventListener("recoveriq:auth-changed", syncProfile);
    return () => window.removeEventListener("recoveriq:auth-changed", syncProfile);
  }, []);

  function openProfileDialog() {
    setDraft(profile);
    setSaveError(null);
    setSavedNotice(false);
    setProfileOpen(true);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const cleaned: UserProfileState = {
      displayName: draft.displayName.trim() || DEFAULT_PROFILE.displayName,
      businessName: draft.businessName.trim() || DEFAULT_PROFILE.businessName,
      email: draft.email.trim() || DEFAULT_PROFILE.email,
      phone: draft.phone.trim() || DEFAULT_PROFILE.phone,
    };

    setSaving(true);
    setSaveError(null);
    try {
      if (!DEMO_MODE && hasMinRole(userRole, "admin")) {
        await saveSettingsSection("profile", {
          businessName: cleaned.businessName,
          contactEmail: cleaned.email,
          contactPhone: cleaned.phone,
        });
      }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
      setProfile(cleaned);
      setSavedNotice(true);
      window.dispatchEvent(
        new CustomEvent("recoveriq:profile-updated", { detail: cleaned }),
      );
      setTimeout(() => {
        setProfileOpen(false);
        setSavedNotice(false);
      }, 450);
    } catch (err) {
      setSaveError(
        err instanceof Error ? err.message : "Failed to save profile changes.",
      );
    } finally {
      setSaving(false);
    }
  }

  function handleSignOut() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    clearAuthSession();
    router.push("/login");
  }

  const initials = getInitials(profile.displayName);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="gap-2">
            <span className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-semibold">
              {initials}
            </span>
            <span className="hidden text-sm font-medium sm:inline">
              {profile.displayName}
            </span>
            <ChevronsUpDown className="size-4 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-medium">{profile.displayName}</span>
              <Badge variant="outline" className="px-1.5 py-0 text-[10px] uppercase">
                {userRole}
              </Badge>
            </div>
            <div className="truncate text-xs text-muted-foreground">{profile.email}</div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={openProfileDialog} className="cursor-pointer">
            <User />
            Profile
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="cursor-pointer">
            <Link href="/settings">
              <Settings />
              Account settings
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => setSupportOpen(true)}
            className="cursor-pointer"
          >
            <LifeBuoy />
            Support
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onSelect={handleSignOut}
            className="cursor-pointer"
          >
            <LogOut />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit Profile</DialogTitle>
            <DialogDescription>
              Update your display name and merchant contact details.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="flex items-center gap-3 rounded-lg border bg-muted/30 p-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                {getInitials(draft.displayName)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {draft.displayName.trim() || "Your Name"}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {draft.businessName.trim() || "Merchant"}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-display-name" className="text-xs font-medium">
                Your name
              </label>
              <Input
                id="profile-display-name"
                value={draft.displayName}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, displayName: e.target.value }))
                }
                placeholder="Enter your name"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-business-name" className="text-xs font-medium">
                Business / Merchant name
              </label>
              <Input
                id="profile-business-name"
                value={draft.businessName}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, businessName: e.target.value }))
                }
                placeholder="Business name"
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="profile-email" className="text-xs font-medium">
                  Contact email
                </label>
                <Input
                  id="profile-email"
                  type="email"
                  value={draft.email}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, email: e.target.value }))
                  }
                  placeholder="you@company.com"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="profile-phone" className="text-xs font-medium">
                  Contact phone
                </label>
                <Input
                  id="profile-phone"
                  value={draft.phone}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, phone: e.target.value }))
                  }
                  placeholder="+91 98765 43210"
                />
              </div>
            </div>

            {saveError ? (
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {saveError}
              </p>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setProfileOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {savedNotice ? (
                  <>
                    <Check className="mr-1.5 size-4" />
                    Saved
                  </>
                ) : saving ? (
                  "Saving..."
                ) : (
                  "Save profile"
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={supportOpen} onOpenChange={setSupportOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>RecoverIQ Support</DialogTitle>
            <DialogDescription>
              Quick diagnostics & configuration paths for your merchant workspace.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>
              • Configure Razorpay API & webhook status from{" "}
              <Link
                href="/settings"
                onClick={() => setSupportOpen(false)}
                className="font-medium text-primary underline"
              >
                Account settings
              </Link>
              .
            </p>
            <p>
              • Inspect every recovery intervention and webhook signature check in{" "}
              <Link
                href="/audit-logs"
                onClick={() => setSupportOpen(false)}
                className="font-medium text-primary underline"
              >
                Audit Logs
              </Link>
              .
            </p>
          </div>
          <DialogFooter>
            <Button onClick={() => setSupportOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
