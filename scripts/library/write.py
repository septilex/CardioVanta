"""Writes a short, simple answer from passages the library found, using a small open model on this computer (Ollama).

The passages hold the facts; the model only puts them into simple words. Every answer is then checked against the
passages, and one that fails is thrown away, so the site shows the passage itself. The check compares words and
numbers. It cannot see every mistake in meaning, so the page always shows the sources beside a written answer.

    .venv-ecg/Scripts/python -I scripts/library/write.py      # tries the check on the saved model comparison
"""
import json
import re
import threading
import urllib.request
from pathlib import Path

MODEL = "granite4.2:3b"
OLLAMA = "http://127.0.0.1:11434/api/"
UNKNOWN = "I don't have a source for that."
RULES = f"""You are the CardioVanta heart assistant. You explain the heart, and the basics of how the body works, to people who are not doctors.
Use only the passages you are given. Do not add any fact, number or advice that is not in them.
Explain in 3 or 4 steps of simple English, from the direct answer to what it means. Do not mention the passages.
Write each step on its own line: a title of 2 to 4 words, a colon, then 1 or 2 short sentences. Never repeat a step.
CardioVanta is our website. Say "we" only for what the website does, never for what doctors or tests do.
Sound warm and friendly, like a kind teacher. Short everyday words. No jokes about illness, danger or death.
If the passages do not answer the question, reply with exactly: {UNKNOWN}

These show the style only. Never take facts from them.
Question: What does the aorta do? Answer:
The main road out: The aorta is the large artery that leaves the heart.
What it carries: It takes oxygen-rich blood from the left ventricle to the rest of the body.
One way only: The aortic valve closes after each beat, so the blood can't flow back."""
CLOSER = "Answer again in 3 or 4 steps, each on its own line with a title and a colon. Stay close to the passages' own words, and leave out anything they do not say."
NO_SOURCE = re.compile(r"\b(don't|do not) have a source for that\b", re.I)
REWRITE = """Rewrite the visitor's new question so it makes sense on its own.
Replace words like "it", "that" or "more" with what they refer to in the earlier question and answer.
Keep it one short question, under 12 words. Reply with the question only. Do not answer it."""
FOLLOW_UP = re.compile(r"\b(it|its|that|this|they|them|their|those|these|one)\b|^(and|but|so|also|then|why|how|how so|how come|really|go on|more|else|what else|anything else|what about|how about|explain|tell me more|continue)\b", re.I)
OPTIONS = {"temperature": 0, "seed": 1, "num_ctx": 4096, "num_predict": 300}
KEEP = "30m"
DOSE = re.compile(r"\b\d+(?:[.,]\d+)? ?(?:mg|mcg|ml|milligrams?|micrograms?|millilit(?:er|re)s?)\b(?! ?(?:/|per (?:deci)?lit))", re.I)  # of a medicine; "130 mg/dL" is a measurement
MORE = re.compile(r"\b(more|go on|continue|anything else|what else)\b", re.I)
WAIT, AGAIN_WAIT, LOAD_WAIT = 18, 8, 180
NEW_WORDS = 0.25  # the largest share of an answer's words that may be missing from the passages and the question
COMMON = set("a about after all also an and any are as at be because been being but by can could did do does each for from get gets had has have help helps how i if in into is it its just keep keeps like make makes may me means might more most mostly much need needs no not of often on one only or other our should so some such than that the their them then there these they this those to too up us use used usually very was we were what when where which while who why will with would you your yes".split())


def words(text):
    """The words that carry meaning, cut to their stem so 'pumps' matches 'pumping'."""
    return [(w[:-1] if w.endswith("s") and not w.endswith("ss") and len(w) > 4 else w)[:5] for w in re.findall(r"[a-z]+", text.lower().replace("\u2019", "'").replace("'s", "")) if w not in COMMON and len(w) > 2]


def numbers(text):
    return set(re.findall(r"\d+(?:\.\d+)?", text.replace(",", "")))


def check(answer, question, passages):
    """Why the answer can't be shown, or None."""
    if not answer:
        return "empty"
    if NO_SOURCE.search(answer):
        return "answers and says it has no source"
    if DOSE.search(answer) and not re.search(r"\b(salt|sodium|cholesterol|caffeine)\b", answer, re.I):
        return "a dose"
    held = " ".join(passages)
    if numbers(answer) - numbers(held):
        return "a number that is not in the passages"
    said, known = words(answer), set(words(held + " " + question))
    if said and sum(w not in known for w in said) / len(said) > NEW_WORDS:
        return "too many words that are not in the passages"
    return None


def steps(text):
    """The lines of an answer as steps: {"head", "text"}. A line without a title gets none."""
    out = []
    for line in text.splitlines():
        line = re.sub(r"^[\s*#>-]*(?:(?:step\s*)?\d+\s*[.):]\s*)?", "", line, flags=re.I).replace("**", "").strip()
        if line.endswith("?"):  # the question again
            continue
        head, colon, rest = line.partition(":")
        if colon and rest.strip() and len(head.split()) <= 7 and not re.search(r"[.!?]", head):
            # The model sometimes copies a title from the example in RULES: then the step goes without one.
            out.append({"head": "" if f"\n{head.strip()}:" in RULES else head.strip(), "text": rest.strip()})
        elif line.endswith(":") or len(line.split()) < 3:
            continue
        elif out and len(out[-1]["text"].split()) + len(line.split()) <= 30:  # short lines without titles belong together
            out[-1]["text"] = f"{out[-1]['text'].rstrip('.')}. {line}"
        else:
            out.append({"head": "", "text": line})
    for step in out:
        step["text"] += "" if step["text"][-1] in ".!?" else "."
    return out


def kept(told, question, passages):
    """The steps that pass the check, each on its own, without one that says the same as an earlier one."""
    out = []
    for step in told[:5]:
        said = set(words(step["text"]))
        again = any(said and len(said & set(words(o["text"]))) / len(said) > 0.8 for o in out)
        if said and not again and not check(f"{step['head']}. {step['text']}", question, passages):
            out.append(step)
    return out


def spread(told):
    """Fewer than three steps: the ones with several sentences are divided."""
    told = [dict(step) for step in told]
    while 0 < len(told) < 3:
        parts = [re.split(r"(?<=[.!?])\s+(?=[A-Z])", step["text"]) for step in told]
        n = max(range(len(told)), key=lambda i: len(parts[i]))
        if len(parts[n]) < 2:
            break
        half = (len(parts[n]) + 1) // 2
        told[n:n + 1] = [{"head": told[n]["head"], "text": " ".join(parts[n][:half])}, {"head": "", "text": " ".join(parts[n][half:])}]
    return told


def unsaid(passage, answer):
    """The passage without the sentences the visitor has already been told."""
    told = set(words(answer))
    new = lambda s: not (w := words(s)) or sum(x in told for x in w) / len(w) < 0.6
    return " ".join(s for s in re.split(r"(?<=[.!?;])\s+", passage) if new(s))


def follows(question):
    """Whether it may lean on the question before it: 'why?', 'is it dangerous?', 'tell me more'."""
    return bool(FOLLOW_UP.search(question.strip())) and len(words(question)) <= 4


def about(question, page):
    """The best page is a health page on just what was asked ("Why do we get hiccups?" and "Hiccups"): its own words are shown when the model, which is easily unsure, writes nothing."""
    title = set(words(page["title"]))
    return page["level"] == 1 and page["match"] >= 0.79 and page["link"].startswith("https://") and bool(title) and title <= set(words(question)) and len(words(question)) <= len(title) + 2


def used(answer, passages):
    """Which passages the answer came from, best first."""
    said = set(words(answer))
    share = [len(said & set(words(p))) for p in passages]
    best = max(share, default=0)
    return [i for i in sorted(range(len(passages)), key=lambda i: -share[i]) if best and share[i] >= 0.8 * best]


def call(path, body, wait):
    request = urllib.request.Request(OLLAMA + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=wait) as reply:
        return json.load(reply)


class Writer:
    def __init__(self):
        self.ready, self.loading = False, threading.Lock()

    def load(self):
        """Loads the model in the background: it takes up to a minute, and questions don't wait for it."""
        def work():
            if not self.loading.acquire(blocking=False):
                return
            try:
                call("generate", {"model": MODEL, "keep_alive": KEEP, "options": OPTIONS}, LOAD_WAIT)
                self.ready = True
            except (OSError, ValueError):
                self.ready = False
            finally:
                self.loading.release()
        threading.Thread(target=work, daemon=True).start()

    def alone(self, question, before):
        """A follow-up as a full question. before: {"question", "answer"} of the last answer from the library."""
        joined = f"{before['question']} {question}"
        if MORE.search(question) and len(words(question)) <= 1:
            return before["question"]  # the same subject; write() leaves out what was already said
        if not self.ready:
            return joined
        try:
            reply = call("chat", {
                "model": MODEL, "stream": False, "think": False, "keep_alive": KEEP, "options": {**OPTIONS, "num_predict": 60},
                "messages": [{"role": "system", "content": REWRITE}, {"role": "user", "content": f"Earlier question: {before['question']}\nAnswer: {before['answer']}\nNew question: {question}"}],
            }, WAIT)
            text = " ".join(reply["message"]["content"].split()).strip('" ')
        except (OSError, ValueError, KeyError):
            return joined
        held = set(words(f"{joined} {before['answer']}"))
        said = words(text)
        return text if said and len(text) <= 200 and sum(w not in held for w in said) <= 1 else joined

    def write(self, question, found, before=None):
        """{"text", "steps", "from"}, {"unknown": true} when the passages don't answer it, or None when they should be shown as they are."""
        if not self.ready:
            self.load()
            return None
        passages = [f"{p['title']}: {p['heading']}\n{p['text']}" for p in found[:3]]
        more = before and question == before["question"]
        shown = [unsaid(p, before["answer"]) for p in passages] if more else passages
        asked = f"What else should I know about this: {question}" if more else question
        if not "".join(shown).strip():
            return None
        listed = "\n\n".join(f"Passage {i}. {p}" for i, p in enumerate(shown, 1))
        messages = [{"role": "system", "content": RULES}, {"role": "user", "content": f"{listed}\n\nQuestion: {asked}"}]
        best = []
        for wait in (WAIT, AGAIN_WAIT):  # an answer with too few steps that pass gets one more try, closer to the passages
            try:
                reply = call("chat", {"model": MODEL, "stream": False, "think": False, "keep_alive": KEEP, "options": OPTIONS, "messages": messages}, wait)
                text = re.sub(r"(?s)^.*?</think>", "", reply["message"]["content"]).strip().replace("\u2019", "'")
                if reply.get("done_reason") == "length":
                    text = text.rpartition("\n")[0]  # the last line was cut off
            except (OSError, ValueError, KeyError):
                self.ready = wait == AGAIN_WAIT  # a slow second try does not mean the model is gone
                break
            if NO_SOURCE.search(text) and len(words(text)) <= 3:
                return None if about(question, found[0]) else {"unknown": True}
            told = steps(text)
            good = spread(kept(told, question, passages))
            if len(good) > len(best):
                best = good
            if len(best) >= 3 or (told and len(best) >= len(told) >= 2):
                break
            messages += [{"role": "assistant", "content": text}, {"role": "user", "content": CLOSER}]
        if not best:
            return None
        text = " ".join(step["text"] for step in best)
        return {"text": text, "steps": best, "from": used(text, passages)}


if __name__ == "__main__":
    saved = json.loads((Path(__file__).resolve().parents[2] / "experiments" / "results" / "model_comparison.json").read_text(encoding="utf-8"))
    for case in saved["cases"]:
        for model, a in case["answers"].items():
            if a["said_unknown"] or a["answered_and_said_unknown"]:
                continue
            known = set(words(" ".join(case["passages"]) + " " + case["question"]))
            said = words(a["answer"])
            new = [w for w in said if w not in known]
            print(f"{'STOP' if check(a['answer'], case['question'], case['passages']) else 'ok  '} {len(new) / max(len(said), 1):.2f} {model:14} {case['question'][:48]:50} {new}")
