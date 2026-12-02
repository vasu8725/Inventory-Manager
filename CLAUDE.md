# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Inventory and order management app: FastAPI + SQLAlchemy backend (Python 3.11), React 19 + Vite + Tailwind 3 frontend (plain JSX). Hosted on Render with Aiven PostgreSQL. There is intentionally no authentication.

## Commands

```bash
# Full stack (Postgres + backend :8000 + frontend :3000)
docker compose up --build
docker compose -f docker-compose.dev.yml up --build   # hot reload, separate DB volume

# Backend without Docker (run from backend/)
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Frontend (run from frontend/); API URL comes from VITE_API_URL, default http://localhost:8000
npm install
npm run dev      # :5173
npm run lint
npm run build
```

`VITE_API_URL` is baked in at build time (a Docker build arg for the production image). Open the app via `localhost`, not `127.0.0.1`: CORS only allows `localhost` origins by default. Extra origins come from the backend's comma-separated `FRONTEND_URL`.

### Tests

Tests are standalone scripts run from `backend/`, not a pytest suite (pytest is not in `requirements.txt`, and only `test_database_url.py` has functions pytest would collect). "Run a single test" means running one script. There are no frontend tests.

`test_statuses_and_deletes.py` and `test_input_hardening.py` **drop and recreate all tables** in the configured database; `test_user_scenario.py` writes records to it. Point them at a throwaway database:

```bash
DATABASE_URL=sqlite:////tmp/inventory_test.sqlite python tests/test_input_hardening.py
```

The scripts call the `crud` functions directly rather than going through HTTP. Creating customers in them does a live DNS/MX lookup when online.

## Backend architecture

Flow: `routers/` (thin HTTP layer) → `crud/` (all business rules) → `models.py`, with validation in `schemas.py`. `crud/` functions raise `HTTPException` directly for rule violations and return `None` for not-found, which routers turn into a 404. Functions are re-exported from `crud/__init__.py`, so new ones used as `crud.x` must be added there.

**Database selection** (`database.py`) happens at import time, so importing anything from `app` connects to a database:
- With `DATABASE_URL` set: retries Postgres 10 times, then **silently falls back to SQLite** (`backend/inventory_db.sqlite`). `postgres://` is rewritten to `postgresql://`.
- Without it: the code (and README) intend to probe Postgres on `postgres` and then `localhost`, but the probes pass `connect_timeout` straight to `create_engine`, which raises a `TypeError` that is swallowed. In practice it always uses SQLite; set `DATABASE_URL` to use Postgres.

**No migrations**: `Base.metadata.create_all` in `main.py` only creates missing tables. Changing a column on an existing table needs a manual schema change or a wiped database.

**Invariants that span files:**
- Input schemas mirror DB column limits (`MAX_PRICE`, `MAX_INT`, string lengths) so bad values give a 422 instead of a database 500; `MAX_ORDER_TOTAL` in `crud/orders.py` does the same for totals. Keep these in sync with `models.py`.
- Response schemas deliberately do not inherit from input schemas, so stored rows are never re-validated (email validation does DNS lookups, and one odd row must not break a list endpoint).
- Products are soft-deleted (`is_deleted`). `get_products` and the dashboard filter them out, but `get_product` by ID returns them so order history can render. They cannot be ordered or edited, and a product in an active order cannot be deleted. Creating a product with a soft-deleted product's SKU restores that row (same ID) with the new details.
- Customers are hard-deleted; their orders remain with `customer_id = NULL`.
- Customer identity is the phone number, matched by digits (last 10 digits when both have at least 10). This logic is duplicated in `crud/customers.py` (`phones_match`) and `frontend/src/pages/Orders.jsx` (`phonesMatch`); change both together.
- Order status is a lowercase string: `active` → `settled` or `cancelled`. `DELETE /api/orders/{id}` cancels (restores stock, reverses loyalty points) rather than deleting. The 7-day cutoff is in both `delete_order` and `settle_expired_orders`; the latter runs hourly from an asyncio task started in `main.py`.
- `create_order` computes totals from DB prices, snapshots `price_at_order`, and is all-or-nothing: every early failure calls `db.rollback()` before raising. The session is `autoflush=False`.
- Stock rows are locked with `with_for_update()` on every dialect except SQLite.
- Loyalty points use `int(total_amount // 10)` for both earning and refunding.

## Frontend architecture

Each page in `src/pages/` is self-contained: it owns its state, fetching, forms, validation and toast notifications with `useState`/`useEffect` (no shared store, hooks or data layer). Shared pieces are `api.js` (Axios instance plus `parseErrorDetail`, which flattens FastAPI error responses for display), `Modal.jsx` and `Sidebar.jsx`.

- Pages fetch lists without pagination parameters, so they see only the API's default of 100 rows; search and phone/email matching run client-side on that data.
- Dashboard quick actions link to `?action=new`, which the target page reads on mount to open its create modal.
- Creating an order for an unknown phone number is two sequential requests (`POST /api/customers`, then `POST /api/orders`), not one transaction.
- Monetary `Decimal` values arrive as JSON strings; wrap them in `Number()` before arithmetic.
- Styling uses the custom Tailwind colors in `tailwind.config.js` and the `glass-*`/`glow-*` classes in `index.css`.
