"""Answers the chat page's searches from the library on this computer. No other computer can reach it.

    .venv-ecg/Scripts/python -I scripts/library/serve.py      # http://127.0.0.1:8010

GET /status: how much is searchable. POST /ask {"question": "..."}: the passages found, with their sources.
Questions are neither saved nor printed. Nothing is written by a model: every passage is quoted from its source.
"""
import importlib.util
import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

PORT, LONGEST = 8010, 300
spec = importlib.util.spec_from_file_location("library_search", Path(__file__).with_name("search.py"))
search = importlib.util.module_from_spec(spec)
spec.loader.exec_module(search)


class Handler(BaseHTTPRequestHandler):
    library = None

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
        self.reply(200, {"sources": one("select count(*) from source"), "passages": one("select count(*) from passage"), "papers": one("select count(*) from source where level = 2")})

    def do_POST(self):
        if not self.local() or self.path != "/ask":
            return self.reply(404, {"error": "not found"})
        if not self.headers.get("Content-Type", "").startswith("application/json"):
            return self.reply(415, {"error": "send JSON"})
        try:
            size = int(self.headers.get("Content-Length", 0))
            question = json.loads(self.rfile.read(size))["question"].strip() if 0 < size <= 4000 else ""
        except (ValueError, KeyError, TypeError, AttributeError):
            question = ""
        if not 0 < len(question) <= LONGEST:
            return self.reply(400, {"error": "a question of 1 to 300 characters is needed"})
        self.reply(200, {"found": self.library.find(question)})

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    Handler.library = search.Library()
    print(f"library ready on http://127.0.0.1:{PORT}", flush=True)
    HTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
