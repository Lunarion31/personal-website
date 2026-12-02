#!/usr/bin/env python3
"""Render the favicon: one split-flap tile from the hero with a calathea leaf behind it.

The art is drawn by previews/favicon.html (the leaf is the three.js plant model, so it needs a
real browser), and this is a tiny local server for that page:

  python3 scripts/render-favicon.py      # then open http://127.0.0.1:4176/previews/favicon.html

The page POSTs one 512x512 PNG to /save; this writes the sizes browsers ask for into assets/:
favicon-32.png, favicon-16.png (tabs), apple-touch-icon.png (180, on a dark square, since iOS
fills transparency with black anyway) and favicon-512.png.
"""
import http.server, io, pathlib
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets'


def build(png):
    big = Image.open(io.BytesIO(png)).convert('RGBA')
    big.save(OUT / 'favicon-512.png', optimize=True)
    for n in (32, 16):
        big.resize((n, n), Image.Resampling.LANCZOS).save(OUT / f'favicon-{n}.png', optimize=True)
    touch = Image.new('RGBA', big.size, (22, 21, 18, 255))
    touch.alpha_composite(big)
    touch.convert('RGB').resize((180, 180), Image.Resampling.LANCZOS).save(OUT / 'apple-touch-icon.png', optimize=True)
    return 'wrote favicon-16/32/512.png and apple-touch-icon.png in assets/'


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def do_POST(self):
        if self.path != '/save':
            self.send_error(404); return
        msg = build(self.rfile.read(int(self.headers.get('Content-Length', 0))))
        print(msg, flush=True)
        self.send_response(200); self.send_header('Content-Type', 'text/plain'); self.end_headers()
        self.wfile.write(msg.encode())

    def log_message(self, *a):
        pass


if __name__ == '__main__':
    http.server.ThreadingHTTPServer(('127.0.0.1', 4176), Handler).serve_forever()
