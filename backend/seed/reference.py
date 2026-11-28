"""
Static reference data for synthetic seed generation.
All names, plans and amounts are fictional.
"""
from __future__ import annotations

# ── Customers ─────────────────────────────────────────────────────────────────

INDIVIDUAL_CUSTOMERS = [
    ("Aarav Sharma",    "aarav.sharma@example.in",      "+91 98765 00001"),
    ("Diya Patel",      "diya.patel@example.in",         "+91 98765 00002"),
    ("Vihaan Reddy",    "vihaan.reddy@example.in",       "+91 98765 00003"),
    ("Ananya Iyer",     "ananya.iyer@example.in",        "+91 98765 00004"),
    ("Kabir Nair",      "kabir.nair@example.in",         "+91 98765 00005"),
    ("Ishaan Gupta",    "ishaan.gupta@example.in",       "+91 98765 00006"),
    ("Saanvi Mehta",    "saanvi.mehta@example.in",       "+91 98765 00007"),
    ("Arjun Rao",       "arjun.rao@example.in",          "+91 98765 00008"),
    ("Myra Singh",      "myra.singh@example.in",         "+91 98765 00009"),
    ("Reyansh Das",     "reyansh.das@example.in",        "+91 98765 00010"),
    ("Priya Krishnan",  "priya.krishnan@example.in",     "+91 98765 00011"),
    ("Aditya Joshi",    "aditya.joshi@example.in",       "+91 98765 00012"),
    ("Riya Verma",      "riya.verma@example.in",         "+91 98765 00013"),
    ("Arnav Bose",      "arnav.bose@example.in",         "+91 98765 00014"),
    ("Kavya Pillai",    "kavya.pillai@example.in",       "+91 98765 00015"),
    ("Dhruv Malhotra",  "dhruv.malhotra@example.in",     "+91 98765 00016"),
    ("Zara Khan",       "zara.khan@example.in",          "+91 98765 00017"),
    ("Vivaan Aggarwal", "vivaan.aggarwal@example.in",    "+91 98765 00018"),
    ("Nisha Saxena",    "nisha.saxena@example.in",       "+91 98765 00019"),
    ("Ravi Shankar",    "ravi.shankar@example.in",       "+91 98765 00020"),
    ("Tanvi Chandra",   "tanvi.chandra@example.in",      "+91 98765 00021"),
    ("Yash Bhatt",      "yash.bhatt@example.in",         "+91 98765 00022"),
    ("Meera Soni",      "meera.soni@example.in",         "+91 98765 00023"),
    ("Rohan Kapoor",    "rohan.kapoor@example.in",       "+91 98765 00024"),
    ("Anjali Desai",    "anjali.desai@example.in",       "+91 98765 00025"),
    ("Karan Thakur",    "karan.thakur@example.in",       "+91 98765 00026"),
    ("Pooja Mishra",    "pooja.mishra@example.in",       "+91 98765 00027"),
    ("Nikhil Ghosh",    "nikhil.ghosh@example.in",       "+91 98765 00028"),
    ("Sneha Rajan",     "sneha.rajan@example.in",        "+91 98765 00029"),
    ("Dev Pandey",      "dev.pandey@example.in",         "+91 98765 00030"),
]

BUSINESS_CUSTOMERS = [
    ("Globex Corp",         "billing@globex.example.com",       "+91 22 4000 0001"),
    ("Initech LLC",         "accounts@initech.example.com",     "+91 22 4000 0002"),
    ("Umbrella Industries", "finance@umbrella.example.com",     "+91 22 4000 0003"),
    ("Hooli Technologies",  "ar@hooli.example.com",             "+91 22 4000 0004"),
    ("Pied Piper Pvt Ltd",  "billing@piedpiper.example.com",    "+91 22 4000 0005"),
    ("Vandelay Exports",    "ap@vandelay.example.com",          "+91 22 4000 0006"),
    ("Soylent Foods Co",    "accounts@soylent.example.com",     "+91 22 4000 0007"),
    ("Stark Retail Ltd",    "payments@stark.example.com",       "+91 22 4000 0008"),
    ("Dunder Mifflin IN",   "billing@dundermifflin.example.com","+91 22 4000 0009"),
    ("Prestige Worldwide",  "finance@prestige.example.com",     "+91 22 4000 0010"),
]

ALL_CUSTOMERS = INDIVIDUAL_CUSTOMERS + BUSINESS_CUSTOMERS  # 40 total

# ── Payment methods and weights ───────────────────────────────────────────────

PAYMENT_METHODS = ["upi", "card", "netbanking", "wallet", "emandate"]
PAYMENT_METHOD_WEIGHTS = [0.42, 0.30, 0.15, 0.08, 0.05]

# ── Failure categories and weights (among failed transactions) ────────────────

FAILURE_CATEGORIES = [
    "insufficient_funds",
    "card_declined",
    "network_error",
    "expired_card",
    "fraud_block",
    "incorrect_cvv",
]
FAILURE_WEIGHTS = [0.26, 0.22, 0.20, 0.13, 0.11, 0.08]

FAILURE_LABELS: dict[str, str] = {
    "insufficient_funds": "Insufficient funds",
    "card_declined":      "Card declined",
    "network_error":      "Network / gateway timeout",
    "expired_card":       "Expired card",
    "fraud_block":        "Fraud block",
    "incorrect_cvv":      "Incorrect CVV",
}

# fraud_block is a hard decline — not eligible for recovery.
RECOVERY_ELIGIBLE_FAILURES = {
    "insufficient_funds", "card_declined", "network_error",
    "expired_card", "incorrect_cvv",
}

# ── Transaction amount buckets (paise) ────────────────────────────────────────
# (min, max, weight)
AMOUNT_BUCKETS = [
    (100_00,    999_00,   0.20),   # ₹100–₹999
    (1_000_00,  4_999_00, 0.35),   # ₹1,000–₹4,999
    (5_000_00,  19_999_00,0.25),   # ₹5,000–₹19,999
    (20_000_00, 99_999_00,0.15),   # ₹20,000–₹99,999
    (1_00_000_00,10_00_000_00,0.05),# ₹1 L–₹10 L
]

# ── Transaction status distribution ──────────────────────────────────────────

TX_STATUSES = ["captured", "failed", "pending", "refunded", "cancelled"]
TX_STATUS_WEIGHTS = [0.55, 0.37, 0.05, 0.02, 0.01]

# ── Recovery case status distribution ────────────────────────────────────────

RC_STATUSES = ["open", "approved", "executing", "recovered", "failed", "stopped", "ineligible"]
RC_STATUS_WEIGHTS = [0.20, 0.10, 0.05, 0.35, 0.20, 0.05, 0.05]

# ── Subscription plans ────────────────────────────────────────────────────────
# (name, description, interval, amount_paise)
SUBSCRIPTION_PLANS = [
    ("Starter Monthly",     "Basic features, monthly billing",    "monthly",     49900),
    ("Pro Monthly",         "Full features, monthly billing",      "monthly",     99900),
    ("Business Monthly",    "Team features, monthly billing",      "monthly",    299900),
    ("Starter Annual",      "Basic features, annual billing",      "yearly",    4_990_00),
    ("Pro Annual",          "Full features, annual billing",       "yearly",    9_990_00),
    ("Enterprise Annual",   "Enterprise features, annual billing", "yearly",   29_990_00),
    ("Starter Quarterly",   "Basic features, quarterly billing",   "quarterly", 1_490_00),
    ("Pro Quarterly",       "Full features, quarterly billing",    "quarterly", 2_990_00),
]

# ── Invoice amount buckets (paise) for B2B invoices ──────────────────────────
INVOICE_BUCKETS = [
    (10_000_00,  49_999_00, 0.30),   # ₹10K–₹50K
    (50_000_00, 1_99_999_00,0.40),   # ₹50K–₹2L
    (2_00_000_00,9_99_999_00,0.20),  # ₹2L–₹10L
    (10_00_000_00,50_00_000_00,0.10),# ₹10L–₹50L
]

# ── AI agent definitions (static) ────────────────────────────────────────────
AGENT_DEFINITIONS = [
    ("revenue_detective",   "Revenue Detective",   "llm_reasoning"),
    ("root_cause_analyst",  "Root Cause Analyst",  "llm_reasoning"),
    ("recovery_strategist", "Recovery Strategist", "ml_prediction"),
    ("recovery_executor",   "Recovery Executor",   "deterministic"),
    ("recovery_auditor",    "Recovery Auditor",    "deterministic"),
]

# ── AI diagnosis templates ────────────────────────────────────────────────────
ROOT_CAUSES: dict[str, str] = {
    "insufficient_funds": "Account balance below payment amount at time of charge.",
    "expired_card":       "Card expiry date passed. Gateway rejected the token.",
    "network_error":      "Acquiring bank timeout during authorisation window.",
    "card_declined":      "Issuer soft-declined; no specific reason code returned.",
    "incorrect_cvv":      "CVV mismatch on card-present verification.",
}

RECOMMENDATIONS: dict[str, str] = {
    "insufficient_funds": "Schedule retry 3–5 days from now, near typical payday.",
    "expired_card":       "Send a card-update link to the customer before retrying.",
    "network_error":      "Auto-retry via dunning within the next 24 hours.",
    "card_declined":      "Send payment-update link; allow customer to switch method.",
    "incorrect_cvv":      "Request CVV re-entry via secure hosted page.",
}

EVIDENCE: dict[str, list[str]] = {
    "insufficient_funds": [
        "Previous successful charge 32 days ago suggests salary cycle.",
        "Customer has 2 prior successful retries after a 4-day gap.",
        "No fraud signals in the last 90 days.",
    ],
    "expired_card": [
        "Card token expired 14 days ago.",
        "No alternative payment method on file.",
        "Customer last logged in 6 days ago — reachable.",
    ],
    "network_error": [
        "Gateway timeout code 504 — not a card decline.",
        "3 similar timeouts from same acquirer in past hour.",
        "Payment amount within normal range for this customer.",
    ],
    "card_declined": [
        "Soft decline — issuer did not provide a reason code.",
        "Customer has a history of successful retries within 48 hours.",
        "No velocity flags on this account.",
    ],
    "incorrect_cvv": [
        "CVV validation failed on first attempt.",
        "Card number and expiry are valid — likely a transcription error.",
        "Customer has not attempted again — reachable.",
    ],
}

RECOMMENDED_ACTIONS: dict[str, str] = {
    "insufficient_funds": "retry_charge",
    "expired_card":       "send_link",
    "network_error":      "retry_charge",
    "card_declined":      "send_link",
    "incorrect_cvv":      "send_link",
}

RECOMMENDED_ACTION_LABELS: dict[str, str] = {
    "retry_charge": "Retry charge",
    "send_link":    "Send payment link",
}
