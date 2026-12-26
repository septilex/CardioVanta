"""Finds library passages by meaning and by exact words, and shows them with their sources. Writes no answers.

    .venv-ecg/Scripts/python -I scripts/library/search.py --build         # once, after build.py
    .venv-ecg/Scripts/python -I scripts/library/search.py --ask "why does ..."
    .venv-ecg/Scripts/python -I scripts/library/search.py --compare questions.txt

Needs numpy, onnx, onnxruntime, torch and tokenizers==0.23.3, and the model BAAI/bge-small-en-v1.5
(MIT; revision 5c38ec7c405ec4b44b94cc5a9bb96e735b38267a) as data/library/model/model.onnx and tokenizer.json.
"""
import difflib
import hashlib
import json
import re
import sqlite3
import sys
import time
from collections import Counter
from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parents[2] / "data" / "library"
DB, MODEL, VECTORS = DATA / "library.sqlite", DATA / "model", DATA / "vectors.npz"
MODEL_SHA = "828e1496d7fabb79cfa4dcd84fa38625c0d3d21da474a00f08db0f559940cf35"
# Weakest match shown, for plain-English pages and for papers. Set from three off-topic questions, which reached
# 0.54 and 0.60. To be checked with the questions other people write.
WEAKEST = {1: 0.60, 2: 0.65}
WORDS = 0.3  # how much the exact-word list counts beside the meaning list
OURS = {"cardiovanta", "website", "site", "app", "project", "assistant"}  # names for this project, not medical words
RARE, SURE = 8, 0.75  # a word in fewer plain-English passages than RARE must be in the passage, unless the match is SURE
PREFIX = "Represent this sentence for searching relevant passages: "  # the model expects this before a question
STOP = set("a an and are as at be by can could did do does for from had has have how i if in into is it its me my of on or our should so tell than that the their them there these they this to was we were what when where which who why will with would you your about explain mean means happen happens get gets".split())


def splitter():
    from tokenizers import Tokenizer
    t = Tokenizer.from_file(str(MODEL / "tokenizer.json"))
    t.enable_truncation(384)
    t.enable_padding()
    return t


def ids(t, texts):
    e = t.encode_batch(texts)
    return np.array([k.ids for k in e]), np.array([k.attention_mask for k in e])


class Processor:
    """The model as published, on the processor. Used for questions."""

    def __init__(self):
        import onnxruntime
        options = onnxruntime.SessionOptions()
        options.enable_cpu_mem_arena = False  # gives memory back after a long text, instead of keeping the most it ever used
        self.t, self.s = splitter(), onnxruntime.InferenceSession(str(MODEL / "model.onnx"), options, providers=["CPUExecutionProvider"])

    def __call__(self, texts):
        a, m = ids(self.t, texts)
        v = self.s.run(None, {"input_ids": a, "attention_mask": m, "token_type_ids": np.zeros_like(a)})[0][:, 0]
        return v / np.linalg.norm(v, axis=1, keepdims=True)


class GraphicsCard:
    """The same weights on the graphics card. Used once, for the 36,000 passages; build() checks it against Processor."""

    def __init__(self):
        import onnx
        import torch
        from onnx import numpy_helper
        self.torch, self.t = torch, splitter()
        g = onnx.load(str(MODEL / "model.onnx")).graph
        w = {i.name: numpy_helper.to_array(i) for i in g.initializer}
        # Weight tables are stored turned round under made-up names; the step that uses them has the real name.
        for n in g.node:
            if n.op_type == "MatMul" and n.input[1] in w:
                w[re.sub(r"^/|/MatMul$", "", n.name).replace("/", ".") + ".weight"] = w[n.input[1]].T
        self.w = {k: torch.tensor(np.array(v)).cuda().float() for k, v in w.items() if v.dtype.kind == "f"}

    def __call__(self, texts):
        torch, F, w = self.torch, self.torch.nn.functional, self.w
        a, m = (torch.tensor(x).cuda() for x in ids(self.t, texts))
        norm = lambda x, n: F.layer_norm(x, x.shape[-1:], w[n + ".weight"], w[n + ".bias"], 1e-12)
        line = lambda x, n: F.linear(x, w[n + ".weight"], w[n + ".bias"])
        with torch.inference_mode():
            x = w["embeddings.word_embeddings.weight"][a] + w["embeddings.position_embeddings.weight"][: a.shape[1]] + w["embeddings.token_type_embeddings.weight"][0]
            x = norm(x, "embeddings.LayerNorm")
            split = lambda y: y.view(*y.shape[:2], 12, -1).transpose(1, 2)
            for i in range(12):
                p = f"encoder.layer.{i}."
                q, k, v = (split(line(x, f"{p}attention.self.{n}")) for n in ("query", "key", "value"))
                y = F.scaled_dot_product_attention(q, k, v, attn_mask=m[:, None, None, :].bool()).transpose(1, 2).flatten(2)
                x = norm(x + line(y, p + "attention.output.dense"), p + "attention.output.LayerNorm")
                x = norm(x + line(F.gelu(line(x, p + "intermediate.dense")), p + "output.dense"), p + "output.LayerNorm")
            return F.normalize(x[:, 0], dim=1).cpu().numpy()


def passages(db):
    return db.execute("select p.id, s.title || '. ' || p.heading || '. ' || case p.also when '' then '' else p.also || '. ' end || p.text from passage p join source s on s.id=p.source order by p.id").fetchall()


def stamp(rows):
    return hashlib.sha256("\n".join(t for _, t in rows).encode()).hexdigest()


def marks(rows):
    return np.array([hashlib.sha256(t.encode()).hexdigest()[:24] for _, t in rows])


def build():
    if hashlib.sha256((MODEL / "model.onnx").read_bytes()).hexdigest() != MODEL_SHA:
        raise SystemExit("the model file is not the expected one")
    rows = passages(sqlite3.connect(DB))
    card, processor = GraphicsCard(), Processor()
    sample = [t for _, t in rows[:: len(rows) // 48]]
    apart = 1 - (card(sample) * processor(sample)).sum(1).min()
    print("graphics card against processor, largest difference:", f"{apart:.1e}", flush=True)
    if apart > 1e-4:
        raise SystemExit("the two do not agree")
    out, began, mark = np.zeros((len(rows), 384), np.float32), time.time(), marks(rows)
    known = {}
    if VECTORS.exists():
        old = np.load(VECTORS)
        known = dict(zip(old["marks"].tolist(), old["vectors"]))
    for i, m in enumerate(mark.tolist()):
        if m in known:
            out[i] = known[m]
    order = sorted((i for i, m in enumerate(mark.tolist()) if m not in known), key=lambda i: len(rows[i][1]))
    for i in range(0, len(order), 64):
        part = order[i:i + 64]
        out[part] = card([rows[j][1] for j in part])
    np.savez(VECTORS, vectors=out.astype(np.float16), stamp=stamp(rows), marks=mark)
    print(len(rows), "passages,", len(order), "new, in", round(time.time() - began), "s;", round(VECTORS.stat().st_size / 1e6, 1), "MB")


class Library:
    def __init__(self):
        self.db = sqlite3.connect(f"file:{DB.as_posix()}?mode=ro", uri=True, check_same_thread=False)  # serve.py takes turns with a lock
        saved = np.load(VECTORS)
        if str(saved["stamp"]) != stamp(passages(self.db)):
            raise SystemExit("the passages changed; run --build again")
        self.vectors, self.model = saved["vectors"].astype(np.float32), Processor()
        facts = self.db.execute("select s.level, p.method from passage p join source s on s.id=p.source order by p.id").fetchall()
        self.level = np.array([0 if method else level for level, method in facts])

        self.known, self.simple = Counter(), Counter()
        for level, text in self.db.execute("select s.level, s.title||' '||p.heading||' '||p.also||' '||p.text from passage p join source s on s.id=p.source"):
            words = set(re.findall(r"[a-z0-9]+", text.lower()))
            self.known.update(words)
            if level == 1:
                self.simple.update(words)
        self.spellings = [w for w in self.simple if len(w) > 2 and w.isalpha()]

    def spelled(self, question):
        """The question with words the library hardly knows changed to the nearest plain-English word."""
        def fix(m):
            w = m[0].lower()
            if len(w) < 3 or w in self.simple or self.known[w] >= 20:
                return m[0]
            near = [n for n in difflib.get_close_matches(w, self.spellings, 5, 0.8) if n[0] == w[0]]
            return max(near, key=lambda n: (round(difflib.SequenceMatcher(None, w, n).ratio(), 1), self.simple[n])) if near else m[0]
        return re.sub(r"[A-Za-z]+", fix, question)

    def rare(self, question):
        """Words that say what the question is about and that few plain-English passages use."""
        words = {w for w in re.findall(r"[a-z0-9]+", question.lower()) if w not in STOP | OURS}
        stem = lambda w: re.sub(r"(ings?|ed|er|es|s|e)$", "", w) if len(w) > 4 else w
        return {stem(w) for w in words if sum(n for k, n in self.simple.items() if stem(k) == stem(w)) < RARE}

    def by_words(self, question, level, n):
        wanted = [w for w in re.findall(r"[a-z0-9]+", question.lower()) if w not in STOP]
        if not wanted:
            return []
        q = " OR ".join(f'"{w}"' for w in wanted)
        return [i for i, in self.db.execute("select words.rowid from words join passage p on p.id=words.rowid join source s on s.id=p.source where words match ? and s.level=? and p.method=0 order by bm25(words,3,2,1) limit ?", (q, level, n))]

    def by_meaning(self, scores, level, n):
        s = np.where(self.level == level, scores, -1)
        return [int(i) + 1 for i in np.argsort(-s)[:n]]

    def find(self, question, k=3, way="both"):
        """k plain-English passages, then k from papers; at most two from one source."""
        question = self.spelled(question)
        rare = self.rare(question)
        scores = self.vectors @ self.model([PREFIX + question])[0]
        found = []
        for level in (1, 2):
            lists = ([(WORDS, self.by_words(question, level, 50))] if way != "meaning" else []) + ([(1, self.by_meaning(scores, level, 50))] if way != "words" else [])
            points = {}
            for weight, ranked in lists:
                for place, i in enumerate(ranked):
                    points[i] = points.get(i, 0) + weight / (60 + place)
            used = {}
            for i in sorted(points, key=lambda i: -points[i]):
                if scores[i - 1] < WEAKEST[level]:
                    continue
                row = self.db.execute("select s.level,s.kind,s.title,s.published,s.licence,s.link,p.heading,p.text,s.cites,p.also from passage p join source s on s.id=p.source where p.id=?", (i,)).fetchone()
                has = f"{row[2]} {row[6]} {row[7]} {row[9]}".lower()
                if scores[i - 1] < SURE and not all(re.search(rf"\b{w}", has) for w in rare):
                    continue
                if used.get(row[5] or row[2], 0) < 2:
                    used[row[5] or row[2]] = used.get(row[5] or row[2], 0) + 1
                    found.append(dict(zip(("level", "kind", "title", "published", "licence", "link", "heading", "text", "cites"), (*row[:8], json.loads(row[8]))), match=round(float(scores[i - 1]), 3)))
                if sum(f["level"] == level for f in found) == k:
                    break
        return found


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if "--build" in sys.argv:
        build()
    elif "--ask" in sys.argv:
        found = Library().find(sys.argv[sys.argv.index("--ask") + 1])
        if not found:
            print("Nothing in the library matches that well enough.")
        for f in found:
            print(f"[{f['kind']}, {f['published']}, match {f['match']}] {f['title']} > {f['heading']}\n   {f['text'][:400]}\n   {f['link']}" + "".join(f"\n   from: {c['title']}, {c['url']}" for c in f["cites"]))
    elif "--compare" in sys.argv:
        library = Library()
        for q in Path(sys.argv[sys.argv.index("--compare") + 1]).read_text(encoding="utf-8").splitlines():
            print("\n###", q)
            for way in ("words", "meaning", "both"):
                for f in library.find(q, 2, way):
                    print(f"  {way:8}{f['match']:.2f} L{f['level']} {f['title'][:60]} > {f['heading'][-55:]} | {f['text'][:110]}")
    else:
        print(__doc__)
