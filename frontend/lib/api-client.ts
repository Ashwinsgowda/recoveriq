/**
 * Centralized API client for the RecoverIQ FastAPI backend.
 *
 * Usage:
 *   import { apiGet, apiPost, apiPatch } from "@/lib/api-client";
 *   const data = await apiGet<DashboardData>("/api/dashboard");
 *
 * Config:
 *   NEXT_PUBLIC_API_BASE_URL  — backend origin, e.g. http://127.0.0.1:8000
 *   NEXT_PUBLIC_DEMO_MODE     — "true" keeps all demo stubs active
 */

const BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/$/, "") ||
  "http://127.0.0.1:8000";

// Default to demo mode when NEXT_PUBLIC_DEMO_MODE is not explicitly "false"
// so static/Vercel deployments without a live backend work out of the box.
export const DEMO_MODE =
  process.env.NEXT_PUBLIC_DEMO_MODE !== "false";

/** Request timeout in milliseconds (default 15 s). */
const REQUEST_TIMEOUT_MS = 15_000;

/** Structured API error — matches the backend { error: { code, message } } envelope. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Standard paginated list response — matches all backend paginated endpoints. */
export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Validates that a paginated response has all required envelope fields. */
export function assertPaginated<T>(data: unknown): PaginatedResponse<T> {
  if (
    typeof data !== "object" || data === null ||
    !Array.isArray((data as PaginatedResponse<T>).items) ||
    typeof (data as PaginatedResponse<T>).total !== "number" ||
    typeof (data as PaginatedResponse<T>).page !== "number"
  ) {
    throw new ApiError(0, "INVALID_RESPONSE", "API returned an unexpected response shape.");
  }
  return data as PaginatedResponse<T>;
}

async function request<T>(
  method: "GET" | "POST" | "PATCH",
  path: string,
  body?: unknown,
  params?: Record<string, string | number | boolean | undefined>,
): Promise<T> {
  const url = new URL(`${BASE_URL}${path}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "" && v !== null) {
        url.searchParams.set(k, String(v));
      }
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const init: RequestInit = {
    method,
    headers: { "Content-Type": "application/json" },
    signal: controller.signal,
  };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
  }

  let res: Response;
  try {
    res = await fetch(url.toString(), init);
  } catch (err) {
    clearTimeout(timer);
    if ((err as Error).name === "AbortError") {
      throw new ApiError(0, "TIMEOUT", `Request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`);
    }
    throw new ApiError(0, "NETWORK_ERROR", `Network error: ${(err as Error).message}`);
  }
  clearTimeout(timer);

  if (!res.ok) {
    let code = `HTTP_${res.status}`;
    let message = res.statusText || `Request failed with status ${res.status}`;
    try {
      const json = await res.json();
      const errObj = json?.error ?? json?.detail?.error;
      if (errObj?.code) code = errObj.code;
      if (errObj?.message) message = errObj.message;
    } catch {
      // non-JSON error body
    }
    throw new ApiError(res.status, code, message);
  }

  return res.json() as Promise<T>;
}

export function apiGet<T>(
  path: string,
  params?: Record<string, string | number | boolean | undefined>,
): Promise<T> {
  return request<T>("GET", path, undefined, params);
}

export function apiPost<T>(
  path: string,
  body: unknown,
  params?: Record<string, string | number | boolean | undefined>,
): Promise<T> {
  return request<T>("POST", path, body, params);
}

export function apiPatch<T>(
  path: string,
  body: unknown,
): Promise<T> {
  return request<T>("PATCH", path, body);
}
