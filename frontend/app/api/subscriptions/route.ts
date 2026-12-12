import { NextRequest, NextResponse } from "next/server";
import { listSubscriptions } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";

export async function GET(req: NextRequest) {
  try {
    return NextResponse.json(listSubscriptions(req.nextUrl.searchParams));
  } catch (err) {
    return handleApiError(err);
  }
}
