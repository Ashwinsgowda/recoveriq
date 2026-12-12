import { NextRequest, NextResponse } from "next/server";
import { getRecoveryCase } from "@/lib/server/recovery-engine";
import { HttpError } from "@/lib/server/razorpay";
import { handleApiError } from "@/lib/server/http";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await ctx.params;
    const rc = getRecoveryCase(id);
    if (!rc) throw new HttpError(404, "NOT_FOUND", `Recovery case ${id} not found.`);
    return NextResponse.json(rc);
  } catch (err) {
    return handleApiError(err);
  }
}
