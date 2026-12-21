"""Serve the deck shells without Worker APIs or a WebSocket relay."""
import os
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

SITE = Path(__file__).resolve().parents[1] / "site"


class DeckHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=SITE, **kwargs)

    def translate_path(self, path):
        match = re.fullmatch(r"/d/([a-zA-Z0-9_-]+)/(presenter|remote)?", urlsplit(path).path)
        if match and (SITE / "d" / match[1] / "deck.json").is_file():
            path = "/engine/presenter.html" if match[2] else "/engine/deck.html"
        return super().translate_path(path)


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(os.environ.get("PORT", 4320))), DeckHandler).serve_forever()
