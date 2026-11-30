from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from fastapi import HTTPException, status
from .. import models, schemas

def get_customer(db: Session, customer_id: int):
    return db.query(models.Customer).filter(models.Customer.id == customer_id).first()

def get_customer_by_email(db: Session, email: str):
    return db.query(models.Customer).filter(models.Customer.email == email.strip().lower()).first()

def normalize_phone(phone: str) -> str:
    """Digits only, so '+91 98765-43210' and '9876543210' compare equal."""
    return "".join(c for c in (phone or "") if c.isdigit())

def phones_match(a: str, b: str) -> bool:
    """Same number if the digits are equal, or if both have >= 10 digits and the
    last 10 match (handles a country code being present on only one side)."""
    da, db_ = normalize_phone(a), normalize_phone(b)
    if not da or not db_:
        return False
    if da == db_:
        return True
    return len(da) >= 10 and len(db_) >= 10 and da[-10:] == db_[-10:]

def get_customer_by_phone(db: Session, phone: str):
    for customer in db.query(models.Customer).all():
        if phones_match(customer.phone, phone):
            return customer
    return None

def get_customers(db: Session, skip: int = 0, limit: int = 100):
    return db.query(models.Customer).offset(skip).limit(limit).all()

def create_customer(db: Session, customer: schemas.CustomerCreate):
    # Phone number is the primary identity of a customer
    existing_phone = get_customer_by_phone(db, customer.phone)
    if existing_phone:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Customer with phone number '{customer.phone}' already exists."
        )

    # Email must still be unique (database constraint)
    existing_customer = get_customer_by_email(db, customer.email)
    if existing_customer:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Customer with email '{customer.email}' already exists."
        )
        
    db_customer = models.Customer(
        name=customer.name,
        email=customer.email.strip().lower(),
        phone=customer.phone,
        address=customer.address
    )
    db.add(db_customer)
    try:
        db.commit()
        db.refresh(db_customer)
        return db_customer
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Database integrity error: Customer duplicate email or invalid data."
        )

def delete_customer(db: Session, customer_id: int):
    db_customer = get_customer(db, customer_id)
    if not db_customer:
        return None
    db.delete(db_customer)
    db.commit()
    return db_customer
