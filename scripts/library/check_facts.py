"""Checks Maya's fact map (src/content/facts.json) against the pages it cites.

    .venv-ecg/Scripts/python -I scripts/library/check_facts.py

Every fact must quote words that stand on its page, under the heading it names. It cannot judge meaning: that is for a reader.
"""
import json
import sqlite3
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def plain(text):
    return " ".join(text.replace("\u2019", "'").lower().split())


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    db = sqlite3.connect(ROOT / "data" / "library" / "library.sqlite")
    data = json.loads((ROOT / "src" / "content" / "facts.json").read_text(encoding="utf-8"))
    checked = wrong = 0
    for group in data["facts"]:
        rows = db.execute("select p.heading, p.text from passage p join source s on s.id = p.source where s.link = ?", (group["page"],))
        held = plain(" ".join(text for heading, text in rows if heading.startswith(group["under"])))
        for thing, words in group["to"].items():
            checked += 1
            if plain(words) not in held:
                wrong += 1
                print(f"NOT ON THE PAGE  {group['from']} {group['link']} {thing}: {words!r} under {group['under']!r} of {group['page']}")
    print(f"{checked} facts checked, {wrong} not found in the words of their page")
    sys.exit(1 if wrong or not checked else 0)
