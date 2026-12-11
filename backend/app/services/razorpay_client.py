"""
Razorpay REST API client & webhook signature verification.

Uses HTTP Basic Auth with RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET strictly
from the backend environment. Never logs credentials or sensitive PII.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
from typing import Any

try:
    import httpx2 as httpx
except ImportError:  # pragma: no cover
    import httpx  # type: ignore[no-redef]

from app.config import get_settings

logger = logging.getLogger(__name__)


class RazorpayConfigError(RuntimeError):
    """Raised when required Razorpay credentials are missing."""


class RazorpayApiError(RuntimeError):
    """Raised when Razorpay rejects a request, times out, or feature is unavailable."""

    def __init__(
        self,
        message: str,
        *,
        status_code: int = 502,
        error_code: str = "RAZORPAY_API_ERROR",
        feature_unavailable: bool = False,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.error_code = error_code
        self.feature_unavailable = feature_unavailable


def verify_webhook_signature(raw_body: bytes, signature: str, secret: str) -> bool:
    """Verify Razorpay X-Razorpay-Signature using HMAC SHA256 over the raw body."""
    if not signature or not secret:
        return False
    expected = hmac.new(
        secret.encode("utf-8"),
        raw_body,
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature.strip())


def _extract_error_detail(resp: Any) -> tuple[str, str, bool]:
    """Extract safe error code, human message, and feature_unavailable flag from Razorpay JSON."""
    code = "RAZORPAY_API_ERROR"
    desc = f"Razorpay API returned HTTP {resp.status_code}."
    try:
        data = resp.json()
        err = data.get("error") if isinstance(data, dict) else None
        if isinstance(err, dict):
            code = str(err.get("code") or code)
            desc = str(err.get("description") or err.get("reason") or desc)
    except Exception:  # noqa: BLE001
        pass

    lower = desc.lower()
    feature_unavailable = (
        resp.status_code in {403, 404}
        or "not enabled" in lower
        or "feature" in lower and ("unavailable" in lower or "enable" in lower or "activated" in lower)
        or "qr" in lower and "not supported" in lower
    )
    if feature_unavailable:
        desc = (
            f"Razorpay QR Codes API is not enabled for this account: {desc}. "
            "Enable QR Codes in your Razorpay Dashboard or check account activation."
        )
    return code, desc, feature_unavailable


class RazorpayClient:
    """Thin synchronous Razorpay HTTP client using httpx2."""

    def __init__(
        self,
        *,
        key_id: str | None = None,
        key_secret: str | None = None,
        base_url: str | None = None,
        timeout_seconds: float = 10.0,
    ) -> None:
        settings = get_settings()
        self.key_id = (key_id if key_id is not None else settings.razorpay_key_id).strip()
        self.key_secret = (key_secret if key_secret is not None else settings.razorpay_key_secret).strip()
        self.base_url = (base_url or settings.razorpay_api_base_url).rstrip("/")
        self.timeout_seconds = timeout_seconds

    def _ensure_credentials(self) -> tuple[str, str]:
        if not self.key_id or not self.key_secret:
            raise RazorpayConfigError(
                "Razorpay API credentials (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured."
            )
        return (self.key_id, self.key_secret)

    def _request(self, method: str, path: str, json_body: dict[str, Any] | None = None) -> dict[str, Any]:
        auth = self._ensure_credentials()
        url = f"{self.base_url}{path}"
        try:
            with httpx.Client(timeout=self.timeout_seconds) as client:
                resp = client.request(
                    method,
                    url,
                    auth=auth,
                    json=json_body,
                    headers={"Content-Type": "application/json"},
                )
        except httpx.TimeoutException as exc:
            logger.warning("Razorpay API timeout on %s %s", method, path)
            raise RazorpayApiError(
                "Razorpay API request timed out. Please retry.",
                status_code=504,
                error_code="RAZORPAY_TIMEOUT",
            ) from exc
        except httpx.RequestError as exc:
            logger.warning("Razorpay network error on %s %s: %s", method, path, type(exc).__name__)
            raise RazorpayApiError(
                "Unable to reach Razorpay API. Check network connectivity.",
                status_code=502,
                error_code="RAZORPAY_NETWORK_ERROR",
            ) from exc

        if resp.status_code >= 400:
            code, desc, unavailable = _extract_error_detail(resp)
            logger.warning("Razorpay API error on %s %s: status=%s code=%s", method, path, resp.status_code, code)
            mapped_status = 422 if resp.status_code == 400 else 502
            if unavailable:
                mapped_status = 503
            raise RazorpayApiError(
                desc,
                status_code=mapped_status,
                error_code="RAZORPAY_FEATURE_UNAVAILABLE" if unavailable else code,
                feature_unavailable=unavailable,
            )

        data = resp.json()
        if not isinstance(data, dict):
            raise RazorpayApiError("Unexpected non-object response from Razorpay API.")
        return data

    def create_upi_qr(
        self,
        *,
        name: str,
        payment_amount: int,
        close_by: int,
        description: str,
        notes: dict[str, str],
    ) -> dict[str, Any]:
        """Create a single-use fixed-amount UPI QR code via Razorpay QR Codes API."""
        payload: dict[str, Any] = {
            "type": "upi_qr",
            "name": (name or "RecoverIQ")[:50],
            "usage": "single_use",
            "fixed_amount": True,
            "payment_amount": payment_amount,
            "description": description[:255],
            "close_by": close_by,
            "notes": notes,
        }
        return self._request("POST", "/payments/qr_codes", json_body=payload)

    def fetch_qr_code(self, razorpay_qr_id: str) -> dict[str, Any]:
        """Fetch authoritative QR code status from Razorpay."""
        return self._request("GET", f"/payments/qr_codes/{razorpay_qr_id}")

    def fetch_qr_payments(self, razorpay_qr_id: str) -> dict[str, Any]:
        """Fetch payments received on a specific Razorpay QR code."""
        return self._request("GET", f"/payments/qr_codes/{razorpay_qr_id}/payments")
