import { NextRequest, NextResponse } from "next/server";
import { getSubscription } from "@/lib/server/recovery-engine";
import { HttpError } from "@/lib/server/razorpay";
import { handleApiError } from "@/lib/server/http";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await ctx.params;
    const sub = getSubscription(id);
    if (!sub) throw new HttpError(404, "NOT_FOUND", `Subscription ${id} not found.`);
    return NextResponse.json(sub);
  } catch (err) {
    return handleApiError(err);
  }
}
