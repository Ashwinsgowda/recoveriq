# RecoverIQ

A payment-recovery management platform. Tracks failed transactions, runs deterministic recovery workflows, and shows analytics across subscriptions and invoices. All data is synthetic — no live payment gateway connections.

---

## Architecture

```
workspace/
├── frontend/   Next.js 15 (React 19, Tailwind v4, TypeScript)
└── backend/    FastAPI + SQLAlchemy 2 + PostgreSQL
```

### Frontend stack

| Layer | Technology |
|---|---|
| Framework | Next.js 15.5 (App Router) |
| UI | React 19, Tailwind v4, Radix UI, Lucide |
| Charts | Recharts |
| State | React hooks — no external state library |
| Type checking | TypeScript strict mode |

### Backend stack

| Layer | Technology |
|---|---|
| API | FastAPI 0.165, Uvicorn 0.54 |
| ORM | SQLAlchemy 2.x (typed models) |
| Schemas | Pydantic v2 |
| Migrations | Alembic |
| Database | PostgreSQL (primary) · SQLite (tests only) |
| Driver | psycopg[binary] 3.x (psycopg3 — required for Python 3.14) |

---

## Prerequisites

| Tool | Minimum version | Notes |
|---|---|---|
| Python | 3.14 | psycopg2-binary has no 3.14 wheel; use psycopg[binary] |
| Node.js | 18 | 20+ recommended |
| npm | 9+ | comes with Node |
| PostgreSQL | 14+ | for live mode; not needed for demo mode |

---

## Installation

### Backend

```powershell
cd backend

# Create and activate virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# Install dependencies
pip install -r requirements.txt
```

### Frontend

```powershell
cd frontend
npm install
```

---

## Environment configuration

### Backend — `backend/.env`

Copy `backend/.env.example` to `backend/.env` and edit:

```env
APP_ENV=development
APP_DEBUG=true
SECRET_KEY=change-me-in-production

# PostgreSQL connection string (required for live mode)
DATABASE_URL=postgresql+psycopg://user:password@localhost:5432/recoveriq

# Comma-separated allowed CORS origins
CORS_ORIGINS=http://localhost:3000

# true = backend serves seed data; false = real DB queries
DEMO_MODE=true
```

### Frontend — `frontend/.env.local`

Copy `frontend/.env.local.example` to `frontend/.env.local`:

```env
# Demo mode (default) — no backend required
NEXT_PUBLIC_DEMO_MODE=true

# Live API mode — requires the backend running and seeded
# NEXT_PUBLIC_DEMO_MODE=false
# NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000
```

---

## Database setup

### Create the PostgreSQL database

```sql
CREATE DATABASE recoveriq;
CREATE USER recoveriq WITH PASSWORD 'recoveriq';
GRANT ALL PRIVILEGES ON DATABASE recoveriq TO recoveriq;
```

### Run migrations

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
alembic upgrade head
```

### Verify migration status

```powershell
alembic current   # should print: dc01251e7e68 (head)
```

---

## Synthetic data seeding

The seeder creates one demo merchant with ~9,000 synthetic records across all 18 tables. All amounts are integer paise; all records are marked `data_source = demo`.

```powershell
cd backend
.\.venv\Scripts\Activate.ps1

# Seed (idempotent — safe to run multiple times)
python -m seed.seed

# Reset demo data and re-seed
python -m seed.seed --reset

# Reset only (delete demo data, do not re-seed)
python -m seed.seed --reset --no-seed
```

**Safety:** `--reset` deletes only records owned by `merchant_code = MID-DEMO-001`. It never touches records belonging to other merchants.

---

## Running locally

### Demo mode (no backend required)

```powershell
cd frontend
# Ensure frontend/.env.local has NEXT_PUBLIC_DEMO_MODE=true
npm run dev
# Open http://localhost:3000
```

### Live API mode

**Terminal 1 — backend**

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
# Ensure DATABASE_URL is set in backend/.env and the DB is migrated + seeded
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**Terminal 2 — frontend**

```powershell
cd frontend
# Ensure frontend/.env.local has:
#   NEXT_PUBLIC_DEMO_MODE=false
#   NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8000
npm run dev
# Open http://localhost:3000
```

The backend Swagger UI is at [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs).

---

## Demo mode vs live API mode

| Feature | Demo mode | Live API mode |
|---|---|---|
| Data source | TypeScript synthetic data in browser | FastAPI + PostgreSQL |
| Backend required | No | Yes |
| All 9 routes work | Yes | Yes |
| KPIs calculated from | In-memory demo objects | Real DB queries |
| Fallback on API error | No — shows error state | No — shows error state |
| Actions (recovery, reminders) | Dry-run stubs, no DB write | Dry-run by default; writes to DB |

Switch by changing `NEXT_PUBLIC_DEMO_MODE` in `frontend/.env.local` and restarting the dev server.

---

## API routes

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Backend status |
| `GET` | `/api/dashboard` | KPIs, 7-day trend, failure distribution, opportunities |
| `GET` | `/api/transactions` | Paginated list with filters |
| `GET` | `/api/transactions/{id}` | Detail with events and retry history |
| `GET` | `/api/recovery-cases` | Paginated list with filters |
| `GET` | `/api/recovery-cases/{id}` | Detail with diagnosis, policy, timeline |
| `POST` | `/api/recovery-cases/{id}/action` | Execute recovery action (dry-run default) |
| `GET` | `/api/subscriptions` | Paginated list + KPIs |
| `GET` | `/api/subscriptions/{id}` | Detail with billing history |
| `POST` | `/api/subscriptions/{id}/action` | Subscription recovery action |
| `GET` | `/api/invoices` | Paginated list + KPIs |
| `GET` | `/api/invoices/{id}` | Detail with payment records |
| `POST` | `/api/invoices/{id}/remind` | Send reminder (dry-run default) |
| `POST` | `/api/invoices/{id}/promise` | Record promise to pay |
| `POST` | `/api/invoices/{id}/resolve` | Mark resolved |
| `GET` | `/api/agents` | Agent states + activity |
| `GET` | `/api/analytics` | Baseline vs RecoverIQ comparison |
| `GET` | `/api/audit-logs` | Paginated, immutable audit records |
| `GET` | `/api/settings` | Full settings (no secrets) |
| `PATCH` | `/api/settings/profile` | Update merchant profile |
| `PATCH` | `/api/settings/notifications` | Update notifications |
| `PATCH` | `/api/settings/retry-policy` | Update retry policy |
| `PATCH` | `/api/settings/consent` | Update consent settings |
| `PATCH` | `/api/settings/recovery-policy` | Update recovery policy |

---

## Testing

### Backend tests

```powershell
cd backend
.\.venv\Scripts\Activate.ps1

# Full suite (223 tests)
python -m pytest tests -q

# Specific module
python -m pytest tests/test_models.py -v
python -m pytest tests/test_schemas.py -v
python -m pytest tests/test_seed.py -v
python -m pytest tests/test_routers.py -v
python -m pytest tests/test_routers_phase6.py -v
```

Tests run against an in-memory SQLite database — no PostgreSQL required.

### Frontend type-check

```powershell
cd frontend
npx tsc --noEmit
```

### Frontend production build

```powershell
cd frontend
npm run build
```

---

## Financial safety rules

These are enforced in backend services, not just conventions:

1. **Integer paise everywhere.** All money columns are `BIGINT`. Pydantic schemas annotate monetary fields as `int` with `ge=0`. Float arithmetic never occurs on money.
2. **Recovered revenue = verified captures only.** The dashboard KPI and analytics `verifiedRecoveredPaise` count only `timeline_event.kind = verified_capture`. Retries, reminders, and failed attempts are excluded.
3. **No duplicate payment attempts.** `recovery_actions.idempotency_key` is UNIQUE. `invoice_payment_records.reference` is UNIQUE.
4. **No real financial execution.** All recovery and subscription actions are `dry_run=true` by default. No live Razorpay calls are made.
5. **Retry limits enforced.** `execute_recovery_action` checks `retry_count >= max_retries` before allowing execution.
6. **Captured payments stop recovery.** A case with `status = recovered` or `can_execute = false` rejects further execution actions server-side.
7. **LLM never executes financial operations.** Action routing is deterministic policy logic only; AI diagnosis is advisory.

---

## Database — 18 tables

| # | Table | Domain |
|---|---|---|
| 1 | `merchants` | Tenant root |
| 2 | `merchant_settings` | Settings |
| 3 | `customers` | Shared |
| 4 | `transactions` | Transactions |
| 5 | `transaction_events` | Transactions |
| 6 | `recovery_cases` | Recovery Center |
| 7 | `recovery_actions` | Recovery Center |
| 8 | `case_timeline_events` | Recovery Center |
| 9 | `subscriptions` | Subscriptions |
| 10 | `subscription_billing_history` | Subscriptions |
| 11 | `failed_renewal_events` | Subscriptions |
| 12 | `subscription_communications` | Subscriptions |
| 13 | `invoices` | Receivables |
| 14 | `invoice_payment_records` | Receivables |
| 15 | `invoice_reminders` | Receivables |
| 16 | `invoice_promises` | Receivables |
| 17 | `agent_activities` | AI Agents |
| 18 | `audit_logs` | Audit Logs |

---

## Known limitations

1. **Single-tenant.** All queries are scoped to `merchant_code = MID-DEMO-001`. Multi-tenancy requires an auth layer (not implemented).
2. **No authentication.** The API has no JWT or session tokens. Any client that can reach `127.0.0.1:8000` can call all endpoints.
3. **psycopg2 not supported on Python 3.14.** Use psycopg[binary] (psycopg3). The dialect string is `postgresql+psycopg://`.
4. **SQLite for tests only.** The Alembic migration targets PostgreSQL; SQLite is used only for the in-memory test fixture.
5. **AI diagnosis is static.** `AiDiagnosisOut` is populated from seed data. No real LLM call is made.
6. **ML probability is synthetic.** `ml_probability` values are generated by the seed script's PRNG, not a trained model.
7. **Aging buckets are set at seed time.** The `aging_bucket` column on invoices is computed when the seed runs and is not updated dynamically.
8. **No real Razorpay webhooks.** Integration status in settings is a stub. `webhookStatus = "connected"` is demo data.
9. **pytest-asyncio warning.** One `DeprecationWarning` from `asyncio.get_event_loop_policy` inside pytest-asyncio itself — not from project code.
