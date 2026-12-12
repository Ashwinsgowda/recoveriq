import { NextRequest, NextResponse } from "next/server";
import { runBatchRecovery, type BatchRecoveryRequestBody } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as BatchRecoveryRequestBody;
    return NextResponse.json(runBatchRecovery(body));
  } catch (err) {
    return handleApiError(err);
  }
}
