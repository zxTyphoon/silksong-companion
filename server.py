"""Silksong fish tracker: serves index.html, the maps and the newest save slot to this PC only.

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

PORT = 8765
URL = f"http://127.0.0.1:{PORT}/"
HERE = Path(__file__).resolve().parent
SAVES = Path(
    os.environ.get("SILKSONG_SAVES")
    or Path.home() / "AppData/LocalLow/Team Cherry/Hollow Knight Silksong"
)


def newest_save():
    """Most recently written user1-4.dat in a Steam ID folder (skips backup copies)."""
    if not SAVES.is_dir():
        return None
    found = [
        f
        for folder in SAVES.iterdir()
        if folder.is_dir() and folder.name.isdigit()
        for f in folder.iterdir()
        if re.fullmatch(r"user[1-4]\.dat", f.name)
    ]
    return max(found, key=lambda f: f.stat().st_mtime) if found else None


class Handler(BaseHTTPRequestHandler):
    def reply(self, code, kind, body):
        self.send_response(code)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        # Refuse other host names, so a website cannot reach the save through DNS tricks.
        if self.headers.get("Host") not in (f"127.0.0.1:{PORT}", f"localhost:{PORT}"):
            return self.reply(403, "text/plain", b"Forbidden")
        try:
            if self.path == "/":
                page = (HERE / "index.html").read_bytes()
                return self.reply(200, "text/html; charset=utf-8", page)
            if re.fullmatch(r"/maps/[a-z0-9-]+\.webp", self.path):
                return self.reply(200, "image/webp", (HERE / self.path[1:]).read_bytes())
            if self.path in ("/status", "/save"):
                save = newest_save()
                if save is None:
                    return self.reply(404, "text/plain", f"No save found in {SAVES}".encode())
                if self.path == "/save":
                    return self.reply(200, "application/octet-stream", save.read_bytes())
                info = {
                    "slot": save.stem[-1],
                    "modified": save.stat().st_mtime * 1000,
                    "maps": any((HERE / "maps").glob("*.webp")),
                }
                return self.reply(200, "application/json", json.dumps(info).encode())
            self.reply(404, "text/plain", b"Not found")
        except FileNotFoundError:
            self.reply(404, "text/plain", b"Not found")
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
        print("Port in use, so the tracker is probably already running. Opening it.")
        webbrowser.open(URL)
        sys.exit()
    print(f"Fish tracker running at {URL}\nClose this window to stop it.")
    if "--no-browser" not in sys.argv:
        threading.Timer(0.5, webbrowser.open, [URL]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
