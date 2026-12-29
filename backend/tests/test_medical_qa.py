"""Maya's fact answers come from QASystemOnMedicalKG's code, and what it says is what the fact map says."""
import ast
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services import medical_qa

ROOT = Path(__file__).resolve().parents[2]
THEIRS = ROOT / "third_party" / "QASystemOnMedicalKG"
FACTS = json.loads((ROOT / "src" / "content" / "facts.json").read_text(encoding="utf-8"))
client = TestClient(app)


def ask(question):
    r = client.post("/api/v1/heart-facts", json={"question": question})
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    return r.json()


def said(question):
    return " ".join(s["text"] for s in ask(question)["steps"])


@pytest.mark.skipif(not THEIRS.exists(), reason="QASystemOnMedicalKG is not cloned")
def test_his_functions_are_used_as_they_are():
    def functions(path):
        return {n.name: ast.dump(n) for n in ast.walk(ast.parse(path.read_text(encoding="utf-8"))) if isinstance(n, ast.FunctionDef)}
    ours = functions(Path(medical_qa.__file__))
    for name, theirs in {"question_classifier.py": ["check_medical"], "question_parser.py": ["build_entitydict"]}.items():
        original = functions(THEIRS / name)
        for function in theirs:
            assert ours[function] == original[function], function


@pytest.mark.parametrize("question, starts", [
    ("What are the symptoms of mitral valve prolapse?", "Signs of mitral valve prolapse can be: "),
    ("How is a stroke treated?", "Treatment for a stroke can include: "),
    ("What can AFib lead to?", "Atrial fibrillation (AFib) can lead to: a stroke"),
    ("Who is at risk of heart failure?", "These raise the chance of heart failure: "),
    ("Where does pericarditis happen?", "Pericarditis affects: the pericardium"),
    ("Which diseases cause a cough?", "A cough can be a sign of: heart failure"),
    ("What is an MRI used for?", "An MRI scan can help doctors check for: "),
    ("What diseases does smoking cause?", "Smoking can play a part in: a heart attack"),
    ("What is exercise good for?", "Regular physical activity can help prevent: "),
])
def test_answers(question, starts):
    found = ask(question)
    assert found["steps"][0]["text"].startswith(starts) and found["sources"]


def test_every_link_can_be_reached_and_nothing_else_is_said():
    ways = {"sign": "signs of {}", "test": "tests for {}", "treat": "treatment for {}", "cause": "causes of {}", "leads": "complications of {}", "risk": "who gets {}", "prevent": "prevent {}", "where": "where is {}"}
    for link, way in ways.items():
        for id in {f["from"] for f in FACTS["facts"] if f["link"] == link}:
            text = said(way.format(FACTS["things"][id]["also"][0]))
            for fact in FACTS["facts"]:
                if (fact["from"], fact["link"]) == (id, link):
                    for to in fact["to"]:
                        assert FACTS["things"][to]["name"].lower() in text.lower(), (id, link, to)


def test_two_illnesses_are_never_mixed():
    texts = [s["text"] for s in ask("signs of angina and pericarditis")["steps"]]
    angina = [t for t in texts if t.startswith("Signs of angina")]
    assert len(texts) == 2 and len(angina) == 1 and "fever" not in angina[0]


def test_the_notes_are_always_said():
    assert "not for one caused by bleeding" in said("How is a stroke treated?") and "for a doctor to decide" in said("How is a stroke treated?")
    assert "not for one caused by bleeding" in said("What are blood thinners used for?")
    assert "start CPR" in said("What is the treatment for cardiac arrest?") and "doctor to decide" not in said("What is the treatment for cardiac arrest?")
    assert "Only a doctor can find that out" in said("What does chest pain mean?")


def test_silent_when_it_knows_nothing_and_refuses_wrong_input():
    for question in ("What causes migraines?", "Who won the world cup?", "What is heart failure?", "How long does pericarditis last?", "' return m.name //", "?"):
        assert ask(question) == {"steps": [], "sources": []}, question
    for body in ({"question": ""}, {"question": "a" * 301}, {"question": "a", "more": 1}, {}):
        assert client.post("/api/v1/heart-facts", json=body).status_code == 422
    assert client.post("/api/v1/heart-facts", content=b"x" * 5000).status_code == 413
