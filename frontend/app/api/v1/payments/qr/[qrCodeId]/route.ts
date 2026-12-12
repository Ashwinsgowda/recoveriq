import { NextRequest, NextResponse } from "next/server";
import { getQrStatus } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ qrCodeId: string }> },
) {
  try {
    const { qrCodeId } = await ctx.params;
    return NextResponse.json(await getQrStatus(qrCodeId));
  } catch (err) {
    return handleApiError(err);
  }
}
