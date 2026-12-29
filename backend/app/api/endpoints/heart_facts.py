"""Maya's answers from the fact map, found by QASystemOnMedicalKG's code. The question is not logged or saved."""
from typing import Annotated

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, StringConstraints

from backend.app.services.medical_qa import ChatBotGraph

router = APIRouter()
HEADS = {
    "disease_symptom": "The signs", "symptom_disease": "A sign of", "disease_cause": "The causes", "disease_acompany": "What it can lead to",
    "disease_do_food": "What helps prevent it", "disease_not_food": "What raises the chance", "food_do_disease": "What it helps prevent", "food_not_disease": "What it plays a part in",
    "disease_drug": "The treatments", "disease_cureway": "The treatments", "drug_disease": "What it is used for", "disease_check": "The tests", "check_disease": "What it looks for",
    "disease_prevent": "What helps prevent it", "disease_easyget": "What raises the chance", "disease_department": "Where it happens",
}
DOCTOR = "Which one fits is for a doctor to decide with the patient."
ONE_SIGN = "Many problems share this sign, so it cannot tell which one somebody has. Only a doctor can find that out."
NOT_ALL = "This list is from the pages I know. There can be others."
bot: ChatBotGraph | None = None


class FactsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: Annotated[str, StringConstraints(min_length=1, max_length=300)]


class FactStep(BaseModel):
    head: str
    text: str
    see: str


class FactSource(BaseModel):
    title: str
    url: str


class FactsResponse(BaseModel):
    """Both empty when the map has no answer."""
    steps: list[FactStep]
    sources: list[FactSource]


def notes(kind: str, rows: list[dict], things: dict) -> list[str]:
    """What is always said with a list, after its last part."""
    if kind in ("disease_drug", "disease_cureway"):
        return [*dict.fromkeys(r["note"] for r in rows if r["note"]), *([] if any(r["now"] for r in rows) else [DOCTOR])]
    if kind == "drug_disease":
        return [*dict.fromkeys(f"For {things[r['m']]['name']}: {r['note']}" for r in rows if r["note"]), NOT_ALL]
    if kind == "symptom_disease":
        return [ONE_SIGN]
    return [NOT_ALL] if kind in ("check_disease", "food_do_disease", "food_not_disease") else []


@router.post("/heart-facts", response_model=FactsResponse)
def heart_facts(payload: FactsRequest, response: Response):
    global bot
    response.headers["Cache-Control"] = "no-store"
    bot = bot or ChatBotGraph()
    things, pages = bot.searcher.g.things, bot.searcher.g.pages
    steps, used, rows, part = [], {}, [], 0
    for found in bot.chat_main(payload.question):
        kind = found["question_type"]
        rows, part = rows + found["answers"], part + 1
        used.update((r["page"], None) for r in found["answers"])
        first = found["answers"][0]
        # The heart shows the illness; for "where" and for a list of illnesses, the first one named.
        see = (things[first["n"]].get("see") if kind == "disease_department" else None) or things[first["m"]].get("see") or ""
        steps.append(FactStep(head=HEADS[kind] + (f", part {part}" if part > 1 else ""), text=" ".join([found["text"], *(notes(kind, rows, things) if found["last"] else [])]), see=see))
        if found["last"]:
            rows, part = [], 0
    return FactsResponse(steps=steps, sources=[FactSource(title=pages[url], url=url) for url in used])
