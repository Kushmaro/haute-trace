"""Extract the game networks from OpenSkiData GeoJSON. See MAPS.md."""

import json
import math
import re
import sys
from pathlib import Path
from elevation import DATA, EAST, RESORTS


def features(source):
    # The export puts one complete feature per line. Avoid loading the world.
    with source.open() as stream:
        for line in stream:
            if re.search(r'\[(?:6\.[789]|7\.0)\d*,45\.[456]', line[:120]):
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
                if "Tignes - Val d'Isère" not in areas:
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
                name = re.sub(r'^T(?:SD|SF|S|CD|KD|KE)\d* (des )?', '', name)
                kind = 'lifts'
                obj = dict(type=props['liftType'])
                # This chair crosses a ridge between two downhill basins.
                if name == 'Leissières' and props.get('oneway') is False:
                    obj['bidirectional'] = True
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
            assert all(-8800 < x < EAST[resort] - 200 and abs(z) < 8800 for x, z in points)
            obj.update(name=name, points=points, sources=[s['id'] for s in props['sources']])
            # Use the resort's published name and piste colour (MAPS.md).
            if 'way/23140103' in obj['sources']:
                obj['name'] = 'Fontaine Froide'
            if 'way/211929053' in obj['sources']:
                obj['level'] = 'intermediate'
            # Keep original Tignes indices by sorting east of the old cutoff last.
            extension = resort == 'tignes' and min(p[0] for p in coords) > 6.928
            obj['order'] = (extension, -coords[0][2], -len(points))
            result[kind].append(obj)
    for k in ['pistes', 'lifts', 'areas']:
        result[k].sort(key=lambda obj: obj.pop('order'))
    # Funival's tunnel portal splits its OSM ways but isn't a station.
    funival = [lift for lift in result['lifts'] if lift['name'] == 'Funival']
    if len(funival) == 2:
        upper, lower = funival  # descending base elevation
        assert lower['points'][-1] == upper['points'][0]
        lower['portalIndex'] = len(lower['points']) - 1
        lower['points'].extend(upper['points'][1:])
        lower['sources'].extend(upper['sources'])
        result['lifts'].remove(upper)
    return result


if __name__ == '__main__':
    DATA.mkdir(exist_ok=True, parents=True)
    for key in sys.argv[2:] or RESORTS:
        network_data = network(key, Path(sys.argv[1]))
        (DATA / (key+'.json')).write_text(json.dumps(network_data, ensure_ascii=False, separators=(',', ':'))+'\n')
        print(key, {k: len(v) for k, v in network_data.items() if k != 'origin'})
