"""
Train the recovery probability model.

Usage (from backend/):
    python -m ml.train

What it does:
1. Reads all RecoveryCases from the database.
2. Extracts features using ml/features.py.
3. Labels each case: 1 = recovered, 0 = not recovered.
4. Trains a Random Forest classifier (scikit-learn).
5. Evaluates on a held-out test split.
6. Saves the model to ml/recovery_model.joblib.

Requirements: scikit-learn, joblib (both in requirements-ml.txt)
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

# Make app importable when running as `python -m ml.train` from backend/
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import classification_report, roc_auc_score
from sklearn.model_selection import train_test_split

from app.database import SessionLocal
from app.models.recovery import RecoveryCase
from app.models.transaction import Transaction
from ml.features import FEATURE_NAMES, extract_features

MODEL_PATH = Path(__file__).parent / "recovery_model.joblib"

# Cases in these statuses have a clear label.
POSITIVE_STATUSES = {"recovered"}
NEGATIVE_STATUSES = {"failed", "stopped", "ineligible"}


def load_training_data():
    db = SessionLocal()
    try:
        cases = (
            db.query(RecoveryCase)
            .join(Transaction, RecoveryCase.transaction_id == Transaction.id)
            .filter(RecoveryCase.status.in_(POSITIVE_STATUSES | NEGATIVE_STATUSES))
            .all()
        )
        print(f"Found {len(cases)} labeled cases for training.")

        X, y = [], []
        for case in cases:
            tx = db.get(Transaction, case.transaction_id)
            if tx is None:
                continue
            retry_count = len(case.actions) if case.actions else 0
            features = extract_features(case, tx, retry_count)
            label = 1 if case.status in POSITIVE_STATUSES else 0
            X.append(features)
            y.append(label)

        return np.array(X, dtype=float), np.array(y, dtype=int)
    finally:
        db.close()


def train():
    X, y = load_training_data()

    if len(X) < 10:
        print("ERROR: not enough labeled cases to train (need at least 10).")
        sys.exit(1)

    pos = y.sum()
    neg = len(y) - pos
    print(f"Label distribution: {pos} recovered (positive), {neg} not recovered (negative)")

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    # Random Forest — robust on small tabular datasets, no scaling needed.
    model = RandomForestClassifier(
        n_estimators=200,
        max_depth=8,
        min_samples_leaf=3,
        class_weight="balanced",   # handles imbalanced recovered/failed ratio
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)

    # Evaluation
    y_pred = model.predict(X_test)
    y_prob = model.predict_proba(X_test)[:, 1]

    print("\n── Evaluation on held-out test set ──")
    print(classification_report(y_test, y_pred, target_names=["not_recovered", "recovered"]))

    if len(set(y_test)) > 1:
        auc = roc_auc_score(y_test, y_prob)
        print(f"ROC-AUC: {auc:.3f}")

    # Feature importances
    print("\n── Feature importances ──")
    for name, imp in sorted(
        zip(FEATURE_NAMES, model.feature_importances_),
        key=lambda x: x[1], reverse=True
    ):
        bar = "█" * int(imp * 40)
        print(f"  {name:<20} {imp:.3f}  {bar}")

    # Save
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, MODEL_PATH)
    print(f"\nModel saved → {MODEL_PATH}")
    return model


if __name__ == "__main__":
    train()
