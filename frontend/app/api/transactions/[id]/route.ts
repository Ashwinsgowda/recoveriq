import { NextRequest, NextResponse } from "next/server";
import { getTransaction } from "@/lib/server/recovery-engine";
import { HttpError } from "@/lib/server/razorpay";
import { handleApiError } from "@/lib/server/http";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await ctx.params;
    const tx = getTransaction(id);
    if (!tx) throw new HttpError(404, "NOT_FOUND", `Transaction ${id} not found.`);
    return NextResponse.json(tx);
  } catch (err) {
    return handleApiError(err);
  }
}
