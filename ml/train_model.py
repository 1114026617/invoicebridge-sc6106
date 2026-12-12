"""Reproducible synthetic supplier repayment-risk model for the coursework demo.

The data are generated, so reported metrics do not establish real-world accuracy.
Only NumPy is required; the same exported logistic formula runs in the Node API.
"""
import csv
import hashlib
import json
import math
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
RNG = np.random.default_rng(6106)
N = 16000
FIELDS = [
    ("monthly_revenue_usd", "Monthly business revenue", "USD per month", "log1p", 1000, 200000),
    ("revenue_volatility", "Revenue volatility", "0 stable, 1 highly volatile", "none", 0, 1),
    ("business_years", "Years in operation", "years", "none", 0, 40),
    ("paid_invoices_12m", "Paid invoices in 12 months", "count", "log1p", 0, 200),
    ("buyer_relationship_months", "Buyer relationship", "months", "none", 0, 120),
    ("debt_service_ratio", "Debt service / revenue", "ratio", "none", 0, 1.5),
    ("active_buyers", "Active buyers", "count", "none", 1, 30),
    ("verified_purchase_order", "Verified purchase order", "1 yes, 0 no", "none", 0, 1),
]
SCALING = {"base_score": 620, "base_odds": 15, "pdo": 80, "min_score": 300, "max_score": 900}
SCALING["factor"] = SCALING["pdo"] / math.log(2)
SCALING["offset"] = SCALING["base_score"] - SCALING["factor"] * math.log(SCALING["base_odds"])


def sigmoid(x):
    return 1 / (1 + np.exp(-np.clip(x, -35, 35)))


def generate(n=N):
    revenue = np.clip(RNG.lognormal(math.log(28000), .7, n), 1000, 200000).round()
    volatility = np.clip(RNG.beta(2.4, 4.2, n), 0, 1).round(2)
    years = np.clip(RNG.gamma(2.2, 2.8, n), 0, 40).round(1)
    paid = np.clip(RNG.poisson(22 * (revenue / 28000) ** .24), 0, 200).astype(float)
    relationship = np.clip(RNG.gamma(2.0, 15.0, n), 0, 120).round()
    debt = np.clip(RNG.beta(1.7, 5.0, n) * 1.3, 0, 1.5).round(2)
    buyers = np.clip(RNG.poisson(4.0, n) + 1, 1, 30).astype(float)
    po = (RNG.random(n) < .55).astype(float)
    x = np.column_stack([revenue, volatility, years, paid, relationship, debt, buyers, po])
    latent = (-.48 * (np.log(revenue) - math.log(28000))
              + 1.6 * (volatility - .35) - .045 * years
              - .28 * (np.log1p(paid) - math.log1p(22))
              - .009 * relationship + 1.55 * debt
              - .065 * (buyers - 5) - .45 * po
              + RNG.normal(0, .65, n))
    lo, hi = -10., 10.
    for _ in range(50):
        mid = (lo + hi) / 2
        if sigmoid(latent + mid).mean() > .09:
            hi = mid
        else:
            lo = mid
    probability = sigmoid(latent + (lo + hi) / 2)
    y = (RNG.random(n) < probability).astype(float)
    return x, y


def design(x):
    out = x.copy()
    for i, field in enumerate(FIELDS):
        if field[3] == "log1p":
            out[:, i] = np.log1p(out[:, i])
    return out


def evaluate(y, probability):
    order = np.argsort(probability)
    ranks = np.empty(len(y))
    ranks[order] = np.arange(1, len(y) + 1)
    n_pos, n_neg = y.sum(), len(y) - y.sum()
    auc = (ranks[y == 1].sum() - n_pos * (n_pos + 1) / 2) / (n_pos * n_neg)
    descending = np.argsort(-probability)
    ys = y[descending]
    ks = np.max(np.abs(np.cumsum(ys) / n_pos - np.cumsum(1 - ys) / n_neg))
    return {"auc": round(float(auc), 4), "ks": round(float(ks), 4),
            "brier": round(float(np.mean((probability - y) ** 2)), 4)}


def main():
    x, y = generate()
    shuffled = RNG.permutation(N)
    train, test = shuffled[:11200], shuffled[11200:]
    transformed = design(x)
    mean = transformed[train].mean(axis=0)
    std = np.maximum(transformed[train].std(axis=0), .001)
    a = (transformed[train] - mean) / std
    b = y[train]
    weights = np.zeros(a.shape[1])
    intercept = math.log(float(b.mean() / (1 - b.mean())))
    for _ in range(1800):
        residual = sigmoid(intercept + a @ weights) - b
        weights -= .12 * ((a.T @ residual) / len(b) + .001 * weights)
        intercept -= .12 * residual.mean()
    probability = sigmoid(intercept + ((transformed[test] - mean) / std) @ weights)
    stats = evaluate(y[test], probability)
    features = [
        {"name": f[0], "label": f[1], "description": f[2], "transform": f[3],
         "binary": f[0] == "verified_purchase_order", "min": f[4], "max": f[5],
         "mean": float(mean[i]), "std": float(std[i]), "coef": float(weights[i])}
        for i, f in enumerate(FIELDS)
    ]
    canonical = json.dumps({"features": [[f["name"], f["transform"], f["mean"], f["std"], f["coef"]]
                                          for f in features], "intercept": intercept, "scaling": SCALING},
                           sort_keys=True, separators=(",", ":"))
    model_hash = hashlib.sha256(canonical.encode()).hexdigest()
    vectors = []
    for j in [0, 8, 27, 74, 320]:
        row = {f[0]: float(x[j, i]) for i, f in enumerate(FIELDS)}
        pd = float(sigmoid(intercept + ((transformed[j] - mean) / std) @ weights))
        raw = SCALING["offset"] + SCALING["factor"] * math.log((1 - pd) / pd)
        score = int(min(900, max(300, round(raw))))
        vectors.append({"input": row, "pd": round(pd, 10), "score": score, "raw_score": round(raw, 6)})
    model = {"version": "supplier-score-v1", "model_sha256": model_hash,
             "type": "logistic_regression", "target": "supplier repayment default during invoice advance term",
             "intercept": float(intercept), "features": features, "scaling": SCALING,
             "tier_min_scores": [0, 450, 600, 750],
             "metrics": {**stats, "data": "synthetic"},
             "test_vectors": vectors}
    (ROOT / "ml/model.json").write_text(json.dumps(model, indent=2) + "\n", encoding="utf-8")
    metrics = {"data": "synthetic, generated by ml/train_model.py", "n_total": N,
               "n_train": len(train), "n_test": len(test), "test": stats,
               "default_rate": round(float(y.mean()), 4),
               "limitations": ["No real SME or buyer data used.",
                               "Inputs are self-reported; an invoice reviewer must validate evidence.",
                               "The score estimates supplier repayment, not invoice authenticity or buyer solvency."]}
    (ROOT / "ml/metrics.json").write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")
    with (ROOT / "ml/synthetic_sample.csv").open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow([f[0] for f in FIELDS] + ["default"])
        for i in range(1000):
            writer.writerow([*x[i], int(y[i])])
    print(json.dumps({"model_hash": model_hash, "metrics": stats, "default_rate": float(y.mean())}))


if __name__ == "__main__":
    main()
