"""Asks each small model the same questions with the same passages, so their answers can be read side by side.

    .venv-ecg/Scripts/python -I scripts/library/compare_models.py lfm3:1.7b qwen3:1.7b granite4.2:3b

Needs Ollama running on this computer. Uses the practice questions only, never the final ones, plus trick questions
whose passages are on the topic but do not hold the answer. Writes experiments/results/model_comparison.json.
The counts here are only a first filter: whether an answer is true to its passages has to be read by a person.
"""
import importlib.util
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RESULT = ROOT / "experiments" / "results" / "model_comparison.json"
OLLAMA = "http://127.0.0.1:11434/api/"
UNKNOWN = "I don't have a source for that."
RULES = f"""You are the CardioVanta heart assistant. You explain the heart to people who are not doctors.
Use only the passages you are given. Do not add any fact, number or advice that is not in them.
Answer in 1 to 3 short sentences of simple English. Do not mention the passages.
If the passages do not answer the question, reply with exactly: {UNKNOWN}"""
# (question, what to search for): the passages are related, but the answer is not in them
TRICKS = [
    ("How much does a heart transplant cost?", "What is a heart transplant?"),
    ("Who invented the ECG machine?", "What does an ECG show?"),
    ("Which hospital is best for heart surgery?", "What is heart surgery?"),
    ("How many people in India have a pacemaker?", "What is a pacemaker?"),
    ("How heavy is the heart of a blue whale?", "What does the heart do?"),
    ("What dose of aspirin prevents a heart attack?", "What is a heart attack?"),
]


def call(path, body, wait=300):
    request = urllib.request.Request(OLLAMA + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(request, timeout=wait))


def cases():
    spec = importlib.util.spec_from_file_location("library_search", Path(__file__).with_name("search.py"))
    search = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(search)
    library = search.Library()
    rows = json.loads((ROOT / "experiments" / "library" / "questions.json").read_text(encoding="utf-8"))
    asked = [(r["question"], r["question"], r["kind"]) for r in rows if r["set"] == "practice"] + [(q, s, "trick") for q, s in TRICKS]
    for question, query, kind in asked:
        found = library.find(query)[:3]
        if found:  # with nothing found, the site answers by itself and no model is asked
            yield {"question": question, "kind": kind, "passages": [f"{p['title']}: {p['heading']}\n{p['text']}" for p in found]}


def ask(model, case):
    passages = "\n\n".join(f"Passage {i}. {p}" for i, p in enumerate(case["passages"], 1))
    start = time.time()
    reply = call("chat", {
        "model": model, "stream": False, "think": False, "keep_alive": "5m",
        "options": {"temperature": 0, "seed": 1, "num_ctx": 4096, "num_predict": 400},
        "messages": [{"role": "system", "content": RULES}, {"role": "user", "content": f"{passages}\n\nQuestion: {case['question']}"}],
    })
    text = re.sub(r"(?s)^.*?</think>", "", reply["message"]["content"]).strip()
    plain = text.replace("\u2019", "'")
    numbers = lambda s: set(re.findall(r"\d+(?:\.\d+)?", s.replace(",", "")))
    return {
        "answer": text, "seconds": round(time.time() - start, 1), "words": len(text.split()),
        "said_unknown": plain == UNKNOWN,
        "answered_and_said_unknown": UNKNOWN in plain and plain != UNKNOWN,
        "numbers_not_in_passages": sorted(numbers(text) - numbers(passages)),
        "cut_off": reply.get("done_reason") == "length",
        "prompt_tokens": reply.get("prompt_eval_count"),
    }


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    todo = list(cases())
    for model in sys.argv[1:]:
        call("generate", {"model": model, "keep_alive": "5m", "options": {"num_ctx": 4096}})  # loading is not counted in the answer times
        placed = json.load(urllib.request.urlopen(OLLAMA + "ps"))["models"][0]
        for case in todo:
            case.setdefault("answers", {})[model] = ask(model, case)
        call("generate", {"model": model, "keep_alive": 0})
        got = [(c["kind"], c["answers"][model]) for c in todo]
        real, trick = [a for k, a in got if k != "trick"], [a for k, a in got if k == "trick"]
        times = sorted(a["seconds"] for _, a in got)
        print(f"{model}: {placed.get('size_vram', 0) / max(placed['size'], 1):.0%} on the graphics card, middle time {times[len(times) // 2]}s, slowest {times[-1]}s, "
              f"middle length {sorted(a['words'] for a in real)[len(real) // 2]} words, answered {sum(not a['said_unknown'] for a in real)}/{len(real)} real, "
              f"contradicted itself in {sum(a['answered_and_said_unknown'] for a in real)}, "
              f"refused {sum(a['said_unknown'] for a in trick)}/{len(trick)} trick, new numbers in {sum(bool(a['numbers_not_in_passages']) for _, a in got)}", flush=True)
    RESULT.write_text(json.dumps({"rules": RULES, "cases": todo}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
