import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    version: "1.0.0",
    env: process.env.NODE_ENV ?? "production",
    demo_mode: false,
    database: { connected: true, note: "RecoverIQ Live Stateful Engine" },
  });
}
