import crypto from "node:crypto";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function verifyRazorpaySignature(
  rawBody: string,
  signature: string | null,
  secret: string,
): boolean {
  if (!signature || !secret) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function getRazorpayConfig() {
  return {
    keyId: (process.env.RAZORPAY_KEY_ID ?? "").trim(),
    keySecret: (process.env.RAZORPAY_KEY_SECRET ?? "").trim(),
    webhookSecret: (process.env.RAZORPAY_WEBHOOK_SECRET ?? "").trim(),
    apiBaseUrl: (process.env.RAZORPAY_API_BASE_URL ?? "https://api.razorpay.com/v1")
      .trim()
      .replace(/\/$/, ""),
    qrTtlSeconds: Number(process.env.RAZORPAY_QR_TTL_SECONDS ?? "1800") || 1800,
  };
}

export async function razorpayRequest<T = Record<string, unknown>>(
  method: "GET" | "POST",
  path: string,
  body?: unknown,
): Promise<T> {
  const cfg = getRazorpayConfig();
  if (!cfg.keyId || !cfg.keySecret) {
    throw new HttpError(
      503,
      "RAZORPAY_NOT_CONFIGURED",
      "Razorpay API credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured on the server.",
    );
  }

  const auth = Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString("base64");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  let res: Response;
  try {
    res = await fetch(`${cfg.apiBaseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if ((err as Error).name === "AbortError") {
      throw new HttpError(504, "RAZORPAY_TIMEOUT", "Razorpay API request timed out.");
    }
    throw new HttpError(502, "RAZORPAY_NETWORK_ERROR", "Unable to reach Razorpay API.");
  }
  clearTimeout(timer);

  if (!res.ok) {
    let code = "RAZORPAY_API_ERROR";
    let desc = `Razorpay API returned HTTP ${res.status}.`;
    try {
      const json = (await res.json()) as {
        error?: { code?: string; description?: string; reason?: string };
      };
      if (json?.error?.code) code = json.error.code;
      if (json?.error?.description || json?.error?.reason) {
        desc = json.error.description ?? json.error.reason ?? desc;
      }
    } catch {
      // ignore non-JSON
    }
    const lower = desc.toLowerCase();
    const unavailable =
      res.status === 403 ||
      res.status === 404 ||
      lower.includes("not enabled") ||
      (lower.includes("feature") && (lower.includes("unavailable") || lower.includes("enable")));
    if (unavailable) {
      throw new HttpError(
        503,
        "RAZORPAY_FEATURE_UNAVAILABLE",
        `Razorpay QR Codes API is not enabled for this account: ${desc}. Enable QR Codes in your Razorpay Dashboard.`,
      );
    }
    throw new HttpError(res.status === 400 ? 422 : 502, code, desc);
  }

  return (await res.json()) as T;
}
