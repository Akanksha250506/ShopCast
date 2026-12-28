"""Demand forecasting: one LightGBM model shared by all products."""
import numpy as np
import pandas as pd
import lightgbm as lgb

HORIZON = 7
MIN_DAYS = 60
FEATURES = ["item_id", "dow", "month", "lag1", "lag7", "lag14", "mean7", "mean28"]


def clean(df: pd.DataFrame) -> pd.DataFrame:
    missing = {"date", "item", "units"} - set(df.columns)
    if missing:
        raise ValueError(f"CSV is missing columns: {', '.join(sorted(missing))}")
    df = df[["date", "item", "units"]].copy()
    df["date"] = pd.to_datetime(df["date"], errors="coerce", format="%Y-%m-%d")
    df["units"] = pd.to_numeric(df["units"], errors="coerce")
    df = df.dropna()
    df = df[(df["units"] >= 0) & np.isfinite(df["units"])]
    if df.empty:
        raise ValueError("No valid rows. Use dates like 2026-12-28.")
    end = df["date"].max()
    daily = df.groupby(["item", "date"])["units"].sum()
    parts = []
    for item, s in daily.groupby(level="item"):
        s = s.droplevel("item")
        # a day with no row means nothing was sold
        s = s.reindex(pd.date_range(s.index.min(), end), fill_value=0)
        if len(s) >= MIN_DAYS:
            parts.append(pd.DataFrame({"date": s.index, "item": str(item), "units": s.values}))
    if not parts:
        raise ValueError(f"Each product needs at least {MIN_DAYS} days of history.")
    out = pd.concat(parts, ignore_index=True)
    out["item_id"] = out["item"].astype("category").cat.codes
    return out


def add_features(df: pd.DataFrame) -> pd.DataFrame:
    df = df.sort_values(["item", "date"]).copy()
    g = df.groupby("item")["units"]
    for lag in (1, 7, 14):
        df[f"lag{lag}"] = g.shift(lag)
    for w in (7, 28):
        df[f"mean{w}"] = g.transform(lambda s: s.shift(1).rolling(w).mean())
    df["dow"] = df["date"].dt.dayofweek
    df["month"] = df["date"].dt.month
    return df


def train(df: pd.DataFrame):
    data = add_features(df).dropna(subset=FEATURES)
    model = lgb.LGBMRegressor(n_estimators=200, learning_rate=0.05, num_leaves=15,
                              min_child_samples=10, random_state=42, verbose=-1)
    model.fit(data[FEATURES], data["units"])
    return model


def predict(model, history: pd.DataFrame) -> pd.DataFrame:
    """Forecast day by day, feeding each prediction back in as history."""
    hist = history.copy()
    ids = hist[["item", "item_id"]].drop_duplicates()
    preds = []
    for _ in range(HORIZON):
        day = hist["date"].max() + pd.Timedelta(days=1)
        new = ids.assign(date=day, units=np.nan)
        feats = add_features(pd.concat([hist, new], ignore_index=True))
        row = feats[feats["date"] == day].copy()
        row["units"] = np.clip(model.predict(row[FEATURES]), 0, None)
        preds.append(row[["date", "item", "units"]])
        hist = pd.concat([hist, row[["date", "item", "item_id", "units"]]], ignore_index=True)
    return pd.concat(preds, ignore_index=True)


def backtest(df: pd.DataFrame, weeks: int = 4) -> dict:
    """Evaluate rolling seven-day holdouts; report WAPE for model and last-week baseline."""
    end = df["date"].max()
    observations = []
    evaluated_windows = 0
    for offset in range(1, weeks + 1):
        cut = end - pd.Timedelta(days=HORIZON * offset)
        history = df[df["date"] <= cut]
        eligible = history.groupby("item")["date"].size()
        eligible = eligible[eligible >= MIN_DAYS].index
        if len(eligible) == 0:
            continue
        history = history[history["item"].isin(eligible)]
        actual = df[
            (df["date"] > cut)
            & (df["date"] <= cut + pd.Timedelta(days=HORIZON))
            & df["item"].isin(eligible)
        ]
        if actual.empty:
            continue

        model_prediction = predict(train(history), history)
        baseline = history[history["date"] > cut - pd.Timedelta(days=HORIZON)].copy()
        baseline["date"] += pd.Timedelta(days=HORIZON)
        merged = actual.merge(
            model_prediction, on=["date", "item"], suffixes=("", "_model")
        )
        merged = merged.merge(
            baseline[["date", "item", "units"]].rename(columns={"units": "units_base"}),
            on=["date", "item"],
        )
        if merged.empty:
            continue
        evaluated_windows += 1
        for row in merged[["item", "units", "units_model", "units_base"]].to_dict("records"):
            row["week"] = offset
            observations.append(row)

    def metrics(rows: list[dict]) -> dict:
        actual_total = sum(row["units"] for row in rows)

        def error(column: str):
            if actual_total == 0:
                return None
            return round(
                sum(abs(row["units"] - row[column]) for row in rows) / actual_total * 100,
                1,
            )

        return {
            "model_error_pct": error("units_model"),
            "baseline_error_pct": error("units_base"),
            "weeks_evaluated": len({row["week"] for row in rows}),
        }

    by_item = {}
    for item in df["item"].unique():
        item_rows = [row for row in observations if row["item"] == item]
        by_item[item] = metrics(item_rows) if item_rows else {
            "model_error_pct": None,
            "baseline_error_pct": None,
            "weeks_evaluated": 0,
        }
    totals = metrics(observations) if observations else {
        "model_error_pct": None,
        "baseline_error_pct": None,
        "weeks_evaluated": 0,
    }
    totals["weeks_evaluated"] = evaluated_windows
    totals["by_item"] = by_item
    return totals


def forecast(raw: pd.DataFrame) -> dict:
    df = clean(raw)
    pred = predict(train(df), df)
    items = []
    for item, p in pred.groupby("item"):
        items.append({
            "item": item,
            "next_week": int(np.ceil(p["units"].sum())),
            "daily": [{"date": d.strftime("%Y-%m-%d"), "units": round(float(u), 1)}
                      for d, u in zip(p["date"], p["units"])],
        })
    items.sort(key=lambda x: -x["next_week"])
    return {"items": items, "accuracy": backtest(df)}
