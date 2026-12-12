import { NextRequest, NextResponse } from "next/server";
import { getInvoice } from "@/lib/server/recovery-engine";
import { HttpError } from "@/lib/server/razorpay";
import { handleApiError } from "@/lib/server/http";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await ctx.params;
    const inv = getInvoice(id);
    if (!inv) throw new HttpError(404, "NOT_FOUND", `Invoice ${id} not found.`);
    return NextResponse.json(inv);
  } catch (err) {
    return handleApiError(err);
  }
}
