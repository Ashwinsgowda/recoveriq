import { NextResponse } from "next/server";
import { getSettings } from "@/lib/server/recovery-engine";
import { handleApiError } from "@/lib/server/http";

export async function GET() {
  try {
    return NextResponse.json(getSettings());
  } catch (err) {
    return handleApiError(err);
  }
}
