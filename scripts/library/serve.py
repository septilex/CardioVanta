"""Answers the chat page's questions from the library on this computer. No other computer can reach it.

    .venv-ecg/Scripts/python -I scripts/library/serve.py      # http://127.0.0.1:8010

GET /status: how much is searchable, and whether answers can be written. POST /ask {"question": "..."}: the passages
found, with their sources, and a short answer written from them (write.py) when Ollama is running and the answer passes
its check. A follow-up ("tell me more") also sends "before", the last question and answer, and is turned into a full
question first, which comes back as "asked". Everyday talk is answered by the small model in her own voice (talk.py), as
"chat"; "talk" holds the last few messages for it. When one of the site's own lessons answers the question (teach.py), only
its name comes back, as "lesson". POST /say {"text": "..."}: him saying it, as an MP3. POST /hear, a recording: its
words (speak.py). Questions and recordings are neither saved nor printed, and go nowhere but to Ollama on this same computer.
"""
import importlib.util
import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")  # each of its threads holds memory of its own
PORT, LONGEST = 8010, 300


def neighbour(name):
    spec = importlib.util.spec_from_file_location(f"library_{name}", Path(__file__).with_name(f"{name}.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


search, write, teach, speak, talk = (neighbour(n) for n in ("search", "write", "teach", "speak", "talk"))
LONGEST_SAID, LARGEST_HEARD = 700, 2_000_000


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"  # with 1.0, Windows cut off about 1 answer in 40 while closing the connection
    library, writer, teacher, talker = None, None, None, None
    voice, ears = None, None
    talking, hearing = threading.Lock(), threading.Lock()
    turn = threading.Lock()  # one search at a time: they share a database and a model

    def reply(self, status, body):
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        if status >= 400:  # what was sent may be unread, so the connection can't be used again
            self.send_header("Connection", "close")
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def local(self):
        """Refuses a web page elsewhere that points its own name at this address."""
        return self.headers.get("Host", "").rsplit(":", 1)[0] in ("127.0.0.1", "localhost")

    def do_GET(self):
        if not self.local() or self.path != "/status":
            return self.reply(404, {"error": "not found"})
        one = lambda q: self.library.db.execute(q).fetchone()[0]
        with self.turn:
            size = {"sources": one("select count(*) from source"), "passages": one("select count(*) from passage"), "papers": one("select count(*) from source where level = 2")}
        if not self.writer.ready:
            self.writer.load()  # opening the chat page wakes the model
        self.reply(200, {**size, "writes": self.writer.ready, "speaks": self.voice is not None, "hears": self.ears is not None})

    def say(self):
        """A short text as a sound he says."""
        try:
            asked = json.loads(self.rfile.read(min(int(self.headers.get("Content-Length", 0)), 9000)))
            text, tone = asked["text"].strip(), asked.get("tone", "plain")
        except (ValueError, KeyError, TypeError, AttributeError):
            text, tone = "", "plain"
        if not 0 < len(text) <= LONGEST_SAID or self.voice is None:
            return self.reply(400 if self.voice else 503, {"error": "a text of 1 to 700 characters is needed" if self.voice else "no voice here"})
        with self.talking:
            sound = speak.mp3(self.voice.say(text, tone=tone if tone in speak.TONES else "plain"))
        self.send_response(200)
        self.send_header("Content-Type", "audio/mpeg")
        self.send_header("Content-Length", str(len(sound)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(sound)

    def hear(self):
        """The words of a spoken question. The recording is kept in memory only, until its words are found."""
        size = int(self.headers.get("Content-Length", 0) or 0)
        if not self.headers.get("Content-Type", "").startswith("audio/") or not 0 < size <= LARGEST_HEARD:
            return self.reply(415, {"error": "send a short recording"})
        if self.ears is None:
            return self.reply(503, {"error": "no ears here"})
        try:
            with self.hearing:
                text = self.ears.hear(self.rfile.read(size))
        except Exception:  # not a sound file
            return self.reply(400, {"error": "that recording can't be read"})
        self.reply(200, {"text": text[:LONGEST]})

    def do_POST(self):
        if self.local() and self.path == "/hear":
            return self.hear()
        if not self.local() or self.path not in ("/ask", "/say"):
            return self.reply(404, {"error": "not found"})
        if not self.headers.get("Content-Type", "").startswith("application/json"):
            return self.reply(415, {"error": "send JSON"})
        if self.path == "/say":
            return self.say()
        try:
            size = int(self.headers.get("Content-Length", 0))
            body = json.loads(self.rfile.read(size)) if 0 < size <= 9000 else {}
            question, before = body["question"].strip(), body.get("before")
            if before:
                before = {"question": before["question"].strip()[:LONGEST], "answer": before["answer"].strip()[:900], "lesson": before.get("lesson")}
        except (ValueError, KeyError, TypeError, AttributeError):
            question = ""
        if not 0 < len(question) <= LONGEST:
            return self.reply(400, {"error": "a question of 1 to 300 characters is needed"})
        said = self.said(body.get("talk"))
        with self.turn:
            chat = not (before and write.follows(question)) and self.talker.is_talk(question, said["chatting"]) and not self.teacher.asked.get(teach.plain(question))
        if chat:
            return self.reply(200, {"asked": question, "chat": self.chat(question, said["said"]), "found": [], "written": None})
        if before and write.follows(question):
            question = self.writer.alone(question, before)
        else:
            before = None
        with self.turn:
            lesson = self.teacher.find(self.library.spelled(question))
        if lesson and not (before and before["lesson"] == lesson):  # "tell me more" about a lesson goes on to the library
            return self.reply(200, {"asked": question, "lesson": lesson, "found": [], "written": None})
        with self.turn:
            found = self.library.find(question)
            question = self.library.spelled(question)
        self.reply(200, {"asked": question, "found": found, "written": self.writer.write(question, found, before) if found else None})

    @staticmethod
    def said(sent):
        """The conversation as the page sent it, with anything odd left out."""
        try:
            turns = [{"from": "visitor" if t["from"] == "visitor" else "assistant", "text": t["text"][:LONGEST]} for t in sent["said"][-6:] if t["text"].strip()]
            return {"chatting": sent["chatting"] is True, "said": turns}
        except (KeyError, TypeError, AttributeError):
            return {"chatting": False, "said": []}

    def chat(self, question, said):
        if not self.writer.ready:
            self.writer.load()
            return {"lost": True}
        try:
            text = self.talker.reply(question, said, write.call, write.MODEL, write.KEEP)
        except (OSError, ValueError, KeyError):
            self.writer.ready = False
            text = None
        return {"text": text} if text else {"lost": True}

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    Handler.library = search.Library()
    Handler.teacher = teach.ready(Handler.library.model, Handler.library.db)
    aside = {teach.plain(r["ask"]) for r in json.loads(teach.ASIDE.read_text(encoding="utf-8"))}
    Handler.talker = talk.ready(Handler.teacher.numbers, teach.examples(Handler.teacher.lessons, Handler.library.db, aside))
    Handler.writer = write.Writer()
    Handler.writer.load()

    def wake():  # after the library, so it answers at once; without the models the chat is read, not heard
        try:
            Handler.voice, Handler.ears = speak.Voice(threads=6), speak.Ears()
            print("voice ready", flush=True)
        except Exception as problem:
            print("no voice:", problem, flush=True)
    threading.Thread(target=wake, daemon=True).start()
    print(f"library ready on http://127.0.0.1:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
