import { NextRequest, NextResponse } from "next/server";
import { getAgentsPage } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";

export async function GET(req: NextRequest) {
  try {
    return NextResponse.json(getAgentsPage(req.nextUrl.searchParams));
  } catch (err) {
    return handleApiError(err);
  }
}
