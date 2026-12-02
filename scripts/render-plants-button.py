#!/usr/bin/env python3
"""Render static/img/buttons/lumi-plants.png (APNG) and .gif, the 88x31 button with the site's plants.

The frames are drawn by previews/plants-button.html (three.js needs a real browser with
WebGPU or WebGL2), so this script is a tiny local server for that page:

  python3 scripts/render-plants-button.py      # then open http://127.0.0.1:4176/previews/plants-button.html

It serves the repo, takes each frame the page POSTs to /frame?i=N (PNG, 6x size), and on
POST /done keeps the full-size frames, builds one shared palette and writes the APNG and GIF
for display at 88x31, like the garden button.
"""
import http.server, io, pathlib, sys, tempfile
from urllib.parse import urlparse, parse_qs
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'static' / 'img' / 'buttons'
TMP = pathlib.Path(tempfile.mkdtemp(prefix='plants-button-'))
SIZE = (528, 186)
DELAY = 50  # ms per frame


def build(n):
    frames = [Image.open(TMP / f'{i}.png').convert('RGB') for i in range(n)]
    sheet = Image.new('RGB', (SIZE[0], SIZE[1] * n))
    for i, f in enumerate(frames):
        sheet.paste(f, (0, i * SIZE[1]))
    palette = sheet.quantize(colors=256, method=Image.Quantize.MEDIANCUT)
    indexed = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
    OUT.mkdir(parents=True, exist_ok=True)
    indexed[0].save(OUT / 'lumi-plants.gif', save_all=True, append_images=indexed[1:], duration=DELAY, loop=0, disposal=2, optimize=False)
    # APNG: full colour, no palette, so no banding. Browsers play it from a plain .png.
    frames[0].save(OUT / 'lumi-plants.png', save_all=True, append_images=frames[1:], duration=DELAY, loop=0, disposal=0, blend=0, optimize=True)
    big = Image.open(TMP / '0.png').convert('RGB')
    big.save(TMP / 'big.png')
    return OUT / 'lumi-plants.gif'


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def do_POST(self):
        url = urlparse(self.path)
        body = self.rfile.read(int(self.headers.get('Content-Length', 0)))
        q = parse_qs(url.query)
        if url.path == '/frame':
            (TMP / f"{int(q['i'][0])}.png").write_bytes(body)
            msg = 'ok'
        elif url.path == '/done':
            out = build(int(q['n'][0]))
            msg = f'wrote {out} ({out.stat().st_size // 1024} KB)'
            print(msg, flush=True)
        else:
            self.send_error(404); return
        self.send_response(200); self.send_header('Content-Type', 'text/plain'); self.end_headers()
        self.wfile.write(msg.encode())

    def log_message(self, *a):
        pass


if __name__ == '__main__':
    print('frames in', TMP, flush=True)
    http.server.ThreadingHTTPServer(('127.0.0.1', 4176), Handler).serve_forever()
