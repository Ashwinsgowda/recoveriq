import { NextRequest, NextResponse } from "next/server";
import { markInvoiceResolved } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";

export async function POST(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await ctx.params;
    return NextResponse.json(markInvoiceResolved(id));
  } catch (err) {
    return handleApiError(err);
  }
}
