import { NextRequest, NextResponse } from "next/server";
import { executeSubscriptionAction } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";
import type { SubActionKind } from "@/types/subscriptions";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await ctx.params;
    const body = (await req.json()) as { action: SubActionKind };
    return NextResponse.json(executeSubscriptionAction(id, body.action));
  } catch (err) {
    return handleApiError(err);
  }
}
