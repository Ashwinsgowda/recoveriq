import { NextRequest, NextResponse } from "next/server";
import { listAuditLogs } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";

export async function GET(req: NextRequest) {
  try {
    return NextResponse.json(listAuditLogs(req.nextUrl.searchParams));
  } catch (err) {
    return handleApiError(err);
  }
}
