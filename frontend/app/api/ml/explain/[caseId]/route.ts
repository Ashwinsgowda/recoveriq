import { NextRequest, NextResponse } from "next/server";
import { explainRecoveryCaseServer } from "@/lib/server/ml-intelligence";
import { handleApiError } from "@/lib/server/http";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ caseId: string }> },
) {
  try {
    const { caseId } = await ctx.params;
    return NextResponse.json(explainRecoveryCaseServer(caseId));
  } catch (err) {
    return handleApiError(err);
  }
}
