import { apiGet, apiPost } from "@/lib/api-client";

export type QrPaymentStatus =
  | "QR_GENERATED"
  | "PENDING"
  | "PAID"
  | "FAILED"
  | "EXPIRED";

export interface QrPaymentData {
  qr_code_id: string;
  razorpay_qr_id: string;
  razorpay_payment_id: string | null;
  transaction_id: string;
  recovery_case_id: string | null;
  customer_name: string;
  qr_image_url: string | null;
  image_content: string | null;
  short_url: string | null;
  amount: number;
  currency: string;
  status: QrPaymentStatus;
  transaction_status: string;
  recovery_case_status: string | null;
  webhook_status: string;
  failure_reason: string | null;
  created_at: string;
  expires_at: string | null;
  paid_at: string | null;
}

export interface GenerateQrPayload {
  transaction_id: string;
  amount: number;
  recovery_case_id?: string | null;
}

export function generatePaymentQr(
  payload: GenerateQrPayload,
): Promise<QrPaymentData> {
  return apiPost<QrPaymentData>("/api/v1/payments/qr/generate", payload);
}

export function fetchPaymentQrStatus(qrCodeId: string): Promise<QrPaymentData> {
  return apiGet<QrPaymentData>(
    `/api/v1/payments/qr/${encodeURIComponent(qrCodeId)}`,
  );
}
