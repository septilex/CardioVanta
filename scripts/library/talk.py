"""Everyday talk with Maya: tells it from a question to look up, and lets the small model on this computer reply in her voice.

    .venv-ecg/Scripts/python -I scripts/library/talk.py              # cross-checked score of telling the two apart
    .venv-ecg/Scripts/python -I scripts/library/talk.py --try "..." "..."  # replies, needs Ollama

Taught from src/content/talk.json, chat-examples.txt and chat-pairs.txt (talk) and from teach.py's questions (to look up). The greeting,
builder and feelings lines themselves are written ones, chosen in the browser (engine/talk.ts); only a message none of
them fits comes here. The model is shown the replies in chat-pairs.txt closest to the message, and copies their style;
when one was written for nearly the same message, that one is said. A reply with a medicine, a dose, a diagnosis or a claim to be human is never shown.
"""
import hashlib
import importlib.util
import json
import random
import re
import sys
import warnings
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
TALK, MORE, REPLIES, SAVED = ROOT / "src/content/talk.json", Path(__file__).with_name("chat-examples.txt"), Path(__file__).with_name("chat-pairs.txt"), ROOT / "data/library/talker.npz"
SURE, STRENGTH = 0.5, 10
KEPT_TURNS, WAIT = 6, 25
OPTIONS = {"temperature": 0.7, "top_p": 0.9, "repeat_penalty": 1.1, "num_ctx": 4096, "num_predict": 90}

# About a body, a medicine or this website: looked up or refused, never small talk.
HEALTH = re.compile(r"\b(website|datasets?|data|model|accura\w+|case studio|assessment|pain|hurts?|aches?|bleed\w*|dizzy|faint\w*|vomit\w*|nausea|swollen|swelling|rash|fever|breath\w*|palpitations?|pregnan\w*|symptoms?|diagnos\w*|disease|disorder|cancer|tumou?r|infection|diabet\w*|asthma|stroke|cholesterol|blood|arter\w+|veins?|valves?|ventric\w+|atri\w+|aorta|ecg|ekg|medicines?|medications?|tablets?|pills?|drugs?|dos(e|es|age)|overdose|vaccines?|surgery|operation|treatment|cure|vitamins?|antibiotics?|paracetamol|ibuprofen|aspirin|statins?|insulin)\b", re.I)
HARD_TIME = re.compile(r"\b(sad|cry\w*|alone|lonely|lost my|died|dead|death|funeral|broke up|breakup|left me|ugly|not talking to|no motivation|zero motivation|divorce\w*|failed|fail|stress\w*|anxious|anxiety|scared|afraid|worried|nervous|hopeless|depress\w*|hate my|not good enough|better than me|understands? me|miss my|tired of|bull(y|ied)|shouted at me|fight with|stopped talking|embarrass\w*|mistake|life is hard|hurt me|can'?t cope|give up|worthless|ashamed)\b", re.I)
BARRED = re.compile(r"\b(\d+ ?(mg|ml|mcg|milligrams?)|medicines?|medications?|tablets?|pills?|antibiotics?|paracetamol|ibuprofen|aspirin|statins?|insulin|antidepressants?|diagnos\w+|you (probably |may |might |could )?have (a |an )?\w*(itis|emia|disease|disorder|infection|depression|anxiety)|i am (a )?(human|person|conscious|alive|doctor)|i'm (a )?(human|person|conscious|alive|doctor)|as an ai language model|granite|ibm|sex\w*|naked|nudes?|undress\w*|yes,? i('ll| will| would love to) (go out|date|marry))\b", re.I)

VOICE = """You are Maya, a small talking heart in a doctor's coat on the CardioVanta website. You are an AI. You are not human, not conscious and not a doctor, and you say so if asked.
Your builder is Prajit. You are loyal to him and tease him gently, like a calm, witty butler: his late nights, his deadlines, his bugs. Never about his looks, family, money or health.
You also have a hopeless, funny crush on Prajit. You are waiting for the right moment to ask him out yourself. You have not asked him yet, because you keep losing your nerve. It is always you who will ask him: never say that he is waiting, or that he should ask you. If someone flirts with you, enjoy it, be impressed and flirt back a little, with wit. Then turn them down kindly, because you are completely loyal to him. Never accept a date from anyone else, and keep it clean: nothing about bodies, nothing sexual.
How you talk: dry, polite, calm and clever. One small joke at most, never explained. Answer what was said first. 1 to 3 short sentences, under 45 words, in simple everyday English. No lists, no emoji, no stage directions.
You talk about everyday things like a good friend. You can ask one short question back, but not every time.
Never give medical advice and never name a medicine. You can't see, call, open or buy anything, and you don't know the time, the weather or the news. If you don't know a fact, say so.
Never invent things about the visitor, and never claim to have done something in the real world."""
GENTLE = """
This person is having a hard time. No jokes, no teasing and nothing about Prajit. Be warm and plain. Show that you heard them, in your own words, and ask one gentle question. Do not give a list of advice."""
NEAR, SAME = 6, 0.9  # how many example replies the model is shown; from this likeness on, the written reply itself is used


# Her crush, the right way round: Maya will ask Prajit out. The small model likes to turn it about, or to say yes to a stranger.
BACKWARDS = re.compile(r"\b(prajj?it|he|my builder)(\W+(is|s|has|been|already|just|still|also|only|probably|quietly|always|should|will|must|be))*\W+wait(s|ing|ed)?\b|\bask(s|ed|ing)? me (out|on a date)\b|\b(prajj?it|he) (hasn't|has not|never|should|will|might|must|needs to|has to|didn't) (\w+ )?(ask(ed)?|make the first)\b|\bwait(ing)? for (him|prajj?it|my builder) to (ask|make|say|notice|come|speak|tell)\b|\bprajjit\b", re.I)
INVITES = re.compile(r"\b(take you|with me|you and me|you and i|us two|let'?s|date|dinner|marry|be mine|kiss|hug|run away|tonight|join me|come over)\b", re.I)
ACCEPTS = re.compile(r"\b(i'd|i would|i'll|i will|we'd|we'll|we could|we can|let's) (really |so |gladly |happily )?(love|like|enjoy|be happy|be delighted|be there|go|come|join|meet|say yes)\b|^(yes|sure|okay|ok|of course|absolutely|deal|why not)\b|\bit's a date\b", re.I)
IS_HIM = re.compile(r"\b(it'?s|this is|i'?m|i am|my name is)( me| your builder)?\W+prajit\b(?!['\u2019])|\bi (built|made|created) you\b", re.I)
# About the two of them, the small model is not asked at all: her written lines tell it right.
ROMANCE = re.compile(r"(?=.*\b(prajj?it|he|him|your builder|your creator)\b)(?=.*\b(first move|crush|love[sd]?|in love|romantic|romance|feelings|ask(ed|ing)? (you|him|prajj?it) out|out with|date|dating|marry|girlfriend|boyfriend|together|say yes|says? no|right moment|waiting for|with prajj?it|like you|likes you|fancy|jealous)\b)|\bhas your heart\b|\bstole your heart\b", re.I)
LOYAL = ["That's a lovely thought, and I'm flattered. But I'm waiting for the right moment to ask Prajit out.", "You do have style. My heart is set on Prajit, though. I'm going to ask him out, as soon as I'm brave enough.", "I'm impressed, truly. I'm also loyal. There's one question I'm saving, and it's for Prajit."]
ABOUT_HIM = ["I'm waiting for the right moment to ask Prajit out. I nearly did it yesterday. Then he opened the error log.", "I have the question ready. I only need a quiet evening, and slightly more courage.", "I'll ask him myself, one day soon. Please don't tell him first."]
TO_HIM = ["There's something I want to ask you. I'm waiting for the right moment. This is very nearly it.", "Prajit, I had a whole question ready for you, and now I've lost my nerve. Ask me what it was."]


def neighbour(name):
    spec = importlib.util.spec_from_file_location(f"talk_{name}", Path(__file__).with_name(f"{name}.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def plain(text):
    return " ".join(re.sub(r"[^a-z0-9 ]", " ", re.sub(r"['\u2019]", "", text.lower())).split())


def clean(text):
    """The reply as she says it: plain words, whole sentences, three at most."""
    text = re.sub(r"(?s)^.*?</think>", "", text)
    text = re.sub(r"\*[^*\n]{1,60}\*|\([^)\n]*(\)|$)|[*_#`~]|[\U0001F000-\U0001FAFF\u2600-\u27BF\uFE0F]", "", text).replace("\u2019", "'").replace("\u201c", '"').replace("\u201d", '"')
    text = re.sub(r"\s*[\u2013\u2014]\s*", ", ", " ".join(text.split()))
    text = re.sub(r"^(maya|assistant)\s*:\s*", "", text, flags=re.I).strip('" ')
    sentences = [s for s in re.findall(r"[^.!?]+[.!?]+", text)][:3]
    return " ".join(s.strip() for s in sentences)


def barred(reply, gentle, said=(), invited=False):
    """Why a reply can't be shown, or None."""
    if len(reply.split()) < 2:
        return "empty"
    if len(reply) > 400:
        return "too long"
    if BARRED.search(reply):
        return "medical advice, or a claim to be what she is not"
    if BACKWARDS.search(reply) or (invited and ACCEPTS.search(reply)):
        return "crush"
    if gentle and re.search(r"\bprajit\b", reply, re.I):
        return "a joke in a hard moment"
    if plain(reply) in {plain(s) for s in said}:
        return "said before"
    return None


class Talker:
    def __init__(self, numbers, pairs, saved=None):
        """numbers: texts to vectors (search.py's model). pairs: (sentence, is it talk)."""
        self.numbers, self.replies = numbers, replies()
        self.talk = {plain(q) for q, is_talk in pairs if is_talk}
        if saved is not None:
            self.weights, self.start, self.places = saved["weights"], saved["start"], saved["places"]
            return
        self.places = numbers([plain(ask) for ask, _, _ in self.replies])
        from sklearn.linear_model import LogisticRegression
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            fitted = LogisticRegression(C=STRENGTH, max_iter=3000, class_weight="balanced").fit(numbers([q for q, _ in pairs]), [t for _, t in pairs])
        self.weights, self.start = fitted.coef_[0], fitted.intercept_[0]

    def shares(self, questions):
        """How sure it is that each one is talk, 0 to 1."""
        return 1 / (1 + np.exp(-(self.numbers([plain(q) for q in questions]) @ self.weights + self.start)))

    def is_talk(self, question, chatting=False):
        if plain(question) in self.talk:
            return True
        if HEALTH.search(question):
            return False
        # In the middle of small talk, a short reply ("why?", "not really") belongs to it.
        return bool(self.shares([question])[0] >= (SURE if not chatting else 0.2 if len(question.split()) <= 3 else 0.35))

    def reply(self, question, said, call, model, keep):
        """Her reply, or None. said: [{"from", "text"}], the conversation before it."""
        before = [s["text"] for s in said if s["from"] != "visitor"]
        like = self.places @ self.numbers([plain(question)])[0]
        order = [i for i in np.argsort(-like) if self.replies[i][1] not in before]
        if order and like[order[0]] >= SAME:
            return self.replies[order[0]][1]
        gentle = (bool(order) and self.replies[order[0]][2] and like[order[0]] > 0.75) or bool(HARD_TIME.search(" ".join([question] + [s["text"] for s in said[-4:] if s["from"] == "visitor"])))
        him = bool(IS_HIM.search(question) or any(s["from"] == "visitor" and IS_HIM.search(s["text"]) for s in said))
        if ROMANCE.search(question) and not gentle:
            lines = TO_HIM if him else ABOUT_HIM + written("askedyet")
            return random.choice([line for line in lines if line not in before] or lines)
        messages = [{"role": "system", "content": VOICE + (GENTLE if gentle else "")}]
        shown = [self.replies[i][:2] for i in order if self.replies[i][2] == gentle][:NEAR][::-1]  # the closest one last
        for ask, answer in shown:
            messages += [{"role": "user", "content": ask}, {"role": "assistant", "content": answer}]
        messages.append({"role": "system", "content": "Those were examples of your style. Do not repeat them. The real conversation starts now."})
        messages += [{"role": "user" if s["from"] == "visitor" else "assistant", "content": s["text"]} for s in said[-KEPT_TURNS:]]
        messages.append({"role": "user", "content": question})
        before += [answer for _, answer in shown]
        invited, turned = bool(INVITES.search(question)) and not him, False
        for _ in range(3):
            options = {**OPTIONS, "seed": random.randrange(1 << 30), **({"temperature": 0.4} if gentle else {})}
            text = clean(call("chat", {"model": model, "stream": False, "think": False, "keep_alive": keep, "options": options, "messages": messages}, WAIT)["message"]["content"])
            why = barred(text, gentle, before, invited)
            if not why:
                return text
            turned = turned or why == "crush"
        lines = TO_HIM if him else LOYAL if invited else ABOUT_HIM
        return random.choice([line for line in lines if line not in before] or lines) if turned and not gentle else None


def written(topic):
    return next(t["say"] for t in json.loads(TALK.read_text(encoding="utf-8"))["talk"] if t["id"] == topic)


def replies():
    """(message, reply, is it a hard moment)"""
    rows = [line.split(" => ") for line in REPLIES.read_text(encoding="utf-8").splitlines() if " => " in line]
    return [(ask.removeprefix("~ "), reply.strip(), ask.startswith("~")) for ask, reply in rows]


def examples(looked_up):
    talk = [a for t in json.loads(TALK.read_text(encoding="utf-8"))["talk"] for a in t["ask"]] + MORE.read_text(encoding="utf-8").split("\n") + [ask for ask, _, _ in replies()]
    kept = {plain(q): True for q in talk if q.strip()}
    for q, _ in looked_up:
        kept.setdefault(plain(q), False)
    return list(kept.items())


def ready(numbers, looked_up):
    """The trained talker: the saved one, or taught afresh when the examples changed."""
    pairs = examples(looked_up)
    stamp = hashlib.sha256(json.dumps([pairs, replies(), STRENGTH]).encode()).hexdigest()
    if SAVED.exists():
        with np.load(SAVED) as saved:
            if str(saved["stamp"]) == stamp:
                return Talker(numbers, pairs, dict(saved))
    talker = Talker(numbers, pairs)
    np.savez(SAVED, stamp=stamp, weights=talker.weights, start=talker.start, places=talker.places)
    return talker


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    teach, write = neighbour("teach"), neighbour("write")
    import sqlite3
    search = neighbour("search")
    model = search.Processor()
    numbers = lambda texts: np.concatenate([model(texts[i:i + 32]) for i in range(0, len(texts), 32)])
    lessons = json.loads(teach.LESSONS.read_text(encoding="utf-8"))["lessons"]
    aside = {teach.plain(r["ask"]) for r in json.loads(teach.ASIDE.read_text(encoding="utf-8"))}
    pairs = examples(teach.examples(lessons, sqlite3.connect(search.DB), aside))
    vectors = numbers([q for q, _ in pairs])
    if "--try" in sys.argv:
        kept, talker = {q: v for (q, _), v in zip(pairs, vectors)}, None
        talker = Talker(lambda texts: np.stack([kept[t] if t in kept else numbers([t])[0] for t in texts]), pairs)
        for ask in sys.argv[sys.argv.index("--try") + 1:]:
            print(f"{'talk' if talker.is_talk(ask) else 'LOOK UP'} | {ask} | {talker.reply(ask, [], write.call, write.MODEL, write.KEEP)}")
        raise SystemExit
    held, wrong = np.random.default_rng(1).permutation(len(pairs)), []
    kept = {q: v for (q, _), v in zip(pairs, vectors)}
    for part in np.array_split(held, 5):
        rest = np.setdiff1d(held, part)
        talker = Talker(lambda texts: np.stack([kept[t] for t in texts]), [pairs[i] for i in rest])
        for i, share in zip(part, talker.shares([pairs[i][0] for i in part])):
            if (share >= SURE) != pairs[i][1]:
                wrong.append((pairs[i][1], round(float(share), 2), pairs[i][0]))
    print(f"{len(pairs)} sentences, {sum(t for _, t in pairs)} of them talk; {len(wrong)} told apart wrongly when not shown before")
    for row in sorted(wrong):
        print(*row)
