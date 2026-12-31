"""Trains the assistant to know which lesson answers a question, and finds it. Runs on this computer only.

    .venv-ecg/Scripts/python -I scripts/library/teach.py            # cross-checked score on questions it was not shown
    .venv-ecg/Scripts/python -I scripts/library/teach.py --final    # the questions kept aside: scored once only

Taught from the questions in src/content/lessons.json and the question headings of the library's plain-English pages.
Pages on other subjects teach it when no lesson fits, so the library is searched instead, and so is any question with a
word that nothing it was taught uses. Each question is turned into
numbers by the library's own meaning model (search.py); a small classifier trained here in seconds does the rest.
"""
import hashlib
import importlib.util
import json
import re
import sqlite3
import sys
import warnings
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
LESSONS, ASIDE, RESULT = ROOT / "src/content/lessons.json", ROOT / "experiments/lesson_questions.json", ROOT / "experiments/results/lesson_questions.json"
SAVED = ROOT / "data/library/teacher.npz"
SURE = 0.2  # below this the library answers instead
STRENGTH = 10
# Library pages whose headings ask what a lesson answers. Pages a lesson is written from count when their subject is only its own.
SAME_SUBJECT = {
    "cad": ["Coronary Artery Disease", "Heart Diseases"], "plaque": ["Atherosclerosis"], "angina": ["Angina"], "heart-failure": ["Heart Failure"], "arrhythmia": ["Arrhythmia"], "afib": ["Atrial Fibrillation"],
    "cardiac-arrest": ["Sudden Cardiac Arrest"], "stroke": ["Stroke", "Ischemic Stroke", "Hemorrhagic Stroke", "Transient Ischemic Attack"], "valve-disease": ["Heart Valve Diseases", "Mitral Valve Prolapse"],
    "cardiomyopathy": ["Cardiomyopathy"], "born-with": ["Congenital Heart Defects"], "endocarditis": ["Endocarditis"], "pericarditis": ["Pericardial Disorders"], "aneurysm": ["Aortic Aneurysm", "Aneurysms"],
    "clots": ["Blood Clots", "Deep Vein Thrombosis", "Pulmonary Embolism"], "exercise-heart": ["Benefits of Exercise", "Health Risks of an Inactive Lifestyle", "How Much Exercise Do I Need?"],
    "blood-pressure": ["Measuring Blood Pressure"], "high-bp": ["High Blood Pressure", "How to Prevent High Blood Pressure"], "low-bp": ["Low Blood Pressure"],
    "cholesterol": ["Cholesterol", 'LDL: The "Bad" Cholesterol', 'HDL: The "Good" Cholesterol', "How to Lower Cholesterol", "How to Lower Cholesterol with Diet", "Cholesterol Levels", "Cholesterol Levels: What You Need to Know"],
    "ecg": ["Electrocardiogram"], "echo": ["Echocardiography"], "stress-test": ["Stress Tests"], "blood-tests": ["Troponin Test", "Natriuretic Peptide Tests (BNP, NT-proBNP)"], "angioplasty": ["Angioplasty"],
    "bypass": ["Coronary Artery Bypass Surgery"], "pacemaker": ["Pacemakers and Implantable Defibrillators"], "medicines": ["Blood Thinners", "Cholesterol Medicines", "Blood Pressure Medicines"], "cpr": ["CPR"],
    "transplant": ["Heart Transplantation", "Heart Surgery"], "rehab": ["Cardiac Rehabilitation"], "risk-factors": ["Heart Disease Risk Assessment"], "prevention": ["How to Prevent Heart Disease"],
    "smoking": ["Smoking", "E-Cigarettes"], "diet": ["DASH Eating Plan"], "diabetes": ["Diabetic Heart Disease"], "stress-sleep": ["Sleep Apnea"], "women": ["Heart Disease in Women"],
    # The rest of the body.
    "blood": ["Blood"], "blood-types": ["Blood Transfusion and Donation"], "anemia": ["Anemia"], "bleeding": ["Bleeding", "Bruises"], "lungs": ["Lung Diseases"], "asthma": ["Asthma", "Asthma in Children"], "pneumonia": ["Pneumonia"], "copd": ["COPD"],
    "brain": ["Brain Diseases", "Neurologic Diseases"], "memory": ["Memory", "Dementia", "Alzheimer's Disease"], "headache": ["Headache", "Migraine"], "concussion": ["Concussion"], "seizures": ["Seizures", "Epilepsy"],
    "kidneys": ["Urine and Urination"], "kidney-disease": ["Kidney Diseases", "Chronic Kidney Disease", "Kidney Failure", "Kidney Tests"], "kidney-stones": ["Kidney Stones"],
    "blood-sugar": ["Blood Glucose"], "what-is-diabetes": ["Diabetes", "Diabetes Type 1", "Diabetes Type 2"], "prevent-diabetes": ["How to Prevent Diabetes", "Prediabetes"], "low-sugar": ["Hypoglycemia"],
    "fever": ["Fever"], "cold-flu": ["Common Cold", "Flu"], "germs": ["Infectious Diseases", "Bacterial Infections", "Viral Infections", "Germs and Hygiene"], "antibiotics": ["Antibiotics", "Antibiotic Resistance"],
    "immune": ["Immune System and Disorders"], "vaccines": ["Vaccines"], "dehydration": ["Dehydration"],
}
# Said in many questions, whatever they are about.
EVERYDAY = set("a about actually all also am an and any anyone are at basically be been briefly but by can could did do does doing done during else ever exactly explain for from get gets getting give go goes going got had happen happens happening has have having hello help here hey hi how i if im in into is it its just kid kids kind know like little make makes may me mean means might more most much must my friend mother father teacher need of often on one or our please really said say says shall should show simple simply so some somebody someone something sometimes tell than that the their them then there these they thing things this to too us use used very want was way we were what whats when where which while who whom why will with word words would you your".split())
VAGUE = re.compile(r"\b(the test|this test|it used|results mean|anything else|used for|prepare)\b")


def plain(question):
    return " ".join(re.sub(r"[^a-z0-9' ]", " ", question.lower()).split())


def examples(lessons, db, never=()):
    """(question, lesson number) pairs; the number after the last lesson means that none fits."""
    ids = [lesson["id"] for lesson in lessons]
    owner = {title: ids.index(i) for i, titles in SAME_SUBJECT.items() for title in titles}
    kept = {}
    for n, lesson in enumerate(lessons):
        for ask in [*lesson["ask"], lesson["title"]]:
            kept.setdefault(plain(ask), n)
    used = {link for lesson in lessons for link in lesson["from"]}
    for title, in db.execute("select distinct title from source where level = 1 and link not like 'http%' and link not like '/explorer%'"):
        kept.setdefault(plain(title), len(ids))  # this website and its measurements have pages of their own
        kept.setdefault(plain(f"what is {title}"), len(ids))
    for link, title, heading in db.execute("select distinct s.link, s.title, p.heading from passage p join source s on s.id = p.source where s.level = 1 and s.link like 'http%' order by p.id"):
        if title not in owner and link in used:
            continue  # shared by several lessons
        for text in ([heading] if heading.endswith("?") and not VAGUE.search(heading.lower()) else []) + [f"what is {title}"]:
            kept.setdefault(plain(text), owner.get(title, len(ids)))
    return [(q, n) for q, n in kept.items() if q not in never]


def stem(word):
    return re.sub(r"(ing|ies|ed|es|s|e|y)$", "", word) if len(word) > 4 else word


class Teacher:
    def __init__(self, model, lessons, pairs, saved=None):
        self.model, self.lessons = model, lessons
        self.asked = {plain(a): x["id"] for x in lessons for a in x["ask"]}
        texts = [q for q, _ in pairs] + [f"{s['head']} {s['text']}" for x in lessons for s in x["steps"]]
        self.taught = {stem(w) for t in texts for w in plain(t).split()} | {stem(w) for w in EVERYDAY}
        if saved is not None:
            self.about, self.classes, self.weights, self.start = (saved[k] for k in ("about", "classes", "weights", "start"))
            return
        from sklearn.linear_model import LogisticRegression
        self.about = self.numbers([f"{x['title']}. " + " ".join(f"{s['head']}. {s['text']}" for s in x["steps"]) for x in lessons])
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            fitted = LogisticRegression(C=STRENGTH, max_iter=3000).fit(self.seen(self.numbers([q for q, _ in pairs])), [n for _, n in pairs])

        self.classes, self.weights, self.start = fitted.classes_, fitted.coef_, fitted.intercept_

    def numbers(self, texts):
        return np.concatenate([self.model(texts[i:i + 32]) for i in range(0, len(texts), 32)])

    def seen(self, vectors):
        return np.c_[vectors, 3 * (vectors @ self.about.T - 0.6)]

    def strange(self, question):
        """Words nothing it was taught uses: "how much does it cost", "can they travel by plane"."""
        return [w for w in plain(question).split() if stem(w) not in self.taught]

    def choose(self, vectors):
        """For each question the lesson's number, or None, and how sure it is."""
        share = self.seen(vectors) @ self.weights.T + self.start
        share = np.exp(share - share.max(1, keepdims=True))
        share /= share.sum(1, keepdims=True)
        best = share.argmax(1)
        return [(int(self.classes[b]) if self.classes[b] < len(self.lessons) and p[b] >= SURE else None, float(p[b])) for b, p in zip(best, share)]

    def find(self, question):
        """The lesson's id, or None."""
        if plain(question) in self.asked:
            return self.asked[plain(question)]
        if self.strange(question):
            return None
        n, _ = self.choose(self.numbers([plain(question)]))[0]
        return self.lessons[n]["id"] if n is not None else None


def ready(model, db):
    """The trained teacher: the saved one, or taught afresh when the lessons or the questions changed."""
    lessons = json.loads(LESSONS.read_text(encoding="utf-8"))["lessons"]
    pairs = examples(lessons, db, {plain(r["ask"]) for r in json.loads(ASIDE.read_text(encoding="utf-8"))})
    stamp = hashlib.sha256(json.dumps([lessons, pairs, STRENGTH]).encode()).hexdigest()
    if SAVED.exists():
        with np.load(SAVED) as saved:
            if str(saved["stamp"]) == stamp:
                return Teacher(model, lessons, pairs, dict(saved))
    teacher = Teacher(model, lessons, pairs)
    np.savez(SAVED, stamp=stamp, about=teacher.about, classes=teacher.classes, weights=teacher.weights, start=teacher.start)
    return teacher


def score(rows):
    fits, others = [r for r in rows if r["want"]], [r for r in rows if not r["want"]]
    return {
        "questions": len(rows), "has_a_lesson": len(fits), "right_lesson": sum(r["got"] == r["want"] for r in fits), "no_lesson_found": sum(not r["got"] for r in fits),
        "wrong_lesson": sum(bool(r["got"]) and r["got"] != r["want"] for r in fits), "has_no_lesson": len(others), "rightly_left_to_the_library": sum(not r["got"] for r in others),
    }


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    spec = importlib.util.spec_from_file_location("library_search", Path(__file__).with_name("search.py"))
    search = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(search)
    lessons = json.loads(LESSONS.read_text(encoding="utf-8"))["lessons"]
    aside = json.loads(ASIDE.read_text(encoding="utf-8"))
    pairs = examples(lessons, sqlite3.connect(search.DB), {plain(r["ask"]) for r in aside})
    model, name = search.Processor(), lambda n: lessons[n]["id"] if n is not None and n < len(lessons) else None
    if "--final" in sys.argv:
        if RESULT.exists():
            raise SystemExit("already scored once; the questions kept aside are not used again")
        teacher = Teacher(model, lessons, pairs)
        rows = [{"ask": r["ask"], "want": r["lesson"], "got": name(n), "sure": round(p, 3)} for r, (n, p) in zip(aside, teacher.choose(teacher.numbers([plain(r["ask"]) for r in aside])))]  # before the rule on strange words
        RESULT.write_text(json.dumps({**score(rows), "taught_with": len(pairs), "rows": rows}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    else:
        own = {plain(a) for x in lessons for a in x["ask"]}
        order, rows = np.random.default_rng(1).permutation(len(pairs)), []
        for part in np.array_split(order, 5):
            out = set(part.tolist())
            teacher = Teacher(model, lessons, [p for i, p in enumerate(pairs) if i not in out])
            asked = [pairs[i] for i in part if pairs[i][0] in own or pairs[i][1] == len(lessons)]
            rows += [{"ask": q, "want": name(w), "got": name(n)} for (q, w), (n, _) in zip(asked, teacher.choose(teacher.numbers([q for q, _ in asked])))]
    print(f"taught with {len(pairs)} questions;", score(rows))
    for r in rows:
        if r["got"] != r["want"]:
            print(f"{r['want'] or '-':22} {r['got'] or '-':22} {r['ask']}")
