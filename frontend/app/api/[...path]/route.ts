import { NextRequest, NextResponse } from "next/server";

const BACKEND_ORIGIN = (
  process.env.BACKEND_API_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

const FORWARDED_REQ_HEADERS = [
  "authorization",
  "content-type",
  "x-merchant-code",
  "x-request-id",
  "x-razorpay-signature",
  "x-razorpay-event-id",
];

async function proxyRequest(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> },
) {
  const { path } = await ctx.params;
  const search = req.nextUrl.search || "";
  const targetUrl = `${BACKEND_ORIGIN}/api/${path.join("/")}${search}`;

  const headers = new Headers();
  for (const h of FORWARDED_REQ_HEADERS) {
    const val = req.headers.get(h);
    if (val) headers.set(h, val);
  }

  const hasBody = !["GET", "HEAD"].includes(req.method.toUpperCase());
  const rawBody = hasBody ? await req.arrayBuffer() : undefined;

  try {
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: rawBody,
      cache: "no-store",
    });

    const respHeaders = new Headers();
    const ct = upstream.headers.get("content-type");
    if (ct) respHeaders.set("content-type", ct);
    const retryAfter = upstream.headers.get("retry-after");
    if (retryAfter) respHeaders.set("retry-after", retryAfter);

    const payload = await upstream.arrayBuffer();
    return new NextResponse(payload, {
      status: upstream.status,
      headers: respHeaders,
    });
  } catch (err) {
    const missingProdOrigin =
      Boolean(process.env.VERCEL) &&
      !process.env.BACKEND_API_URL &&
      !process.env.NEXT_PUBLIC_API_BASE_URL;

    return NextResponse.json(
      {
        error: {
          code: "BACKEND_UNAVAILABLE",
          message: missingProdOrigin
            ? "FastAPI backend is not configured on Vercel. Set BACKEND_API_URL in Vercel Project Settings to your hosted FastAPI URL, or run locally at http://localhost:3000."
            : err instanceof Error
            ? `FastAPI backend unreachable (${BACKEND_ORIGIN}): ${err.message}`
            : `FastAPI backend unreachable (${BACKEND_ORIGIN}).`,
        },
      },
      { status: 502 },
    );
  }
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PATCH = proxyRequest;
export const PUT = proxyRequest;
export const DELETE = proxyRequest;
