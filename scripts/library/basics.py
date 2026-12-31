"""Adds MedlinePlus pages about the rest of the body to the library's list (docs/library/reference.csv).

    .venv-ecg/Scripts/python -I scripts/library/basics.py      # then build.py, and search.py --build

Nothing is downloaded: the pages are in the topics file the heart pages came from. Pages on grown-up subjects, rare diseases,
tables of daily amounts and single medicines are left out: this is for a student who asks how the body works.
"""
import csv
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LIST = ROOT / "docs" / "library" / "reference.csv"
TOPIC = "Basic medical science"
PAGES = """
Allergy; Anaphylaxis; Animal Bites; Antibiotic Resistance; Antibiotics; Anxiety; Appendicitis; Arthritis; Autoimmune Diseases; Back Pain; Bacterial Infections; Balance Problems; Body Weight; Bone Diseases; Bone Marrow Diseases
Brain Diseases; Brain Tumors; Bruises; Burns; Caffeine; Cancer; Carbohydrates; Cataract; Chickenpox; Childhood Vaccines; Choking; Cholera; Cirrhosis; Coma; Common Cold; Concussion; Constipation; Cough; COVID-19 (Coronavirus Disease 2019)
CT Scans; Degenerative Nerve Diseases; Dehydration; Dementia; Alzheimer's Disease; Dengue; Dental Health; Depression; Diabetes Insipidus; Diabetic Eye Problems; Diabetic Foot; Diabetic Nerve Problems; Diagnostic Imaging; Diarrhea; Dietary Fats; Dietary Fiber
Dietary Proteins; Digestive Diseases; Dizziness and Vertigo; Drinking Water; Ear Infections; Eczema; Encephalitis; Endocrine Diseases; Epilepsy; Eye Diseases; Fainting; Family History; Fatigue; Fever; First Aid; Flu; Flu Shot; Fluid and Electrolyte Balance
Food Allergy; Food Safety; Foodborne Illness; Fractures; Fungal Infections; Gallstones; Gastroenteritis; Genes and Gene Therapy; Genetic Disorders; GERD; Germs and Hygiene; Hay Fever; Head Injuries; Headache; Health Checkup; Healthy Aging; Healthy Living; Healthy Sleep
Hearing Disorders and Deafness; Heartburn; Heat Illness; Hepatitis; Hiccups; Hives; Hormones; Hyperthyroidism; Hypoglycemia; Hypothermia; Hypothyroidism; Immune System and Disorders; Indigestion; Infection Control; Infectious Diseases; Insect Bites and Stings; Insomnia; Iron; Itching
Jaundice; Joint Disorders; Kidney Stones; Lactose Intolerance; Leukemia; Liver Diseases; Lung Cancer; Lymphatic Diseases; Malaria; Malnutrition; Measles; Memory; Meningitis; Metabolic Disorders; Migraine; Minerals; Mosquito Bites; Motion Sickness; MRI Scans; Multiple Sclerosis
Muscle Cramps; Muscle Disorders; Nausea and Vomiting; Neurologic Diseases; Nutrition; Obesity; Osteoarthritis; Osteoporosis; Pain; Pancreatic Diseases; Paralysis; Parasitic Diseases; Parkinson's Disease; Peptic Ulcer; Peripheral Nerve Disorders; Poisoning; Potassium
Rabies; Rashes; Refractive Errors; Seizures; Sepsis; Sinusitis; Skin Conditions; Skin Infections; Sleep Disorders; Sore Throat; Spinal Cord Diseases; Sprains and Strains; Stomach Disorders; Stress; Sun Exposure; Tetanus; Thyroid Diseases; Tonsillitis; Traumatic Brain Injury; Tuberculosis
Ulcerative Colitis; Urinary Tract Infections; Urine and Urination; Vaccines; Viral Infections; Vision Impairment and Blindness; Vitamin A; Vitamin C; Vitamin D; Vitamins; Vital Signs; Wounds and Injuries; X-Rays; Asthma in Children; Acne
"""

if __name__ == "__main__":
    with zipfile.ZipFile(ROOT / "data" / "library" / "medlineplus" / "topics.zip") as z:
        topics = {t.get("title"): t for t in ET.fromstring(z.read(next(n for n in z.namelist() if n.endswith(".xml")))).iter("health-topic") if t.get("language") == "English"}
    with LIST.open(encoding="utf-8-sig", newline="") as f:
        rows = [r for r in csv.DictReader(f) if r["topic"] != TOPIC]
    held, gone = {r["link"] for r in rows}, []
    for title in filter(None, re.split(r"\s*[;\n]\s*", PAGES)):
        page = topics.get(title)
        if page is None:
            gone.append(title)
        elif page.get("url") not in held:
            held.add(page.get("url"))
            rows.append({"kind": "Health topic", "topic": TOPIC, "title": title, "updated": "in the file of December 24, 2026", "licence": "US public domain (text only, no pictures)", "size": "in one shared 4.7 MB file", "source": "MedlinePlus", "link": page.get("url")})
    with LIST.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    print(sum(r["topic"] == TOPIC for r in rows), "pages about the rest of the body;", len(rows), "in all; not found:", gone)
