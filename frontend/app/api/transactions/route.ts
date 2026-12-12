import { NextRequest, NextResponse } from "next/server";
import { listTransactions } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";

export async function GET(req: NextRequest) {
  try {
    return NextResponse.json(listTransactions(req.nextUrl.searchParams));
  } catch (err) {
    return handleApiError(err);
  }
}
