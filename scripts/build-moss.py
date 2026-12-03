# One-off: Poly Haven's Moss 01 (CC0) ships as a dozen loose strands meant to be scattered.
# This scatters them into three moss cushions (low mounds) that plants.js can use like any
# other plant, and writes them over assets/plants/moss_01/moss_01.gltf + .bin.
#   python3 scripts/build-moss.py path/to/moss_01/moss_01.gltf
# Textures are left as they are (and need their _web.webp copies, like the other plants).
import json, math, random, struct, sys, os

src = sys.argv[1]
g = json.load(open(src))
binp = open(os.path.join(os.path.dirname(src), g['buffers'][0]['uri']), 'rb').read()

def read(ai):
    a = g['accessors'][ai]; bv = g['bufferViews'][a['bufferView']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]; fmt = {5126: 'f', 5123: 'H', 5125: 'I'}[a['componentType']]
    size = struct.calcsize(fmt); stride = bv.get('byteStride', size * n)
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    return [struct.unpack_from('<' + fmt * n, binp, off + k * stride) for k in range(a['count'])]

strands = []
for m in g['meshes']:
    p = m['primitives'][0]; at = p['attributes']
    strands.append((read(at['POSITION']), read(at['NORMAL']), read(at['TEXCOORD_0']), [i[0] for i in read(p['indices'])], 'tall' in m['name']))

def cushion(seed, radius, height, count):
    rnd = random.Random(seed)
    P, N, U, I = [], [], [], []
    # A few overlapping bumps make the mound lumpy rather than a perfect dome.
    bumps = [(rnd.uniform(-.5, .5) * radius, rnd.uniform(-.4, .4) * radius, rnd.uniform(.5, 1)) for _ in range(4)]
    def ground(x, z):
        h = 0
        for bx, bz, bh in bumps:
            d = math.hypot((x - bx) / (radius * .75), (z - bz) / (radius * .65))
            h = max(h, bh * max(0, 1 - d * d))
        return h * height
    placed = 0
    while placed < count:
        x, z = rnd.uniform(-radius, radius), rnd.uniform(-radius, radius)
        top = ground(x, z)
        if top <= 0 and rnd.random() > .15: continue
        sp, sn, su, si, tall = strands[rnd.randrange(len(strands))]
        if tall and rnd.random() > .25: continue
        a = rnd.uniform(0, 2 * math.pi); c, s = math.cos(a), math.sin(a)
        k = rnd.uniform(1.1, 1.8) * (1.15 if tall else 1)
        lean = rnd.uniform(-.25, .25)
        base = len(P)
        for (px, py, pz), (nx, ny, nz), uv in zip(sp, sn, su):
            px, py, pz = px * k, py * k, pz * k
            px += lean * py
            P.append((x + px * c - pz * s, top * .82 + py, z + px * s + pz * c))
            N.append((nx * c - nz * s, ny, nx * s + nz * c))
            U.append(uv)
        I.extend(base + i for i in si)
        placed += 1
    return P, N, U, I

parts = [cushion(1, .09, .045, 420), cushion(2, .065, .035, 260), cushion(3, .12, .05, 600)]

out = bytearray(); bviews = []; accs = []; meshes = []; nodes = []
def push(data, fmt, comp, typ, count, target, minmax=None):
    while len(out) % 4: out.append(0)
    off = len(out); out.extend(struct.pack('<%d%s' % (len(data), fmt), *data))
    bviews.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(out) - off, 'target': target})
    a = {'bufferView': len(bviews) - 1, 'componentType': comp, 'count': count, 'type': typ}
    if minmax: a['min'], a['max'] = minmax
    accs.append(a); return len(accs) - 1
for i, (P, N, U, I) in enumerate(parts):
    mn = [min(p[k] for p in P) for k in range(3)]; mx = [max(p[k] for p in P) for k in range(3)]
    pa = push([c for p in P for c in p], 'f', 5126, 'VEC3', len(P), 34962, (mn, mx))
    na = push([c for n in N for c in n], 'f', 5126, 'VEC3', len(N), 34962)
    ua = push([c for u in U for c in u], 'f', 5126, 'VEC2', len(U), 34962)
    ia = push(I, 'I', 5125, 'SCALAR', len(I), 34963)
    meshes.append({'name': f'moss_cushion_{i}', 'primitives': [{'attributes': {'POSITION': pa, 'NORMAL': na, 'TEXCOORD_0': ua}, 'indices': ia, 'material': 0}]})
    nodes.append({'name': f'moss_cushion_{i}', 'mesh': i})
    print(f'cushion {i}: {len(I) // 3} triangles')

g['meshes'], g['nodes'], g['accessors'], g['bufferViews'] = meshes, nodes, accs, bviews
g['scenes'] = [{'nodes': list(range(len(nodes)))}]; g['scene'] = 0
g['buffers'] = [{'uri': 'moss_01.bin', 'byteLength': len(out)}]
g['asset']['extras'] = {**g['asset'].get('extras', {}), 'note': 'Strands scattered into cushions by scripts/build-moss.py'}
dst = 'assets/plants/moss_01/'
os.makedirs(dst, exist_ok=True)
json.dump(g, open(dst + 'moss_01.gltf', 'w'))
open(dst + 'moss_01.bin', 'wb').write(out)
print('bytes', len(out))
