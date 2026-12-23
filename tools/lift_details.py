"""Fetch seat counts, bubbles and grips for the mapped lifts from OpenStreetMap. See MAPS.md."""
import json
import sys
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from elevation import DATA

TAGS = {'aerialway:occupancy': 'seats', 'aerialway:bubble': 'bubble', 'aerialway:detachable': 'detachable',
        'aerialway:heating': 'heating', 'aerialway:capacity': 'capacity'}

# Seats and grips missing from the OSM snapshot. French CAIRN entries in MAPS.md.
CHAIRS = {
    57382041: (4, True),  # Borsat
    46658412: (4, False),  # Rosset
    30753412: (4, False),  # Grand Pré
    30699671: (6, True),  # Glacier
    46821359: (4, False),  # Rogoney
    46821332: (4, False),  # Village
}


def fetch(name, ids, cache):
    page = cache / f'{name}-lift-tags.json'
    if not page.exists():
        query = f'[out:json][timeout:60];way(id:{",".join(map(str, ids))});out tags;'
        request = Request('https://overpass-api.de/api/interpreter', urlencode({'data': query}).encode(),
                          headers={'User-Agent': 'haute-trace-data-build'})
        for attempt in range(4):
            try:
                with urlopen(request, timeout=90) as response:
                    page.write_bytes(response.read())
                break
            except OSError:
                # Overpass sheds load with 429 and 50x; wait and try again.
                if attempt == 3:
                    raise
                time.sleep(30 * (attempt + 1))
    return json.loads(page.read_bytes())['elements']


def extract(name, cache):
    lifts = json.loads((DATA / f'{name}.json').read_bytes())['lifts']
    ids = sorted({int(s[4:]) for lift in lifts for s in lift['sources'] if s.startswith('way/')})
    details = {}
    for element in fetch(name, ids, cache):
        row = {}
        for tag, key in TAGS.items():
            value = element.get('tags', {}).get(tag)
            if value is None:
                continue
            if key in ('seats', 'capacity'):
                digits = ''.join(c for c in value.split(';')[0] if c.isdigit())
                if digits:
                    row[key] = int(digits)
            else:
                row[key] = value == 'yes'
        if element['id'] in CHAIRS:
            seats, grip = CHAIRS[element['id']]
            row.setdefault('seats', seats)
            row.setdefault('detachable', grip)
        if row:
            details[f'way/{element["id"]}'] = row
    return dict(sorted(details.items()))


if __name__ == '__main__':
    cache = Path(sys.argv[1])
    for resort in ('tignes', 'les-arcs'):
        rows = extract(resort, cache)
        (DATA / f'{resort}-lift-details.json').write_text(json.dumps(rows, separators=(',', ':')) + '\n', encoding='utf-8')
        print(resort, len(rows), 'lifts with details,', sum('seats' in r for r in rows.values()), 'with seat counts')
        time.sleep(5)
