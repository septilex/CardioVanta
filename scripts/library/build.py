"""Cuts the downloaded library into short passages and puts them in one searchable file.

    python -I scripts/library/build.py                       # about a minute
    python -I scripts/library/build.py --ask "why does ..."  # exact-word search, for a quick look

Makes data/library/library.sqlite (not in git). Text only: tables, figures and formulas are left out,
because a number cut loose from its table can mislead.
"""
import csv
import html
import json
import re
import sqlite3
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LISTS = ROOT / "docs" / "library"
DATA = ROOT / "data" / "library"
DB = DATA / "library.sqlite"
SHORT, LONG = 40, 180  # words in a passage

# Parts of a paper that are not about the heart: thanks, money, forms, links to extra files.
SKIP = re.compile(r"acknowledg|funding|conflicts? of interest|competing interest|disclosure|contributi?on|ethic|supplement|supporting info|data availab|availability of data|additional file|additional info|abbreviat|consent|article information|publisher|references|associated data|electronic suppl|orcid|author", re.I)
METHOD = re.compile(r"method|statistic|search strateg|eligib|inclusion|exclusion|data (extraction|collection|source|analys)|study (design|selection|population)|patients and", re.I)
DROP = {"table-wrap", "fig", "fig-group", "table-wrap-group", "disp-formula", "disp-formula-group", "supplementary-material", "media", "graphic", "inline-graphic", "tex-math", "label", "fn", "boxed-text"}
MESH_TREES = ("A07", "C14", "G09", "E01.370.370", "E01.370.405", "C18.452.394.750", "C18.452.584")
STOP = set("a an and are as at be by can could did do does for from had has have how i if in into is it its me my of on or our should so tell than that the their them there these they this to was we were what when where which who why will with would you your about explain mean means happen happens".split())


def rows(name):
    with (LISTS / name).open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def plain(el):
    """Words of an element without citation marks, tables or formulas."""
    if el.tag in DROP or (isinstance(el.tag, str) and el.tag.endswith("}math")):
        return ""
    if el.tag == "xref" and el.get("ref-type") == "bibr":
        return "\x00"
    out = [el.text or ""]
    for child in el:
        out += [plain(child), child.tail or ""]
    joined = "".join(out)
    # A raised group holding only citation marks, such as <sup>12,13</sup>.
    return "\x00" if el.tag == "sup" and "\x00" in joined and not re.search(r"[A-Za-z]", joined) else joined


def tidy(s):
    s = re.sub(r"[\[(][\s\x00,;\-\u2013\u2014]*\x00[\s\x00,;\-\u2013\u2014]*[\])]", "", s)
    s = re.sub(r"\x00(?:\s*[,;\-\u2013\u2014]\s*\x00)*", "", s)
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"\(\s*[,;]\s*", "(", re.sub(r"([,;])(?:\s*[,;])+", r"\1", s))
    s = re.sub(r"\s*[,;]\s*\)", ")", s)
    return re.sub(r"\s+([.,;:)])", r"\1", s).replace("( ", "(").replace("()", "").strip()


def sentences(s):
    return re.split(r"(?<=[.!?])(?<!\b[A-Z]\.)(?<!\bal\.)(?<!\bvs\.)(?<!\bFig\.)\s+(?=[A-Z(])", s)


def listed(items):
    """List items keep a mark between them once they are joined into a passage."""
    return [i if i[-1] in ".!?;:," else i + ";" for i in items if i]


def pack(paragraphs):
    """Whole paragraphs where they fit, whole sentences where they do not."""
    now, size = [], 0
    for p in paragraphs:
        for piece in ([p] if len(p.split()) <= LONG else sentences(p)):
            n = len(piece.split())
            if now and size + n > LONG:
                yield " ".join(now)
                now, size = [], 0
            now.append(piece)
            size += n
    if now:
        yield " ".join(now)


def sections(el, heading=""):
    """(heading, paragraphs) for each section, with the outer heading kept."""
    own = []
    for child in el:
        if child.tag == "p":
            own.append(tidy(plain(child)))
        elif child.tag == "list":
            own += listed(tidy(plain(i)) for i in child.iter("list-item"))
        elif child.tag == "sec":
            t = child.find("title")
            name = re.sub(r"^[\dIVX]+(\.\d+)*\.?\s+", "", tidy(plain(t))) if t is not None else ""
            if not SKIP.search(name):
                yield from sections(child, " > ".join(x for x in (heading, name) if x))
    own = [p for p in own if p]
    if own:
        yield heading, own


def paper(row):
    article = ET.fromstring((DATA / "papers" / f"{row['pmcid']}.xml").read_bytes())
    for a in article.findall(".//front/article-meta/abstract"):
        if a.get("abstract-type") in (None, "summary", "plain-language-summary"):
            yield from ((f"Abstract > {h}" if h else "Abstract", p) for h, p in sections(a))
    yield from sections(article.find("body"))


def page(source):
    """MedlinePlus HTML: (heading, paragraphs)."""
    parts = re.split(r"(?s)<h[23][^>]*>(.*?)</h[23]>", source)
    words = lambda s: tidy(html.unescape(re.sub(r"<[^>]+>", "", s)))
    for heading, body in zip([""] + parts[1::2], parts[0::2]):
        blocks = []
        for b in re.split(r"(?<=</p>)|(?<=</li>)|(?=<[uo]l)", body):
            blocks += listed([words(b)]) if b.endswith("</li>") else [words(b)]
        blocks = [b for b in blocks if b and not b.startswith("NIH:")]
        if blocks and not re.search(r"references|learn more|related|nih:", words(heading), re.I):
            yield words(heading), blocks


def basics(raw):
    """NHLBI page text without its pop-up word meanings, pictures and videos (some belong to other companies)."""
    raw = re.sub(r"(?s)<(script|style|figure|nav|article(?=[^>]*type-callout)).*?</\1>", "", raw)
    while (at := raw.find('<span class="usa-modal"')) >= 0:
        depth, end = 0, at
        for tag in re.finditer(r"<(/?)span\b[^>]*>", raw[at:]):
            depth += -1 if tag[1] else 1
            if depth == 0:
                end = at + tag.end()
                break
        if end == at:
            raise SystemExit("an NHLBI page changed its layout")
        raw = raw[:at] + raw[end:]
    begin = re.search(r"field-component-section-(desc|content)[^>]*>", raw).end()
    end = raw.find("block-nhlbi-book-nav-block", begin)
    return raw[begin:raw.rindex("<div", begin, end) if end > 0 else re.search(r"Last\s+updated\s+on", raw).start()]


def documents():
    """(level, kind, title, topic, published, licence, link, parts, cites); level 1 is plain English, 2 is written for doctors."""
    reference = rows("reference.csv")
    with zipfile.ZipFile(DATA / "medlineplus" / "topics.zip") as z:
        topics = {t.get("url"): t.findtext("full-summary") for t in ET.fromstring(z.read(next(n for n in z.namelist() if n.endswith(".xml")))).iter("health-topic")}
    for r in reference:
        if r["kind"] == "Health topic":
            yield 1, "health page", r["title"], r["topic"], r["updated"], r["licence"], r["link"], page(topics[r["link"]]), []
        elif r["kind"] == "Heart basics":
            raw = (DATA / "nhlbi" / (r["link"].rsplit("/", 1)[1] + ".html")).read_text(encoding="utf-8")
            yield 1, "health page", r["title"], r["topic"], r["updated"], r["licence"], r["link"], page(basics(raw)), [{"title": r["source"], "url": r["link"]}]
        elif r["kind"] == "Medical test":
            raw = (DATA / "medlineplus" / "tests" / (r["link"].rstrip("/").rsplit("/", 1)[1] + ".html")).read_text(encoding="utf-8")
            blocks = "".join(re.findall(r'(?s)<section>\s*<div class="mp-content">(.*?)</div>\s*</section>', raw))
            yield 1, "health page", r["title"], r["topic"], r["updated"], r["licence"], r["link"], page(blocks), []
    for r in rows("papers.csv"):
        yield 2, r["kind"], r["title"], r["topic"], r["published"], r["licence"], r["link"], paper(r), []
    for p in json.loads((ROOT / "src" / "content" / "assistant-passages.json").read_text(encoding="utf-8")):
        yield 1, "CardioVanta page", p["title"], "Our pages", "", "Our own writing", p.get("href", ""), [("", [p["text"]])], p["sources"], p.get("also", "")


def terms():
    """Heart words from MeSH: name, other names, meaning."""
    for _, e in ET.iterparse(DATA / "mesh" / "desc2027.xml"):
        if e.tag != "DescriptorRecord":
            continue
        if any((t.text or "").startswith(MESH_TREES) for t in e.iter("TreeNumber")):
            name = e.findtext("DescriptorName/String")
            note = next((n.text.strip() for n in e.iter("ScopeNote") if n.text), "")
            yield name, " | ".join(sorted({t.findtext("String") for t in e.iter("Term")} - {name})), note
        e.clear()


def build():
    part = DB.with_suffix(".part")
    part.unlink(missing_ok=True)
    db = sqlite3.connect(part)
    db.executescript("""
        create table source(id integer primary key, level int, kind text, title text, topic text, published text, licence text, link text, cites text);
        create table passage(id integer primary key, source int, heading text, text text, method int, also text);
        create table term(name text, others text, meaning text);
        create virtual table words using fts5(title, heading, text, content='', tokenize='porter unicode61');""")
    n, seen = 0, set()
    for level, kind, title, topic, published, licence, link, parts, cites, *also in documents():
        sid = db.execute("insert into source(level,kind,title,topic,published,licence,link,cites) values(?,?,?,?,?,?,?,?)", (level, kind, title, topic, published, licence, link, json.dumps(cites))).lastrowid
        for heading, paragraphs in parts:
            for text in pack(paragraphs):
                if kind != "CardioVanta page" and (len(text.split()) < (SHORT if level == 2 else 12) or text in seen):
                    continue
                seen.add(text)
                n += 1
                db.execute("insert into passage values(?,?,?,?,?,?)", (n, sid, heading, text, int(level == 2 and bool(METHOD.search(heading))), "".join(also)))
                db.execute("insert into words(rowid,title,heading,text) values(?,?,?,?)", (n, title, " ".join([heading, *also]), text))
    db.executemany("insert into term values(?,?,?)", terms())
    db.commit()
    one = lambda q: db.execute(q).fetchone()[0]
    empty = one("select count(*) from source where id not in (select source from passage)")
    leftovers = one("select count(*) from passage where text like '%<%/%>%' or instr(text, char(0))")
    print("sources", one("select count(*) from source"), "| passages", n, "| plain-English", one("select count(*) from passage p join source s on s.id=p.source where level=1"), "| methods", one("select sum(method) from passage"), "| heart words", one("select count(*) from term"))
    print("sources with no passage", empty, "| passages with leftover markup", leftovers)
    db.execute("vacuum")
    db.close()
    part.replace(DB)
    print("file MB", round(DB.stat().st_size / 1e6, 1))


def ask(question, k=3):
    db = sqlite3.connect(f"file:{DB.as_posix()}?mode=ro", uri=True)
    wanted = [w for w in re.findall(r"[a-z0-9]+", question.lower()) if w not in STOP]
    q = " OR ".join(f'"{w}"' for w in wanted)
    for level in (1, 2):
        yield from db.execute("select s.level,s.kind,s.title,s.published,p.heading,p.text,s.link from words join passage p on p.id=words.rowid join source s on s.id=p.source where words match ? and s.level=? and p.method=0 order by bm25(words,3,2,1) limit ?", (q, level, k)) if q else ()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if "--ask" in sys.argv:
        for level, kind, title, published, heading, text, link in ask(sys.argv[sys.argv.index("--ask") + 1]):
            print(f"[{kind}, {published}] {title} > {heading}\n   {text[:300]}\n   {link}")
    else:
        build()
