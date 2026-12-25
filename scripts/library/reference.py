"""Lists the simple health pages and the word list proposed for the library: titles, dates and links, no text saved.

    python scripts/library/reference.py
"""
import csv
import html
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx

OUT = Path(__file__).resolve().parents[2] / "docs" / "library" / "reference.csv"
SITE = "https://medlineplus.gov"
GROUPS = {"bloodheartandcirculation": "Heart and blood", "lungsandbreathing": "Lungs", "kidneysandurinarysystem": "Kidneys", "diabetesmellitus": "Diabetes", "fitnessandexercise": "Exercise"}
# Pages in those groups that are not about how the body or heart works.
OTHER = re.compile(
    r"cancer|leukemia|lymphoma|tumor|incontinence|bladder|prostate|hiv|equipment|malaria|mesothelioma|asbestos|sinusitis|throat|snoring|croup|whooping|flu\b|covid|legionnaires|pneumocystis|tuberculosis"
    r"|respiratory syncytial|choking|tracheal|fistulas|ostomy|ureteral|urethral|urinary tract|urine|cystitis|kidney stones|kidney cysts|sports|eosinophilic|granulomatosis|rh incompat|nonstress|thyroid antibody"
    r"|parathyroid|diabetic eye|diabetic foot|diabetic nerve|insipidus|gangrene|cough|inhalation|collapsed|asthma in children|alpha-1", re.I)
# Medical tests about the heart, blood vessels, blood, cholesterol, sugar and kidneys.
TESTS = re.compile(r"electrocardiogram|echocardio|stress test|troponin|cholesterol|triglycerid|natriuretic|bnp|heart|cardi|angiogra|blood pressure|holter|c-reactive|crp|homocysteine|blood count|hemoglobin|hematocrit|platelet|prothrombin|d-dimer|blood glucose|a1c|electrolyte|potassium|sodium blood|creatinine|creatine kinase|blood oxygen|arterial|tilt|lipoprotein|metabolic panel|blood gas|calcium blood|magnesium blood|thyroid|tsh|calcium scan|electrophysiology", re.I)
client = httpx.Client(timeout=40, follow_redirects=True, headers={"User-Agent": "library-inventory/1.0"})
text = lambda s: html.unescape(re.sub(r"<[^>]+>", "", s)).strip()


def page(url):
    body = client.get(url).text
    title = re.search(r"<h1[^>]*>(.*?)</h1>", body, re.S)
    date = re.search(r"Last updated[^A-Z]*([A-Z][a-z]+ \d{1,2}, \d{4})", re.sub(r"<[^>]+>", " ", body))
    return {"title": text(title[1]) if title else "", "published": date[1] if date else "", "kb": round(len(body.encode()) / 1024)}


pages = {}
for group, topic in GROUPS.items():
    for url in re.findall(rf'href="({SITE}/[a-z0-9]+\.html)"', client.get(f"{SITE}/{group}.html").text):
        pages.setdefault(url, topic)
skip = {f"{SITE}/{g}.html" for g in (*GROUPS, "healthtopics", "encyclopedia", "sitemap", "rss", "accessibility", "plugins", "xml", "druginformation", "videosandcooltools", "disclaimers", "quality")}
menu = set(re.findall(rf'href="({SITE}/[a-z0-9]+\.html)"', client.get(f"{SITE}/xml.html").text))
found = [("Health topic", topic, url) for url, topic in pages.items() if url not in skip | menu]
listing = client.get(f"{SITE}/lab-tests/").text
for href, name in dict(re.findall(r'href="([^"]*lab-tests/[a-z0-9-]+/?)"[^>]*>([^<]+)', listing)).items():
    if TESTS.search(text(name)) and not OTHER.search(text(name)):
        found.append(("Medical test", "Tests", href if href.startswith("http") else SITE + href))
found = sorted(set(found))
with ThreadPoolExecutor(6) as pool:
    looked = list(pool.map(lambda f: page(f[2]), found))
rows = [{"kind": k, "topic": t, "title": p["title"], "updated": p["published"], "licence": "US public domain (text only, no pictures)", "size": "in one shared 4.7 MB file" if k == "Health topic" else f"{p['kb']} KB", "source": "MedlinePlus", "link": url} for (k, t, url), p in zip(found, looked) if p["title"] and not OTHER.search(p["title"])]
unique = list({r["link"]: r for r in rows}.values())
unique.append({"kind": "Medical terms", "topic": "All", "title": "Medical Subject Headings (MeSH) 2027 descriptors", "updated": "December 1, 2026", "licence": "Free to use; NLM must be credited", "size": "300 MB", "source": "US National Library of Medicine", "link": "https://nlmpubs.nlm.nih.gov/projects/mesh/MESH_FILES/xmlmesh/desc2027.xml"})
# Reuse rule read on 2026-12-25: https://www.nhlbi.nih.gov/about/contact/trademark-branding-and-logo
NHLBI = "https://www.nhlbi.nih.gov/health/heart"
for path, title in {"": "The Heart", "/anatomy": "What the Heart Looks Like", "/blood-flow": "How Blood Flows through the Heart", "/heart-beats": "How the Heart Beats"}.items():
    raw = client.get(NHLBI + path)
    raw.raise_for_status()
    date = re.search(r"Last updated on ([A-Z][a-z]+ \d{1,2}, \d{4})", re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", raw.text)))
    unique.append({"kind": "Heart basics", "topic": "How the heart works", "title": title, "updated": date[1] if date else "", "licence": "US public domain (text only, no pictures or videos)", "size": f"{round(len(raw.content) / 1024)} KB", "source": "National Heart, Lung, and Blood Institute; National Institutes of Health; U.S. Department of Health and Human Services", "link": NHLBI + path})
OUT.parent.mkdir(parents=True, exist_ok=True)
with OUT.open("w", encoding="utf-8-sig", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(unique[0]))
    w.writeheader()
    w.writerows(unique)
print(len(unique), "entries;", {k: sum(r["kind"] == k for r in unique) for k in ("Health topic", "Medical test", "Medical terms", "Heart basics")}, "without a date:", sum(not r["updated"] for r in unique))
print("; ".join(r["title"] for r in unique))
