"""
End-to-end integration verifier against running localhost servers:
  Frontend Next.js proxy (http://localhost:3000) -> FastAPI backend (http://127.0.0.1:8000)

Verifies:
1. Unauthenticated access rejected (401) through Next.js reverse proxy
2. Login & RBAC permissions (`viewer` 403 on mutations, `operator` 403 on admin settings, `admin` 200)
3. ML Explainability + Experiment Benchmark consistency through the proxy
4. UI pages SSR status (`/`, `/login`, `/overview`, `/recovery-center`, `/ai-agents`)

Usage:
    python tests/e2e_verify.py [frontend_origin]
"""
from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request


def _req(
    url: str,
    method: str = "GET",
    body: dict | None = None,
    token: str | None = None,
) -> tuple[int, dict | str]:
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            try:
                return resp.status, json.loads(raw)
            except json.JSONDecodeError:
                return resp.status, raw
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            return exc.code, json.loads(raw)
        except json.JSONDecodeError:
            return exc.code, raw


def main(base: str = "http://localhost:3000") -> None:
    print(f"Running E2E checks against {base} -> FastAPI proxy...")

    # 1. Public pages & health
    for route in ("/", "/login", "/overview", "/recovery-center", "/ai-agents"):
        st, _ = _req(f"{base}{route}")
        assert st == 200, f"GET {route} returned {st}"
    st, health = _req(f"{base}/api/health")
    assert st == 200 and isinstance(health, dict) and health.get("status") == "ok", f"Health failed: {st} {health}"

    # 2. Unauthenticated rejected via proxy
    st, _ = _req(f"{base}/api/dashboard")
    assert st == 401, f"Expected 401 unauthenticated, got {st}"

    # 3. Viewer RBAC
    st, login_v = _req(
        f"{base}/api/auth/login",
        method="POST",
        body={"email": "viewer@recoveriq.com", "password": "recoveriq-view"},
    )
    assert st == 200 and isinstance(login_v, dict), f"Viewer login failed: {st}"
    v_tok = login_v["access_token"]
    assert _req(f"{base}/api/dashboard", token=v_tok)[0] == 200
    assert _req(
        f"{base}/api/recovery-cases/batch?dryRun=true",
        method="POST",
        body={"maxCases": 1},
        token=v_tok,
    )[0] == 403

    # 4. Operator RBAC + ML Explainability
    st, login_o = _req(
        f"{base}/api/auth/login",
        method="POST",
        body={"email": "operator@recoveriq.com", "password": "recoveriq-ops"},
    )
    assert st == 200 and isinstance(login_o, dict)
    o_tok = login_o["access_token"]
    assert _req(
        f"{base}/api/settings/retry-policy",
        method="PATCH",
        body={"max_retries": 3},
        token=o_tok,
    )[0] == 403

    st, cases = _req(f"{base}/api/recovery-cases?pageSize=1", token=o_tok)
    assert st == 200 and isinstance(cases, dict) and cases["items"]
    first_id = cases["items"][0]["id"]
    st, explain = _req(f"{base}/api/ml/explain/{first_id}", token=o_tok)
    assert st == 200 and isinstance(explain, dict) and explain["leakage_checked"] is True

    # 5. Admin RBAC + ML Experiments consistency
    st, login_a = _req(
        f"{base}/api/auth/login",
        method="POST",
        body={"email": "admin@recoveriq.com", "password": "recoveriq-admin"},
    )
    assert st == 200 and isinstance(login_a, dict)
    a_tok = login_a["access_token"]
    st, exp = _req(f"{base}/api/ml/experiments", token=a_tok)
    assert st == 200 and isinstance(exp, dict) and exp["is_simulated_benchmark"] is True
    assert _req(
        f"{base}/api/settings/retry-policy",
        method="PATCH",
        body={"max_retries": 3},
        token=a_tok,
    )[0] == 200

    print("ALL E2E LOCALHOST PROXY CHECKS PASSED!")


if __name__ == "__main__":
    origin = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
    main(origin)
