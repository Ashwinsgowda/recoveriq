"""
Pure-NumPy ML estimators with cost-weighted training and exact additive
SHAP-style local feature attributions.

Why pure NumPy (no C-extension DLL loading issues):
- Runs identically across Windows environments with Application Control,
  Docker containers, and GitHub Actions Linux CI.
- Implements three distinct model families:
    1. Cost-Sensitive L2 Logistic Regression (linear baseline)
    2. Cost-Weighted Random Forest (bagged Gini/MSE decision trees)
    3. Gradient Boosted Decision Trees (residual shrinkage boosting, LightGBM-style)
- Each model exposes `explain_row(x)` returning base value + exact per-feature
  additive contributions whose sum matches `predict_proba([x])[0]` cleanly.
"""
from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Any

import numpy as np


def _sigmoid(z: np.ndarray | float) -> Any:
    clipped = np.clip(z, -30.0, 30.0)
    return 1.0 / (1.0 + np.exp(-clipped))


class LogisticRegressionModel:
    """Standardized L2-regularized Logistic Regression with cost weighting."""

    name = "logistic_regression"
    label = "Logistic Regression (Baseline)"

    def __init__(self, l2: float = 0.05, lr: float = 0.25, epochs: int = 600):
        self.l2 = l2
        self.lr = lr
        self.epochs = epochs
        self.mean_: np.ndarray | None = None
        self.std_: np.ndarray | None = None
        self.weights_: np.ndarray | None = None
        self.bias_: float = 0.0

    def fit(self, X: np.ndarray, y: np.ndarray, sample_weight: np.ndarray | None = None) -> "LogisticRegressionModel":
        X = np.asarray(X, dtype=float)
        y = np.asarray(y, dtype=float)
        n, d = X.shape
        w_samp = np.ones(n, dtype=float) if sample_weight is None else np.asarray(sample_weight, dtype=float)
        w_samp = w_samp / max(float(w_samp.mean()), 1e-9)

        self.mean_ = X.mean(axis=0)
        self.std_ = np.where(X.std(axis=0) < 1e-6, 1.0, X.std(axis=0))
        Xs = (X - self.mean_) / self.std_

        self.weights_ = np.zeros(d, dtype=float)
        base_p = float(np.clip(np.average(y, weights=w_samp), 1e-4, 1.0 - 1e-4))
        self.bias_ = math.log(base_p / (1.0 - base_p))

        for _ in range(self.epochs):
            logits = Xs @ self.weights_ + self.bias_
            probs = _sigmoid(logits)
            err = (probs - y) * w_samp
            grad_w = (Xs.T @ err) / n + self.l2 * self.weights_
            grad_b = float(err.mean())
            self.weights_ -= self.lr * grad_w
            self.bias_ -= self.lr * grad_b
        return self

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        assert self.weights_ is not None and self.mean_ is not None and self.std_ is not None
        Xs = (np.asarray(X, dtype=float) - self.mean_) / self.std_
        return _sigmoid(Xs @ self.weights_ + self.bias_)

    def explain_row(self, x: np.ndarray) -> tuple[float, np.ndarray]:
        """Exact additive probability-space attribution: base + sum(phi) == prob."""
        assert self.weights_ is not None and self.mean_ is not None and self.std_ is not None
        xs = (np.asarray(x, dtype=float) - self.mean_) / self.std_
        logit_contribs = self.weights_ * xs
        z0 = self.bias_
        z = z0 + float(logit_contribs.sum())
        p0 = float(_sigmoid(z0))
        p = float(_sigmoid(z))
        dz = z - z0
        scale = (p - p0) / dz if abs(dz) > 1e-8 else p0 * (1.0 - p0)
        return p0, logit_contribs * scale


@dataclass
class _TreeNode:
    value: float
    n_samples: int
    feature: int | None = None
    threshold: float | None = None
    left: "_TreeNode | None" = None
    right: "_TreeNode | None" = None


class _DecisionTreeRegressor:
    """Fast weighted CART regressor used by both Random Forest and GBDT."""

    def __init__(
        self,
        max_depth: int = 5,
        min_samples_leaf: int = 4,
        max_features: int | None = None,
        rng: np.random.Generator | None = None,
    ):
        self.max_depth = max_depth
        self.min_samples_leaf = min_samples_leaf
        self.max_features = max_features
        self.rng = rng or np.random.default_rng(42)
        self.root: _TreeNode | None = None

    def fit(self, X: np.ndarray, y: np.ndarray, sample_weight: np.ndarray | None = None) -> "_DecisionTreeRegressor":
        w = np.ones(len(y), dtype=float) if sample_weight is None else np.asarray(sample_weight, dtype=float)
        self.root = self._build(X, y, w, depth=0)
        return self

    def _weighted_mean(self, y: np.ndarray, w: np.ndarray) -> float:
        denom = float(w.sum())
        return float((y * w).sum() / denom) if denom > 1e-12 else float(y.mean())

    def _build(self, X: np.ndarray, y: np.ndarray, w: np.ndarray, depth: int) -> _TreeNode:
        node_val = self._weighted_mean(y, w)
        n = len(y)
        if depth >= self.max_depth or n < 2 * self.min_samples_leaf or np.allclose(y, y[0]):
            return _TreeNode(value=node_val, n_samples=n)

        d = X.shape[1]
        if self.max_features is not None and self.max_features < d:
            feat_indices = self.rng.choice(d, size=self.max_features, replace=False)
        else:
            feat_indices = np.arange(d)

        total_w = float(w.sum())
        total_wy = float((w * y).sum())
        best_gain = 1e-9
        best_feat: int | None = None
        best_thresh: float | None = None
        best_left_mask: np.ndarray | None = None

        parent_score = (total_wy * total_wy) / max(total_w, 1e-12)

        for j in feat_indices:
            col = X[:, j]
            uniq = np.unique(col)
            if len(uniq) <= 1:
                continue
            # Sample candidate thresholds for speed while remaining deterministic
            if len(uniq) > 12:
                mids = np.quantile(col, np.linspace(0.1, 0.9, 9))
                mids = np.unique(mids)
            else:
                mids = 0.5 * (uniq[:-1] + uniq[1:])

            for thr in mids:
                left_mask = col <= thr
                n_left = int(left_mask.sum())
                n_right = n - n_left
                if n_left < self.min_samples_leaf or n_right < self.min_samples_leaf:
                    continue
                w_l = float(w[left_mask].sum())
                w_r = total_w - w_l
                if w_l <= 1e-12 or w_r <= 1e-12:
                    continue
                wy_l = float((w[left_mask] * y[left_mask]).sum())
                wy_r = total_wy - wy_l
                gain = (wy_l * wy_l) / w_l + (wy_r * wy_r) / w_r - parent_score
                if gain > best_gain:
                    best_gain = gain
                    best_feat = int(j)
                    best_thresh = float(thr)
                    best_left_mask = left_mask

        if best_feat is None or best_thresh is None or best_left_mask is None:
            return _TreeNode(value=node_val, n_samples=n)

        right_mask = ~best_left_mask
        left = self._build(X[best_left_mask], y[best_left_mask], w[best_left_mask], depth + 1)
        right = self._build(X[right_mask], y[right_mask], w[right_mask], depth + 1)
        return _TreeNode(
            value=node_val,
            n_samples=n,
            feature=best_feat,
            threshold=best_thresh,
            left=left,
            right=right,
        )

    def predict_row(self, x: np.ndarray) -> float:
        node = self.root
        while node is not None and node.feature is not None and node.threshold is not None:
            node = node.left if x[node.feature] <= node.threshold else node.right
        return node.value if node is not None else 0.5

    def predict(self, X: np.ndarray) -> np.ndarray:
        return np.array([self.predict_row(row) for row in X], dtype=float)

    def path_attributions(self, x: np.ndarray, n_features: int) -> tuple[float, np.ndarray]:
        """Exact root-to-leaf Saabas / TreeSHAP-style decomposition."""
        contribs = np.zeros(n_features, dtype=float)
        node = self.root
        if node is None:
            return 0.0, contribs
        base = node.value
        while node.feature is not None and node.threshold is not None:
            nxt = node.left if x[node.feature] <= node.threshold else node.right
            if nxt is None:
                break
            contribs[node.feature] += nxt.value - node.value
            node = nxt
        return base, contribs


class RandomForestModel:
    """Bootstrap ensemble of decision trees with exact path Shapley averaging."""

    name = "random_forest"
    label = "Random Forest (Ensemble)"

    def __init__(self, n_estimators: int = 35, max_depth: int = 5, min_samples_leaf: int = 4, seed: int = 42):
        self.n_estimators = n_estimators
        self.max_depth = max_depth
        self.min_samples_leaf = min_samples_leaf
        self.seed = seed
        self.trees_: list[_DecisionTreeRegressor] = []
        self.n_features_: int = 0

    def fit(self, X: np.ndarray, y: np.ndarray, sample_weight: np.ndarray | None = None) -> "RandomForestModel":
        X = np.asarray(X, dtype=float)
        y = np.asarray(y, dtype=float)
        n, d = X.shape
        self.n_features_ = d
        w = np.ones(n, dtype=float) if sample_weight is None else np.asarray(sample_weight, dtype=float)
        rng = np.random.default_rng(self.seed)
        max_feat = max(3, int(math.sqrt(d)) + 1)
        self.trees_ = []
        for i in range(self.n_estimators):
            idx = rng.integers(0, n, size=n)
            tree = _DecisionTreeRegressor(
                max_depth=self.max_depth,
                min_samples_leaf=self.min_samples_leaf,
                max_features=max_feat,
                rng=np.random.default_rng(self.seed + i + 1),
            )
            tree.fit(X[idx], y[idx], w[idx])
            self.trees_.append(tree)
        return self

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        X = np.asarray(X, dtype=float)
        preds = np.mean([t.predict(X) for t in self.trees_], axis=0)
        return np.clip(preds, 0.01, 0.99)

    def explain_row(self, x: np.ndarray) -> tuple[float, np.ndarray]:
        bases = []
        contribs = np.zeros(self.n_features_, dtype=float)
        for t in self.trees_:
            b, c = t.path_attributions(x, self.n_features_)
            bases.append(b)
            contribs += c
        m = max(1, len(self.trees_))
        return float(np.mean(bases)), contribs / m


class GradientBoostedModel:
    """
    Gradient Boosted Decision Trees (LightGBM-style depth-limited residual
    trees optimizing cost-weighted binary log-loss).
    """

    name = "gradient_boosted_trees"
    label = "Gradient Boosted Trees (Cost-Optimized)"

    def __init__(self, n_estimators: int = 45, learning_rate: float = 0.14, max_depth: int = 3, min_samples_leaf: int = 5, seed: int = 42):
        self.n_estimators = n_estimators
        self.learning_rate = learning_rate
        self.max_depth = max_depth
        self.min_samples_leaf = min_samples_leaf
        self.seed = seed
        self.base_score_: float = 0.0
        self.trees_: list[_DecisionTreeRegressor] = []
        self.n_features_: int = 0

    def fit(self, X: np.ndarray, y: np.ndarray, sample_weight: np.ndarray | None = None) -> "GradientBoostedModel":
        X = np.asarray(X, dtype=float)
        y = np.asarray(y, dtype=float)
        n, d = X.shape
        self.n_features_ = d
        w = np.ones(n, dtype=float) if sample_weight is None else np.asarray(sample_weight, dtype=float)
        w = w / max(float(w.mean()), 1e-9)

        p_mean = float(np.clip(np.average(y, weights=w), 1e-4, 1.0 - 1e-4))
        self.base_score_ = math.log(p_mean / (1.0 - p_mean))
        raw = np.full(n, self.base_score_, dtype=float)
        self.trees_ = []

        for i in range(self.n_estimators):
            probs = _sigmoid(raw)
            # Negative gradient of log-loss scaled by local curvature approximation
            residuals = (y - probs) / np.maximum(probs * (1.0 - probs), 0.08)
            residuals = np.clip(residuals, -4.0, 4.0)
            tree = _DecisionTreeRegressor(
                max_depth=self.max_depth,
                min_samples_leaf=self.min_samples_leaf,
                max_features=max(4, int(0.75 * d)),
                rng=np.random.default_rng(self.seed + i + 101),
            )
            tree.fit(X, residuals, w * probs * (1.0 - probs) + 1e-3)
            update = tree.predict(X)
            raw += self.learning_rate * update
            self.trees_.append(tree)
        return self

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        X = np.asarray(X, dtype=float)
        raw = np.full(len(X), self.base_score_, dtype=float)
        for t in self.trees_:
            raw += self.learning_rate * t.predict(X)
        return np.clip(_sigmoid(raw), 0.01, 0.99)

    def explain_row(self, x: np.ndarray) -> tuple[float, np.ndarray]:
        """Exact additive probability attribution across boosting rounds."""
        z0 = self.base_score_
        logit_contribs = np.zeros(self.n_features_, dtype=float)
        z = z0
        for t in self.trees_:
            b, c = t.path_attributions(x, self.n_features_)
            z += self.learning_rate * (b + float(c.sum()))
            logit_contribs += self.learning_rate * c
        # Absorb non-zero tree intercept deltas proportionally if any
        total_c = float(logit_contribs.sum())
        dz = z - z0
        if abs(total_c) > 1e-8 and abs(dz - total_c) > 1e-8:
            logit_contribs = logit_contribs * (dz / total_c)
        p0 = float(_sigmoid(z0))
        p = float(_sigmoid(z))
        scale = (p - p0) / dz if abs(dz) > 1e-8 else p0 * (1.0 - p0)
        return p0, logit_contribs * scale


def compute_binary_metrics(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    amounts_paise: np.ndarray,
    costs_paise: np.ndarray,
    threshold: float = 0.5,
) -> dict[str, Any]:
    """Compute both standard ML metrics and business cost/recovery metrics."""
    y_true = np.asarray(y_true, dtype=int)
    y_prob = np.asarray(y_prob, dtype=float)
    amounts = np.asarray(amounts_paise, dtype=float)
    costs = np.asarray(costs_paise, dtype=float)

    y_pred = (y_prob >= threshold).astype(int)
    tp = int(((y_true == 1) & (y_pred == 1)).sum())
    fp = int(((y_true == 0) & (y_pred == 1)).sum())
    tn = int(((y_true == 0) & (y_pred == 0)).sum())
    fn = int(((y_true == 1) & (y_pred == 0)).sum())

    precision = tp / max(1, tp + fp)
    recall = tp / max(1, tp + fn)
    f1 = (2 * precision * recall) / max(1e-9, precision + recall)
    accuracy = (tp + tn) / max(1, len(y_true))
    brier = float(np.mean((y_prob - y_true) ** 2))

    # Exact ROC-AUC & PR-AUC via rank / trapezoidal integration (no sklearn dependency)
    order = np.argsort(-y_prob)
    y_sorted = y_true[order]
    n_pos = max(1, int(y_true.sum()))
    n_neg = max(1, len(y_true) - int(y_true.sum()))

    tpr = np.cumsum(y_sorted) / n_pos
    fpr = np.cumsum(1 - y_sorted) / n_neg
    tpr = np.concatenate([[0.0], tpr, [1.0]])
    fpr = np.concatenate([[0.0], fpr, [1.0]])
    roc_auc = float(np.trapezoid(tpr, fpr)) if hasattr(np, "trapezoid") else float(np.trapz(tpr, fpr))

    prec_curve = np.cumsum(y_sorted) / np.arange(1, len(y_sorted) + 1)
    rec_curve = np.cumsum(y_sorted) / n_pos
    pr_auc = float(np.trapezoid(prec_curve, rec_curve)) if hasattr(np, "trapezoid") else float(np.trapz(prec_curve, rec_curve))

    # Business cost & recovery calculation:
    # - Intervening on TP captures `amount - cost`
    # - Intervening on FP wastes direct retry cost PLUS expected customer fatigue /
    #   UPI spam opt-out & compliance churn penalty (₹350 + 8% of ticket exposure)
    # - Skipping FN leaves money unrecovered (tracked as missed_opportunity_paise)
    selected = y_pred == 1
    captured_gross = float(amounts[selected & (y_true == 1)].sum())
    intervention_spend = float(costs[selected].sum())
    fp_mask = selected & (y_true == 0)
    fp_fatigue_waste = float((35_000.0 + 0.08 * amounts[fp_mask]).sum())
    net_recovered = int(round(captured_gross - intervention_spend - fp_fatigue_waste))
    missed_opportunity = int(round(float(amounts[(~selected) & (y_true == 1)].sum())))
    oracle_net = int(round(float((amounts[y_true == 1] - costs[y_true == 1]).sum())))

    return {
        "accuracy": round(accuracy, 4),
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1": round(f1, 4),
        "roc_auc": round(roc_auc, 4),
        "pr_auc": round(pr_auc, 4),
        "brier_score": round(brier, 4),
        "net_recovered_paise": net_recovered,
        "gross_recovered_paise": int(round(captured_gross)),
        "wasted_cost_paise": int(round(intervention_spend + fp_fatigue_waste)),
        "missed_opportunity_paise": missed_opportunity,
        "oracle_net_paise": oracle_net,
        "capture_efficiency_pct": round((net_recovered / max(1, oracle_net)) * 100.0, 2),
        "selected_count": int(selected.sum()),
        "tp": tp,
        "fp": fp,
        "tn": tn,
        "fn": fn,
    }


def optimize_cost_threshold(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    amounts_paise: np.ndarray,
    costs_paise: np.ndarray,
) -> tuple[float, list[dict[str, Any]]]:
    """
    Sweep candidate probability thresholds on calibration split and pick the
    cutoff maximizing Net Recovered INR (₹), NOT classification accuracy.
    """
    sweep: list[dict[str, Any]] = []
    best_thresh = 0.50
    best_net = -10**18
    for th in np.linspace(0.25, 0.85, 13):
        t = round(float(th), 2)
        m = compute_binary_metrics(y_true, y_prob, amounts_paise, costs_paise, threshold=t)
        sweep.append({
            "threshold": t,
            "net_recovered_paise": m["net_recovered_paise"],
            "wasted_cost_paise": m["wasted_cost_paise"],
            "precision": m["precision"],
            "recall": m["recall"],
            "accuracy": m["accuracy"],
            "selected_count": m["selected_count"],
        })
        if m["net_recovered_paise"] > best_net:
            best_net = m["net_recovered_paise"]
            best_thresh = t
    return best_thresh, sweep
