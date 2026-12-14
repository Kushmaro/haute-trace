# Village buildings

The building data derives from [BD TOPO® by IGN France](https://www.data.gouv.fr/datasets/bd-topo-r), retrieved on 14 December 2026 under the [Etalab Open Licence 2.0](https://github.com/etalab/licence-ouverte/blob/master/open-licence.md). Retain the source and retrieval date when redistributing these extracts.

| Extract | Building sections | Sections with IGN outlines | Sections with fitted rectangles |
| --- | ---: | ---: | ---: |
| [Tignes](dist/data/tignes-buildings.json) | 819 | 383 | 436 |
| [Les Arcs](dist/data/les-arcs-buildings.json) | 2,571 | 825 | 1,746 |

Each row contains `[x, z, width, depth, angle, height, rings?]`. Distances are in metres in the [terrain grid](ELEVATION.md). The angle is a rotation around the positive y axis in radians. The width runs along `(cos(angle), -sin(angle))` in the x–z plane. The optional last field holds the exterior outline followed by any courtyards. Each ring contains pairs of `[x, z]` coordinates with an implicit closing edge.

Near pistes and lifts the map, 3D walls and collision checks use the same IGN outlines. The extractor keeps outlines within at least 32 m of the network. It can split blocks over 100 m long into sections to follow sloping ground. Blocks with courtyards stay intact. Farther away, buildings use fitted rectangles, split up to four times to approximate irregular footprints. Several sections can belong to one building.

IGN's `hauteur` supplies the height when available. Missing heights use 3 m per reported floor or 6 m if no floor count is available. The game models the roofs and façades. The map shows the source extract. The 3D view omits sections with less than 1.5 m of clearance at a piste centreline or boarding spot, 8 m at a lift line or 9 m at a terminal. Carpets and rope tows use 3 m and 5 m respectively. These margins are gameplay choices.

## Acceptance criteria

- Preserve all 19 mapped sections in the Arc 1950 village test area. Le Hameau des Oursons must cover its pin and both wings must remain solid. Keep the gap between them and open courtyards clear.
- Keep a continuous lane along every mapped piste and clear boarding and exit points at every lift. A building may sit inside a piste's estimated width. End grooming and edge markers before its wall on that side and keep the opposite side open.
- Keep the chase camera and Go to friend on the rider's side of nearby walls. Check nine distinct, clear race positions for each mapped start and offered finish.
- In the Les Arcs map, tap the pink pin at mountain and village zoom and confirm both select Marmottes. Check the hotel name from the lift and ski through Rue de la Piste des Étoiles.

Run `node --test tests/*.test.mjs` for geometry, placement and lift checks. Verify the last item in the browser.

## Rebuild

Run these commands from the repository root with the [piste and lift extracts](MAPS.md) in place.

```sh
cache="$(mktemp -d)"
python3 -B tools/buildings.py "$cache"
```

The script uses Python's standard library to request `BDTOPO_V3:batiment` from [IGN's WFS service](https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetCapabilities) in EPSG 4326. It caches the GeoJSON pages in the supplied directory. Reuse that directory for an identical rebuild with the same game network. A fresh export may change as IGN revises the data.

The extract keeps buildings in service within approximately 650 m of a mapped route or lift. The filter samples segments at intervals of at most 80 m. It excludes sections with a bounding rectangle under 30 m² or narrower than 3.5 m, and heights outside the 2.5–70 m range.
