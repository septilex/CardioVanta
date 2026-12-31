"""
Research evaluations in PostgreSQL (openspec/changes/research-evaluations-postgres).

Always run: the endpoint's 503 paths (not configured, unreachable), and static checks of the SQL.
With TEST_DATABASE_URL (a throwaway PostgreSQL; CI provides a service container): the migrations, the
foreign keys and the three JOIN queries, end to end through the API. Research metadata only, no patient data.
"""
import os
import re
from pathlib import Path
from urllib.parse import urlparse

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from backend.app.core.config import Settings, settings
from backend.app.db import research
from backend.app.db.migrate import SQL_DIR, apply_migrations, migration_files
from backend.app.db.postgres import ResearchDatabaseUnavailable, connect
from backend.app.main import app

from backend.tests.ci_env import assert_ci_provides, needs_database, require_database_url

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL", "").strip()
TABLES = ("metrics", "evaluations", "cohorts", "model_versions", "schema_migrations",
          # 003_accounts_operations.sql: without these the fixture leaves a re-used test database half-migrated
          # and test_migrations_apply_once fails on the second run (CI only ever sees a fresh database).
          "payment_events", "support_payments", "maintenance_runs", "upload_batches", "oauth_flows",
          "refresh_sessions", "oauth_accounts", "user_roles", "roles", "users")


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


# --- no database needed ------------------------------------------------------------------------------------

def test_not_configured_returns_503_and_predictions_still_work(client, monkeypatch):
    monkeypatch.setattr(settings, "DATABASE_URL", None)
    r = client.get("/api/v1/research/evaluations")
    assert r.status_code == 503
    assert r.json() == {"detail": "The research database is not configured.", "code": "research_database_not_configured"}
    assert r.headers["cache-control"] == "no-store" and r.headers["retry-after"] == "60"
    assert client.get("/api/v1/health").status_code == 200


def test_unreachable_database_returns_503_without_leaking_the_url(client, monkeypatch, caplog):
    password = "never-printed-789"
    monkeypatch.setattr(settings, "DATABASE_URL", SecretStr(f"postgresql://u:{password}@127.0.0.1:1/x"))
    r = client.get("/api/v1/research/evaluations")
    assert r.status_code == 503 and r.json()["code"] == "research_database_unavailable"
    assert password not in r.text and password not in caplog.text


def test_connect_error_message_never_contains_the_connection_string():
    cfg = Settings(_env_file=None, DATABASE_URL="postgresql://u:secret-pw-000@127.0.0.1:1/x")
    with pytest.raises(ResearchDatabaseUnavailable) as exc:
        with connect(cfg):
            pass
    assert "secret-pw-000" not in str(exc.value) and exc.value.__cause__ is None


def test_queries_are_static_joins():
    assert re.search(r"FROM metrics m\s+JOIN evaluations e .*JOIN model_versions mv .*JOIN cohorts c",
                     research.EVALUATION_TABLE_SQL, re.S)
    assert research.VERSION_COVERAGE_SQL.count("LEFT JOIN") == 2 and "GROUP BY" in research.VERSION_COVERAGE_SQL
    assert "LEFT JOIN evaluations" in research.UNEVALUATED_COHORTS_SQL and "IS NULL" in research.UNEVALUATED_COHORTS_SQL
    for sql in (research.EVALUATION_TABLE_SQL, research.VERSION_COVERAGE_SQL, research.UNEVALUATED_COHORTS_SQL):
        assert "%s" not in sql and "{" not in sql.replace("'{}'", "")   # no interpolation of any kind


def test_schema_declares_the_relationships():
    schema = (SQL_DIR / "001_research_schema.sql").read_text(encoding="utf-8")
    assert "REFERENCES model_versions (id)" in schema and "REFERENCES cohorts (id)" in schema
    assert "REFERENCES evaluations (id) ON DELETE CASCADE" in schema
    assert [p.name for p in migration_files()] == ["001_research_schema.sql", "002_research_seed.sql", "003_accounts_operations.sql",
                                                    "004_set_aside_rows.sql"]


def test_no_patient_data_columns():
    sql = " ".join(p.read_text(encoding="utf-8").lower() for p in migration_files())
    for clinical in ("age", "chol", "trestbps", "thalach", "probability", "patient_id"):
        assert not re.search(rf"\b{clinical}\b", sql), clinical


# --- against a throwaway PostgreSQL ------------------------------------------------------------------------

def _is_throwaway(url: str) -> bool:
    parsed = urlparse(url)
    return parsed.hostname in ("localhost", "127.0.0.1") or (parsed.path or "").rstrip("/").endswith("_test")


needs_db = needs_database("TEST_DATABASE_URL")   # skips locally without a database; never skips in CI


def test_ci_provides_the_test_database():
    assert_ci_provides("TEST_DATABASE_URL")


@pytest.fixture(scope="module")
def db_settings():
    require_database_url("TEST_DATABASE_URL")
    if not _is_throwaway(TEST_DATABASE_URL):
        pytest.fail("TEST_DATABASE_URL must point at localhost or a database whose name ends in _test")
    cfg = Settings(_env_file=None, DATABASE_URL=TEST_DATABASE_URL)
    with connect(cfg, read_only=False) as conn:
        with conn.transaction():
            for table in TABLES:
                conn.execute(f"DROP TABLE IF EXISTS {table} CASCADE")
    return cfg


@needs_db
def test_migrations_apply_once(db_settings):
    assert apply_migrations(db_settings) == [p.name for p in migration_files()]
    assert apply_migrations(db_settings) == []


@needs_db
def test_inner_join_returns_each_metric_with_its_version_and_cohort(db_settings):
    rows = research.research_evaluations(db_settings)["evaluations"]
    assert len(rows) == 12
    pick = {(r["version"], r["cohort"], r["metric"]): r for r in rows}
    assert pick[("1.1.0", "cleveland_dev", "calibration_slope")]["value"] == pytest.approx(1.003)
    assert pick[("1.0.0", "cleveland_dev", "calibration_slope")]["value"] == pytest.approx(1.267)
    locked = pick[("1.0.0", "cleveland_locked", "accuracy")]
    # These rows were scored in several experiments: the record must not call them a test that ran once.
    assert locked["value"] == pytest.approx(0.868852) and locked["n_patients"] == 61
    assert locked["method"] == "set-aside rows, scored several times" and "sensitivity" not in {r["metric"] for r in rows}


@needs_db
def test_left_join_keeps_versions_without_evaluations(db_settings):
    coverage = {r["version"]: r for r in research.research_evaluations(db_settings)["version_coverage"]}
    assert coverage["1.0.0"]["evaluation_count"] == 2
    assert coverage["1.0.0"]["cohorts"] == ["cleveland_dev", "cleveland_locked"]
    assert coverage["1.1.1"]["evaluation_count"] == 0 and coverage["1.1.1"]["cohorts"] == []


@needs_db
def test_anti_join_lists_cohorts_never_evaluated(db_settings):
    codes = [r["code"] for r in research.research_evaluations(db_settings)["unevaluated_cohorts"]]
    assert codes == ["hungary", "long_beach_va"]


@needs_db
def test_foreign_keys_reject_orphan_rows(db_settings):
    import psycopg

    with connect(db_settings, read_only=False) as conn:
        with pytest.raises(psycopg.errors.ForeignKeyViolation):
            with conn.transaction():
                conn.execute("INSERT INTO evaluations (model_version_id, cohort_id, method, evaluated_on, source) "
                             "VALUES (9999, 9999, 'orphan', '2026-01-01', 'none')")


@needs_db
def test_read_only_connection_refuses_writes(db_settings):
    import psycopg

    with connect(db_settings) as conn:
        with pytest.raises(psycopg.errors.ReadOnlySqlTransaction):
            conn.execute("DELETE FROM metrics")


@needs_db
def test_endpoint_returns_the_join_results(client, db_settings, monkeypatch):
    monkeypatch.setattr(settings, "DATABASE_URL", SecretStr(TEST_DATABASE_URL))
    r = client.get("/api/v1/research/evaluations")
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"evaluations", "version_coverage", "unevaluated_cohorts"}
    assert len(body["evaluations"]) == 12 and len(body["unevaluated_cohorts"]) == 2
    # Caching moved to Redis, which research imports invalidate immediately. A shared HTTP cache would keep serving
    # the pre-import metrics for up to five minutes, so the response itself must not be stored.
    assert r.headers["cache-control"] == "no-store"
    assert r.headers["x-cache"] == "MISS"  # REDIS_URL is unset here: the database answered


@needs_db
def test_unique_constraints_and_cascade_preserve_normalization(db_settings):
    import psycopg

    with connect(db_settings, read_only=False) as conn:
        with pytest.raises(psycopg.errors.UniqueViolation):
            with conn.transaction():
                conn.execute(
                    "INSERT INTO model_versions (model_id, version, serialization, calibration, registered_on) "
                    "VALUES ('cardiovanta-lr13', '1.0.0', 'joblib', 'sigmoid', '2026-11-01')"
                )
        with pytest.raises(psycopg.errors.UniqueViolation):
            with conn.transaction():
                ev_id = conn.execute("SELECT id FROM evaluations LIMIT 1").fetchone()[0]
                metric_name = conn.execute(
                    "SELECT metric FROM metrics WHERE evaluation_id = %s LIMIT 1", (ev_id,)
                ).fetchone()[0]
                conn.execute("INSERT INTO metrics (evaluation_id, metric, value) VALUES (%s, %s, 0.5)", (ev_id, metric_name))

        with conn.transaction():
            mv_id = conn.execute("SELECT id FROM model_versions WHERE version = '1.1.1'").fetchone()[0]
            cohort_id = conn.execute("SELECT id FROM cohorts WHERE code = 'cleveland_dev'").fetchone()[0]
            temp_ev = conn.execute(
                "INSERT INTO evaluations (model_version_id, cohort_id, method, evaluated_on, source) "
                "VALUES (%s, %s, 'cascade_test', '2026-11-01', 'reports/test.md') RETURNING id",
                (mv_id, cohort_id),
            ).fetchone()[0]
            conn.execute("INSERT INTO metrics (evaluation_id, metric, value) VALUES (%s, 'roc_auc', 0.9)", (temp_ev,))
            conn.execute("DELETE FROM evaluations WHERE id = %s", (temp_ev,))
            assert conn.execute("SELECT count(*) FROM metrics WHERE evaluation_id = %s", (temp_ev,)).fetchone()[0] == 0
            assert conn.execute("SELECT count(*) FROM model_versions WHERE id = %s", (mv_id,)).fetchone()[0] == 1


@needs_db
def test_failed_migration_rolls_back_completely_and_is_not_recorded(db_settings, tmp_path, monkeypatch):
    """Transactions: each migration file is all-or-nothing. A file that fails half-way leaves no table, no row and no
    schema_migrations record behind, and a later corrected run applies it normally."""
    from backend.app.db import migrate

    good = tmp_path / "900_viva_txn_ok.sql"
    good.write_text("CREATE TABLE viva_txn_ok (id INTEGER PRIMARY KEY);", encoding="utf-8")
    broken = tmp_path / "901_viva_txn_broken.sql"
    broken.write_text(
        "CREATE TABLE viva_txn_partial (id INTEGER PRIMARY KEY);\n"
        "INSERT INTO viva_txn_partial (id) VALUES (1);\n"
        "INSERT INTO viva_txn_partial (id) VALUES (1);   -- duplicate primary key: the file fails here\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(migrate, "migration_files", lambda: [good, broken])

    def exists(conn, table):
        return conn.execute("SELECT to_regclass(%s) IS NOT NULL", (table,)).fetchone()[0]

    def recorded(conn, name):
        return conn.execute("SELECT count(*) FROM schema_migrations WHERE filename = %s", (name,)).fetchone()[0]

    try:
        import psycopg

        with pytest.raises(psycopg.errors.UniqueViolation):
            migrate.apply_migrations(db_settings)
        with connect(db_settings) as conn:
            assert exists(conn, "viva_txn_ok") and recorded(conn, good.name) == 1      # committed before the failure
            assert not exists(conn, "viva_txn_partial")                               # CREATE TABLE rolled back too
            assert recorded(conn, broken.name) == 0                                   # never marked as applied

        broken.write_text("CREATE TABLE viva_txn_partial (id INTEGER PRIMARY KEY);\n"
                          "INSERT INTO viva_txn_partial (id) VALUES (1);\n", encoding="utf-8")
        assert migrate.apply_migrations(db_settings) == [broken.name]                 # retried once fixed
        with connect(db_settings) as conn:
            assert conn.execute("SELECT count(*) FROM viva_txn_partial").fetchone()[0] == 1
    finally:
        with connect(db_settings, read_only=False) as conn:
            with conn.transaction():
                conn.execute("DROP TABLE IF EXISTS viva_txn_ok, viva_txn_partial")
                conn.execute("DELETE FROM schema_migrations WHERE filename LIKE '90%%_viva_txn_%%'")
