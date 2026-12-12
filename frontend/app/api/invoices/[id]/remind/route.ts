import { NextRequest, NextResponse } from "next/server";
import { sendInvoiceReminder } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";
import type { SendReminderPayload } from "@/types/receivables";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await ctx.params;
    const body = (await req.json()) as SendReminderPayload;
    return NextResponse.json(sendInvoiceReminder(id, body));
  } catch (err) {
    return handleApiError(err);
  }
}
