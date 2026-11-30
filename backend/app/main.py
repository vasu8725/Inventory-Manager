import os
import logging
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from .database import engine, Base, get_db
from .routers import products, customers, orders
from . import crud, schemas

# Initialize database tables
try:
    Base.metadata.create_all(bind=engine)
    print("Database tables initialized successfully.")
except Exception as e:
    print(f"Error initializing database tables: {e}")

app = FastAPI(
    title="Inventory & Order Management System API",
    description="Backend API for managing products, customers, and orders.",
    version="1.0.0"
)

# CORS configuration: local frontend origins are allowed by default.
# Production origins (e.g. your deployed frontend domain) can be supplied via the
# FRONTEND_URL environment variable (comma-separated for multiple values).
DEFAULT_ORIGINS = [
    "http://localhost:3000",
    "http://localhost:5173",
    "http://localhost:8000",
]
extra_origins = [
    o.strip().rstrip("/")
    for o in os.getenv("FRONTEND_URL", "").split(",")
    if o.strip()
]
allowed_origins = list(dict.fromkeys(DEFAULT_ORIGINS + extra_origins))

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

import asyncio
from .crud.orders import settle_orders_cron

@app.on_event("startup")
async def startup_event():
    asyncio.create_task(settle_orders_cron())

# Healthcheck Endpoint
@app.get("/health", tags=["Health"], status_code=status.HTTP_200_OK)
def health_check(db: Session = Depends(get_db)):
    try:
        # Perform a basic query to verify database health
        db.execute(Base.metadata.tables["products"].select().limit(1))
        return {"status": "healthy", "database": "connected"}
    except Exception:
        logging.getLogger(__name__).exception("Health check failed")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Database connection failed"
        )

# Dashboard Summary Endpoint
@app.get("/api/dashboard", response_model=schemas.DashboardSummary, tags=["Dashboard"])
def get_dashboard(low_stock_threshold: int = 10, db: Session = Depends(get_db)):
    return crud.get_dashboard_summary(db, low_stock_threshold=low_stock_threshold)

# Include Routers
app.include_router(products.router, prefix="/api")
app.include_router(customers.router, prefix="/api")
app.include_router(orders.router, prefix="/api")

@app.get("/", tags=["Root"])
def root():
    return {
        "message": "Welcome to the Inventory & Order Management API. Visit /docs for documentation.",
        "docs_url": "/docs"
    }
