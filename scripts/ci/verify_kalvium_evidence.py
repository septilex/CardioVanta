"""
Verify the evidence for the 17 Kalvium checklist concepts against the code itself.

For every concept in docs/viva/kalvium_checklist.json this checks that its docs/viva/concepts.json record:

1. exists and carries the exact checklist name and points;
2. names a primary source file that exists and equals the first ``source_refs`` entry;
3. points at symbols that are really defined in each source file (functions, classes, constants, components, SQL
   tables, JSON keys, YAML keys, environment variable names, or quoted literals);
4. points at test files that exist, are listed in the record's ``tests`` and actually run in CI (Python modules
   classified ci_safe in scripts/ci/test_classification.py; Jest files under __tests__/);
5. names tests that exist (Python test functions; Jest ``it``/``test``/``describe`` titles);
6. has present-tense evidence that names its primary source and contains no obsolete task wording or stale
   "missing" claims;
7. has a known status, and an implemented status only with tests behind it;
8. matches what scripts/build_viva_docs.py generates, as do concepts.json, ASSESSOR_EVIDENCE_MAP.md, the audit table,
   the matrix and the demonstration guide (so the documents cannot drift from the code or from one another).

Usage:  python scripts/ci/verify_kalvium_evidence.py [--report] [--json [PATH]]
        --report prints every concept with file:line for each symbol and test.
        --json writes a machine-readable validation report to stdout or PATH.
Exit status 1 and a list of problems if anything is broken. Reads repository files only.
"""
from __future__ import annotations

import argparse
import ast
import copy
import importlib.util
import json
import re
import sys
from functools import lru_cache
from pathlib import Path
from typing import Dict, List, Optional, Tuple

ROOT = Path(__file__).resolve().parents[2]
VIVA = "docs/viva"
STATUSES = {"FULL", "DEPLOY_PENDING", "NEEDS_CREDENTIALS", "PARTIAL", "NOT_IMPLEMENTED"}
IMPLEMENTED = {"FULL", "DEPLOY_PENDING", "NEEDS_CREDENTIALS"}
CI_PYTHON_CLASSES = {"ci_safe", "ci_safe_research_deps"}

# Evidence must describe what exists, not what to do, and must not repeat the stale claims that led the assessor to
# report these concepts as missing.
TASK_OPENING = re.compile(r"^\s*(Implement|Add|Complete|Create|Build|Replace|Introduce|Wire|Expose|Extend|Write|"
                          r"Make|Ensure|Support|Provide|Integrate|Migrate)\b")
STALE_CLAIMS = [re.compile(p, re.I) for p in (
    r"\bnot (yet )?implemented\b", r"\bTODO\b", r"\bto be (implemented|added|done|built)\b", r"\b(is|are|remains?|still|currently) missing\b",
    r"\bnot standard JWTs?\b", r"\bcustom HMAC\b", r"\bno (Redis|ORM|JWTs?|index(es)?|cron|transactions?|caching)\b",
    r"\b(does not|doesn't|do not) (exist|have)\b", r"\bplaceholder\b", r"\bnot (present|available) in the repository\b",
    r"\bwould need\b", r"\bshould be (added|implemented)\b")]


# ---- symbol and test discovery ------------------------------------------------------------------------------------

@lru_cache(maxsize=None)
def _text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _line(text: str, offset: int) -> int:
    return text.count("\n", 0, offset) + 1


@lru_cache(maxsize=None)
def _python_definitions(path: Path) -> Dict[str, int]:
    """Functions and classes at any depth; assignments at module and class level."""
    tree = ast.parse(_text(path), filename=str(path))
    found: Dict[str, int] = {}
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            found.setdefault(node.name, node.lineno)
        if isinstance(node, (ast.Module, ast.ClassDef)):
            for stmt in node.body:
                targets = stmt.targets if isinstance(stmt, ast.Assign) else \
                    [stmt.target] if isinstance(stmt, ast.AnnAssign) else []
                for target in targets:
                    if isinstance(target, ast.Name):
                        found.setdefault(target.id, stmt.lineno)
    return found


def find_symbol(path: Path, symbol: str) -> Optional[int]:
    """Line where ``symbol`` is defined in ``path``, or None."""
    text = _text(path)
    if symbol.startswith('"') and symbol.endswith('"'):                      # a quoted literal, e.g. an index name
        literal = symbol[1:-1]
        match = re.search(r"([\"'])" + re.escape(literal) + r"\1", text)
        return _line(text, match.start()) if match else None
    suffix = path.suffix.lower()
    name = re.escape(symbol)
    if suffix == ".py":
        return _python_definitions(path).get(symbol)
    if suffix in (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"):
        pattern = (r"^[ \t]*(?:export[ \t]+)?(?:default[ \t]+)?(?:async[ \t]+)?"
                   r"(?:function\*?|const|let|var|class|interface|type|enum)[ \t]+" + name + r"\b")
    elif suffix == ".sql":
        pattern = (r"^[ \t]*CREATE[ \t]+(?:TABLE|(?:UNIQUE[ \t]+)?INDEX|VIEW|FUNCTION)[ \t]+(?:IF[ \t]+NOT[ \t]+EXISTS[ \t]+)?"
                   + name + r"\b")
    elif suffix == ".prisma":
        pattern = r"^[ \t]*(?:model|enum|datasource|generator)[ \t]+" + name + r"\b"
    elif suffix == ".json":
        if symbol not in json.loads(text):
            return None
        pattern = r"\"" + name + r"\"[ \t]*:"
    elif suffix in (".yml", ".yaml"):
        pattern = r"^[ \t]*" + name + r":"
    elif suffix == ".css":
        pattern = r"(?:^[ \t]*\.?" + name + r"\b|^\s*" + name + r"\b)"
    elif path.name.lower().startswith("dockerfile"):
        pattern = r"^[ \t]*" + name + r"\b"
    else:                                                                    # .env.example and similar
        pattern = r"^[ \t]*" + name + r"="
    match = re.search(pattern, text, re.M | re.I if suffix == ".sql" else re.M)
    return _line(text, match.start()) if match else None


@lru_cache(maxsize=None)
def _jest_titles(path: Path) -> Dict[str, int]:
    text = _text(path)
    titles: Dict[str, int] = {}
    for match in re.finditer(r"\b(?:it|test|describe)(?:\.(?:only|skip))?\(\s*(['\"`])(.+?)\1\s*,", text):
        titles.setdefault(match.group(2), _line(text, match.start()))
    return titles


def find_test(path: Path, name: str) -> Optional[int]:
    if path.suffix == ".py":
        line = _python_definitions(path).get(name)
        return line if name.startswith("test_") else None
    return _jest_titles(path).get(name)


# ---- checks -------------------------------------------------------------------------------------------------------

def _load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def ci_python_classes(root: Path) -> Dict[str, str]:
    classification = _load_module("_cv_test_classification", root / "scripts/ci/test_classification.py")
    return {path: entry["class"] for path, entry in classification.CLASSIFICATION.items()}


def check_records(records: List[dict], checklist: List[dict], root: Path = ROOT,
                  classes: Optional[Dict[str, str]] = None) -> Tuple[List[str], List[str]]:
    """(problems, report lines) for the checklist concepts in ``records``."""
    problems: List[str] = []
    report: List[str] = []
    classes = ci_python_classes(root) if classes is None else classes
    by_number = {r.get("number"): r for r in records}

    numbers = [c["number"] for c in checklist]
    if numbers != list(range(1, len(checklist) + 1)) or len(checklist) != 17:
        problems.append(f"checklist: expected concepts numbered 1..17, found {numbers}")
    if len({c["name"] for c in checklist}) != len(checklist):
        problems.append("checklist: concept names are not unique")
    if len({c["catalog"] for c in checklist}) != len(checklist):
        problems.append("checklist: two concepts map to the same catalog record")

    for concept in checklist:
        tag = f"Kalvium #{concept['number']} {concept['name']!r}"
        record = by_number.get(concept["catalog"])
        if record is None:
            problems.append(f"{tag}: catalog record {concept['catalog']} does not exist in concepts.json")
            continue
        if record.get("concept") != concept["name"]:
            problems.append(f"{tag}: concepts.json #{concept['catalog']} is named {record.get('concept')!r}")
        kalvium = record.get("kalvium") or {}
        if kalvium.get("number") != concept["number"] or kalvium.get("name") != concept["name"]:
            problems.append(f"{tag}: record's `kalvium` field {kalvium!r} does not match the checklist")
        if record.get("points") != concept["points"]:
            problems.append(f"{tag}: catalog points {record.get('points')} differ from checklist {concept['points']}")
        header = f"{concept['number']:>2}. {concept['name']}  [{record.get('final')}]  catalog #{concept['catalog']}"
        _validate_single_record(tag, record, root, classes, problems, report, report_header=header)
    return problems, report


def check_generated(root: Path = ROOT) -> List[str]:
    """Committed generated files must equal what scripts/build_viva_docs.py produces now."""
    builder = _load_module("_cv_build_viva_docs", root / "scripts/build_viva_docs.py")
    files, _ = builder.build(copy.deepcopy(builder.records))
    problems = []
    for name, expected in files.items():
        path = root / VIVA / name
        actual = path.read_text(encoding="utf-8").replace("\r\n", "\n") if path.is_file() else None
        if actual != expected:
            problems.append(f"{VIVA}/{name} is stale: run python scripts/build_viva_docs.py and commit the result")
    return problems


REQUIRED_README_DOCS = (
    "docs/viva/kalvium_checklist.json",
    "docs/viva/concepts.json",
    "docs/viva/KALVIUM_17_CONCEPT_AUDIT.md",
    "docs/viva/ASSESSOR_EVIDENCE_MAP.md",
    "docs/viva/VIVA_DEMONSTRATION_GUIDE.md",
    "docs/viva/53-concept-implementation-matrix.md",
    "docs/viva/KALVIUM_FIVE_MANDATORY_EVIDENCE.md",
    "docs/viva/KALVIUM_CONCEPT_TRACEABILITY.md",
    "docs/viva/KALVIUM_ASSESSOR_SYNC_AUDIT.md",
    "docs/viva/kalvium_validation_report.json",
)

FIVE_MANDATORY_CATALOG = (12, 27, 28, 35, 38)
PREVIOUSLY_MISSING_TWELVE = (38, 12, 39, 37, 40, 7, 48, 5, 4, 49, 51, 52)
PORTAL_CORRECTED_CATALOG = (42, 44, 45, 9, 8, 27, 28, 35, 22, 17, 41, 46, 2, 3, 24, 34, 26, 10, 11, 50)
REQUIRES_DEPLOY_STATUS = {51, 53}
REQUIRES_CREDENTIALS_STATUS = {1, 6, 50}
FORBIDDEN_PRIMARY_SOURCES = {
    9: "backend/app/api/endpoints/oauth.py",
    11: "src/app/assessment/page.tsx",
    50: "src/components/research/Support.tsx",
}
FORBIDDEN_SOURCE_SUBSTRINGS = {
    7: ("LLD.md",),
    8: ("docs/",),
    10: ("docker-backend.yml",),
    17: ("__tests__/",),
    22: ("api/index.py",),
    24: ("motion.test",),
    26: ("docker-backend.yml",),
    27: ("prisma-postgres.integration.test",),
    28: ("CardioVantaTransitionLoader",),
    34: ("motion.test",),
    35: ("CardioVantaTransitionLoader",),
    41: ("feature_schema",),
    42: ("openspec/",),
    44: ("prisma-postgres.integration.test",),
    45: ("prisma-postgres.integration.test",),
    46: ("feature_schema",),
}


def _check_source_suitability(tag: str, catalog_num: Optional[int], rel: str, is_primary: bool,
                              problems: List[str]) -> None:
    lower = rel.lower()
    if lower.endswith((".md", ".markdown")):
        problems.append(f"{tag}: misleading documentation source {rel!r} in source_refs")
    is_test_file = (
        lower.startswith(("tests/", "backend/tests/", "__tests__/"))
        or ".test." in lower
        or (not lower.startswith("scripts/") and rel.rsplit("/", 1)[-1].startswith("test_"))
    )
    if is_test_file and catalog_num != 19:
        problems.append(f"{tag}: test file {rel!r} must not appear in source_refs")
    if "artifacts/" in lower or ("feature_schema" in lower and catalog_num != 14):
        problems.append(f"{tag}: schema JSON fixture {rel!r} must not appear in source_refs")
    if is_primary and FORBIDDEN_PRIMARY_SOURCES.get(catalog_num) == rel:
        problems.append(f"{tag}: misleading primary source {rel!r} cannot represent catalog #{catalog_num}")
    for forbidden in FORBIDDEN_SOURCE_SUBSTRINGS.get(catalog_num or -1, ()):
        if forbidden in rel:
            problems.append(f"{tag}: misleading portal association {rel!r} in source_refs")


def _validate_single_record(tag: str, record: dict, root: Path, classes: Dict[str, str],
                            problems: List[str], report: List[str],
                            report_header: Optional[str] = None) -> None:
    catalog_num = record.get("number")
    status = record.get("final")
    if status not in STATUSES:
        problems.append(f"{tag}: unknown status {status!r}")
    if catalog_num in REQUIRES_DEPLOY_STATUS and status == "FULL":
        problems.append(f"{tag}: status cannot be FULL without observed external deployment (expected DEPLOY_PENDING)")
    if catalog_num in REQUIRES_CREDENTIALS_STATUS and status == "FULL":
        problems.append(f"{tag}: status cannot be FULL without live provider credentials (expected NEEDS_CREDENTIALS)")
    sources = record.get("source_refs") or []
    tests = record.get("test_refs") or []
    if not sources:
        problems.append(f"{tag}: no source_refs")
    if status in IMPLEMENTED and not tests:
        problems.append(f"{tag}: status {status} without any test_refs")
    if sources and record.get("source") != sources[0].get("path"):
        problems.append(f"{tag}: primary source {record.get('source')!r} is not the first source_ref")
    if record.get("source") and not (root / record["source"]).is_file():
        problems.append(f"{tag}: primary source {record['source']} does not exist")

    report.append(report_header or f"{tag}  [{status}]  catalog #{catalog_num}")
    seen_sources = set()
    for idx, ref in enumerate(sources):
        rel = ref.get("path", "")
        if rel in seen_sources:
            problems.append(f"{tag}: duplicate source_refs path {rel!r}")
        seen_sources.add(rel)
        if rel:
            _check_source_suitability(tag, catalog_num, rel, idx == 0, problems)
        path = root / rel
        if not rel or not path.is_file():
            problems.append(f"{tag}: source file {ref.get('path')!r} does not exist")
            continue
        if not ref.get("symbols"):
            problems.append(f"{tag}: source {ref['path']} lists no symbols")
        seen_symbols = set()
        for symbol in ref.get("symbols", []):
            if symbol in seen_symbols:
                problems.append(f"{tag}: duplicate symbol {symbol!r} in {ref['path']}")
            seen_symbols.add(symbol)
            try:
                line = find_symbol(path, symbol)
            except (SyntaxError, ValueError) as exc:
                problems.append(f"{tag}: cannot parse {ref['path']}: {exc}")
                break
            if line is None:
                problems.append(f"{tag}: symbol {symbol} is not defined in {ref['path']}")
            else:
                report.append(f"      source  {ref['path']}:{line}  {symbol}")

    listed_tests = (record.get("tests") or "").split("; ")
    seen_tests = set()
    for ref in tests:
        rel = ref.get("path", "")
        if rel in seen_tests:
            problems.append(f"{tag}: duplicate test_refs path {rel!r}")
        seen_tests.add(rel)
        path = root / rel
        if not rel or not path.is_file():
            problems.append(f"{tag}: test file {rel!r} does not exist")
            continue
        if rel not in listed_tests:
            problems.append(f"{tag}: test file {rel} is not listed in the record's `tests`")
        if rel.endswith(".py") and classes.get(rel) not in CI_PYTHON_CLASSES:
            problems.append(f"{tag}: {rel} is not classified ci_safe, so CI never runs it")
        if not rel.endswith(".py") and not (rel.startswith("__tests__/") and ".test." in rel):
            problems.append(f"{tag}: {rel} is not a Jest test file under __tests__/")
        if not ref.get("tests"):
            problems.append(f"{tag}: test file {rel} lists no test names")
        seen_test_names = set()
        for name in ref.get("tests", []):
            if name in seen_test_names:
                problems.append(f"{tag}: duplicate test name {name!r} in {rel}")
            seen_test_names.add(name)
            line = find_test(path, name)
            if line is None:
                problems.append(f"{tag}: test {name!r} does not exist in {rel}")
            else:
                report.append(f"      test    {rel}:{line}  {name}")

    text = record.get("evidence") or ""
    if not text.strip():
        problems.append(f"{tag}: empty evidence")
    if record.get("source") and record["source"] not in text:
        problems.append(f"{tag}: evidence does not name the primary source {record.get('source')}")
    if TASK_OPENING.match(text):
        problems.append(f"{tag}: evidence reads as a task, not an implementation: {text[:70]!r}")
    for field in ("evidence", "demo"):
        for pattern in STALE_CLAIMS:
            match = pattern.search(record.get(field) or "")
            if match:
                problems.append(f"{tag}: {field} contains stale wording {match.group(0)!r}")
    if not (record.get("limitation") or "").strip():
        problems.append(f"{tag}: no limitation recorded (use 'None.' when there is none)")


def check_five_mandatory(records: List[dict], root: Path = ROOT,
                         classes: Optional[Dict[str, str]] = None) -> Tuple[List[str], List[str]]:
    """Verify source_refs, test_refs, symbols, and CI test links for the five mandatory concepts."""
    problems: List[str] = []
    report: List[str] = []
    classes = ci_python_classes(root) if classes is None else classes
    by_number = {r.get("number"): r for r in records}
    for number in FIVE_MANDATORY_CATALOG:
        record = by_number.get(number)
        if record is None:
            problems.append(f"Five-mandatory catalog #{number} is missing from concepts.json")
            continue
        _validate_single_record(f"Five-mandatory #{number} {record.get('concept')!r}", record, root, classes, problems, report)
    return problems, report


def check_catalog_evidence(records: List[dict], root: Path = ROOT,
                           classes: Optional[Dict[str, str]] = None) -> Tuple[List[str], List[str]]:
    """Verify source_refs, test_refs, symbols, and CI test links across all 53 catalog concepts."""
    problems: List[str] = []
    report: List[str] = []
    classes = ci_python_classes(root) if classes is None else classes
    if len(records) != 53:
        problems.append(f"concepts.json: expected 53 records, found {len(records)}")
    for record in records:
        _validate_single_record(
            f"Catalog #{record.get('number')} {record.get('concept')!r}",
            record, root, classes, problems, report,
        )
    return problems, report


def check_markdown_links(doc_path: Path, root: Path = ROOT) -> List[str]:
    """Verify every local markdown link in ``doc_path`` resolves on disk."""
    if not doc_path.is_file():
        return [f"{doc_path.relative_to(root).as_posix()} does not exist"]
    text = doc_path.read_text(encoding="utf-8")
    rel_doc = doc_path.relative_to(root).as_posix()
    problems: List[str] = []
    for match in re.finditer(r"!?\[[^\]]*\]\(([^)]+)\)", text):
        raw_target = match.group(1).strip()
        if not raw_target or raw_target.startswith(("#", "http://", "https://", "mailto:")):
            continue
        target = raw_target.split("#", 1)[0].split("?", 1)[0].replace("%20", " ")
        if not target:
            continue
        if not (doc_path.parent / target).resolve().exists():
            problems.append(f"{rel_doc} has a broken local link: {raw_target}")
    return problems


def check_doc_sections(root: Path = ROOT) -> Tuple[List[str], Dict[str, List[int]]]:
    """Verify PRD §N, HLD §N, and LLD §N section references resolve to real headings."""
    problems: List[str] = []
    available: Dict[str, set] = {}
    for doc_name in ("PRD", "HLD", "LLD"):
        doc_path = root / f"{doc_name}.md"
        if not doc_path.is_file():
            problems.append(f"{doc_name}.md does not exist")
            available[doc_name] = set()
            continue
        text = doc_path.read_text(encoding="utf-8")
        available[doc_name] = {int(m.group(1)) for m in re.finditer(r"^##[ \t]+(\d+)\.", text, re.M)}

    def _verify_ref_text(label: str, ref_text: str, default_doc: str) -> None:
        current_doc = default_doc
        for token in re.split(r"[,;]", ref_text):
            token = token.strip()
            for doc_name in ("PRD", "HLD", "LLD"):
                if token.startswith(doc_name):
                    current_doc = doc_name
                    break
            for sec in re.findall(r"§(\d+)", token):
                num = int(sec)
                if num not in available.get(current_doc, set()):
                    problems.append(f"{label}: {current_doc} section §{num} does not exist in {current_doc}.md")

    trace_path = root / VIVA / "KALVIUM_CONCEPT_TRACEABILITY.md"
    if trace_path.is_file():
        trace_text = trace_path.read_text(encoding="utf-8")
        for doc_name in ("PRD", "HLD", "LLD"):
            for match in re.finditer(rf"\[{doc_name}\]\(\.\./\.\./{doc_name}\.md\)[ \t]*\(([^)]+)\)", trace_text):
                _verify_ref_text(f"{VIVA}/KALVIUM_CONCEPT_TRACEABILITY.md", match.group(1), doc_name)

    builder_path = root / "scripts/build_viva_docs.py"
    if builder_path.is_file():
        builder = _load_module("_cv_build_viva_docs_sections", builder_path)
        for cat_num, refs in getattr(builder, "DOC_TRACE", {}).items():
            for default_doc, ref_text in zip(("PRD", "HLD", "LLD"), refs):
                _verify_ref_text(f"DOC_TRACE #{cat_num}", ref_text, default_doc)
        for item in getattr(builder, "EXTRA_ASSESSOR_CONCEPTS", []):
            name = item[0]
            for default_doc, ref_text in zip(("PRD", "HLD", "LLD"), item[-3:]):
                _verify_ref_text(f"EXTRA_ASSESSOR_CONCEPTS {name!r}", ref_text, default_doc)

    return problems, {k: sorted(v) for k, v in available.items()}


def _resolve_record_details(record: dict, root: Path) -> dict:
    sources = []
    for ref in record.get("source_refs") or []:
        path = root / ref["path"]
        symbols = []
        for sym in ref.get("symbols", []):
            line = find_symbol(path, sym) if path.is_file() else None
            symbols.append({"symbol": sym, "line": line})
        sources.append({"path": ref["path"], "symbols": symbols})
    tests = []
    for ref in record.get("test_refs") or []:
        path = root / ref["path"]
        named = []
        for name in ref.get("tests", []):
            line = find_test(path, name) if path.is_file() else None
            named.append({"name": name, "line": line})
        tests.append({"path": ref["path"], "tests": named})
    return {
        "catalog_number": record.get("number"),
        "kalvium_number": (record.get("kalvium") or {}).get("number"),
        "concept": record.get("concept"),
        "points": record.get("points"),
        "status": record.get("final"),
        "primary_source": record.get("source"),
        "sources": sources,
        "tests": tests,
        "limitation": record.get("limitation"),
    }


def build_validation_report(records: List[dict], checklist: List[dict], root: Path = ROOT,
                            classes: Optional[Dict[str, str]] = None) -> dict:
    """Build deterministic machine-readable validation report across 53 concepts, 12 missing, and doc sections."""
    classes = ci_python_classes(root) if classes is None else classes
    rec_problems, _ = check_records(records, checklist, root, classes)
    five_problems, _ = check_five_mandatory(records, root, classes)
    cat_problems, _ = check_catalog_evidence(records, root, classes)
    doc_problems, doc_sections = check_doc_sections(root)
    gen_problems = check_generated(root)
    readme_problems = check_readme_links(root)
    link_problems = []
    for rel in ("KALVIUM_CONCEPT_TRACEABILITY.md", "KALVIUM_ASSESSOR_SYNC_AUDIT.md"):
        link_problems += check_markdown_links(root / VIVA / rel, root)

    all_problems = rec_problems + five_problems + cat_problems + doc_problems + gen_problems + readme_problems + link_problems
    by_number = {r.get("number"): r for r in records}
    status_counts: Dict[str, int] = {}
    for rec in records:
        st = rec.get("final", "UNKNOWN")
        status_counts[st] = status_counts.get(st, 0) + 1

    return {
        "summary": {
            "catalog_total": len(records),
            "checklist_total": len(checklist),
            "previously_missing_12_total": len(PREVIOUSLY_MISSING_TWELVE),
            "portal_corrected_total": len(PORTAL_CORRECTED_CATALOG),
            "status_counts": dict(sorted(status_counts.items())),
            "problems_count": len(all_problems),
            "problems": all_problems,
        },
        "doc_sections_verified": doc_sections,
        "previously_missing_12": [
            _resolve_record_details(by_number[num], root)
            for num in PREVIOUSLY_MISSING_TWELVE
            if num in by_number
        ],
        "portal_corrected_concepts": [
            _resolve_record_details(by_number[num], root)
            for num in PORTAL_CORRECTED_CATALOG
            if num in by_number
        ],
    }


def check_readme_links(root: Path = ROOT) -> List[str]:
    """Verify root README.md links all assessor evidence documents and has no broken local links."""
    readme = root / "README.md"
    if not readme.is_file():
        return ["README.md does not exist"]
    text = readme.read_text(encoding="utf-8")
    problems: List[str] = []
    if "## Kalvium Concept Evidence" not in text:
        problems.append("README.md is missing the '## Kalvium Concept Evidence' heading")
    for doc in REQUIRED_README_DOCS:
        if doc not in text:
            problems.append(f"README.md does not link required evidence document {doc}")
    problems += check_markdown_links(readme, root)
    return problems


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--report", action="store_true", help="print file:line for every symbol and test")
    parser.add_argument("--json", nargs="?", const="-", metavar="PATH",
                        help="write machine-readable JSON validation report to stdout or PATH")
    args = parser.parse_args(argv)

    out_path: Optional[Path] = None
    if args.json and args.json != "-":
        out_path = Path(args.json) if Path(args.json).is_absolute() else ROOT / args.json
        if not out_path.exists():
            out_path.write_text("{}\n", encoding="utf-8", newline="\n")

    checklist = json.loads(_text(ROOT / VIVA / "kalvium_checklist.json"))["concepts"]
    records = json.loads(_text(ROOT / VIVA / "concepts.json"))
    problems, report = check_records(records, checklist)
    five_problems, five_report = check_five_mandatory(records)
    cat_problems, cat_report = check_catalog_evidence(records)
    doc_problems, _ = check_doc_sections(ROOT)
    problems += five_problems + cat_problems + doc_problems
    report += five_report + cat_report
    problems += check_generated()
    problems += check_readme_links()
    for rel in ("KALVIUM_CONCEPT_TRACEABILITY.md", "KALVIUM_ASSESSOR_SYNC_AUDIT.md"):
        problems += check_markdown_links(ROOT / VIVA / rel, ROOT)
    if args.json is not None:
        payload = json.dumps(build_validation_report(records, checklist, ROOT), indent=2, ensure_ascii=False) + "\n"
        if args.json == "-":
            print(payload, end="")
        else:
            out_path.write_text(payload, encoding="utf-8", newline="\n")
    if args.report:
        print("\n".join(report))
    if problems:
        print(f"Kalvium evidence check FAILED ({len(problems)} problem(s)):")
        print("\n".join(f"  - {p}" for p in problems))
        return 1
    by_number = {r["number"]: r for r in records}
    statuses = [by_number[c["catalog"]]["final"] for c in checklist]
    implemented = sum(s in IMPLEMENTED for s in statuses)
    refs = sum(len(r["symbols"]) for c in checklist for r in by_number[c["catalog"]]["source_refs"])
    tests = sum(len(r["tests"]) for c in checklist for r in by_number[c["catalog"]]["test_refs"])
    print(f"Kalvium evidence check passed: {len(checklist)} concepts ({implemented} implemented, "
          f"{statuses.count('PARTIAL')} partial, {statuses.count('NOT_IMPLEMENTED')} missing); "
          f"{refs} source symbols and {tests} named tests resolved; generated documents and PRD/HLD/LLD sections are current.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
