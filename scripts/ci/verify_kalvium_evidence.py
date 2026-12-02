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

Usage:  python scripts/ci/verify_kalvium_evidence.py [--report]
        --report prints every concept with file:line for each symbol and test.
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
    elif path.name == "Dockerfile":
        pattern = r"^[ \t]*" + name + r"\b"
    elif suffix == ".css":
        pattern = name
    elif suffix == ".json":
        if symbol not in json.loads(text):
            return None
        pattern = r"\"" + name + r"\"[ \t]*:"
    elif suffix in (".yml", ".yaml"):
        pattern = r"^[ \t]*" + name + r":"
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

        status = record.get("final")
        if status not in STATUSES:
            problems.append(f"{tag}: unknown status {status!r}")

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

        report.append(f"{concept['number']:>2}. {concept['name']}  [{status}]  catalog #{concept['catalog']}")
        for ref in sources:
            path = root / ref.get("path", "")
            if not ref.get("path") or not path.is_file():
                problems.append(f"{tag}: source file {ref.get('path')!r} does not exist")
                continue
            if not ref.get("symbols"):
                problems.append(f"{tag}: source {ref['path']} lists no symbols")
            for symbol in ref.get("symbols", []):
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
        for ref in tests:
            rel = ref.get("path", "")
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
            for name in ref.get("tests", []):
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
    "docs/viva/kalvium_optional_checklist.json",
    "docs/viva/concepts.json",
    "docs/viva/KALVIUM_17_CONCEPT_AUDIT.md",
    "docs/viva/ASSESSOR_EVIDENCE_MAP.md",
    "docs/viva/MANDATORY_SIX_EVIDENCE.md",
    "docs/viva/KALVIUM_OPTIONAL_29_EVIDENCE.md",
    "docs/viva/VIVA_DEMONSTRATION_GUIDE.md",
    "docs/viva/53-concept-implementation-matrix.md",
)

MANDATORY_SIX_NUMBERS = (12, 21, 27, 28, 35, 38)


def check_mandatory_six(records: List[dict], root: Path = ROOT,
                        classes: Optional[Dict[str, str]] = None) -> List[str]:
    """Verify the six mandatory concepts have real source_refs, test_refs, symbols, tests, and valid status."""
    classes = ci_python_classes(root) if classes is None else classes
    by_number = {r.get("number"): r for r in records}
    problems: List[str] = []
    for num in MANDATORY_SIX_NUMBERS:
        record = by_number.get(num)
        if record is None:
            problems.append(f"Mandatory concept catalog #{num} missing from concepts.json")
            continue
        tag = f"Mandatory #{num} {record.get('concept')!r}"
        if record.get("final") not in IMPLEMENTED:
            problems.append(f"{tag}: status {record.get('final')!r} is not implemented")
        sources = record.get("source_refs") or []
        tests = record.get("test_refs") or []
        if not sources:
            problems.append(f"{tag}: missing source_refs")
        if not tests:
            problems.append(f"{tag}: missing test_refs")
        for ref in sources:
            path = root / ref.get("path", "")
            if not ref.get("path") or not path.is_file():
                problems.append(f"{tag}: source file {ref.get('path')!r} does not exist")
                continue
            for symbol in ref.get("symbols", []):
                if find_symbol(path, symbol) is None:
                    problems.append(f"{tag}: symbol {symbol} is not defined in {ref['path']}")
        for ref in tests:
            rel = ref.get("path", "")
            path = root / rel
            if not rel or not path.is_file():
                problems.append(f"{tag}: test file {rel!r} does not exist")
                continue
            if rel.endswith(".py") and classes.get(rel) not in CI_PYTHON_CLASSES:
                problems.append(f"{tag}: {rel} is not classified ci_safe")
            for name in ref.get("tests", []):
                if find_test(path, name) is None:
                    problems.append(f"{tag}: test {name!r} does not exist in {rel}")
    return problems


def check_optional_29(records: List[dict], optional_checklist: List[dict], root: Path = ROOT,
                      classes: Optional[Dict[str, str]] = None) -> List[str]:
    """Verify all 29 optional concepts (7.3 points) have valid source_refs, test_refs, symbols, tests, and status."""
    classes = ci_python_classes(root) if classes is None else classes
    by_number = {r.get("number"): r for r in records}
    problems: List[str] = []

    if len(optional_checklist) != 29:
        problems.append(f"optional checklist: expected 29 concepts, found {len(optional_checklist)}")
    total_points = round(sum(float(c.get("points", 0)) for c in optional_checklist), 4)
    if total_points != 7.3:
        problems.append(f"optional checklist: expected points sum 7.3, found {total_points}")
    if len({c.get("name") for c in optional_checklist}) != len(optional_checklist):
        problems.append("optional checklist: concept names are not unique")
    if len({c.get("catalog") for c in optional_checklist}) != len(optional_checklist):
        problems.append("optional checklist: two optional concepts map to the same catalog record")

    for concept in optional_checklist:
        tag = f"Optional #{concept.get('number')} {concept.get('name')!r}"
        record = by_number.get(concept.get("catalog"))
        if record is None:
            problems.append(f"{tag}: catalog record {concept.get('catalog')} does not exist in concepts.json")
            continue
        if record.get("concept") != concept.get("name"):
            problems.append(f"{tag}: concepts.json #{concept['catalog']} is named {record.get('concept')!r}")
        if record.get("points") != concept.get("points"):
            problems.append(f"{tag}: catalog points {record.get('points')} differ from checklist {concept.get('points')}")
        status = record.get("final")
        if status not in IMPLEMENTED:
            problems.append(f"{tag}: status {status!r} is not implemented")
        sources = record.get("source_refs") or []
        tests = record.get("test_refs") or []
        if not sources:
            problems.append(f"{tag}: missing source_refs")
        if not tests:
            problems.append(f"{tag}: missing test_refs")
        for ref in sources:
            path = root / ref.get("path", "")
            if not ref.get("path") or not path.is_file():
                problems.append(f"{tag}: source file {ref.get('path')!r} does not exist")
                continue
            for symbol in ref.get("symbols", []):
                if find_symbol(path, symbol) is None:
                    problems.append(f"{tag}: symbol {symbol} is not defined in {ref['path']}")
        for ref in tests:
            rel = ref.get("path", "")
            path = root / rel
            if not rel or not path.is_file():
                problems.append(f"{tag}: test file {rel!r} does not exist")
                continue
            if rel.endswith(".py") and classes.get(rel) not in CI_PYTHON_CLASSES:
                problems.append(f"{tag}: {rel} is not classified ci_safe")
            if not rel.endswith(".py") and not (rel.startswith("__tests__/") and ".test." in rel):
                problems.append(f"{tag}: {rel} is not a Jest test file under __tests__/")
            for name in ref.get("tests", []):
                if find_test(path, name) is None:
                    problems.append(f"{tag}: test {name!r} does not exist in {rel}")
        text = record.get("evidence") or ""
        if status == "FULL":
            if TASK_OPENING.match(text):
                problems.append(f"{tag}: evidence reads as a task: {text[:70]!r}")
            for pattern in STALE_CLAIMS:
                match = pattern.search(text)
                if match:
                    problems.append(f"{tag}: evidence contains stale wording {match.group(0)!r}")
    return problems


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
    for match in re.finditer(r"!?\[[^\]]*\]\(([^)]+)\)", text):
        raw_target = match.group(1).strip()
        if not raw_target or raw_target.startswith(("#", "http://", "https://", "mailto:")):
            continue
        target = raw_target.split("#", 1)[0].split("?", 1)[0].replace("%20", " ")
        if not target:
            continue
        if not (root / target).exists():
            problems.append(f"README.md has a broken local link: {raw_target}")
    return problems


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--report", action="store_true", help="print file:line for every symbol and test")
    args = parser.parse_args(argv)

    checklist = json.loads(_text(ROOT / VIVA / "kalvium_checklist.json"))["concepts"]
    optional_checklist = json.loads(_text(ROOT / VIVA / "kalvium_optional_checklist.json"))["concepts"]
    records = json.loads(_text(ROOT / VIVA / "concepts.json"))
    problems, report = check_records(records, checklist)
    problems += check_mandatory_six(records)
    problems += check_optional_29(records, optional_checklist)
    problems += check_generated()
    problems += check_readme_links()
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
          f"{refs} source symbols and {tests} named tests resolved; generated documents are current.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
