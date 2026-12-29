"""Silksong companion: serves the page, your pictures and your saves to this PC only.

Read-only: it never writes to the save folder. Python standard library only.
"""
import json
import os
import re
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = int(os.environ.get("COMPANION_PORT") or 8765)
URL = f"http://127.0.0.1:{PORT}/"
HERE = Path(__file__).resolve().parent
SAVES = Path(
    os.environ.get("SILKSONG_SAVES")
    or Path.home() / "AppData/LocalLow/Team Cherry/Hollow Knight Silksong"
)
PAGES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/save.js": ("save.js", "text/javascript; charset=utf-8"),
    "/map.js": ("map.js", "text/javascript; charset=utf-8"),
    "/dom.js": ("dom.js", "text/javascript; charset=utf-8"),
    "/data.json": ("data.json", "application/json"),
}


def saves():
    """Every user1-4.dat in a Steam ID folder, newest first (skips backup copies)."""
    if not SAVES.is_dir():
        return {}
    found = [
        file
        for folder in SAVES.iterdir()
        if folder.is_dir() and folder.name.isdigit()
        for file in folder.iterdir()
        if re.fullmatch(r"user[1-4]\.dat", file.name)
    ]
    found.sort(key=lambda file: file.stat().st_mtime, reverse=True)
    return {f"{file.parent.name}/{file.stem[-1]}": file for file in found}


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, kind, body, cache="no-store"):
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        # Refuse other host names, so a website cannot reach the save through DNS tricks.
        if self.headers.get("Host") not in (f"127.0.0.1:{PORT}", f"localhost:{PORT}"):
            return self.reply(403, "text/plain", b"Forbidden")
        path = self.path.split("?")[0]
        try:
            if path in PAGES:
                name, kind = PAGES[path]
                return self.reply(200, kind, (HERE / "web" / name).read_bytes())
            if re.fullmatch(r"/art/[a-z]+/[a-z0-9_-]+\.webp", path):
                return self.reply(200, "image/webp", (HERE / path[1:]).read_bytes(), "max-age=3600")
            if path == "/saves":
                found = saves()
                if not found:
                    return self.reply(404, "text/plain", f"No save found in {SAVES}".encode())
                info = {
                    "saves": [{"id": name, "slot": name[-1], "modified": file.stat().st_mtime * 1000} for name, file in found.items()],
                    "art": (HERE / "art/maps/main.webp").is_file(),
                }
                return self.reply(200, "application/json", json.dumps(info).encode())
            if path.startswith("/save/"):
                file = saves().get(path.removeprefix("/save/"))
                if file:
                    return self.reply(200, "application/octet-stream", file.read_bytes())
            self.reply(404, "text/plain", b"Not found")
        except FileNotFoundError:
            self.reply(404, "text/plain", b"Not found")
        except ConnectionError:
            pass  # the browser closed the page while loading
        except OSError as error:
            self.reply(503, "text/plain", str(error).encode())

    def log_message(self, *args):
        pass


class Server(ThreadingHTTPServer):
    allow_reuse_address = False  # on Windows, True would allow two copies on one port
    daemon_threads = True


if __name__ == "__main__":
    try:
        server = Server(("127.0.0.1", PORT), Handler)
    except OSError:
        print("Port in use, so the companion is probably already running. Opening it.")
        webbrowser.open(URL)
        sys.exit()
    print(f"Silksong companion running at {URL}\nClose this window to stop it.")
    if "--no-browser" not in sys.argv:
        threading.Timer(0.5, webbrowser.open, [URL]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
