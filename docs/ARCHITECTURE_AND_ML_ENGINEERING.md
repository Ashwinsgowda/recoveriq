# RecoverIQ — Architecture, Cost-Sensitive ML & Engineering Rigor

RecoverIQ is an **AI Revenue Recovery & Bounded Workflow Orchestration Platform** built for fintech merchants (**Track 03: AI Revenue Recovery**). Rather than shipping an isolated notebook or chasing blind classification accuracy, RecoverIQ separates **causal recovery prediction**, **cost-benefit threshold optimization**, and **deterministic policy compliance**.

---

## 1. End-to-End Architecture

```
Next.js 15 / React 19 UI (App Router)
  └── Reverse Proxy (`/api/[...path]` -> single authoritative FastAPI backend)
        ├── JWT / HS256 Authentication & RBAC (`viewer`, `operator`, `admin`)
        ├── Sliding-Window Action Rate Limiter (`rate_limiter.py`)
        ├── Postgres 16 (Docker/Prod) / SQLite (local tests) via SQLAlchemy 2 + Alembic
        ├── ML Intelligence (`backend/ml/`)
        │     ├── Causal Historical Feature Extractor (16 features, zero future leakage)
        │     ├── 3 Cost-Weighted Estimators (scikit-learn primary; NumPy fallback only if host blocks DLL)
        │     └── Exact Additive SHAP Local Explainer (`/api/ml/explain/{case_id}`)
        ├── Independent Deterministic Policy Engine (`recovery_service.py` + `batch_recovery_service.py`)
        └── Razorpay UPI QR + HMAC-SHA256 Verified Webhooks (`payment_qr_service.py` + `payment_qr_webhook_service.py`)
```

---

## 2. Business-Oriented ML (Maximizing Net Recovered ₹)

Retrying failed payments blindly creates **gateway processing waste** and **customer fatigue / WhatsApp opt-out churn**. Therefore, RecoverIQ optimizes probability thresholds for **Expected Net Recovery (paise)**:

$$\mathbb{E}[\text{Net Recovery}] = P(\text{recover} \mid x) \times \text{Amount}_{\text{paise}} - \text{Cost}_{\text{intervention}}(x)$$

During calibration (`optimize_cost_threshold`), false-positive interventions explicitly incur direct retry fees plus customer churn exposure (`₹350 + 8%` of ticket exposure).

### Out-of-Time Chronological Benchmark (*Simulated Benchmark* — `backend/ml/experiment_report.json`)

> **Transparency Note:** Metrics below are evaluated on a **1,200-case simulated fintech causal benchmark** (explicitly tagged `is_simulated_benchmark: true`). Track A on the raw synthetic seed database yielded `0.50–0.62` OOT AUC due to randomly sampled seed labels.

| Strategy / Model | Cost Cutoff (`t*`) | OOT ROC-AUC | F1 | OOT Net Recovered (`₹`) | Wasted Cost (`₹`) |
|---|---:|---:|---:|---:|---:|
| **Random Forest (Selected)** | **25%** | 0.803 | 0.550 | **₹6,12,099** | ₹1,06,209 |
| Gradient Boosted Trees | 25% | **0.805** | **0.581** | ₹5,96,392 | ₹82,606 |
| Logistic Regression (Baseline) | 25% | 0.794 | 0.554 | ₹5,75,272 | ₹99,208 |
| Naive Baseline (Retry All Cases) | 0% | — | 0.471 | ₹5,92,585 | ₹1,61,700 |

**Key takeaway:** Optimizing for **Net Recovered INR** on the OOT Test Split captures **+₹19,514 more net revenue** than retrying everything while cutting wasted retry/fatigue cost by **34%** (`₹1,61,700 → ₹1,06,209`). Thresholds are chosen on the Calibration split and evaluated on the OOT split so table and cost-curve figures match identically.

---

## 3. Feature Engineering & Zero-Leakage Guarantee

`backend/ml/features.py` computes 16 causal features using a strict **point-in-time isolation guardrail**:

- **Causal history features (`created_at < current.created_at`):**
  - `customer_prior_tx_count`, `customer_prior_capture_rate` (Laplace-smoothed), `rail_rolling_capture_rate`, `hours_since_last_failure`
- **Temporal Indian payment liquidity windows (IST):**
  - `is_salary_window` (days 1–7), `is_business_hours` (09:00–20:59 IST)
- **Payment & failure taxonomy:**
  - `has_upi`, `is_soft_decline`, `is_hard_decline`, `retry_count`, `amount_log_10k`
- **Enforcement:**
  - `assert_no_future_leakage()` raises `ValueError` if any historical record has `created_at >= current.created_at`.
  - Chronological split (`65% Train / 15% Calibration / 20% Out-of-Time Test`) replaces random splitting.
  - Automated regression tests in `backend/tests/test_ml.py` verify that appending future transactions never changes extracted features.

---

## 4. Failure Analysis & Technical Honesty

1. **Track A — Raw Synthetic Seed DB Failure Audit (`AUC = 0.541`):**
   When we first trained chronologically on `recoveriq.db` (`242` seeded cases), all three models scored near coin-flip (`0.50–0.54` ROC-AUC). Investigating `seed/generators/recovery.py` revealed why: `status` (`recovered` vs `stopped/failed`) was sampled independently from `payment_method`, `failure_reason`, and customer history. Rather than leaking features or hiding the metric, we documented this failure honestly and built Track B (`1,200` chronological transactions modeling real UPI, salary-window, retry-fatigue, and hard-decline causal dynamics).
2. **Out-of-Distribution Stress Shift:**
   Simulating gateway latency (`-18%` rail success rate) + retry fatigue (`+1` retry) outside salary week drops OOT ROC-AUC and calibration. The **independent deterministic Policy Engine** bounds downside risk via hard-decline blocks (`fraud_block`, `incorrect_cvv`), retry limits, cooldowns, and manual high-value review (`> ₹50,000`).
3. **Documented Limitations:**
   - Benchmark dynamics still require merchant-specific calibration against live Razorpay webhook captures once deployed to production traffic.
   - Cold-start customers (`0` prior transactions) default to Laplace-smoothed `0.50` prior capture rate.
   - Marginal intervention/fatigue costs are modeled parameters that vary by WhatsApp/IVR vendor contracts.

---

## 5. Explainable AI & Independent Policy Separation

- Every case in `/recovery-center` and `GET /api/ml/explain/{case_id}` exposes **exact additive SHAP-style local feature contributions** ($\text{base} + \sum \phi_j = P(\text{recover} \mid x)$), verified by automated additivity tests.
- The **ML layer only scores probability and Expected Net EV**; the **Policy Engine independently decides compliance eligibility** and persists every action to the immutable `AuditLog`.

---

## 6. Reliability, Testing & DevOps

- **Automated Test Suite (`backend/tests/`):** Covers ORM constraints, API routers, batch stopping rules, Razorpay UPI QR + HMAC-SHA256 webhook verification, idempotency, causal zero-leakage guarantees, SHAP additivity, and invalid `422` / `404` error handling.
- **Containerization:** `backend/Dockerfile`, `frontend/Dockerfile`, and `docker-compose.yml`.
- **CI Pipeline:** `.github/workflows/ci.yml` executes migrations, idempotent seeding, ML training/benchmarking, `pytest`, TypeScript `tsc --noEmit`, ESLint, and `next build` on every push and PR.
