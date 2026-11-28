# RecoverIQ — Backend

FastAPI backend for the RecoverIQ AI-powered Revenue Recovery and Orchestration Platform.

## Requirements

- Python 3.14+ (tested on 3.14.7)
- pip 26+
- PostgreSQL 15+ (Phase 2 onwards; not needed for Phase 1)

## Directory structure

```
backend/
├── app/
│   ├── config.py          # pydantic-settings — all config from env vars
│   ├── database.py        # SQLAlchemy engine + session (Phase 2)
│   ├── main.py            # FastAPI app factory
│   └── routers/
│       └── health.py      # GET /health
├── .env                   # Local overrides — never commit
├── .env.example           # Template — commit this
├── requirements.txt       # Pinned dependencies
└── README.md
```

## Setup (Windows PowerShell)

Run all commands from the `backend/` directory.

### 1. Create and activate a virtual environment

```powershell
cd C:\Users\user\.kiro\crew\workspace\backend

python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

If the activation script is blocked by execution policy, run once as admin:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

### 2. Install dependencies

```powershell
pip install -r requirements.txt
```

### 3. Configure environment

```powershell
Copy-Item .env.example .env
# Edit .env with your values (database URL, secret key, etc.)
```

The defaults in `.env.example` work for local development without a database (Phase 1).

### 4. Run the development server

```powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

The server reloads automatically on file changes.

### 5. Verify

```powershell
# In a separate terminal (venv not required for curl/Invoke-WebRequest)
Invoke-WebRequest -Uri http://127.0.0.1:8000/health | Select-Object -ExpandProperty Content
```

Or open in a browser: http://127.0.0.1:8000/health

Interactive API docs: http://127.0.0.1:8000/docs

---

## Implementation phases

| Phase | Status | Contents |
|---|---|---|
| 1 | ✅ Done | Scaffold, config, CORS, `/health` |
| 2 | Pending | SQLAlchemy models, Alembic migrations |
| 3 | Pending | Pydantic schemas matching frontend types |
| 4 | Pending | Synthetic data seed script |
| 5 | Pending | Dashboard, Transactions, Recovery Cases routers |
| 6 | Pending | Subscriptions, Receivables, Agents, Analytics, Audit, Settings routers |
| 7 | Pending | Frontend API client + `NEXT_PUBLIC_DEMO_MODE` |
| 8 | Pending | Full integration tests + verified build |

---

## Key conventions

- **Money:** all amounts are integer **paise** (`int`, never `float`). 1 INR = 100 paise.
- **Pagination envelope:** `{ "items": [...], "total": N, "page": N, "pageSize": N, "totalPages": N }`
- **Error envelope:** `{ "error": { "code": "SNAKE_CASE", "message": "..." } }`
- **Demo mode:** when `DEMO_MODE=true` the backend serves synthetic data; no real payment gateway calls are made.
- **Secrets:** API keys and credentials are never returned from any endpoint.
