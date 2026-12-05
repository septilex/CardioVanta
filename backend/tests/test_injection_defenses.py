"""
Input sanitization and injection awareness.

CardioVanta does not "clean" input by rewriting it, which could silently change a clinical value. It defends in
layers instead:

1. Validation: strict Pydantic models (types, ranges, Literal allowlists, patterns, extra="forbid") reject hostile
   structures before any handler runs.
2. Parameterisation: SQL is static or bound (psycopg %s parameters, SQLAlchemy bind parameters); user input is never
   concatenated into a query string.
3. Mongo query construction: queries are built from validated scalars and ObjectId values only, so an operator object
   such as {"$ne": null} can never reach a filter.
4. Output encoding: React escapes text by default; the codebase never uses dangerouslySetInnerHTML
   (__tests__/outputEncoding.test.tsx renders hostile strings).
5. Error hygiene: validation errors do not echo the submitted values.

Synthetic, non-clinical payloads only.
"""
import ast
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from backend.app.core.config import settings
from backend.app.db import mongo
from backend.app.main import app
from backend.tests.ci_env import needs_database, require_database_url

ROOT = Path(__file__).resolve().parents[2]
APP_DIR = ROOT / "backend" / "app"
HIGH = dict(age=67.0, sex=1, cp=0, trestbps=160.0, chol=286.0, fbs=0, restecg=0,
            thalach=108.0, exang=1, oldpeak=3.0, slope=1, ca=3, thal=3)

SQL_PAYLOADS = ["1; DROP TABLE metrics; --", "' OR '1'='1", "1 UNION SELECT password_hash FROM users"]
MONGO_OPERATORS = [{"$ne": None}, {"$gt": ""}, {"$where": "sleep(1000)"}, {"$regex": ".*"}]


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


# --- 1. validation rejects hostile structures ---------------------------------------------------------------

@pytest.mark.parametrize("field", ["age", "trestbps", "cp"])
@pytest.mark.parametrize("payload", SQL_PAYLOADS + MONGO_OPERATORS)
def test_prediction_rejects_injection_payloads_in_clinical_fields(client, field, payload):
    r = client.post("/api/v1/predict", json={**HIGH, field: payload})
    assert r.status_code == 422


@pytest.mark.parametrize("extra", [{"__proto__": {"admin": True}}, {"$where": "1"}, {"constructor": {"prototype": 1}}])
def test_prediction_rejects_unexpected_keys(client, extra):
    assert client.post("/api/v1/predict", json={**HIGH, **extra}).status_code == 422


def test_validation_errors_do_not_echo_the_hostile_value(client):
    marker = "1; DROP TABLE metrics; -- viva-marker"
    r = client.post("/api/v1/predict", json={**HIGH, "age": marker})
    assert r.status_code == 422 and "viva-marker" not in r.text


@pytest.mark.parametrize("body", [
    {"helpful": {"$ne": None}, "section": "why", "model_version": "1.1.1"},
    {"helpful": True, "section": {"$in": ["summary", "why"]}, "model_version": "1.1.1"},
    {"helpful": True, "section": "why", "model_version": {"$regex": ".*"}},
    {"helpful": True, "section": "why", "model_version": "1.1.1", "$where": "sleep(1000)"},
    {"helpful": True, "section": "why", "model_version": "1.1.1'); DROP TABLE metrics; --"},
])
def test_feedback_rejects_operator_objects_and_unexpected_keys(client, monkeypatch, body):
    monkeypatch.setattr(settings, "MONGODB_URI", None)        # nothing reaches the store either way
    assert client.post("/api/v1/feedback", json=body).status_code == 422


@pytest.mark.parametrize("body", [{"helpful": {"$ne": None}}, {"section": {"$gt": ""}}, {"$set": {"helpful": False}}])
def test_feedback_update_rejects_operators(client, monkeypatch, body):
    monkeypatch.setattr(settings, "MONGODB_URI", None)
    r = client.patch("/api/v1/feedback/65a000000000000000000000", json=body, headers={"X-Edit-Token": "t"})
    assert r.status_code == 422


@pytest.mark.parametrize("email", ["a@b.c' OR '1'='1", "x@y.z; DROP TABLE users; --", "admin@x.y\nBcc: a@b.c"])
def test_account_credentials_pattern_rejects_injection_shaped_emails(email):
    from pydantic import ValidationError

    from backend.app.api.endpoints.accounts import Credentials

    with pytest.raises(ValidationError):
        Credentials(email=email, password="x")


# --- 2. SQL is static or parameterised -----------------------------------------------------------------------

def _string_built(node: ast.AST) -> bool:
    """f-strings, '%'-formatting, '+' concatenation or .format() used to build a string."""
    if isinstance(node, ast.JoinedStr):
        return any(isinstance(v, ast.FormattedValue) for v in node.values)
    if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Mod, ast.Add)):
        return isinstance(node.left, (ast.Constant, ast.JoinedStr, ast.BinOp)) or isinstance(node.right, ast.JoinedStr)
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "format":
        return True
    return False


def test_no_sql_is_built_from_strings_anywhere_in_the_backend():
    offenders = []
    for path in APP_DIR.rglob("*.py"):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if not isinstance(node, ast.Call) or not node.args:
                continue
            name = node.func.attr if isinstance(node.func, ast.Attribute) else getattr(node.func, "id", "")
            if name in {"execute", "executemany", "text", "exec_driver_sql"} and _string_built(node.args[0]):
                offenders.append(f"{path.relative_to(ROOT)}:{node.lineno}")
    assert offenders == [], f"string-built SQL: {offenders}"


@pytest.mark.parametrize("payload", SQL_PAYLOADS)
def test_orm_queries_bind_user_input_as_parameters(payload):
    from sqlalchemy import select
    from sqlalchemy.dialects import postgresql

    from backend.app.db.orm import User

    compiled = select(User).where(User.email == payload).compile(dialect=postgresql.dialect())
    assert payload not in str(compiled)                     # the SQL text holds a placeholder ...
    assert payload in compiled.params.values()              # ... and the value travels separately


# --- 3. Mongo filters only ever receive validated scalars / ObjectIds ----------------------------------------

@pytest.mark.parametrize("raw", ['{"$ne": null}', "$where", "65a00000000000000000000z", "../../etc/passwd", "", "g" * 24])
def test_malformed_ids_never_become_query_values(raw):
    from backend.app.api.endpoints.feedback import _object_id

    assert _object_id(raw) is None


needs_mongo = needs_database("TEST_MONGODB_URI")


@needs_mongo
def test_operator_shaped_ids_cannot_match_or_delete_documents(client, monkeypatch):
    uri = require_database_url("TEST_MONGODB_URI")
    monkeypatch.setattr(settings, "MONGODB_URI", SecretStr(uri))
    # Feedback writes go through the shared rate limiter (CV-06): an in-process Redis for this test.
    import fakeredis
    from backend.app.services import shared
    _limiter = fakeredis.FakeRedis(decode_responses=True)
    monkeypatch.setattr(shared, "redis", lambda: _limiter)
    mongo.reset_clients()
    col = mongo.collection()
    col.delete_many({})
    try:
        created = client.post("/api/v1/feedback", json={"helpful": True, "section": "why", "model_version": "1.1.1"})
        assert created.status_code == 201
        for raw in ['{"$ne": null}', "%7B%22%24ne%22%3Anull%7D", "[$ne]=1", "$where"]:
            assert client.get(f"/api/v1/feedback/{raw}").status_code == 404
            assert client.delete(f"/api/v1/feedback/{raw}", headers={"X-Edit-Token": "t"}).status_code == 404
        assert col.count_documents({}) == 1                  # nothing was matched or removed
    finally:
        col.delete_many({})
        mongo.reset_clients()


# --- 4. output encoding ------------------------------------------------------------------------------------

def test_frontend_never_injects_raw_html():
    hits = [str(p.relative_to(ROOT)) for p in (ROOT / "src").rglob("*.tsx")
            if "dangerouslySetInnerHTML" in p.read_text(encoding="utf-8")]
    assert hits == []
