"""Downloads the approved library, and nothing that is not on the approved lists.

    python -I scripts/library/download.py          # fetch what is missing, then check everything
    python -I scripts/library/download.py --check  # check the files already here, no network

Files go to data/library/ (not in git). docs/library/downloads.csv records what arrived.
"""
import csv
import hashlib
import json
import re
import sys
import time
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LISTS = ROOT / "docs" / "library"
DATA = ROOT / "data" / "library"
PAPERS, PAGES, MESH = DATA / "papers", DATA / "medlineplus", DATA / "mesh"
TOPICS_ZIP, MESH_FILE = PAGES / "topics.zip", MESH / "desc2027.xml"
PMC = "https://pmc-oa-opendata.s3.amazonaws.com"
ALLOWED = {"CC BY", "CC0"}
RESTRICTED = re.compile(r"creativecommons\.org/licenses/by-(?:nc|nd|sa)", re.I)


def rows(name):
    with (LISTS / name).open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def fetch(client, url, **kw):
    for attempt in range(5):
        try:
            r = client.get(url, **kw)
            if r.status_code not in (429, 500, 502, 503):
                r.raise_for_status()
                return r
        except client.TransportError:
            pass
        time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"no answer from {url}")


def save(path, content):
    """Written under another name first, so a stopped download never looks finished."""
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(path.suffix + ".part")
    part.write_bytes(content)
    part.replace(path)


def fetch_paper(client, row, version):
    """The licence and withdrawal flag are read again today; the list may be older than PMC's record."""
    path = PAPERS / f"{row['pmcid']}.xml"
    if path.exists():
        return None
    try:
        meta = fetch(client, f"{PMC}/{version}/{version}.json").json()
        if meta.get("license_code") not in ALLOWED:
            return f"licence is now {meta.get('license_code')}"
        if meta.get("is_retracted") is not False:
            return "withdrawn, or PMC does not say"
        r = fetch(client, f"{PMC}/{version}/{version}.xml")
        etag = r.headers.get("etag", "").strip('"')
        if re.fullmatch(r"[0-9a-f]{32}", etag) and hashlib.md5(r.content).hexdigest() != etag:
            return "arrived damaged"
        save(path, r.content)
    except Exception as e:  # one bad paper must not stop the other 999
        return f"{type(e).__name__}: {e}"
    return None


def basics_file(row):
    return DATA / "nhlbi" / (row["link"].rsplit("/", 1)[1] + ".html")


def test_file(row):
    return PAGES / "tests" / (row["link"].rstrip("/").rsplit("/", 1)[1] + ".html")


def download():
    import httpx
    client = httpx.Client(timeout=90, follow_redirects=True, headers={"User-Agent": "library-download/1.0"}, limits=httpx.Limits(max_connections=8))
    client.TransportError = httpx.TransportError
    problems = {}
    papers = rows("papers.csv")
    versions = json.loads((DATA / "pmc-records.json").read_text(encoding="utf-8"))
    with ThreadPoolExecutor(8) as pool:
        for row, why in zip(papers, pool.map(lambda r: fetch_paper(client, r, versions[r["pmid"]]["version"]), papers)):
            if why:
                problems[row["pmcid"]] = why
    print("papers done", flush=True)
    if not TOPICS_ZIP.exists():
        listing = fetch(client, "https://medlineplus.gov/xml.html").text
        save(TOPICS_ZIP, fetch(client, max(re.findall(r"https://medlineplus\.gov/xml/mplus_topics_compressed_[\d-]+\.zip", listing))).content)
    for row in rows("reference.csv"):
        if row["kind"] == "Medical test" and not test_file(row).exists():
            save(test_file(row), fetch(client, row["link"]).content)
            time.sleep(0.5)
        if row["kind"] == "Heart basics" and not basics_file(row).exists():
            save(basics_file(row), fetch(client, row["link"]).content)
            time.sleep(0.5)
    print("MedlinePlus done", flush=True)
    if not MESH_FILE.exists():
        MESH.mkdir(parents=True, exist_ok=True)
        part = MESH_FILE.with_suffix(".part")
        link = next(r["link"] for r in rows("reference.csv") if r["kind"] == "Medical terms")
        with client.stream("GET", link) as r, part.open("wb") as f:
            r.raise_for_status()
            size = int(r.headers["content-length"])
            for chunk in r.iter_bytes(1 << 20):
                f.write(chunk)
        if part.stat().st_size != size:
            raise SystemExit("MeSH arrived incomplete; run again")
        part.replace(MESH_FILE)
    print("MeSH done", flush=True)
    return problems


def check_paper(row):
    path = PAPERS / f"{row['pmcid']}.xml"
    if not path.exists():
        return "missing", 0
    raw = path.read_bytes()
    try:
        article = ET.fromstring(raw)
    except ET.ParseError as e:
        return f"cannot be read: {e}", 0
    front = article.find(".//front/article-meta")
    ids = {(e.get("pub-id-type"), (e.text or "").strip().lower()) for e in front.findall("article-id")} if front is not None else set()
    if ("doi", row["doi"].lower()) not in ids and ("pmid", row["pmid"]) not in ids:
        return "a different paper", 0
    permissions = front.find("permissions")
    if permissions is not None and RESTRICTED.search(ET.tostring(permissions, encoding="unicode")):
        return "the paper itself names a stricter licence", 0
    body = article.find("body")
    words = len(" ".join(body.itertext()).split()) if body is not None else 0
    return ("" if words >= 500 else "no full text"), words


def check():
    out, bad = [], []

    def add(kind, name, path, why, words, source):
        there = path.exists()
        out.append({"kind": kind, "id": name, "file": path.relative_to(DATA).as_posix(), "bytes": path.stat().st_size if there else 0, "words": words, "sha256": hashlib.sha256(path.read_bytes()).hexdigest() if there else "", "problem": why, "source": source})
        if why:
            bad.append(f"{name}: {why}")

    for row in rows("papers.csv"):
        why, words = check_paper(row)
        add("paper", row["pmcid"], PAPERS / f"{row['pmcid']}.xml", why, words, row["link"])
    reference = rows("reference.csv")
    summaries = {}
    if TOPICS_ZIP.exists():
        with zipfile.ZipFile(TOPICS_ZIP) as z:
            for t in ET.fromstring(z.read(next(n for n in z.namelist() if n.endswith(".xml")))).iter("health-topic"):
                summaries[t.get("url")] = len(re.sub(r"<[^>]+>", " ", t.findtext("full-summary") or "").split())
    for row in reference:
        if row["kind"] == "Health topic":
            n = summaries.get(row["link"], 0)
            add("health topic", row["title"], TOPICS_ZIP, "" if n >= 20 else "no summary in the file", n, row["link"])
        elif row["kind"] in ("Medical test", "Heart basics"):
            path = test_file(row) if row["kind"] == "Medical test" else basics_file(row)
            page = path.read_text(encoding="utf-8") if path.exists() else ""
            words = len(re.sub(r"<[^>]+>", " ", re.sub(r"(?s)<(script|style).*?</\1>", " ", page)).split())
            add(row["kind"].lower(), row["title"], path, "" if "<h1" in page and words > 300 else "page is not complete", words, row["link"])
        else:
            n = sum(1 for _, e in ET.iterparse(MESH_FILE) if e.tag == "DescriptorRecord" and not e.clear()) if MESH_FILE.exists() else 0
            add("medical terms", "MeSH 2027", MESH_FILE, "" if n > 30000 else "incomplete", n, row["link"])
    with (LISTS / "downloads.csv").open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(out[0]))
        w.writeheader()
        w.writerows(out)
    print("good:", dict(Counter(r["kind"] for r in out if not r["problem"])))
    print("paper words:", sum(r["words"] for r in out if r["kind"] == "paper"), "| MeSH records:", next(r["words"] for r in out if r["kind"] == "medical terms"))
    print("MB on disk:", {k: round(sum({r["file"]: r["bytes"] for r in out if r["kind"] == k}.values()) / 1e6, 1) for k in dict.fromkeys(r["kind"] for r in out)})
    print(len(bad), "problems", *bad, sep="\n  ")


if __name__ == "__main__":
    if "--check" not in sys.argv:
        failed = download()
        print(len(failed), "papers not downloaded", failed)
    check()
