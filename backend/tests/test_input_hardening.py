"""
Backend-side validation tests: requests that bypass the frontend (e.g. edited in browser
dev tools or sent with curl) must be rejected cleanly and must never corrupt data.

Run from the backend folder:  python tests/test_input_hardening.py
NOTE: like the other test scripts, this DROPS and recreates all tables in the configured
database. Only run it against a local/test database.
"""
import sys
import os
from decimal import Decimal

current_dir = os.path.dirname(os.path.abspath(__file__))
backend_dir = os.path.dirname(current_dir)
sys.path.append(backend_dir)

from fastapi import HTTPException
from pydantic import ValidationError
from app.database import SessionLocal, engine, Base
from app import models, schemas
from app.crud import products, customers, orders


def expect_validation_error(label, factory):
    try:
        factory()
    except ValidationError:
        print(f"PASS: {label}")
        return
    raise AssertionError(f"FAIL: {label} was accepted but should be rejected")


def expect_http_error(label, code, fn):
    try:
        fn()
    except HTTPException as e:
        assert e.status_code == code, f"FAIL: {label}: expected {code}, got {e.status_code}"
        print(f"PASS: {label} -> {e.status_code}")
        return
    raise AssertionError(f"FAIL: {label} was accepted but should be rejected")


def run_tests():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        print("=== SCHEMA VALIDATION (bad payloads) ===")
        expect_validation_error("whitespace-only product name", lambda: schemas.ProductCreate(
            name="   ", sku="A1", price=1, quantity_in_stock=1))
        expect_validation_error("whitespace-only SKU on update", lambda: schemas.ProductUpdate(sku="   "))
        expect_validation_error("whitespace-only name on update", lambda: schemas.ProductUpdate(name="  "))
        expect_validation_error("price above column limit", lambda: schemas.ProductCreate(
            name="x", sku="A2", price=Decimal("100000000"), quantity_in_stock=1))
        expect_validation_error("stock above 32-bit limit", lambda: schemas.ProductCreate(
            name="x", sku="A3", price=1, quantity_in_stock=2**31))
        expect_validation_error("whitespace-only customer name", lambda: schemas.CustomerCreate(
            name="  ", email="valid.one@gmail.com", phone="+919876543210"))
        assert schemas.ProductUpdate(sku="  abc  ").sku == "abc"
        print("PASS: SKU is trimmed on update")

        print("\n=== OUTPUT MODELS DO NOT RE-VALIDATE STORED ROWS ===")
        class Row:  # a stored row that input rules would reject
            id, name, sku, price, quantity_in_stock = 1, "  ", "  ", Decimal("1"), 1
            brand, category, description, is_deleted = "G", "G", None, False
        schemas.ProductResponse.model_validate(Row())
        print("PASS: odd stored product row can still be returned (no list-wide 500)")

        print("\n=== ORDER RULES ===")
        cust = customers.create_customer(db, schemas.CustomerCreate(
            name="Hardening Tester", email="hardening.tester@gmail.com", phone="+919123456789"))
        live = products.create_product(db, schemas.ProductCreate(
            name="Live", sku="LIVE", price=10, quantity_in_stock=5))
        gone = products.create_product(db, schemas.ProductCreate(
            name="Gone", sku="GONE", price=10, quantity_in_stock=5))
        products.delete_product(db, gone.id)

        expect_http_error("ordering a deleted product", 404, lambda: orders.create_order(
            db, schemas.OrderCreate(customer_id=cust.id, items=[schemas.OrderItemCreate(product_id=gone.id, quantity=1)])))
        db.refresh(gone)
        assert gone.quantity_in_stock == 5, "deleted product stock must not change"

        expect_http_error("mixed order (valid + deleted) leaves no partial stock change", 404, lambda: orders.create_order(
            db, schemas.OrderCreate(customer_id=cust.id, items=[
                schemas.OrderItemCreate(product_id=live.id, quantity=2),
                schemas.OrderItemCreate(product_id=gone.id, quantity=1)])))
        db.refresh(live)
        assert live.quantity_in_stock == 5, f"stock leaked: {live.quantity_in_stock}"
        print("PASS: stock unchanged after rejected mixed order")

        expensive = products.create_product(db, schemas.ProductCreate(
            name="Expensive", sku="EXP", price=Decimal("99999999.99"), quantity_in_stock=10))
        expect_http_error("order total above column limit", 400, lambda: orders.create_order(
            db, schemas.OrderCreate(customer_id=cust.id, items=[schemas.OrderItemCreate(product_id=expensive.id, quantity=2)])))
        db.refresh(expensive)
        assert expensive.quantity_in_stock == 10
        print("PASS: stock unchanged after oversized order")

        print("\n=== DELETED PRODUCT CANNOT BE EDITED ===")
        expect_http_error("update a deleted product", 400, lambda: products.update_product(
            db, gone.id, schemas.ProductUpdate(quantity_in_stock=99)))

        print("\nALL INPUT HARDENING TESTS PASSED!")
    finally:
        db.close()


if __name__ == "__main__":
    run_tests()
