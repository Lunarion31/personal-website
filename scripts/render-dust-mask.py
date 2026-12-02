#!/usr/bin/env python3
"""Render next/img/dust-mask.png, the mask on the outgoing page in the site's view transition.

It's one strip three page-widths wide: solid on the left third, a ramp of loose grains across
the middle third (thinning out, in blotches), and empty on the right third. The CSS slides it
across the page, so the page breaks up from one side and the grains drift as they go. Sliding
one image stays smooth, where swapping frames stuttered."""
import pathlib, random, struct, zlib

W, H = 1200, 260          # three thirds of 400 px; scaled to 300% of the viewport width
THIRD = W // 3
random.seed(4)

# Smooth value noise, so the edge breaks up in blotches rather than a straight line.
G = 18
lat = [[random.random() for _ in range(G + 2)] for _ in range(G + 2)]
def smooth(x, y):
    gx, gy = x / W * G, y / H * G * .35
    ix, iy = int(gx), int(gy); fx, fy = gx - ix, gy - iy
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a = lat[iy][ix] + (lat[iy][ix + 1] - lat[iy][ix]) * fx
    b = lat[iy + 1][ix] + (lat[iy + 1][ix + 1] - lat[iy + 1][ix]) * fx
    return a + (b - a) * fy

rows = []
for y in range(H):
    row = bytearray([0])
    for x in range(W):
        if x < THIRD: a = 255
        elif x >= 2 * THIRD: a = 0
        else:
            d = 1 - (x - THIRD) / THIRD                       # 1 → 0 across the middle third
            d = d + (smooth(x, y) - .5) * .7                  # blotches
            a = 255 if random.random() < max(0, min(1, d)) ** 1.4 else 0
        row += bytes((255, a))
    rows.append(bytes(row))

def chunk(kind, data): return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', W, H, 8, 4, 0, 0, 0)) \
    + chunk(b'IDAT', zlib.compress(b''.join(rows), 9)) + chunk(b'IEND', b'')
out = pathlib.Path(__file__).resolve().parent.parent / 'next' / 'img' / 'dust-mask.png'
out.write_bytes(png)
print(out, len(png) // 1024, 'KB')
