"""Writes docs/library/facts-to-read.md: every fact of Maya's fact map beside the words of its page, for a person to check.

    .venv-ecg/Scripts/python -I scripts/library/facts_list.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SAYS = {
    "sign": "Signs of {}", "test": "Tests for {}", "treat": "Treatment for {}", "cause": "What causes {}", "risk": "What raises the chance of {}",
    "leads": "What {} can lead to", "where": "What {} affects", "prevent": "What helps prevent {}",
}

if __name__ == "__main__":
    data = json.loads((ROOT / "src" / "content" / "facts.json").read_text(encoding="utf-8"))
    things = data["things"]
    count = sum(len(g["to"]) for g in data["facts"])
    out = [
        "# Maya's facts, to read and check", "",
        f"{count} facts. **No doctor has checked them yet.** On the left is what Maya says. On the right are the exact words of the page.",
        "Ask of each line: do the words on the right really mean what the left says? Write down the ones that look wrong.", "",
        "This list is written by `scripts/library/facts_list.py` from `src/content/facts.json`. Change the facts there, not here.",
    ]
    last = None
    for g in data["facts"]:
        name = things[g["from"]]["name"]
        if g["from"] != last:
            out += ["", f"## {name[0].upper()}{name[1:]}"]
            last = g["from"]
        out += ["", f"**{SAYS[g['link']].format(name)}** ([{data['pages'][g['page']]}]({g['page']}))", "", "| Maya says | The page says |", "|---|---|"]
        out += [f"| {things[i]['name']} | {words} |" for i, words in g["to"].items()]
        if g.get("note"):
            out += ["", f"Always said with it: {g['note']}"]
    (ROOT / "docs" / "library" / "facts-to-read.md").write_text("\n".join(out) + "\n", encoding="utf-8", newline="\n")
    print(f"{count} facts written")
