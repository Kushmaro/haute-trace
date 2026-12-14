"""Extract the game networks from OpenSkiData GeoJSON. See MAPS.md."""

import json
import math
import re
import sys
from pathlib import Path
from elevation import DATA, RESORTS


def features(source):
    # The export puts one complete feature per line. Avoid loading the world.
    with source.open() as stream:
        for line in stream:
            if re.search(r'\[6\.[789]\d*,45\.[456]', line[:120]):
                yield json.loads(line.strip().rstrip(','))


def network(resort, source):
    lon, lat = RESORTS[resort]
    result = dict(origin=[lon, lat], pistes=[], lifts=[], areas=[])
    for dataset in ['runs', 'lifts']:
        for feature in features(source / (dataset + '.geojson')):
            props, geo = feature['properties'], feature['geometry']
            if props['status'] != 'operating':
                continue
            polygon = geo['type'] == 'Polygon'
            coords = geo['coordinates'][0] if polygon else geo['coordinates']
            areas = [f['properties']['name'] for f in props['skiAreas']]
            x, y, h = coords[0]
            if resort == 'tignes':
                if "Tignes - Val d'Isère" not in areas or min(p[0] for p in coords) > 6.928:
                    continue
            elif not ('Les Arcs' in areas or 'Paradiski' in areas and 6.746 < x < 6.89 and 45.51 < y < 45.625):
                continue
            if geo['type'] not in ['LineString', 'Polygon']:
                continue
            name = props['name'] or ''
            if dataset == 'lifts':
                # Exclude railway passing loops and the connection out to La Plagne.
                if name.startswith('Vanoise Express') or name == 'Funiculaire 1' or (
                    name == 'Funiculaire Perce-Neige' and len(coords) == 10):
                    continue
                name = re.sub(r'^T(?:SD|SF|CD|KD|KE)\d* (des )?', '', name)
                kind = 'lifts'
                obj = dict(type=props['liftType'])
            else:
                if not set(props['uses']).intersection(['downhill', 'connection', 'snow_park']):
                    continue
                kind = 'areas' if polygon else 'pistes'
                obj = dict(level=props['difficulty'] or 'easy')
                if props.get('grooming') in ('backcountry', 'mogul'):
                    obj['surface'] = props['grooming']
            if not polygon and (coords[-1][2] > h) != (kind == 'lifts'):
                coords.reverse()
            points = [[round((u-lon)*111320*math.cos(math.radians(lat)), 2),
                       round((lat-v)*111320, 2)] for u, v, _ in coords]
            assert max(abs(value) for pair in points for value in pair) < 8800
            obj.update(name=name, points=points, sources=[s['id'] for s in props['sources']])
            obj['start'] = coords[0][2]
            result[kind].append(obj)
    for k in ['pistes', 'lifts', 'areas']:
        result[k].sort(key=lambda obj: (-obj.pop('start'), -len(obj['points'])))
    return result


if __name__ == '__main__':
    DATA.mkdir(exist_ok=True, parents=True)
    for key in RESORTS:
        network_data = network(key, Path(sys.argv[1]))
        (DATA / (key+'.json')).write_text(json.dumps(network_data, ensure_ascii=False, separators=(',', ':'))+'\n')
        print(key, {k: len(v) for k, v in network_data.items() if k != 'origin'})
