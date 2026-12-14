import { NextResponse } from "next/server";

const BACKEND_ORIGIN = (
  process.env.BACKEND_API_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

export async function GET() {
  try {
    const res = await fetch(`${BACKEND_ORIGIN}/health`, { cache: "no-store" });
    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      {
        status: "degraded",
        error: err instanceof Error ? err.message : "FastAPI backend unreachable.",
      },
      { status: 502 },
    );
  }
}
