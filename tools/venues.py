"""Extract named mountain restaurants and après-ski bars from OpenStreetMap. See VENUES.md."""
import json
import math
import sys
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from elevation import DATA, RESORTS
from buildings import BBOX

KINDS = {'restaurant': 'food', 'cafe': 'food', 'fast_food': 'food',
         'bar': 'party', 'pub': 'party', 'nightclub': 'party', 'biergarten': 'party'}
# Mapped as a restaurant, known for its afternoon terrace party.
APRES = ('folie douce',)
NEAR = 250        # metres from a piste or lift
MERGE = 12        # metres: one venue mapped twice keeps the first name


def fetch(name, cache):
    page = cache / f'{name}-venues.json'
    if not page.exists():
        s, w, n, e = (lambda a: (a[1], a[0], a[3], a[2]))(BBOX[name].split(','))
        query = (f'[out:json][timeout:90];nwr["amenity"~"^({"|".join(KINDS)})$"]["name"]'
                 f'({s},{w},{n},{e});out center tags;')
        request = Request('https://overpass-api.de/api/interpreter', urlencode({'data': query}).encode(),
                          headers={'User-Agent': 'haute-trace-data-build'})
        for attempt in range(4):
            try:
                with urlopen(request, timeout=120) as response:
                    page.write_bytes(response.read())
                break
            except OSError:
                # Overpass sheds load with 429 and 50x; wait and try again.
                if attempt == 3:
                    raise
                time.sleep(30 * (attempt + 1))
    return json.loads(page.read_bytes())['elements']


def extract(name, cache):
    lon, lat = RESORTS[name]
    scale = 111320 * math.cos(math.radians(lat))
    network = json.loads((DATA / f'{name}.json').read_bytes())
    points = []
    for line in network['pistes'] + network['lifts']:
        for (x, z), (u, v) in zip(line['points'], line['points'][1:]):
            n = max(1, math.ceil(math.hypot(u-x, v-z)/40))
            points += [(x+(u-x)*i/n, z+(v-z)*i/n) for i in range(n+1)]
    grid = {}
    for x, z in points:
        grid.setdefault((x//NEAR, z//NEAR), []).append((x, z))
    result = []
    for element in sorted(fetch(name, cache), key=lambda e: (e['type'], e['id'])):
        tags = element['tags']
        a, b = (element['lon'], element['lat']) if 'lon' in element else (element['center']['lon'], element['center']['lat'])
        x, z = round((a-lon)*scale, 1), round((lat-b)*111320, 1)
        label = ' '.join(tags['name'].split())[:40]
        if not label or any(math.hypot(x-u, z-v) < MERGE for u, v, *_ in result):
            continue
        if any((u-x)**2 + (v-z)**2 <= NEAR**2 for i in (-1, 0, 1) for j in (-1, 0, 1)
               for u, v in grid.get((x//NEAR+i, z//NEAR+j), [])):
            kind = 'party' if any(word in label.lower() for word in APRES) else KINDS[tags['amenity']]
            result.append([x, z, kind, label])
    return sorted(result)


if __name__ == '__main__':
    cache = Path(sys.argv[1])
    for resort in BBOX:
        rows = extract(resort, cache)
        (DATA / f'{resort}-venues.json').write_text(json.dumps(rows, ensure_ascii=False, separators=(',', ':')) + '\n',
                                                     encoding='utf-8')
        print(resort, len(rows), 'venues,', sum(r[2] == 'party' for r in rows), 'après-ski')
