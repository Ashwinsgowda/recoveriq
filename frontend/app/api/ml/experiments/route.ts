import { NextResponse } from "next/server";
import { getExperimentReportServer } from "@/lib/server/ml-intelligence";
import { handleApiError } from "@/lib/server/http";

export async function GET() {
  try {
    return NextResponse.json(getExperimentReportServer());
  } catch (err) {
    return handleApiError(err);
  }
}
