import { NextRequest, NextResponse } from "next/server";
import { generateQrCode } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      transaction_id?: string;
      amount?: unknown;
      recovery_case_id?: string | null;
    };
    return NextResponse.json(await generateQrCode(body));
  } catch (err) {
    return handleApiError(err);
  }
}
