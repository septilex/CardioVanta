"""Lists the papers proposed for the assistant's library. It looks things up and downloads no paper.

    python scripts/library/inventory.py find    # PubMed + iCite: candidates, ranked        (about 5 minutes)
    python scripts/library/inventory.py pick    # PMC: licence, withdrawal and size of each  (a few minutes)

Rules: free full text in PMC's Open Access Subset; licence CC BY or CC0 as PMC records it for that article; not
withdrawn; in English; about people; 2012 or later. Each of the 50 subjects aims for 10 reviews, 3 systematic reviews and
7 original studies; where one kind runs out, original studies and then reviews fill the 20 places. Within a kind, papers are ranked by PubMed relevance (60%), citations per year (25%) and how recent
they are (15%). The title must mention the subject. One journal gives at most 12 papers to a topic.
Sources: NCBI E-utilities, NIH iCite, the PMC article dataset (s3://pmc-oa-opendata, metadata records only).
"""
import csv
import json
import re
import sys
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / "data" / "library"
OUT = ROOT / "docs" / "library" / "papers.csv"
EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils"
PMC = "https://pmc-oa-opendata.s3.amazonaws.com"
LICENCES = {"CC BY": "CC BY", "CC0": "CC0"}
QUOTA = {"review": 10, "systematic review": 3, "original study": 7}
PER_JOURNAL = 12
THIS_YEAR = 2026

# topic -> subject -> PubMed query
TOPICS = {
    "Heart anatomy": {
        "Chambers and walls": '("Heart Ventricles"[majr] OR "Heart Atria"[majr] OR "Heart Septum"[majr]) AND (anatomy[tiab] OR structure[tiab] OR morphology[tiab])',
        "Heart valves": '"Heart Valves"[majr] AND (anatomy[tiab] OR structure[tiab] OR function[tiab])',
        "Coronary vessels": '"Coronary Vessels"[majr] AND (anatomy[tiab] OR anatomical[tiab] OR variation*[tiab] OR circulation[tiab])',
        "Conduction system": '"Heart Conduction System"[majr] AND (anatomy[tiab] OR structure[tiab] OR node[tiab] OR purkinje[tiab])',
        "Heart development and pericardium": '("Heart/embryology"[mesh] OR "Pericardium"[majr] OR "heart development"[ti])',
    },
    "How the heart works": {
        "Pumping and cardiac output": '("Cardiac Output"[majr] OR "Stroke Volume"[majr] OR "Ventricular Function, Left"[majr] OR "Myocardial Contraction"[majr])',
        "Heart rate and its control": '("Heart Rate"[majr] OR "Autonomic Nervous System"[majr]) AND (heart[tiab] OR cardiac[tiab])',
        "Exercise and the heart": '"Exercise"[majr] AND ("Heart"[mesh] OR "Cardiovascular Physiological Phenomena"[majr] OR "Cardiovascular System"[majr])',
        "Blood pressure and blood vessels": '("Blood Pressure"[majr] OR "Endothelium, Vascular"[majr] OR "Hemodynamics"[majr]) AND (physiolog*[tiab] OR regulation[tiab])',
        "Heart cells and energy": '("Myocytes, Cardiac"[majr] OR "Myocardium/metabolism"[majr]) AND (energy[tiab] OR metabolism[tiab] OR calcium[tiab])',
    },
    "Blocked arteries and heart attack": {
        "Atherosclerosis": '("Atherosclerosis"[majr] OR "Plaque, Atherosclerotic"[majr])',
        "Coronary artery disease": '"Coronary Artery Disease"[majr]',
        "Heart attack": '"Myocardial Infarction"[majr]',
        "Angina and ischaemia": '("Angina Pectoris"[majr] OR "Myocardial Ischemia"[majr:noexp] OR "Microvascular Angina"[majr] OR "Acute Coronary Syndrome"[majr])',
        "Chest pain and early diagnosis": '("Chest Pain"[majr] OR "Troponin"[majr] OR "Coronary Stenosis"[majr])',
    },
    "Heart failure": {
        "Heart failure overview": '"Heart Failure"[majr] AND (epidemiology[tiab] OR pathophysiology[tiab] OR diagnosis[tiab])',
        "Preserved ejection fraction": '"Heart Failure"[majr] AND "preserved ejection fraction"[tiab]',
        "Heart failure treatment": '"Heart Failure/drug therapy"[majr]',
        "Cardiomyopathies": '"Cardiomyopathies"[majr]',
        "Devices, transplant and care": '("Heart Transplantation"[majr] OR "Heart-Assist Devices"[majr] OR ("Heart Failure"[majr] AND (rehabilitation[tiab] OR self-care[tiab])))',
    },
    "Heart rhythm problems": {
        "Atrial fibrillation": '"Atrial Fibrillation"[majr]',
        "Ventricular arrhythmias and sudden death": '("Tachycardia, Ventricular"[majr] OR "Ventricular Fibrillation"[majr] OR "Death, Sudden, Cardiac"[majr])',
        "Slow rhythm, block and pacemakers": '("Bradycardia"[majr] OR "Heart Block"[majr] OR "Pacemaker, Artificial"[majr] OR "Sick Sinus Syndrome"[majr] OR "Cardiac Pacing, Artificial"[majr])',
        "Inherited rhythm disorders": '("Long QT Syndrome"[majr] OR "Brugada Syndrome"[majr] OR "Arrhythmogenic Right Ventricular Dysplasia"[majr])',
        "Cardiac arrest and resuscitation": '("Heart Arrest"[majr] OR "Cardiopulmonary Resuscitation"[majr])',
    },
    "Valve disease and heart defects from birth": {
        "Aortic valve disease": '("Aortic Valve Stenosis"[majr] OR "Aortic Valve Insufficiency"[majr])',
        "Mitral and tricuspid disease": '("Mitral Valve Insufficiency"[majr] OR "Mitral Valve Prolapse"[majr] OR "Mitral Valve Stenosis"[majr] OR "Tricuspid Valve Insufficiency"[majr])',
        "Rheumatic heart disease": '"Rheumatic Heart Disease"[majr]',
        "Infective endocarditis and myocarditis": '("Endocarditis"[majr] OR "Myocarditis"[majr] OR "Pericarditis"[majr])',
        "Congenital heart defects": '"Heart Defects, Congenital"[majr]',
    },
    "ECG": {
        "Reading the ECG": '"Electrocardiography"[majr] AND (interpretation[tiab] OR education[tiab] OR normal[tiab] OR standard*[tiab])',
        "ECG in heart attack": '"Electrocardiography"[mesh] AND "Myocardial Infarction"[majr] AND (ST-segment[tiab] OR electrocardiogra*[ti] OR ECG[ti])',
        "ECG and machine learning": '"Electrocardiography"[mesh] AND ("Deep Learning"[mesh] OR "Machine Learning"[mesh] OR "Artificial Intelligence"[mesh])',
        "Exercise ECG and stress tests": '("Exercise Test"[majr] AND (electrocardiogra*[tiab] OR ischemi*[tiab] OR coronary[tiab] OR cardiopulmonary[tiab]))',
        "Long-term and wearable ECG": '("Electrocardiography, Ambulatory"[majr] OR ("Wearable Electronic Devices"[majr] AND (heart[tiab] OR cardiac[tiab] OR rhythm[tiab])))',
    },
    "Scans and heart tests": {
        "Echocardiography": '"Echocardiography"[majr]',
        "Heart MRI": '"Magnetic Resonance Imaging"[mesh] AND (cardiac[ti] OR cardiovascular[ti] OR myocardial[ti] OR heart[ti])',
        "CT and coronary calcium": '("Computed Tomography Angiography"[mesh] OR "Tomography, X-Ray Computed"[mesh]) AND (coronary[ti] OR cardiac[ti])',
        "Nuclear perfusion imaging": '"Myocardial Perfusion Imaging"[mesh]',
        "Angiography, FFR and blood markers": '("Coronary Angiography"[majr] OR "Fractional Flow Reserve, Myocardial"[mesh] OR ("Biomarkers"[mesh] AND "Cardiovascular Diseases"[majr] AND "Natriuretic Peptide, Brain"[mesh]))',
    },
    "Medicines and surgery": {
        "Blood thinners": '("Anticoagulants"[majr] OR "Platelet Aggregation Inhibitors"[majr]) AND "Cardiovascular Diseases"[mesh]',
        "Statins and cholesterol medicines": '("Hydroxymethylglutaryl-CoA Reductase Inhibitors"[majr] OR "PCSK9 Inhibitors"[mesh]) AND "Cardiovascular Diseases"[mesh]',
        "Blood pressure and heart medicines": '("Antihypertensive Agents"[majr] OR "Adrenergic beta-Antagonists"[majr] OR "Angiotensin-Converting Enzyme Inhibitors"[majr] OR "Sodium-Glucose Transporter 2 Inhibitors"[majr]) AND "Cardiovascular Diseases"[mesh]',
        "Stents and angioplasty": '"Percutaneous Coronary Intervention"[majr]',
        "Bypass and heart surgery": '("Coronary Artery Bypass"[majr] OR "Cardiac Surgical Procedures"[majr:noexp] OR "Heart Valve Prosthesis Implantation"[majr])',
    },
    "Risk factors and prevention": {
        "Risk scores and prediction": '"Cardiovascular Diseases"[majr] AND ("Risk Assessment"[mesh] OR "Heart Disease Risk Factors"[mesh]) AND (prediction[tiab] OR score[tiab])',
        "High blood pressure": '"Hypertension"[majr]',
        "Cholesterol and diabetes": '("Dyslipidemias"[majr] OR "Cholesterol, LDL"[majr] OR "Diabetes Mellitus, Type 2"[majr]) AND "Cardiovascular Diseases"[majr]',
        "Diet, smoking and activity": '"Cardiovascular Diseases/prevention and control"[majr] AND ("Diet"[mesh] OR "Smoking"[mesh] OR "Exercise"[mesh] OR "Life Style"[mesh])',
        "Rehabilitation, women and different groups": '("Cardiac Rehabilitation"[majr] OR ("Cardiovascular Diseases"[majr] AND ("Sex Factors"[mesh] OR "Sex Characteristics"[mesh] OR "Health Status Disparities"[mesh])))',
    },
}
BASE = '"pubmed pmc open access"[filter] AND english[la] AND humans[mesh] AND 2012:2026[dp] NOT (retracted publication[pt] OR case reports[pt] OR editorial[pt] OR comment[pt] OR letter[pt] OR preprint[pt] OR published erratum[pt] OR covid*[ti] OR sars-cov*[ti])'
# What a title must mention to belong to a subject: PubMed's subject tags alone let in papers on sleep, bones and epilepsy.
TITLE = {
    "Chambers and walls": r"ventric|atri(um|a|al)\b|appendage|sept(um|al)|chamber|myocardial (wall|architecture|fib)",
    "Heart valves": r"valv|leaflet|chord|papillary|annul",
    "Coronary vessels": r"coronar",
    "Conduction system": r"conduction|purkinje|\bhis\b|bundle|sinoatrial|atrioventricular|sinus node|pacemaker|nodal",
    "Heart development and pericardium": r"heart|cardi",
    "Pumping and cardiac output": r"cardiac output|stroke volume|contracti|ejection|ventric|strain|preload|hemodynamic|haemodynamic|pump|cardiac function",
    "Heart rate and its control": r"heart rate|cardiac autonomic|vagal|vagus.*(heart|cardi)|(heart|cardi).*(vagus|autonom|sympathetic)|baroreflex",
    "Exercise and the heart": r"(exercise|training|athlet|physical activity|fitness|sport).*(heart|cardi|coronar|vascul|blood pressure|arter)|(heart|cardi|coronar|vascul|blood pressure|arter).*(exercise|training|athlet|physical activity|fitness|sport)",
    "Blood pressure and blood vessels": r"blood pressure|arteri|vascular|endotheli(um|al)|hemodynamic|haemodynamic|microcirc",
    "Heart cells and energy": r"cardi|heart|myocard",
    "Atherosclerosis": r"athero|plaque",
    "Coronary artery disease": r"coronar",
    "Heart attack": r"myocardial infarct|heart attack|STEMI|ST.elevation|cardiac repair|infarct",
    "Angina and ischaemia": r"angina|isch(a)?emi|acute coronary|microvascular|INOCA",
    "Chest pain and early diagnosis": r"chest pain|troponin|stenos|acute coronary|biomarker",
    "Heart failure overview": r"heart failure", "Preserved ejection fraction": r"preserved|HFpEF|diastolic", "Heart failure treatment": r"heart failure",
    "Cardiomyopathies": r"cardiomyopath|amyloid",
    "Devices, transplant and care": r"transplant|assist device|LVAD|mechanical circulatory|(heart failure|cardiac).*(rehab|self.?care|management|monitor)",
    "Atrial fibrillation": r"atrial fib|\bAF\b|atrial arrhythm",
    "Ventricular arrhythmias and sudden death": r"ventricular (tachy|arrhyth|fib|ectop|premature)|sudden|defibrillat|arrhythm",
    "Slow rhythm, block and pacemakers": r"pac(ing|emaker)|block|bradycard|sinus node|resynchron|implantable electronic",
    "Inherited rhythm disorders": r"QT|brugada|arrhythmogenic|channelopath|CPVT",
    "Cardiac arrest and resuscitation": r"arrest|resuscitat|CPR|defibrillat",
    "Aortic valve disease": r"aortic (valv|stenos|regurg|insuff)|TAVI|TAVR|bicuspid|transcatheter aortic",
    "Mitral and tricuspid disease": r"mitral|tricuspid",
    "Rheumatic heart disease": r"rheumatic",
    "Infective endocarditis and myocarditis": r"endocarditis|myocarditis|pericardi",
    "Congenital heart defects": r"congenital|fallot|septal defect|fontan|ductus|single ventricle|coarctation|transposition",
    "Reading the ECG": r"electrocardiogra|\bECGs?\b|QRS|QT|T.wave|P.wave|12.lead",
    "ECG in heart attack": r"electrocardiogra|\bECGs?\b|ST.?(segment|elevation)|STEMI|QRS|T.wave",
    "ECG and machine learning": r"electrocardiogra|\bECGs?\b|arrhythm|atrial fib|12.lead",
    "Exercise ECG and stress tests": r"(exercise|stress).*(test|ecg|electrocard|echo|perfus)|treadmill|ergomet",
    "Long-term and wearable ECG": r"(wearable|holter|ambulatory|monitor|smartwatch|patch|watch|implantable loop).*|electrocardiogra",
    "Echocardiography": r"echo|ultraso|strain",
    "Heart MRI": r"(magnetic resonance|MRI|CMR|mapping|gadolinium)",
    "CT and coronary calcium": r"\bCT\b|CTA|tomograph|calcium|calcif",
    "Nuclear perfusion imaging": r"perfusion|SPECT|PET|nuclear|scintigra|positron",
    "Angiography, FFR and blood markers": r"angiogra|flow reserve|FFR|natriuretic|BNP|biomarker",
    "Blood thinners": r"anticoag|antiplatelet|aspirin|clopidogrel|ticagrelor|prasugrel|warfarin|vitamin K|rivaroxaban|apixaban|dabigatran|edoxaban|heparin|antithrombotic|P2Y12|DAPT",
    "Statins and cholesterol medicines": r"statin|PCSK9|LDL|lipid.lowering|cholesterol|ezetimibe|bempedoic|evolocumab|alirocumab|inclisiran",
    "Blood pressure and heart medicines": r"antihypertens|blocker|ACE|angiotensin|SGLT|cotransporter|gliflozin|diuretic|hypertension|blood pressure",
    "Stents and angioplasty": r"percutaneous|stent|\bPCI\b|angioplast|balloon|atherectomy",
    "Bypass and heart surgery": r"bypass|CABG|cardiac surg|heart surg|valve (replac|implant|surg|repair)|graft",
    "Risk scores and prediction": r"(risk|predict|score).*(cardio|heart|coronar|vascul)|(cardio|heart|coronar|vascul).*(risk|predict|score)",
    "High blood pressure": r"hypertens|blood pressure",
    "Cholesterol and diabetes": r"(diabet|lipid|cholesterol|LDL|glyc|triglycer|metabolic).*(cardi|heart|coronar|vascul|athero)|(cardi|heart|coronar|vascul|athero).*(diabet|lipid|cholesterol|LDL|glyc|triglycer|metabolic)|cholesterol|dyslipid",
    "Diet, smoking and activity": r"(diet|smok|exercise|physical activity|lifestyle|nutrition|tobacco|cigar|food|sodium|salt|walking|sedentary).*(cardi|heart|coronar|vascul)|(cardi|heart|coronar|vascul).*(diet|smok|exercise|physical activity|lifestyle|nutrition|tobacco|cigar|food|sodium|salt|walking|sedentary)",
    "Rehabilitation, women and different groups": r"cardiac rehab|(women|sex|gender|female|disparit|ethnic|racial|inequal|socioeconomic).*(cardi|heart|coronar|vascul|myocard)|(cardi|heart|coronar|vascul|myocard).*(women|sex|gender|female|disparit|ethnic|racial|inequal|socioeconomic|rehab)",
}
# Not about people's hearts, or not finished work.
# Taken out by hand after reading. PMC3923584: its author's own theory of the ECG, not the standard explanation.
REMOVED = {"PMC3923584"}
UNWANTED = re.compile(r"\b(mice|mouse|murine|rats?|zebrafish|porcine|bovine|canine|swine|pigs?|protocol|rationale and design|study design|corrigendum|erratum|retract\w*|covid\S*|microrna\w*|lncrna\w*)\b", re.I)
KIND = {
    "review": ('review[pt] NOT (systematic review[pt] OR meta-analysis[pt])', 300),
    "systematic review": ('(systematic review[pt] OR meta-analysis[pt])', 150),
    "original study": ('(clinical trial[pt] OR randomized controlled trial[pt] OR observational study[pt] OR multicenter study[pt] OR comparative study[pt] OR validation study[pt] OR "Cohort Studies"[mesh]) NOT (review[pt] OR systematic review[pt] OR meta-analysis[pt] OR clinical trial protocol[pt] OR protocol[ti])', 300),
}

client = httpx.Client(timeout=40, headers={"User-Agent": "library-inventory/1.0"})
last = 0.0


def get(url, **kw):
    for attempt in range(5):
        try:
            r = client.get(url, **kw) if "data" not in kw else client.post(url, **kw)
            if r.status_code in (429, 500, 502, 503):
                raise httpx.HTTPError(str(r.status_code))
            return r
        except httpx.HTTPError:
            time.sleep(1.5 * (attempt + 1))
    raise SystemExit(f"no answer from {url}")


def ncbi(tool, **params):
    """At most about 2.5 requests a second: NCBI allows 3 without a key."""
    global last
    time.sleep(max(0, 0.4 - (time.time() - last)))
    last = time.time()
    return get(f"{EUTILS}/{tool}.fcgi", data={**params, "db": "pubmed", "retmode": "json"}).json()


def find():
    WORK.mkdir(parents=True, exist_ok=True)
    rows, ids = [], set()
    for topic, subjects in TOPICS.items():
        for subject, query in subjects.items():
            for kind, (filters, n) in KIND.items():
                found = ncbi("esearch", term=f"({query}) AND ({filters}) AND {BASE}", retmax=n, sort="relevance")["esearchresult"]
                if found.get("errorlist", {}).get("phrasesnotfound"):
                    print("not found in PubMed:", subject, found["errorlist"]["phrasesnotfound"])
                rows.append({"topic": topic, "subject": subject, "kind": kind, "matches": int(found["count"]), "pmids": found["idlist"]})
                ids.update(found["idlist"])
    ids = sorted(ids)
    print(len(ids), "candidates")
    groups = [ids[i:i + 200] for i in range(0, len(ids), 200)]
    fields = "pmid,year,citation_count"
    with ThreadPoolExecutor(3) as pool:
        cited = {str(d["pmid"]): d for data in pool.map(lambda g: get("https://icite.od.nih.gov/api/pubs", params={"pmids": ",".join(g), "fl": fields}).json()["data"], groups) for d in data}
    info = {}
    for g in groups:
        for pmid, d in ncbi("esummary", id=",".join(g))["result"].items():
            if pmid == "uids" or "error" in d:
                continue
            by = {a["idtype"]: a["value"] for a in d["articleids"]}
            info[pmid] = {"title": re.sub(r"<[^>]+>", "", d["title"]).strip().rstrip("."), "journal": d["source"], "date": d["sortpubdate"][:10].replace("/", "-"), "doi": by.get("doi", ""), "pmcid": by.get("pmc", ""),
                          "types": d["pubtype"], "cited": cited.get(pmid, {}).get("citation_count") or 0}
    (WORK / "candidates.json").write_text(json.dumps({"rows": rows, "info": info}), encoding="utf-8")


def ranked(row, info):
    fits = re.compile(TITLE[row["subject"]], re.I)
    papers = [(i, p) for i, p in enumerate(row["pmids"]) if info.get(p, {}).get("pmcid") and info[p]["pmcid"] not in REMOVED and fits.search(info[p]["title"]) and not UNWANTED.search(info[p]["title"])]
    year = lambda p: int(info[p]["date"][:4])
    per_year = {p: info[p]["cited"] / max(1, THIS_YEAR + 1 - year(p)) for _, p in papers}
    order = {p: n / max(1, len(papers) - 1) for n, p in enumerate(sorted(per_year, key=per_year.get))}
    return sorted((p for _, p in papers), key=lambda p: -(0.60 * (1 - row["pmids"].index(p) / len(row["pmids"])) + 0.25 * order[p] + 0.15 * (year(p) - 2012) / 14))


def record(pmcid):
    """PMC's own record of one article: licence, withdrawal, and the size of its text files. None if PMC has none."""
    listing = get(PMC, params={"list-type": "2", "prefix": f"{pmcid}.", "delimiter": "/"}).text
    versions = [int(v) for v in re.findall(rf"<Prefix>{pmcid}\.(\d+)/</Prefix>", listing)]
    if not versions:
        return None
    name = f"{pmcid}.{max(versions)}"
    meta = get(f"{PMC}/{name}/{name}.json")
    if meta.status_code != 200:
        return None
    meta = meta.json()
    files = get(PMC, params={"list-type": "2", "prefix": f"{name}/{name}."}).text
    size = {k: int(s) for k, s in re.findall(r"<Key>[^<]*\.(\w+)</Key>.*?<Size>(\d+)</Size>", files)}
    return {"licence": meta.get("license_code"), "withdrawn": meta.get("is_retracted"), "xml": size.get("xml"), "pdf": size.get("pdf"), "version": name}


def pick():
    data = json.loads((WORK / "candidates.json").read_text(encoding="utf-8"))
    info = data["info"]
    cache_file = WORK / "pmc-records.json"
    cache = json.loads(cache_file.read_text(encoding="utf-8")) if cache_file.exists() else {}
    queues = [(row, ranked(row, info)) for row in data["rows"]]
    refused = Counter()
    with ThreadPoolExecutor(12) as pool:
        def look(pmids):
            need = [p for p in dict.fromkeys(pmids) if p not in cache]
            for p, r in zip(need, pool.map(lambda p: record(info[p]["pmcid"]), need)):
                cache[p] = r
        # Enough for most subjects in one go; the rest is looked up below, a few at a time.
        look([p for row, q in queues for p in q[:QUOTA[row["kind"]] * 2]])
        taken, chosen, journals = set(), [], Counter()

        def take(row, q, wanted):
            got = 0
            for i, p in enumerate(q):
                if got == wanted:
                    break
                if p in taken or journals[row["topic"], info[p]["journal"]] >= PER_JOURNAL:
                    continue
                if p not in cache:
                    look(q[i:i + 12])
                r = cache[p]
                why = "no PMC record" if not r else "withdrawn" if r["withdrawn"] or "Retracted Publication" in info[p]["types"] else "no text file" if not r["xml"] else None if r["licence"] in LICENCES else f"licence {r['licence']}"
                if why:
                    refused[why, p] = 1
                    continue
                taken.add(p)
                journals[row["topic"], info[p]["journal"]] += 1
                got += 1
                d = info[p]
                chosen.append({"topic": row["topic"], "subject": row["subject"], "kind": row["kind"], "title": d["title"], "journal": d["journal"], "published": d["date"], "licence": r["licence"], "doi": d["doi"], "pmid": p, "pmcid": d["pmcid"],
                               "text_kb": round(r["xml"] / 1024), "pdf_kb": round((r["pdf"] or 0) / 1024) or "", "citations": d["cited"], "source": "PubMed Central", "link": f"https://pmc.ncbi.nlm.nih.gov/articles/{d['pmcid']}/"})
            return got

        missing = Counter()
        for row, q in queues:
            missing[row["subject"]] += QUOTA[row["kind"]] - take(row, q, QUOTA[row["kind"]])
        for kind in ("original study", "review", "systematic review"):
            for row, q in queues:
                if row["kind"] == kind and missing[row["subject"]]:
                    missing[row["subject"]] -= take(row, q, missing[row["subject"]])
        print("subjects still short of 20:", {s: n for s, n in missing.items() if n})
    order = {s: i for i, s in enumerate(s for subjects in TOPICS.values() for s in subjects)}
    chosen.sort(key=lambda c: order[c["subject"]])
    cache_file.write_text(json.dumps(cache), encoding="utf-8")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8-sig", newline="") as f:  # the mark lets Excel read accents
        w = csv.DictWriter(f, fieldnames=list(chosen[0]))
        w.writeheader()
        w.writerows(chosen)
    print(len(chosen), "papers;", Counter(c["kind"] for c in chosen), Counter(c["licence"] for c in chosen))
    print("text", round(sum(c["text_kb"] for c in chosen) / 1024), "MB; refused", dict(Counter(why for why, _ in refused)))


{"find": find, "pick": pick}[sys.argv[1]]()
