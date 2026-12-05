"""The Kalvium evidence validator passes on the repository and fails loudly on each kind of broken reference."""
import copy
import importlib.util
import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("verify_kalvium_evidence", ROOT / "scripts/ci/verify_kalvium_evidence.py")
verify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verify)

CHECKLIST = json.loads((ROOT / "docs/viva/kalvium_checklist.json").read_text(encoding="utf-8"))["concepts"]
RECORDS = json.loads((ROOT / "docs/viva/concepts.json").read_text(encoding="utf-8"))
CLASSES = verify.ci_python_classes(ROOT)


def record_for(records, number):
    catalog = next(c["catalog"] for c in CHECKLIST if c["number"] == number)
    return next(r for r in records if r["number"] == catalog)


def problems_after(change):
    records = copy.deepcopy(RECORDS)
    change(records)
    return verify.check_records(records, CHECKLIST, ROOT, CLASSES)[0]


def test_repository_evidence_is_complete_and_current():
    problems, report = verify.check_records(RECORDS, CHECKLIST, ROOT, CLASSES)
    assert problems == []
    five_problems, five_report = verify.check_five_mandatory(RECORDS, ROOT, CLASSES)
    assert five_problems == []
    all_problems, all_report = verify.check_catalog_evidence(RECORDS, ROOT, CLASSES)
    assert all_problems == []
    assert verify.check_generated(ROOT) == []
    assert verify.check_readme_links(ROOT) == []
    assert sum(line.lstrip().startswith("test ") for line in report) >= 17
    assert sum(line.lstrip().startswith("test ") for line in five_report) >= 5
    assert sum(line.lstrip().startswith("test ") for line in all_report) >= 53


def test_five_mandatory_concepts_have_source_and_test_evidence():
    by_number = {r["number"]: r for r in RECORDS}
    for number in verify.FIVE_MANDATORY_CATALOG:
        rec = by_number[number]
        assert rec.get("source_refs"), f"#{number} missing source_refs"
        assert rec.get("test_refs"), f"#{number} missing test_refs"


def test_sync_audit_and_traceability_have_valid_relative_links():
    for rel in ("docs/viva/KALVIUM_CONCEPT_TRACEABILITY.md", "docs/viva/KALVIUM_ASSESSOR_SYNC_AUDIT.md"):
        assert (ROOT / rel).is_file(), f"missing {rel}"
        assert verify.check_markdown_links(ROOT / rel, ROOT) == []


def test_checklist_has_the_17_exact_concepts():
    names = [c["name"] for c in CHECKLIST]
    assert len(names) == 17 and names[0] == "CRUD operations (Mongo)" and names[-1] == "Scheduled jobs / cron"
    assert "JWT issuance & verification" in names
    assert "Environment variables & secrets management" in names
    assert "Input sanitization & injection awareness" in names
    for concept in CHECKLIST:
        record = record_for(RECORDS, concept["number"])
        assert record["concept"] == concept["name"] and record["kalvium"]["number"] == concept["number"]


@pytest.mark.parametrize("change, expected", [
    (lambda rs: record_for(rs, 1).update(concept="Mongo CRUD"), "is named 'Mongo CRUD'"),
    (lambda rs: record_for(rs, 5)["source_refs"][0].update(path="backend/app/auth/gone.py"),
     "source file 'backend/app/auth/gone.py' does not exist"),
    (lambda rs: record_for(rs, 8)["source_refs"][0]["symbols"].append("cache_everything"),
     "symbol cache_everything is not defined in backend/app/services/shared.py"),
    (lambda rs: record_for(rs, 4)["source_refs"][0]["symbols"].append("patients"),
     "symbol patients is not defined in backend/app/db/sql/001_research_schema.sql"),
    (lambda rs: record_for(rs, 14)["source_refs"][0]["symbols"].append("validateEverything"),
     "symbol validateEverything is not defined in src/lib/assessmentValidation.ts"),
    (lambda rs: record_for(rs, 7)["test_refs"][0]["tests"].append("test_jwt_never_written"),
     "test 'test_jwt_never_written' does not exist"),
    (lambda rs: record_for(rs, 9)["test_refs"][0]["tests"].append("renders on the moon"),
     "test 'renders on the moon' does not exist in __tests__/ssr-evaluations.test.tsx"),
    (lambda rs: record_for(rs, 2)["test_refs"][0].update(path="backend/tests/test_absent.py"),
     "test file 'backend/tests/test_absent.py' does not exist"),
    (lambda rs: record_for(rs, 5).update(evidence="Implement secure Argon2id password hashing in "
                                                  "backend/app/auth/security.py."), "reads as a task"),
    (lambda rs: record_for(rs, 7).update(evidence="backend/app/auth/security.py uses custom HMAC tokens, "
                                                  "not standard JWTs."), "stale wording"),
    (lambda rs: record_for(rs, 8).update(evidence="Redis caching exists."), "does not name the primary source"),
    (lambda rs: record_for(rs, 13).update(final="DONE"), "unknown status 'DONE'"),
    (lambda rs: record_for(rs, 15).update(test_refs=[]), "without any test_refs"),
    (lambda rs: record_for(rs, 16).update(source="backend/app/main.py"), "is not the first source_ref"),
])
def test_each_broken_reference_is_reported(change, expected):
    problems = problems_after(change)
    assert any(expected in p for p in problems), problems


def test_a_test_module_that_ci_never_runs_is_reported():
    classes = {path: cls for path, cls in CLASSES.items() if path != "backend/tests/test_feedback_crud.py"}
    problems = verify.check_records(RECORDS, CHECKLIST, ROOT, classes)[0]
    assert any("test_feedback_crud.py is not classified ci_safe" in p for p in problems)


def test_symbol_finder_understands_each_source_kind():
    assert verify.find_symbol(ROOT / "backend/app/auth/security.py", "password_hash")
    assert verify.find_symbol(ROOT / "backend/app/auth/security.py", "hasher")           # module constant
    assert verify.find_symbol(ROOT / "backend/app/auth/security.py", "jwt") is None      # an import, not a definition
    assert verify.find_symbol(ROOT / "src/features/assessment/AssessmentForm.tsx", "goNext")
    assert verify.find_symbol(ROOT / "vercel.json", "crons")
    assert verify.find_symbol(ROOT / "vercel.json", "schedule") is None                  # nested, not top level
    assert verify.find_symbol(ROOT / ".env.example", "CRON_SECRET")
    assert verify.find_symbol(ROOT / "backend/app/db/mongo_setup.py", '"events_parent_created"')
    assert verify.find_symbol(ROOT / "prisma/schema.prisma", "ModelVersion")


def test_readme_link_checker_catches_missing_or_broken_links(tmp_path):
    (tmp_path / "README.md").write_text("## Kalvium Concept Evidence\n[bad](docs/missing.md)\n", encoding="utf-8")
    problems = verify.check_readme_links(tmp_path)
    assert any("does not link required evidence document" in p for p in problems)
    assert any("broken local link: docs/missing.md" in p for p in problems)


def test_validator_rejects_duplicates_misleading_refs_and_inflated_status():
    records = copy.deepcopy(RECORDS)
    # 1. Duplicate source path & symbol
    rec49 = next(r for r in records if r["number"] == 49)
    rec49["source_refs"][0]["symbols"].append("cache_read")
    rec49["source_refs"].append({"path": "backend/app/services/shared.py", "symbols": ["CACHE_KEY"]})
    # 2. Misleading markdown source ref & test file in source_refs
    rec7 = next(r for r in records if r["number"] == 7)
    rec7["source_refs"].append({"path": "LLD.md", "symbols": ["JWT"]})
    # 3. Dishonest FULL status on cron without observed Vercel execution
    rec51 = next(r for r in records if r["number"] == 51)
    rec51["final"] = "FULL"
    problems, _ = verify.check_catalog_evidence(records, ROOT, CLASSES)
    assert any("duplicate symbol 'cache_read'" in p for p in problems)
    assert any("duplicate source_refs path 'backend/app/services/shared.py'" in p for p in problems)
    assert any("misleading documentation source 'LLD.md'" in p for p in problems)
    assert any("status cannot be FULL without observed external deployment" in p for p in problems)


def test_doc_sections_and_validation_report_are_current():
    doc_problems, doc_sections = verify.check_doc_sections(ROOT)
    assert doc_problems == []
    assert 13 in doc_sections["PRD"] and 18 in doc_sections["HLD"] and 15 in doc_sections["LLD"]

    report_path = ROOT / "docs/viva/kalvium_validation_report.json"
    assert report_path.is_file(), "docs/viva/kalvium_validation_report.json missing"
    committed = json.loads(report_path.read_text(encoding="utf-8"))
    expected = verify.build_validation_report(RECORDS, CHECKLIST, ROOT, CLASSES)
    assert committed == expected
    assert committed["summary"]["problems_count"] == 0
    assert committed["summary"]["previously_missing_12_total"] == 12
    assert len(committed["previously_missing_12"]) == 12
    assert all(
        sym["line"] is not None
        for entry in committed["previously_missing_12"]
        for src in entry["sources"]
        for sym in src["symbols"]
    )
