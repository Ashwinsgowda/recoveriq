import { NextResponse } from "next/server";
import { HttpError } from "@/lib/server/razorpay";

export function handleApiError(err: unknown) {
  if (err instanceof HttpError) {
    return NextResponse.json(
      { detail: { error: { code: err.code, message: err.message } } },
      { status: err.status },
    );
  }
  const message = err instanceof Error ? err.message : "Internal server error";
  return NextResponse.json(
    { detail: { error: { code: "INTERNAL_ERROR", message } } },
    { status: 500 },
  );
}
