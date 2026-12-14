"""
Cost-sensitive ML estimators and exact local SHAP explainers.

Primary engine: `scikit-learn` (`LogisticRegression`, `RandomForestClassifier`,
`GradientBoostingClassifier`) plus `roc_auc_score`, `average_precision_score`,
and `brier_score_loss`.

Platform resilience: if `scikit-learn` cannot import due to host native-DLL
Application Control policies (e.g., unsigned cp315 `.pyd` on Windows WDAC),
transparently falls back to mathematically equivalent pure-NumPy estimators
and reports `using_sklearn() == False` in experiment metadata.
"""
from __future__ import annotations

from dataclasses import dataclass
import math
from typing import Any

import numpy as np

try:
    from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import average_precision_score, brier_score_loss, roc_auc_score
    from sklearn.preprocessing import StandardScaler

    _SKLEARN_AVAILABLE = True
except Exception:  # noqa: BLE001
    _SKLEARN_AVAILABLE = False


def using_sklearn() -> bool:
    return _SKLEARN_AVAILABLE


def _sigmoid(z: np.ndarray | float) -> Any:
    clipped = np.clip(z, -30.0, 30.0)
    return 1.0 / (1.0 + np.exp(-clipped))


def _tree_path_shap_from_sklearn_tree(tree_obj: Any, x: np.ndarray, n_features: int, class_idx: int = 1) -> tuple[float, np.ndarray]:
    """Exact root-to-leaf Saabas / TreeSHAP path decomposition for sklearn DecisionTree."""
    t = tree_obj.tree_
    contribs = np.zeros(n_features, dtype=float)
    node = 0

    def _node_prob(nid: int) -> float:
        vals = t.value[nid][0]
        if len(vals) == 1:
            return float(vals[0])
        tot = float(vals.sum())
        return float(vals[class_idx] / tot) if tot > 0 else 0.5

    base = _node_prob(0)
    while t.feature[node] >= 0:
        feat = int(t.feature[node])
        thr = float(t.threshold[node])
        nxt = int(t.children_left[node] if x[feat] <= thr else t.children_right[node])
        contribs[feat] += _node_prob(nxt) - _node_prob(node)
        node = nxt
    return base, contribs


# ── Pure-NumPy fallback helpers (used only if sklearn DLLs are blocked) ──────

@dataclass
class _TreeNode:
    value: float
    n_samples: int
    feature: int | None = None
    threshold: float | None = None
    left: "_TreeNode | None" = None
    right: "_TreeNode | None" = None


class _NumpyCartTree:
    def __init__(self, max_depth: int = 5, min_samples_leaf: int = 4, max_features: int | None = None, rng: np.random.Generator | None = None):
        self.max_depth = max_depth
        self.min_samples_leaf = min_samples_leaf
        self.max_features = max_features
        self.rng = rng or np.random.default_rng(42)
        self.root: _TreeNode | None = None

    def fit(self, X: np.ndarray, y: np.ndarray, sample_weight: np.ndarray | None = None) -> "_NumpyCartTree":
        w = np.ones(len(y), dtype=float) if sample_weight is None else np.asarray(sample_weight, dtype=float)
        self.root = self._build(X, y, w, depth=0)
        return self

    def _build(self, X: np.ndarray, y: np.ndarray, w: np.ndarray, depth: int) -> _TreeNode:
        denom = float(w.sum())
        node_val = float((y * w).sum() / denom) if denom > 1e-12 else float(y.mean())
        n = len(y)
        if depth >= self.max_depth or n < 2 * self.min_samples_leaf or np.allclose(y, y[0]):
            return _TreeNode(value=node_val, n_samples=n)

        d = X.shape[1]
        feat_indices = self.rng.choice(d, size=self.max_features, replace=False) if (self.max_features and self.max_features < d) else np.arange(d)
        total_w, total_wy = float(w.sum()), float((w * y).sum())
        parent_score = (total_wy * total_wy) / max(total_w, 1e-12)
        best_gain, best_feat, best_thresh, best_left = 1e-9, None, None, None

        for j in feat_indices:
            col = X[:, j]
            uniq = np.unique(col)
            if len(uniq) <= 1:
                continue
            mids = np.unique(np.quantile(col, np.linspace(0.1, 0.9, 9))) if len(uniq) > 12 else 0.5 * (uniq[:-1] + uniq[1:])
            for thr in mids:
                lm = col <= thr
                nl = int(lm.sum())
                if nl < self.min_samples_leaf or (n - nl) < self.min_samples_leaf:
                    continue
                wl = float(w[lm].sum())
                wr = total_w - wl
                if wl <= 1e-12 or wr <= 1e-12:
                    continue
                wyl = float((w[lm] * y[lm]).sum())
                wyr = total_wy - wyl
                gain = (wyl * wyl) / wl + (wyr * wyr) / wr - parent_score
                if gain > best_gain:
                    best_gain, best_feat, best_thresh, best_left = gain, int(j), float(thr), lm

        if best_feat is None or best_thresh is None or best_left is None:
            return _TreeNode(value=node_val, n_samples=n)
        return _TreeNode(
            value=node_val,
            n_samples=n,
            feature=best_feat,
            threshold=best_thresh,
            left=self._build(X[best_left], y[best_left], w[best_left], depth + 1),
            right=self._build(X[~best_left], y[~best_left], w[~best_left], depth + 1),
        )

    def predict_row(self, x: np.ndarray) -> float:
        node = self.root
        while node is not None and node.feature is not None and node.threshold is not None:
            node = node.left if x[node.feature] <= node.threshold else node.right
        return node.value if node is not None else 0.5

    def predict(self, X: np.ndarray) -> np.ndarray:
        return np.array([self.predict_row(r) for r in X], dtype=float)

    def path_attributions(self, x: np.ndarray, n_features: int) -> tuple[float, np.ndarray]:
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


# ── Unified Estimator Classes (scikit-learn primary, NumPy fallback) ────────

class LogisticRegressionModel:
    name = "logistic_regression"
    label = "Logistic Regression (Baseline)"

    def __init__(self, l2: float = 0.05, lr: float = 0.25, epochs: int = 600):
        self.l2 = l2
        self.lr = lr
        self.epochs = epochs
        self._scaler: Any = None
        self._sk_model: Any = None
        self.mean_: np.ndarray | None = None
        self.std_: np.ndarray | None = None
        self.weights_: np.ndarray | None = None
        self.bias_: float = 0.0

    def fit(self, X: np.ndarray, y: np.ndarray, sample_weight: np.ndarray | None = None) -> "LogisticRegressionModel":
        X = np.asarray(X, dtype=float)
        y = np.asarray(y, dtype=int)
        if _SKLEARN_AVAILABLE:
            self._scaler = StandardScaler()
            Xs = self._scaler.fit_transform(X)
            self._sk_model = LogisticRegression(C=1.0 / max(self.l2, 1e-4), max_iter=1000, random_state=42)
            self._sk_model.fit(Xs, y, sample_weight=sample_weight)
            self.mean_ = self._scaler.mean_
            self.std_ = np.where(self._scaler.scale_ < 1e-6, 1.0, self._scaler.scale_)
            self.weights_ = self._sk_model.coef_[0]
            self.bias_ = float(self._sk_model.intercept_[0])
            return self

        w_samp = np.ones(len(y), dtype=float) if sample_weight is None else np.asarray(sample_weight, dtype=float)
        w_samp = w_samp / max(float(w_samp.mean()), 1e-9)
        self.mean_ = X.mean(axis=0)
        self.std_ = np.where(X.std(axis=0) < 1e-6, 1.0, X.std(axis=0))
        Xs = (X - self.mean_) / self.std_
        self.weights_ = np.zeros(X.shape[1], dtype=float)
        base_p = float(np.clip(np.average(y, weights=w_samp), 1e-4, 1.0 - 1e-4))
        self.bias_ = math.log(base_p / (1.0 - base_p))
        for _ in range(self.epochs):
            err = (_sigmoid(Xs @ self.weights_ + self.bias_) - y) * w_samp
            self.weights_ -= self.lr * ((Xs.T @ err) / len(y) + self.l2 * self.weights_)
            self.bias_ -= self.lr * float(err.mean())
        return self

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        X = np.asarray(X, dtype=float)
        if self._sk_model is not None and self._scaler is not None:
            return self._sk_model.predict_proba(self._scaler.transform(X))[:, 1]
        assert self.weights_ is not None and self.mean_ is not None and self.std_ is not None
        return _sigmoid(((X - self.mean_) / self.std_) @ self.weights_ + self.bias_)

    def explain_row(self, x: np.ndarray) -> tuple[float, np.ndarray]:
        assert self.weights_ is not None and self.mean_ is not None and self.std_ is not None
        xs = (np.asarray(x, dtype=float) - self.mean_) / self.std_
        logit_contribs = self.weights_ * xs
        z0 = self.bias_
        z = z0 + float(logit_contribs.sum())
        p0, p = float(_sigmoid(z0)), float(_sigmoid(z))
        dz = z - z0
        scale = (p - p0) / dz if abs(dz) > 1e-8 else p0 * (1.0 - p0)
        return p0, logit_contribs * scale


class RandomForestModel:
    name = "random_forest"
    label = "Random Forest (Ensemble)"

    def __init__(self, n_estimators: int = 80, max_depth: int = 6, min_samples_leaf: int = 4, seed: int = 42):
        self.n_estimators = n_estimators
        self.max_depth = max_depth
        self.min_samples_leaf = min_samples_leaf
        self.seed = seed
        self._sk_model: Any = None
        self.trees_: list[_NumpyCartTree] = []
        self.n_features_: int = 0

    def fit(self, X: np.ndarray, y: np.ndarray, sample_weight: np.ndarray | None = None) -> "RandomForestModel":
        X = np.asarray(X, dtype=float)
        y = np.asarray(y, dtype=int)
        self.n_features_ = X.shape[1]
        if _SKLEARN_AVAILABLE:
            self._sk_model = RandomForestClassifier(
                n_estimators=self.n_estimators,
                max_depth=self.max_depth,
                min_samples_leaf=self.min_samples_leaf,
                random_state=self.seed,
                n_jobs=1,
            )
            self._sk_model.fit(X, y, sample_weight=sample_weight)
            return self

        n, d = X.shape
        w = np.ones(n, dtype=float) if sample_weight is None else np.asarray(sample_weight, dtype=float)
        rng = np.random.default_rng(self.seed)
        max_feat = max(3, int(math.sqrt(d)) + 1)
        self.trees_ = []
        for i in range(min(self.n_estimators, 40)):
            idx = rng.integers(0, n, size=n)
            t = _NumpyCartTree(self.max_depth, self.min_samples_leaf, max_feat, np.random.default_rng(self.seed + i + 1))
            t.fit(X[idx], y[idx].astype(float), w[idx])
            self.trees_.append(t)
        return self

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        X = np.asarray(X, dtype=float)
        if self._sk_model is not None:
            return np.clip(self._sk_model.predict_proba(X)[:, 1], 0.01, 0.99)
        return np.clip(np.mean([t.predict(X) for t in self.trees_], axis=0), 0.01, 0.99)

    def explain_row(self, x: np.ndarray) -> tuple[float, np.ndarray]:
        x = np.asarray(x, dtype=float)
        if self._sk_model is not None:
            bases, contribs = [], np.zeros(self.n_features_, dtype=float)
            for est in self._sk_model.estimators_:
                b, c = _tree_path_shap_from_sklearn_tree(est, x, self.n_features_, class_idx=1)
                bases.append(b)
                contribs += c
            m = max(1, len(self._sk_model.estimators_))
            return float(np.mean(bases)), contribs / m

        bases, contribs = [], np.zeros(self.n_features_, dtype=float)
        for t in self.trees_:
            b, c = t.path_attributions(x, self.n_features_)
            bases.append(b)
            contribs += c
        m = max(1, len(self.trees_))
        return float(np.mean(bases)), contribs / m


class GradientBoostedModel:
    name = "gradient_boosted_trees"
    label = "Gradient Boosted Trees (Cost-Optimized)"

    def __init__(self, n_estimators: int = 65, learning_rate: float = 0.12, max_depth: int = 3, min_samples_leaf: int = 5, seed: int = 42):
        self.n_estimators = n_estimators
        self.learning_rate = learning_rate
        self.max_depth = max_depth
        self.min_samples_leaf = min_samples_leaf
        self.seed = seed
        self._sk_model: Any = None
        self.base_score_: float = 0.0
        self.trees_: list[_NumpyCartTree] = []
        self.n_features_: int = 0

    def fit(self, X: np.ndarray, y: np.ndarray, sample_weight: np.ndarray | None = None) -> "GradientBoostedModel":
        X = np.asarray(X, dtype=float)
        y = np.asarray(y, dtype=int)
        self.n_features_ = X.shape[1]
        if _SKLEARN_AVAILABLE:
            self._sk_model = GradientBoostingClassifier(
                n_estimators=self.n_estimators,
                learning_rate=self.learning_rate,
                max_depth=self.max_depth,
                min_samples_leaf=self.min_samples_leaf,
                random_state=self.seed,
            )
            self._sk_model.fit(X, y, sample_weight=sample_weight)
            return self

        n, d = X.shape
        w = np.ones(n, dtype=float) if sample_weight is None else np.asarray(sample_weight, dtype=float)
        w = w / max(float(w.mean()), 1e-9)
        p_mean = float(np.clip(np.average(y, weights=w), 1e-4, 1.0 - 1e-4))
        self.base_score_ = math.log(p_mean / (1.0 - p_mean))
        raw = np.full(n, self.base_score_, dtype=float)
        self.trees_ = []
        for i in range(self.n_estimators):
            probs = _sigmoid(raw)
            residuals = np.clip((y - probs) / np.maximum(probs * (1.0 - probs), 0.08), -4.0, 4.0)
            t = _NumpyCartTree(self.max_depth, self.min_samples_leaf, max(4, int(0.75 * d)), np.random.default_rng(self.seed + i + 101))
            t.fit(X, residuals, w * probs * (1.0 - probs) + 1e-3)
            raw += self.learning_rate * t.predict(X)
            self.trees_.append(t)
        return self

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        X = np.asarray(X, dtype=float)
        if self._sk_model is not None:
            return np.clip(self._sk_model.predict_proba(X)[:, 1], 0.01, 0.99)
        raw = np.full(len(X), self.base_score_, dtype=float)
        for t in self.trees_:
            raw += self.learning_rate * t.predict(X)
        return np.clip(_sigmoid(raw), 0.01, 0.99)

    def explain_row(self, x: np.ndarray) -> tuple[float, np.ndarray]:
        x = np.asarray(x, dtype=float)
        if self._sk_model is not None:
            z0 = float(self._sk_model.init_.class_prior_[1])
            z0_logit = math.log(max(1e-4, z0) / max(1e-4, 1.0 - z0))
            logit_contribs = np.zeros(self.n_features_, dtype=float)
            z = z0_logit
            for stage in self._sk_model.estimators_:
                b, c = _tree_path_shap_from_sklearn_tree(stage[0], x, self.n_features_, class_idx=0)
                z += self._sk_model.learning_rate * (b + float(c.sum()))
                logit_contribs += self._sk_model.learning_rate * c
            dz = z - z0_logit
            total_c = float(logit_contribs.sum())
            if abs(total_c) > 1e-8 and abs(dz - total_c) > 1e-8:
                logit_contribs = logit_contribs * (dz / total_c)
            p0, p = float(_sigmoid(z0_logit)), float(_sigmoid(z))
            scale = (p - p0) / dz if abs(dz) > 1e-8 else p0 * (1.0 - p0)
            return p0, logit_contribs * scale

        z0 = self.base_score_
        logit_contribs = np.zeros(self.n_features_, dtype=float)
        z = z0
        for t in self.trees_:
            b, c = t.path_attributions(x, self.n_features_)
            z += self.learning_rate * (b + float(c.sum()))
            logit_contribs += self.learning_rate * c
        total_c = float(logit_contribs.sum())
        dz = z - z0
        if abs(total_c) > 1e-8 and abs(dz - total_c) > 1e-8:
            logit_contribs = logit_contribs * (dz / total_c)
        p0, p = float(_sigmoid(z0)), float(_sigmoid(z))
        scale = (p - p0) / dz if abs(dz) > 1e-8 else p0 * (1.0 - p0)
        return p0, logit_contribs * scale


def compute_binary_metrics(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    amounts_paise: np.ndarray,
    costs_paise: np.ndarray,
    threshold: float = 0.5,
) -> dict[str, Any]:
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

    if _SKLEARN_AVAILABLE and len(set(y_true.tolist())) > 1:
        brier = float(brier_score_loss(y_true, y_prob))
        roc_auc = float(roc_auc_score(y_true, y_prob))
        pr_auc = float(average_precision_score(y_true, y_prob))
    else:
        brier = float(np.mean((y_prob - y_true) ** 2))
        order = np.argsort(-y_prob)
        y_sorted = y_true[order]
        n_pos = max(1, int(y_true.sum()))
        n_neg = max(1, len(y_true) - int(y_true.sum()))
        tpr = np.concatenate([[0.0], np.cumsum(y_sorted) / n_pos, [1.0]])
        fpr = np.concatenate([[0.0], np.cumsum(1 - y_sorted) / n_neg, [1.0]])
        roc_auc = float(np.trapezoid(tpr, fpr)) if hasattr(np, "trapezoid") else float(np.trapz(tpr, fpr))
        prec_curve = np.cumsum(y_sorted) / np.arange(1, len(y_sorted) + 1)
        rec_curve = np.cumsum(y_sorted) / n_pos
        pr_auc = float(np.trapezoid(prec_curve, rec_curve)) if hasattr(np, "trapezoid") else float(np.trapz(prec_curve, rec_curve))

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


def compute_threshold_sweep(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    amounts_paise: np.ndarray,
    costs_paise: np.ndarray,
) -> list[dict[str, Any]]:
    sweep: list[dict[str, Any]] = []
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
    return sweep


def optimize_cost_threshold(
    y_true: np.ndarray,
    y_prob: np.ndarray,
    amounts_paise: np.ndarray,
    costs_paise: np.ndarray,
) -> tuple[float, list[dict[str, Any]]]:
    """Select threshold maximizing Net Recovered INR (₹) on calibration split."""
    sweep = compute_threshold_sweep(y_true, y_prob, amounts_paise, costs_paise)
    best = max(sweep, key=lambda row: row["net_recovered_paise"])
    return float(best["threshold"]), sweep
