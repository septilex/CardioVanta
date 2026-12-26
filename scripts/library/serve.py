"""Answers the chat page's questions from the library on this computer. No other computer can reach it.

    .venv-ecg/Scripts/python -I scripts/library/serve.py      # http://127.0.0.1:8010

GET /status: how much is searchable, and whether answers can be written. POST /ask {"question": "..."}: the passages
found, with their sources, and a short answer written from them (write.py) when Ollama is running and the answer passes
its check. A follow-up ("tell me more") also sends "before", the last question and answer, and is turned into a full
question first, which comes back as "asked". When one of the site's own lessons answers the question (teach.py), only
its name comes back, as "lesson". Questions are neither saved nor printed, and go nowhere but to Ollama on this same computer.
"""
import importlib.util
import json
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT, LONGEST = 8010, 300


def neighbour(name):
    spec = importlib.util.spec_from_file_location(f"library_{name}", Path(__file__).with_name(f"{name}.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


search, write, teach = neighbour("search"), neighbour("write"), neighbour("teach")


class Handler(BaseHTTPRequestHandler):
    library, writer, teacher = None, None, None
    turn = threading.Lock()  # one search at a time: they share a database and a model

    def reply(self, status, body):
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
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
        self.reply(200, {**size, "writes": self.writer.ready})

    def do_POST(self):
        if not self.local() or self.path != "/ask":
            return self.reply(404, {"error": "not found"})
        if not self.headers.get("Content-Type", "").startswith("application/json"):
            return self.reply(415, {"error": "send JSON"})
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

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    Handler.library = search.Library()
    Handler.teacher = teach.ready(Handler.library.model, Handler.library.db)
    Handler.writer = write.Writer()
    Handler.writer.load()
    print(f"library ready on http://127.0.0.1:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
