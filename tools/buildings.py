"""Keep IGN BD TOPO outlines near routes and fit boxes elsewhere. See BUILDINGS.md."""
import json
import math
import sys
from pathlib import Path
from urllib.request import urlopen
from elevation import DATA, RESORTS

BBOX = {'tignes': '6.853,45.403,6.963,45.516', 'les-arcs': '6.745,45.536,6.884,45.620'}


def buildings(name, cache):
    features = {}
    offset = 0
    while True:
        page = cache / f'{name}-buildings-{offset}.geojson'
        if not page.exists():
            url = ('https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature'
                   f'&TYPENAMES=BDTOPO_V3:batiment&SRSNAME=EPSG:4326&BBOX={BBOX[name]},EPSG:4326'
                   '&OUTPUTFORMAT=application/json&PROPERTYNAME=geometrie,hauteur,nombre_d_etages,etat_de_l_objet'
                   f'&COUNT=5000&STARTINDEX={offset}')
            with urlopen(url, timeout=90) as response:
                page.write_bytes(response.read())
        data = json.loads(page.read_bytes())
        features.update((f['id'], f) for f in data['features'])
        offset += data['numberReturned']
        if offset >= data['numberMatched'] or not data['numberReturned']:
            if len(features) != data['numberMatched']:
                raise ValueError(f'Incomplete IGN data for {name}')
            return features.values()


def box(ring):
    # Fit along each footprint edge. The longer side is the local x axis.
    best = math.inf
    for (a, b), (u, v) in zip(ring, ring[1:]):
        angle = math.atan2(b-v, u-a)
        c, s = math.cos(angle), math.sin(angle)
        xs, zs = zip(*[(x*c-z*s, x*s+z*c) for x, z in ring])
        w, d = max(xs)-min(xs), max(zs)-min(zs)
        if w*d < best:
            best = w*d
            x, z = (max(xs)+min(xs))/2, (max(zs)+min(zs))/2
            if d > w:
                w, d, angle = d, w, angle + math.pi/2
            result = (x*c+z*s, z*c-x*s, w, d, angle % math.pi)
    return result


def area(ring):
    return abs(sum(x*v - u*z for (x, z), (u, v) in zip(ring, ring[1:]))) / 2


def clip(ring, nx, nz, limit):
    # Keep the part of a closed ring where nx*x + nz*z <= limit.
    result = []
    for (x, z), (u, v) in zip(ring, ring[1:]):
        a, b = nx*x + nz*z - limit, nx*u + nz*v - limit
        if a <= 0:
            result.append((x, z))
        if (a < 0) != (b < 0) and a != b:
            t = a / (a - b)
            result.append((x + t*(u-x), z + t*(v-z)))
    return result + result[:1]


def pieces(ring, depth=0, detailed=False):
    # Keep large blocks in sections so each wing follows its local ground height.
    # In the distance also split sparse rectangles to approximate curved walls.
    fitted = box(ring)
    x, z, w, d, angle = fitted
    if depth == 4 or w*d < 120 or (w <= 100 and (detailed or area(ring) >= .8*w*d)):
        return [ring]
    if w > 100:
        nx, nz = math.cos(angle), -math.sin(angle)
        limit = nx*x + nz*z
        halves = [clip(ring, nx, nz, limit), clip(ring, -nx, -nz, -limit)]
        return [p for part in halves if area(part) > 1 for p in pieces(part, depth+1, detailed)]
    best, parts = w*d, None
    for nx, nz in [(math.cos(angle), -math.sin(angle)), (math.sin(angle), math.cos(angle))]:
        projections = [nx*a + nz*b for a, b in ring]
        low, high = min(projections), max(projections)
        for t in (.2, .3, .4, .5, .6, .7, .8):
            limit = low + t*(high-low)
            split = [clip(ring, nx, nz, limit), clip(ring, -nx, -nz, -limit)]
            split = [part for part in split if len(part) > 3 and area(part) > 1]
            if len(split) < 2:
                continue
            total = sum(b[2]*b[3] for b in map(box, split))
            if total < .92*best:
                best, parts = total, split
    if not parts:
        return [ring]
    return [p for part in parts for p in pieces(part, depth+1, detailed)]


def extract(name, cache):
    lon, lat = RESORTS[name]
    scale = 111320 * math.cos(math.radians(lat))
    network = json.loads((DATA / f'{name}.json').read_bytes())
    # Index nearby piste and lift vertices, including samples along long spans.
    grid = {}
    for line in network['pistes'] + network['lifts']:
        for (x, z), (u, v) in zip(line['points'], line['points'][1:]):
            n = max(1, math.ceil(math.hypot(u-x, v-z)/80))
            for i in range(n+1):
                a, b = x+(u-x)*i/n, z+(v-z)*i/n
                grid.setdefault((a//650, b//650), []).append((a, b))
    result = []
    for feature in buildings(name, cache):
        props = feature['properties']
        if props['etat_de_l_objet'] != 'En service':
            continue
        h = props['hauteur'] or 3*(props['nombre_d_etages'] or 2)
        if not 2.5 <= h <= 70:
            continue
        for polygon in feature['geometry']['coordinates']:
            rings = [[(round((a-lon)*scale, 2), round((lat-b)*111320, 2))
                      for a, b, *_ in ring] for ring in polygon]
            ring = rings[0]
            x, z, w, d, _ = box(ring)
            # A route sample is at most 40 m along the line from its closest
            # point. Keep the surveyed outline throughout the playable corridor.
            radius = math.hypot(w, d)/2 + 40 + 32
            detailed = any((u-x)**2 + (v-z)**2 <= radius**2
                           for i in (-1, 0, 1) for j in (-1, 0, 1)
                           for u, v in grid.get((x//650+i, z//650+j), []))
            for part in ([ring] if len(rings) > 1 else pieces(ring, detailed=detailed)):
                x, z, w, d, angle = box(part)
                if d < 3.5 or w*d < 30:
                    continue
                if any((u-x)**2 + (v-z)**2 <= 650**2 for i in (-1, 0, 1) for j in (-1, 0, 1)
                       for u, v in grid.get((x//650+i, z//650+j), [])):
                    row = [round(x, 1), round(z, 1), round(w, 1), round(d, 1),
                           round(angle, 4), round(h, 1)]
                    if detailed:
                        row.append([r[:-1] for r in [part, *rings[1:]]])
                    result.append(row)
    return sorted(result)


if __name__ == '__main__':
    for resort in RESORTS:
        rows = extract(resort, Path(sys.argv[1]))
        (DATA / f'{resort}-buildings.json').write_text(json.dumps(rows, separators=(',', ':'))+'\n')
        print(resort, len(rows))
