"""Checks every step of the assistant's lessons (src/content/lessons.json) against the full text of the pages it cites.

    .venv-ecg/Scripts/python -I scripts/library/check_lessons.py        # lists words and numbers no cited page contains

It compares words and numbers, so it finds a claim a page does not make in those words. It cannot judge meaning: that was read by hand.
"""
import importlib.util
import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("library_write", Path(__file__).with_name("write.py"))
write = importlib.util.module_from_spec(spec)
spec.loader.exec_module(write)

if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    db = sqlite3.connect(ROOT / "data" / "library" / "library.sqlite")
    pages = {}
    for link, title, heading, text in db.execute("select s.link, s.title, p.heading, p.text from passage p join source s on s.id = p.source where s.level = 1"):
        pages[link] = f"{pages.get(link, title)} {heading} {text}"
    lessons = json.loads((ROOT / "src" / "content" / "lessons.json").read_text(encoding="utf-8"))
    steps = flagged = missing = 0
    for lesson in lessons["lessons"]:
        gone = [s for s in lesson["from"] if s.startswith("http") and s not in pages]
        missing += len(gone)
        held = " ".join(pages.get(s, "") for s in lesson["from"])
        if not held.strip():
            continue  # about this website: its facts are checked by the site's own tests
        known, numbers = set(write.words(held)), write.numbers(held)
        for step in lesson["steps"]:
            steps += 1
            new = sorted({w for w in write.words(step["text"]) if w not in known})
            odd = sorted(write.numbers(step["text"]) - numbers)
            if odd or len(new) > 0:
                flagged += 1
                print(f"{lesson['id']:18} {step['head'][:28]:30} words {new}{'  NUMBERS ' + str(odd) if odd else ''}")
    print(f"{len(lessons['lessons'])} lessons, {steps} steps checked, {flagged} with a word their pages don't use, {missing} pages missing")
    sys.exit(1 if missing else 0)
