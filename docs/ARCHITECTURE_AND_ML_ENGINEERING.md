# RecoverIQ — Architecture, Cost-Sensitive ML & Engineering Rigor

RecoverIQ is an **AI Revenue Recovery & Bounded Workflow Orchestration Platform** built for fintech merchants (**Track 03: AI Revenue Recovery**). Rather than shipping an isolated notebook or chasing blind classification accuracy, RecoverIQ separates **causal recovery prediction**, **cost-benefit threshold optimization**, and **deterministic policy compliance**.

---

## 1. End-to-End Architecture

```
Next.js 15 / React 19 UI (App Router)
  ├── Live Same-Origin Route Handlers (`/api/...` on Vercel)
  └── FastAPI + Pydantic v2 + SQLAlchemy 2 (`/api/...` on localhost/Docker)
        ├── ML Intelligence (`backend/ml/`)
        │     ├── Causal Historical Feature Extractor (16 features, zero future leakage)
        │     ├── 3 Cost-Weighted Estimators (Logistic Regression, Random Forest, GBDT)
        │     └── Exact Additive SHAP Local Explainer (`/api/ml/explain/{case_id}`)
        ├── Independent Deterministic Policy Engine (`recovery_service.py`)
        │     └── Hard-decline blocklist, retry caps, cooldowns, manual high-value approval
        ├── Bounded Execution & Hinglish / Mandate / Checkout Interventions
        └── Razorpay UPI QR + HMAC-SHA256 Verified Webhooks + Immutable Audit Trail
```

---

## 2. Business-Oriented ML (Maximizing Net Recovered ₹)

Retrying failed payments blindly creates **gateway processing waste** and **customer fatigue / WhatsApp opt-out churn**. Therefore, RecoverIQ optimizes probability thresholds for **Expected Net Recovery (paise)**:

$$\mathbb{E}[\text{Net Recovery}] = P(\text{recover} \mid x) \times \text{Amount}_{\text{paise}} - \text{Cost}_{\text{intervention}}(x)$$

During calibration (`optimize_cost_threshold`), false-positive interventions explicitly incur direct retry fees plus customer churn exposure (`₹350 + 8%` of ticket exposure).

### Out-of-Time Chronological Benchmark (`backend/ml/experiment_report.json`)

| Strategy / Model | Cost Cutoff (`t*`) | OOT ROC-AUC | PR-AUC | F1 | Net Recovered (`₹`) | Wasted Cost (`₹`) |
|---|---:|---:|---:|---:|---:|---:|
| **Gradient Boosted Trees (Winner)** | **25%** | **0.766** | 0.591 | **0.617** | **₹1,85,800** | ₹46,669 |
| Random Forest (Ensemble) | 30% | 0.742 | 0.592 | 0.576 | ₹1,67,381 | ₹54,588 |
| Logistic Regression (Baseline) | 35% | 0.744 | 0.578 | 0.585 | ₹1,65,728 | ₹38,604 |
| Naive Cutoff (`t = 0.50`, GBDT/RF/LR) | 50% | — | — | 0.526–0.540 | ₹1,29,517–₹1,32,721 | ~₹15,500–₹16,000 |
| Naive Baseline (Retry All Cases) | 0% | — | — | — | ₹1,73,249 | ₹93,269 |

**Key takeaway:** Optimizing for **Net Recovered INR** instead of a blind `0.50` accuracy cutoff captures **+₹53k+ additional verified revenue** over default `0.50` thresholding and **+₹12,551** over retrying everything indiscriminately — while halving wasted retry/fatigue cost (`₹93,269 → ₹46,669`).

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
