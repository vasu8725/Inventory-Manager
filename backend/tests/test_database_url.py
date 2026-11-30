"""Unit tests for DATABASE_URL normalisation (Aiven/Heroku-style postgres:// URIs).

Run from the backend folder:  python tests/test_database_url.py   (or: python -m pytest tests/test_database_url.py)
"""
import os
import sys

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.database import normalize_database_url


def test_aiven_style_uri_is_converted_for_sqlalchemy():
    url = "postgres://avnadmin:secret@pg-demo.aivencloud.com:12345/defaultdb?sslmode=require"
    assert normalize_database_url(url) == (
        "postgresql://avnadmin:secret@pg-demo.aivencloud.com:12345/defaultdb?sslmode=require"
    )


def test_other_urls_are_left_alone():
    assert normalize_database_url("postgresql://u:p@h:5432/db") == "postgresql://u:p@h:5432/db"
    assert normalize_database_url("sqlite:///x.db") == "sqlite:///x.db"
    assert normalize_database_url(None) is None


if __name__ == "__main__":
    test_aiven_style_uri_is_converted_for_sqlalchemy()
    test_other_urls_are_left_alone()
    print("test_database_url: all checks passed")
