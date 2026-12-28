# ShopCast

ShopCast is an inventory assistant for small shops: a Next.js dashboard, a FastAPI service, SQLAlchemy persistence (PostgreSQL in deployment), and LightGBM demand forecasts. CSV uploads and recorded sales are saved to the signed-in shop. The included `sample_sales.csv` is synthetic demo data; do not present its results as real-world accuracy.

## Run locally

### 1. Start the API

In PowerShell:

```powershell
cd api
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:SECRET_KEY = (python -c "import secrets; print(secrets.token_urlsafe(48))")
uvicorn main:app --reload
```

The API uses a local SQLite file (`api/shopcast.db`) when `DATABASE_URL` is unset. To use PostgreSQL locally, set `DATABASE_URL` to a PostgreSQL connection URL before starting Uvicorn, for example `postgresql+psycopg://shopcast:password@localhost:5432/shopcast`. PostgreSQL tables are initialized on API startup.

### 2. Start the web app

In another PowerShell window:

```powershell
cd web
npm install
npm run dev
```

Open http://localhost:3000, create an account for your shop, then import a CSV with `date,item,units` columns and dates formatted as `YYYY-MM-DD`. If the browser says it cannot reach the API, verify Uvicorn is running at `http://localhost:8000`; when the API is elsewhere, set `NEXT_PUBLIC_API_URL` before starting/building the web app.

A CSV does not include on-hand stock, so imported products show **Enter stock** and do not count as reorder warnings until a real stock count is saved. Explicitly saving zero shows **Out of stock**. Recording a sale reduces stock only when a stock count is known.

Run the API regression tests from `api` after installing its requirements:

```powershell
.\.venv\Scripts\python.exe -m unittest test_auth_and_stock test_billing
```

## What each stage does

1. **Home and dashboard:** The public home page explains the product without sample metrics; Tailwind CSS powers a responsive, shop-scoped dashboard with actual sales history, a seven-day forecast, searchable products, loading/empty/error states, and a product-level model check. Signup and login have dedicated routes.
2. **Data:** Products, daily sales, stock-entry state, supplier lead times, and nullable product prices are stored in SQLAlchemy tables. PostgreSQL is supported through `DATABASE_URL`; local SQLite is a zero-setup development fallback. Re-importing a CSV replaces the matching product/day sales total rather than duplicating it. Startup adds the stock-state and price columns without replacing tables or deleting rows; legacy positive stock counts are treated as entered, while legacy zeroes remain unknown because the old schema cannot distinguish them. Existing products receive no inferred price. Old verification-only columns, if present, are left untouched and unused.
3. **Login and shop isolation:** Accounts are linked to a shop. Signup creates the account, hashes its password with scrypt, and signs the user in immediately. Existing accounts continue to work regardless of their old verification flag. Login rejects incorrect passwords; signed, expiring bearer tokens use the `SECRET_KEY` environment variable, and data queries scope to the authenticated shop.
4. **Reorder alerts:** The API compares entered stock to the product's seven forecast days and supplier lead time. Products with no entered stock show **Enter stock** and are excluded from warning counts; an explicit zero shows **Out of stock**. Positive stock warns when the projected stockout is within supplier lead time. Predictions are unavailable until a product has at least 60 days of history; ShopCast does not fill that gap with invented demand.
5. **Live updates:** WebSocket messages notify open dashboards after a sale, bill, inventory edit, or CSV import, and each screen reloads its shop-scoped data. The included connection manager is process-local; for multiple API instances, add a shared pub/sub service (such as Redis) before scaling horizontally.
6. **Forecast evaluation:** LightGBM is compared with a "same day last week" forecast across up to four rolling seven-day holdouts. WAPE is `sum(abs(actual - predicted)) / sum(actual) * 100`; lower is better. The dashboard shows measured errors for each product and the number of holdout weeks evaluated. A product with insufficient history or zero actual demand displays no error rather than a fabricated percentage.
7. **Billing and reports:** The billing page searches products, accepts quantities and invoice prices, applies a whole-bill percentage discount followed by tax, and previews totals. The API recalculates all amounts with `Decimal` and rounds to two places using half-up rounding. Saving a bill number, bill lines, and stock decrements is one database transaction; overselling is rejected. Cancelling an active bill restores stock and marks it cancelled, keeping its history without counting its lines as active sales. The reports page filters by date, shows active billed revenue, bill count, units sold, top products, and current low stock, and exports CSV or PDF. Revenue includes active bills only: older imported sales have no known price, so they contribute units but never invented revenue. All bill and report queries are scoped to the signed-in shop.
8. **Deployment:** Configure the web app on Vercel and the API plus PostgreSQL on Render as described below.

## Deployment

### Render: PostgreSQL and API

1. Create a PostgreSQL database on Render. Keep it in the same region as the API and use its **internal** connection URL for the service.
2. Create a Render Web Service from this repository with root directory `api`.
   - Build command: `pip install -r requirements.txt`
   - Start command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
3. Set these API environment variables in Render:
   - `DATABASE_URL`: the Render PostgreSQL internal URL. The API accepts `postgres://`, `postgresql://`, and `postgresql+psycopg://` URLs.
   - `SECRET_KEY`: generate a strong random value, for example with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Keep it only in the environment settings.
   - `WEB_ORIGIN`: the deployed Vercel origin, without a trailing slash.
4. Wait for `/health` to return `{"ok":true}`.

### Vercel: Next.js web app

1. Import the repository into Vercel and set the project root directory to `web`.
2. Set `NEXT_PUBLIC_API_URL` to the Render API's public URL, without a trailing slash. This value is compiled into the browser bundle, so redeploy after changing it.
3. Deploy, copy the Vercel origin, then set it as `WEB_ORIGIN` on Render and redeploy the API.
4. Register an account, import your sales history, and enter real stock and supplier lead times. Do not treat the synthetic sample file as business data.

### Operational notes

- Keep `SECRET_KEY` and the PostgreSQL URL in hosting environment variables. Never put them in the web bundle or source control.
- The API creates missing tables and safely adds stock-state and nullable price columns on startup. Existing rows are preserved; new billing tables are additive. For future production schema evolution, use versioned Alembic migrations.
- Live notifications are currently process-local. Run a single API instance or add shared pub/sub before scaling to multiple instances.
- Use HTTPS for deployed web/API URLs and allow only the production web origin in `WEB_ORIGIN`.

## Interview walkthrough

- **Why the fetch error happened:** the browser makes a direct request to the API host. If that service is stopped, unreachable, or configured to a different URL, the browser rejects `fetch` before it receives an HTTP response. The UI now reports the configured API URL and the local start/configuration fix instead of only showing the browser's generic “Failed to fetch”. CORS must also allow the exact web origin.
- **Why tenant scoping matters:** a valid login alone is not enough. Each product and sale query also filters by the shop ID derived from the signed token, preventing a client from selecting another shop by changing a request parameter.
- **Why use a baseline:** a complex model is useful only if it improves on a simple forecast. Rolling holdouts compare LightGBM with repeating the corresponding day from last week, and WAPE weights errors by observed sales volume. Both errors are measured from held-out rows.
- **Why inventory alerts need lead time:** a product may have enough stock for today but not enough to last until the next supplier delivery. ShopCast compares the estimated stockout date with the shop's lead time and exposes the inputs so the shop owner can correct them.
- **Why the API owns invoice totals:** the browser uses integer-scaled arithmetic for an immediate preview, but the API recalculates the bill with `Decimal`, applies the agreed rounding, and atomically saves the bill and stock changes. The preview is never trusted for persisted totals.
- **Why reports exclude imported revenue:** imported rows contain units and dates, not prices. Units can be included in sales and product reports, but revenue is computed only from saved, active bills with stored prices; cancelling a bill restores stock and excludes those lines from sales aggregates.
- **What to improve before scaling:** add Alembic migrations, rate limiting and account recovery, a shared WebSocket pub/sub layer, and operational monitoring; validate forecasting across each shop's real data before relying on reorder recommendations.
