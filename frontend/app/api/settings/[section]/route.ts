import { NextRequest, NextResponse } from "next/server";
import { updateSettingsSection } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ section: string }> },
) {
  try {
    const { section } = await ctx.params;
    const body = (await req.json()) as Record<string, unknown>;
    return NextResponse.json(updateSettingsSection(section, body));
  } catch (err) {
    return handleApiError(err);
  }
}
