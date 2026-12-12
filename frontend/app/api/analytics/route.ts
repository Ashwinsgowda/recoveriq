import { NextRequest, NextResponse } from "next/server";
import { getAnalytics } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";
import type { CohortId } from "@/types/analytics";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    return NextResponse.json(
      getAnalytics({
        cohort: (sp.get("cohort") ?? "all") as CohortId,
        from: sp.get("from") ?? "",
        to: sp.get("to") ?? "",
      }),
    );
  } catch (err) {
    return handleApiError(err);
  }
}
