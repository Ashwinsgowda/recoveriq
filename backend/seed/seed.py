"""
RecoverIQ synthetic data seeder.

Usage (from backend/):
  python -m seed.seed                     # Seed (idempotent)
  python -m seed.seed --reset             # Reset demo data, then reseed
  python -m seed.seed --reset --no-seed   # Reset only, do not reseed

Safety contract:
  - Only records with data_source = 'demo' are deleted on --reset.
  - Non-demo merchant data is never touched.
  - Normal seed runs are idempotent; re-running does not create duplicates.
  - Recovered revenue = verified_capture timeline events ONLY.
"""
from __future__ import annotations

import argparse
import sys
import time

from sqlalchemy import text

from app.database import SessionLocal
from seed.generators.agents import seed_agents
from seed.generators.audit import seed_audit
from seed.generators.customers import seed_customers
from seed.generators.invoices import seed_invoices
from seed.generators.merchant import DEMO_MERCHANT_CODE, get_or_create_merchant
from seed.generators.recovery import seed_recovery
from seed.generators.subscriptions import seed_subscriptions
from seed.generators.transactions import seed_transactions
from seed.prng import PRNG, GLOBAL_SEED


def reset_demo_data(db) -> None:
    """
    Delete only records where data_source = 'demo'.
    Deletion is ordered to respect foreign-key constraints.
    Non-synthetic records are never touched.
    """
    print("Resetting synthetic demo data …")

    # Order: children first, parents last.
    deletion_steps = [
        # Leaf tables (no children).
        ("audit_logs",                   "data_source = 'demo'"),
        ("agent_activities",             "data_source = 'demo'"),
        ("case_timeline_events",
         "case_id IN (SELECT id FROM recovery_cases WHERE merchant_id IN "
         "(SELECT id FROM merchants WHERE merchant_code = :mc))"),
        ("recovery_actions",
         "case_id IN (SELECT id FROM recovery_cases WHERE merchant_id IN "
         "(SELECT id FROM merchants WHERE merchant_code = :mc))"),
        ("recovery_cases",
         "merchant_id IN (SELECT id FROM merchants WHERE merchant_code = :mc)"),
        ("transaction_events",
         "transaction_id IN (SELECT id FROM transactions WHERE merchant_id IN "
         "(SELECT id FROM merchants WHERE merchant_code = :mc))"),
        ("transactions",
         "merchant_id IN (SELECT id FROM merchants WHERE merchant_code = :mc)"),
        ("subscription_communications",
         "subscription_id IN (SELECT id FROM subscriptions WHERE merchant_id IN "
         "(SELECT id FROM merchants WHERE merchant_code = :mc))"),
        ("failed_renewal_events",
         "subscription_id IN (SELECT id FROM subscriptions WHERE merchant_id IN "
         "(SELECT id FROM merchants WHERE merchant_code = :mc))"),
        ("subscription_billing_history",
         "subscription_id IN (SELECT id FROM subscriptions WHERE merchant_id IN "
         "(SELECT id FROM merchants WHERE merchant_code = :mc))"),
        ("subscriptions",
         "merchant_id IN (SELECT id FROM merchants WHERE merchant_code = :mc)"),
        ("invoice_promises",
         "invoice_id IN (SELECT id FROM invoices WHERE merchant_id IN "
         "(SELECT id FROM merchants WHERE merchant_code = :mc))"),
        ("invoice_reminders",
         "invoice_id IN (SELECT id FROM invoices WHERE merchant_id IN "
         "(SELECT id FROM merchants WHERE merchant_code = :mc))"),
        ("invoice_payment_records",
         "invoice_id IN (SELECT id FROM invoices WHERE merchant_id IN "
         "(SELECT id FROM merchants WHERE merchant_code = :mc))"),
        ("invoices",
         "merchant_id IN (SELECT id FROM merchants WHERE merchant_code = :mc)"),
        ("customers",
         "merchant_id IN (SELECT id FROM merchants WHERE merchant_code = :mc)"),
        ("merchant_settings",
         "merchant_id IN (SELECT id FROM merchants WHERE merchant_code = :mc)"),
        ("merchants", "merchant_code = :mc"),
    ]

    for table, where in deletion_steps:
        result = db.execute(
            text(f"DELETE FROM {table} WHERE {where}"),  # noqa: S608
            {"mc": DEMO_MERCHANT_CODE},
        )
        if result.rowcount:
            print(f"  Deleted {result.rowcount:>6,} rows from {table}")

    db.commit()
    print("Reset complete.")


def run_seed(db) -> None:
    rng = PRNG(GLOBAL_SEED)

    print("Seeding merchant …")
    merchant = get_or_create_merchant(db)
    db.commit()

    print("Seeding customers …")
    customers = seed_customers(db, merchant.id)
    db.commit()

    print("Seeding transactions …")
    transactions = seed_transactions(db, rng, merchant.id, customers)
    db.commit()
    print(f"  {len(transactions):,} transactions")

    print("Seeding recovery cases …")
    cases = seed_recovery(db, rng, merchant.id, transactions)
    db.commit()
    print(f"  {len(cases):,} recovery cases")

    print("Seeding subscriptions …")
    subs = seed_subscriptions(db, rng, merchant.id, customers)
    db.commit()
    print(f"  {len(subs):,} subscriptions")

    print("Seeding invoices …")
    invoices = seed_invoices(db, rng, merchant.id, customers)
    db.commit()
    print(f"  {len(invoices):,} invoices")

    print("Seeding agent activities …")
    activities = seed_agents(db, rng, merchant.id, cases)
    db.commit()
    print(f"  {len(activities):,} agent activities")

    print("Seeding audit logs …")
    logs = seed_audit(db, rng, merchant.id, transactions, cases)
    db.commit()
    print(f"  {len(logs):,} audit log entries")

    total = (
        1  # merchant
        + 1  # settings
        + len(customers)
        + len(transactions)
        + len(subs)
        + len(invoices)
        + len(cases)
        + len(activities)
        + len(logs)
    )
    print(f"\nSeed complete. ~{total:,} records inserted.")


def main() -> None:
    parser = argparse.ArgumentParser(description="RecoverIQ synthetic data seeder.")
    parser.add_argument("--reset", action="store_true", help="Delete demo data before seeding.")
    parser.add_argument(
        "--no-seed", action="store_true",
        help="With --reset: wipe demo data only, do not reseed."
    )
    args = parser.parse_args()

    if args.no_seed and not args.reset:
        print("--no-seed requires --reset.", file=sys.stderr)
        sys.exit(1)

    start = time.monotonic()
    db = SessionLocal()
    try:
        if args.reset:
            reset_demo_data(db)
        if not args.no_seed:
            run_seed(db)
    except Exception as exc:
        db.rollback()
        print(f"\nSeed failed: {exc}", file=sys.stderr)
        raise
    finally:
        db.close()

    elapsed = time.monotonic() - start
    print(f"Done in {elapsed:.1f}s.")


if __name__ == "__main__":
    main()
