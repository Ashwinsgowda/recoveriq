import { NextRequest, NextResponse } from "next/server";
import {
  executeRecoveryAction,
  type ExtendedRecoveryAction,
} from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await ctx.params;
    const body = (await req.json()) as { action: ExtendedRecoveryAction };
    return NextResponse.json(executeRecoveryAction(id, body.action));
  } catch (err) {
    return handleApiError(err);
  }
}
