"""Creates SYNTHETIC demo data. Do not quote accuracy from it on a resume."""
import numpy as np, pandas as pd
rng = np.random.default_rng(1)
rows = []
for item, base in {"Milk": 40, "Bread": 25, "Eggs": 60, "Rice 1kg": 12, "Biscuits": 30}.items():
    for d in pd.date_range("2026-06-01", "2026-12-27"):
        lift = 1.35 if d.dayofweek >= 5 else 1.0
        rows.append((d.date(), item, rng.poisson(base * lift)))
pd.DataFrame(rows, columns=["date", "item", "units"]).to_csv("sample_sales.csv", index=False)
