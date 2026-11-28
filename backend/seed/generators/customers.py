"""Create 40 demo customers (30 individuals + 10 businesses)."""
from __future__ import annotations

from sqlalchemy.orm import Session

from app.models.customer import Customer
from seed.reference import ALL_CUSTOMERS


def seed_customers(db: Session, merchant_id: str) -> list[Customer]:
    customers: list[Customer] = []
    for i, (name, email, phone) in enumerate(ALL_CUSTOMERS):
        ext_id = f"DEMO-CUST-{i+1:04d}"
        existing = db.query(Customer).filter_by(
            merchant_id=merchant_id, external_id=ext_id
        ).first()
        if existing:
            customers.append(existing)
            continue
        c = Customer(
            merchant_id=merchant_id,
            external_id=ext_id,
            name=name,
            email=email,
            phone=phone,
            is_active=True,
        )
        db.add(c)
        customers.append(c)
    db.flush()
    return customers
