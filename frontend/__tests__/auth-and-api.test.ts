import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAuthSession,
  getAuthSession,
  getAuthToken,
  hasMinRole,
  setAuthSession,
} from "@/lib/auth";
import { apiGet } from "@/lib/api-client";

describe("auth session & RBAC helpers", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("stores and clears JWT session cleanly", () => {
    expect(getAuthToken()).toBeNull();
    setAuthSession({
      accessToken: "jwt-abc-123",
      user: {
        email: "operator@recoveriq.com",
        name: "Priya Nair",
        role: "operator",
        merchant_code: "MID-DEMO-001",
      },
    });
    expect(getAuthToken()).toBe("jwt-abc-123");
    expect(getAuthSession()?.user.role).toBe("operator");

    clearAuthSession();
    expect(getAuthToken()).toBeNull();
  });

  it("enforces role hierarchy (viewer < operator < admin)", () => {
    expect(hasMinRole("viewer", "viewer")).toBe(true);
    expect(hasMinRole("viewer", "operator")).toBe(false);
    expect(hasMinRole("operator", "operator")).toBe(true);
    expect(hasMinRole("operator", "admin")).toBe(false);
    expect(hasMinRole("admin", "admin")).toBe(true);
  });

  it("attaches Bearer token on API calls and clears session on 401", async () => {
    setAuthSession({
      accessToken: "valid-token",
      user: {
        email: "admin@recoveriq.com",
        name: "Alex Morgan",
        role: "admin",
        merchant_code: "MID-DEMO-001",
      },
    });

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ detail: { error: { code: "UNAUTHORIZED", message: "Expired" } } }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
      );

    await apiGet<{ ok: boolean }>("/api/dashboard");
    const firstCallInit = fetchSpy.mock.calls[0]?.[1];
    expect((firstCallInit?.headers as Record<string, string>)?.Authorization).toBe(
      "Bearer valid-token",
    );

    await expect(apiGet("/api/dashboard")).rejects.toThrow("Expired");
    expect(getAuthToken()).toBeNull();
  });
});
