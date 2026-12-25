"""Extract selected community tracks independently of ski-area membership. See MAPS.md."""

import json
import math
import sys
from pathlib import Path
from trails import DATA, RESORTS, features

# Select individual ways, not names. Cugnaï has a marked namesake, Pays
# Désert has two variants and the Col de la Chal relation includes the ascent.
ROUTES = {
    'tignes': {
        256863936: 'Vallons de la Sache',
        245660040: 'Anciens téléskis de Grande Balme',
        52876754: 'Les Grands Vallons',
        52876760: 'Envers de Cugnaï',
        56681460: 'Vallée Perdue',
        1484652450: 'Pays Désert',
        228825819: 'Couloir de la Table d’orientation',
    },
    'les-arcs': {
        1101226944: 'Col de la Chal',
        220869851: 'Vers Crêtes',
    }
}


def extract(source):
    ways = {}
    wanted = {f'way/{n}' for routes in ROUTES.values() for n in routes}
    for feature in features(source):
        props = feature['properties']
        ids = [s['id'] for s in props['sources']]
        if len(ids) == 1 and ids[0] in wanted:
            assert ids[0] not in ways
            ways[ids[0]] = feature

    result = {}
    for key, routes in ROUTES.items():
        lon, lat = RESORTS[key]
        result[key] = []
        for number, name in routes.items():
            source_id = f'way/{number}'
            feature = ways[source_id]
            props, geo = feature['properties'], feature['geometry']
            assert geo['type'] == 'LineString' and props['status'] == 'operating'
            tour = number == 1101226944
            if tour:
                assert 'skitour' in props['uses']
            else:
                assert 'downhill' in props['uses'] and props['difficulty'] == 'freeride'
            # Start on a surveyed vertex past the rocky or uphill game run-in.
            first = {256863936: 1, 52876754: 8, 220869851: 2}.get(number, 0)
            coords = geo['coordinates'][first:]
            assert coords[0][2] > coords[-1][2]
            points = [[round((u-lon)*111320*math.cos(math.radians(lat)), 2),
                       round((lat-v)*111320, 2)] for u, v, _ in coords]
            result[key].append(dict(name=name, sources=[source_id], points=points,
                                    kind='Ski tour descent' if tour else 'Off-piste'))
    return result


if __name__ == '__main__':
    data = extract(Path(sys.argv[1]) / 'runs.geojson')
    (DATA / 'off-piste.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
