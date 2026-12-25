"""Scores the library search on fixed questions. The final set is scored once and its result is never replaced.

    .venv-ecg/Scripts/python -I scripts/library/evaluate.py          # practice questions
    .venv-ecg/Scripts/python -I scripts/library/evaluate.py --final  # once

A question passes when one of the plain-English passages shown (three at most) holds every word pattern
fixed for it in advance. A question outside the library passes when nothing at all is shown.
"""
import hashlib
import importlib.util
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
QUESTIONS = ROOT / "experiments" / "library" / "questions.json"
RESULT = ROOT / "experiments" / "results" / "library_questions.json"
spec = importlib.util.spec_from_file_location("library_search", Path(__file__).with_name("search.py"))
search = importlib.util.module_from_spec(spec)
spec.loader.exec_module(search)


def passes(needs, found):
    if needs is None:
        return not found
    shown = [f"{f['title']} {f['heading']} {f['text']}" for f in found if f["level"] == 1]
    return any(all(re.search(n, text, re.I) for n in needs) for text in shown)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    which = "final" if "--final" in sys.argv else "practice"
    if which == "final" and RESULT.exists():
        raise SystemExit("the final questions were already scored; see " + RESULT.name)
    library, rows = search.Library(), []
    for q in json.loads(QUESTIONS.read_text(encoding="utf-8")):
        if q["set"] != which:
            continue
        found = library.find(q["question"])
        rows.append({"question": q["question"], "kind": q["kind"], "pass": passes(q["needs"], found), "shown": [{k: f[k] for k in ("level", "match", "title", "heading", "link")} for f in found]})
        print("ok  " if rows[-1]["pass"] else "MISS", q["question"], *(f"\n        {f['match']:.2f} L{f['level']} {f['title'][:50]} > {f['heading'][-45:]} | {f['text'][:120]}" for f in found if f["level"] == 1 or q["needs"] is None))
    score = {k: f"{sum(r['pass'] for r in rows if r['kind'] == k)}/{sum(r['kind'] == k for r in rows)}" for k in dict.fromkeys(r["kind"] for r in rows)}
    print(which, score, "total", f"{sum(r['pass'] for r in rows)}/{len(rows)}")
    if which == "final":
        RESULT.write_text(json.dumps({"questions_sha256": hashlib.sha256(QUESTIONS.read_bytes()).hexdigest(), "score": score, "rows": rows}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
