import { NextRequest, NextResponse } from "next/server";
import { getDashboard } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    return NextResponse.json(
      getDashboard(sp.get("from") ?? undefined, sp.get("to") ?? undefined),
    );
  } catch (err) {
    return handleApiError(err);
  }
}
