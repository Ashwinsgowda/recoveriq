import { NextRequest, NextResponse } from "next/server";
import { handleWebhook } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const sig = req.headers.get("x-razorpay-signature");
    const eventId = req.headers.get("x-razorpay-event-id");
    return NextResponse.json(handleWebhook(rawBody, sig, eventId));
  } catch (err) {
    return handleApiError(err);
  }
}
