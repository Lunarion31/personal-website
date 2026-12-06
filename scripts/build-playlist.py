#!/usr/bin/env python3
"""Turn an Apple Music playlist export (File > Library > Export Playlist, plain text) into
next/media/playlist.json for the media page's playlist card.

Only public facts go out: song, artist, album, year and length, plus totals. Play counts are
published only as totals (per artist, per genre, and genre by release years) for the media page's
"Most played" charts; per-song plays, skips and dates added or played stay on your machine.

    python3 scripts/build-playlist.py ~/Downloads/"i am music.txt" [--art]

--art also looks up each album's cover with Apple's public iTunes Search API (artist and album
name only). Apple allows about 20 lookups a minute, so the first run is slow; results are kept in
scripts/playlist-art-cache.json and later runs only look up albums they haven't seen.
"""
import collections, csv, io, json, pathlib, re, sys, time, unicodedata, urllib.parse, urllib.request

args = [a for a in sys.argv[1:] if not a.startswith('--')]
src = pathlib.Path(args[0] if args else pathlib.Path.home() / 'Downloads' / 'i am music.txt')
raw = src.read_bytes()
text = raw.decode('utf-16') if raw[:2] in (b'\xff\xfe', b'\xfe\xff') else raw.decode('utf-8-sig')
rows = list(csv.DictReader(io.StringIO(text.replace('\r\n', '\n').replace('\r', '\n')), delimiter='\t'))
num = lambda v: int(v) if (v or '').strip().isdigit() else 0

tracks = [[r['Name'].strip(), r['Artist'].strip(), (r.get('Album') or '').strip(), num(r.get('Year'))]
          for r in rows if (r.get('Name') or '').strip()]
seconds = sum(num(r.get('Time')) for r in rows)
artists = collections.Counter(t[1] for t in tracks if t[1])
genres = collections.Counter((r.get('Genre') or '').strip() for r in rows if (r.get('Genre') or '').strip())
years = [t[3] for t in tracks if t[3]]

# Play totals for the "Most played" charts. Never per song: by artist, by genre, and a heatmap of
# genre (the top ten, the rest as Other) against release years (before 1990, then five-year bins).
plays_of = lambda r: num(r.get('Plays'))
by_artist, by_genre = collections.Counter(), collections.Counter()
for r in rows:
    if not (r.get('Name') or '').strip(): continue
    by_artist[r['Artist'].strip()] += plays_of(r)
    by_genre[(r.get('Genre') or '').strip() or 'Other'] += plays_of(r)
top_genres = [g for g, _ in by_genre.most_common() if g != 'Other'][:10]
bins = list(range(1990, max(years or [2025]) + 1, 5))
col = lambda y: 0 if y < 1990 else 1 + min(len(bins) - 1, (y - 1990) // 5)
grid = [[0] * (len(bins) + 1) for _ in range(len(top_genres) + 1)]
for r in rows:
    y, g = num(r.get('Year')), (r.get('Genre') or '').strip()
    if not y or not plays_of(r): continue
    grid[top_genres.index(g) if g in top_genres else len(top_genres)][col(y)] += plays_of(r)
plays = {
    'total': sum(by_artist.values()),
    'artists': [[a, n] for a, n in by_artist.most_common(12) if n],
    'genres': [[g, n] for g, n in by_genre.most_common(10) if n],
    'heat': {'rows': top_genres + ['Other'], 'cols': ['<1990'] + [f'{b}–{str(b + 4)[2:]}' if b + 4 <= max(years) else f'{b}+' for b in bins], 'cells': grid},
}

# Cover art: one lookup per album. Stored as "host/path" so the page can ask for any size.
CACHE = pathlib.Path(__file__).resolve().parent / 'playlist-art-cache.json'
cache = json.loads(CACHE.read_text()) if CACHE.exists() else {}
norm = lambda v: re.sub(r'[^a-z0-9]+', ' ', unicodedata.normalize('NFKC', v).lower()
                        .replace(' - single', '').replace(' - ep', '')).strip()

def lookup(artist, album, name):
    def search(term, entity):
        url = 'https://itunes.apple.com/search?' + urllib.parse.urlencode({'term': term, 'entity': entity, 'limit': 10, 'country': 'us'})
        for wait in (0, 30, 90):
            time.sleep(wait or 3.2)
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'playlist-art/1'}), timeout=20) as r:
                    return json.load(r).get('results', [])
            except Exception as e:
                print('  retry:', e, file=sys.stderr)
        return None
    results = search(f'{artist} {album or name}', 'album' if album else 'song')
    if results is None: return None  # failed; try again next run
    a, al = norm(artist), norm(album or '')
    best = next((r for r in results if norm(r.get('artistName', '')) == a and norm(r.get('collectionName', '')) == al), None) \
        or next((r for r in results if norm(r.get('artistName', '')) == a), None)
    art = (best or {}).get('artworkUrl100', '')
    m = re.match(r'https://([a-z0-9-]+\.mzstatic\.com/image/thumb/.+?)/\d+x\d+[a-z]*\.(?:jpg|png)$', art)
    return m.group(1) if m else ''

if '--art' in sys.argv:
    todo = {(t[1], t[2]): t[0] for t in tracks if f'{t[1]}\t{t[2]}' not in cache}
    for k, ((artist, album), name) in enumerate(todo.items(), 1):
        found = lookup(artist, album, name)
        if found is not None:
            cache[f'{artist}\t{album}'] = found
            CACHE.write_text(json.dumps(cache, ensure_ascii=False, indent=0))
        print(f'[{k}/{len(todo)}] {artist} / {album}: {"ok" if found else "none"}', flush=True)

art = []
index = {}
for t in tracks:
    path = cache.get(f'{t[1]}\t{t[2]}') or ''
    if path and path not in index: index[path] = len(art); art.append(path)
    t.append(index[path] if path else -1)

out = {
    'count': len(tracks),
    'artists': len(artists),
    'hours': round(seconds / 3600),
    'years': [min(years), max(years)] if years else None,
    'topArtists': [[a, n] for a, n in artists.most_common(3)],
    'topGenres': [[g, n] for g, n in genres.most_common(3)],
    'plays': plays,
    'art': art,
    'tracks': tracks,
}
dest = pathlib.Path(__file__).resolve().parent.parent / 'next' / 'media' / 'playlist.json'
dest.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(f'{dest}: {len(tracks)} songs, {len(artists)} artists, {out["hours"]} hours, {len(art)} covers, {dest.stat().st_size // 1024} KB')
