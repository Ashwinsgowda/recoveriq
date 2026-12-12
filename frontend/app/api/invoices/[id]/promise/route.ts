import { NextRequest, NextResponse } from "next/server";
import { recordInvoicePromise } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";
import type { RecordPromisePayload } from "@/types/receivables";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await ctx.params;
    const body = (await req.json()) as RecordPromisePayload & {
      promised_date?: string;
      amount_paise?: number;
    };
    return NextResponse.json(recordInvoicePromise(id, body));
  } catch (err) {
    return handleApiError(err);
  }
}
