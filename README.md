# Inventory & Order Management System

A full-stack, containerized system for managing products, customers and orders, with automatic stock control and an order lifecycle. Built with React, FastAPI and PostgreSQL, and deployed on Render.

---

## Live Demo

| Service      | Link                                                    |
| ------------ | ------------------------------------------------------- |
| Frontend     | https://inventory-manager-iwe8.onrender.com/            |
| Backend API  | https://inventory-manager-backend-229u.onrender.com/    |
| Swagger Docs | https://inventory-manager-backend-229u.onrender.com/docs|

<!-- Replace each TODO with the real Render URL once the services are deployed. -->

> The backend runs on Render's free tier (if you use it), so the first request after a period of inactivity can take about a minute while it wakes up.

---

## Tech Stack

| Layer            | Technology                                                   |
| ---------------- | ------------------------------------------------------------ |
| Frontend         | React + Vite, Tailwind CSS, React Router, Axios              |
| Backend          | Python 3.11, FastAPI                                         |
| Database         | PostgreSQL (Docker locally, managed Aiven PostgreSQL in production), SQLite (automatic local fallback) |
| ORM / Validation | SQLAlchemy + Pydantic v2                                     |
| Containerization | Docker + Docker Compose                                      |
| Hosting          | Render (backend web service + frontend static site), Aiven (managed PostgreSQL) |

---

## Features

**Products**
- Full CRUD with unique SKUs, brand, category and stock tracking
- Soft delete: deleted products disappear from the catalogue but stay visible as `[Deleted]` in order history
- A product that appears in an active order cannot be deleted

**Customers**
- Customers are identified by **phone number**: a number can only be registered once, and formats are compared by digits (`+91 98765 43210` equals `9876543210`)
- Phone numbers are validated as real numbers (with a `+` country code any country is accepted; without one, the number must be a valid Indian or US number)
- Email must be unique, correctly formatted and on a domain with valid mail (MX) records
- Deleting a customer keeps their orders, which then show as "Deleted Customer"
- Loyalty points: 1 point per $10 of order total, refunded if the order is cancelled

**Orders**
- Order creation looks up the customer by phone number and auto-fills their saved details; an unknown number creates a new customer inline (email is still required and must be unique)
- Stock is deducted when an order is placed and restored on cancellation
- Unit price is snapshotted at order time, so later price changes never alter past orders
- Order lifecycle: `ACTIVE → SETTLED / CANCELLED`
- Orders cannot be cancelled after 7 days (simulating a return policy)
- A background task runs every hour and settles active orders older than 7 days

**Data integrity**
- On PostgreSQL, stock rows are locked during order placement so two simultaneous orders cannot both take the last item
- Database constraints: stock and price must be non-negative, order quantity must be positive
- All rules are enforced on the server as well as in the UI: totals and prices are computed from the database, never trusted from the client; blank names, oversized values, deleted products and invalid pagination are rejected with clear errors

**Dashboard**
- Totals for products, customers and orders, plus a low-stock table (10 units or fewer by default; the API accepts a `low_stock_threshold` parameter)
- Quick-action buttons in the header for **Add Product** and **Create Order**

---

## Project Structure

```
Inventory-Manager/
├── docker-compose.yml          # Postgres + backend + frontend (nginx)
├── docker-compose.dev.yml      # Hot-reload variant (Vite dev server, uvicorn --reload)
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py             # App setup, CORS, dashboard/health routes, hourly settle task
│   │   ├── database.py         # Engine selection (DATABASE_URL, Docker/local Postgres, SQLite fallback)
│   │   ├── models.py           # SQLAlchemy models and constraints
│   │   ├── schemas.py          # Pydantic request/response models and validation
│   │   ├── crud/               # Business logic: products, customers, orders
│   │   └── routers/            # HTTP endpoints
│   └── tests/                  # Backend test scripts
└── frontend/
    ├── Dockerfile              # Production build served by nginx
    ├── Dockerfile.dev          # Vite dev server
    ├── nginx.conf              # SPA routing for the container
    └── src/
        ├── api.js              # Axios client (reads VITE_API_URL)
        ├── pages/              # Dashboard, Products, Customers, Orders
        └── components/         # Sidebar, Modal
```

---

## Running Locally

### With Docker (recommended)

No `.env` file is needed. The database credentials and API URL are set in `docker-compose.yml`.

```bash
git clone https://github.com/vasu8725/Inventory-Manager.git
cd Inventory-Manager

docker compose up --build
```

| Service      | URL                        |
| ------------ | -------------------------- |
| Frontend     | http://localhost:3000      |
| Backend      | http://localhost:8000      |
| Swagger Docs | http://localhost:8000/docs |
| PostgreSQL   | localhost:5432 (not a web page; connect with a DB client) |

Open the app at `http://localhost:3000` (not `127.0.0.1`), because CORS allows the `localhost` origin.

Useful commands:

```bash
docker compose logs -f backend   # follow backend logs
docker compose down              # stop and remove containers (data is kept in a volume)
docker compose down -v           # also delete the database volume (wipes all data)
```

> Requires Docker Compose V2 (`docker compose`, no hyphen). The old `docker-compose` command is the legacy V1 binary.

### Docker with hot reload (development)

Uses the Vite dev server and `uvicorn --reload`, with source folders mounted into the containers:

```bash
docker compose -f docker-compose.dev.yml up --build
```

The frontend is served at http://localhost:3000 and the backend at http://localhost:8000. This setup uses its own database volume, separate from the standard one.

### Without Docker (SQLite, no database setup)

The backend tries `DATABASE_URL`, then a Postgres host named `postgres`, then `localhost:5432`, and falls back to a local SQLite file if none is reachable.

```bash
# Backend
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# Frontend (in a second terminal)
cd frontend
npm install
echo "VITE_API_URL=http://localhost:8000" > .env.local
npm run dev        # http://localhost:5173
```

---

## Tests

The backend tests are plain Python scripts that print `PASS` lines. Run them from the `backend` folder:

```bash
cd backend
python tests/test_user_scenario.py
python tests/test_statuses_and_deletes.py
python tests/test_input_hardening.py
python tests/test_database_url.py
```

| Script                          | What it covers                                                                   |
| ------------------------------- | -------------------------------------------------------------------------------- |
| `test_user_scenario.py`         | End-to-end customer, product and order flow                                      |
| `test_statuses_and_deletes.py`  | Order statuses, cancellation rules, soft deletes                                 |
| `test_database_url.py`          | `postgres://` (Aiven) → `postgresql://` URL conversion for SQLAlchemy                |
| `test_input_hardening.py`       | Requests that bypass the UI: blank names, oversized values, deleted products, partial stock changes |

> **Warning:** `test_statuses_and_deletes.py` and `test_input_hardening.py` **drop and recreate all tables** in whichever database is configured, and `test_user_scenario.py` adds test records to it. Run them only against a local or test database, never a deployed one.

---

## Deployment (Aiven + Render)

The database is a managed PostgreSQL service on [Aiven](https://aiven.io); the backend and the frontend run on [Render](https://render.com), connected to this GitHub repo. Deploy in this order, because each step needs a URL from the previous one.

### 1. PostgreSQL database (Aiven)
In the [Aiven Console](https://console.aiven.io) create a new **PostgreSQL** service (the free plan is enough for a demo). When it is running, open the service **Overview** and copy the **Service URI**. It looks like:

```
postgres://avnadmin:<password>@<host>.aivencloud.com:<port>/defaultdb?sslmode=require
```

Use it as `DATABASE_URL` as it is. The app converts the `postgres://` prefix to the `postgresql://` form SQLAlchemy needs, and `sslmode=require` makes the connection TLS-encrypted. If your Aiven service restricts IP addresses, allow `0.0.0.0/0` (Render's free tier has no fixed outbound IP).

### 2. Backend (Web Service)
**New → Web Service**, select this repo, then:

| Setting           | Value     |
| ----------------- | --------- |
| Root Directory    | `backend` |
| Language/Runtime  | Docker    |
| Health Check Path | `/health` |

Environment variables: `DATABASE_URL` (the Aiven Service URI from step 1), `PORT` = `8000` (matches the port in the Dockerfile) and, after step 3, `FRONTEND_URL`.

Tables are created automatically on startup. Once live, open `<backend-url>/health` and expect `{"status":"healthy","database":"connected"}`. In the logs, look for `Database connection successful!`. If you see "Falling back to SQLite", `DATABASE_URL` is wrong and data will not persist.

### 3. Frontend (Static Site)
**New → Static Site**, select this repo, then:

| Setting           | Value                          |
| ----------------- | ------------------------------ |
| Root Directory    | `frontend`                     |
| Build Command     | `npm install && npm run build` |
| Publish Directory | `dist`                         |

Environment variable: `VITE_API_URL` = the backend URL from step 2 (no trailing slash).

Under **Redirects/Rewrites**, add a **Rewrite**: source `/*`, destination `/index.html`. This makes page refreshes on routes like `/products` work (React Router).

### 4. Connect them (CORS)
In the backend service, set `FRONTEND_URL` to the frontend's URL (no trailing slash, exactly as shown in the browser) and save. Render redeploys the backend.

### Configuration reference

| Service  | Variable       | Value                                                                                       |
| -------- | -------------- | ------------------------------------------------------------------------------------------- |
| Backend  | `DATABASE_URL` | Aiven PostgreSQL Service URI (`postgres://...?sslmode=require`)                             |
| Backend  | `PORT`         | `8000`                                                                                      |
| Backend  | `FRONTEND_URL` | Frontend URL, e.g. `https://inventory-web.onrender.com`. Required in production, otherwise the browser blocks requests from the frontend. Comma-separate for several. |
| Frontend | `VITE_API_URL` | Backend URL, e.g. `https://inventory-api.onrender.com`                                      |

`VITE_API_URL` is baked in at build time, so trigger a frontend redeploy after changing it. Pushes to the main branch auto-deploy both services.

> On Render's free tier the backend sleeps after inactivity, so the first request can take around a minute. Check Render's and Aiven's pricing pages for current free-plan limits.

---

## API Endpoints

Interactive documentation is available at `/docs` (Swagger UI) on the backend.

| Method         | Endpoint              | Description                                             |
| -------------- | --------------------- | ------------------------------------------------------- |
| GET/POST       | `/api/products`       | List / create products                                  |
| GET/PUT/DELETE | `/api/products/{id}`  | Get / update / soft-delete a product                    |
| GET/POST       | `/api/customers`      | List / create customers                                 |
| GET/DELETE     | `/api/customers/{id}` | Get / delete a customer (their orders are kept)         |
| GET/POST       | `/api/orders`         | List / create orders                                    |
| GET/DELETE     | `/api/orders/{id}`    | Get an order / cancel it (restores stock and points)    |
| GET            | `/api/dashboard`      | Summary stats (optional `low_stock_threshold`)          |
| GET            | `/health`             | Health check including database connectivity            |
| GET            | `/`                   | Welcome message                                         |

List endpoints accept `skip` (0 or more) and `limit` (1 to 500, default 100).

> There is no authentication: this project is intended as an assessment/demo, so anyone who can reach the API can read and change its data.

---

## License

Built as a technical assessment. All rights reserved.
