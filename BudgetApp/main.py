"""Serve the app on this computer. Needs only Python: `python main.py`, then open http://127.0.0.1:8000/"""
import argparse
import functools
import http.server
from pathlib import Path

STATIC = Path(__file__).resolve().parent / "static"


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows can report the wrong type for .js, and browsers then refuse to run it.
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".json": "application/json",
        ".webmanifest": "application/manifest+json",
    }

    def do_GET(self):
        if self.path in ("/", "/static"):
            self.send_response(302)
            self.send_header("Location", "/static/")
            self.end_headers()
        else:
            super().do_GET()

    def translate_path(self, path):
        return super().translate_path(path.removeprefix("/static"))

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="127.0.0.1", help="0.0.0.0 lets other devices on your network open it")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    server = http.server.ThreadingHTTPServer((args.host, args.port), functools.partial(Handler, directory=str(STATIC)))
    print(f"What can I Afford Today? is running at http://127.0.0.1:{args.port}/  (Ctrl+C stops it)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
