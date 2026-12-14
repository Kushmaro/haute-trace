# Village buildings

The building data derives from [BD TOPO® by IGN France](https://www.data.gouv.fr/datasets/bd-topo-r), retrieved on 14 December 2026 under the [Etalab Open Licence 2.0](https://github.com/etalab/licence-ouverte/blob/master/open-licence.md). Retain the source and retrieval date when redistributing these extracts.

| Extract | Fitted rectangles | Heights from IGN | Estimated heights |
| --- | ---: | ---: | ---: |
| [Tignes](dist/data/tignes-buildings.json) | 670 | 668 | 2 |
| [Les Arcs](dist/data/les-arcs-buildings.json) | 2,214 | 2,197 | 17 |

Each row contains `[x, z, width, depth, angle, height]`. Distances are in metres in the [terrain grid](ELEVATION.md). The angle is a rotation around the positive y axis in radians. The width runs along `(cos(angle), -sin(angle))` in the x–z plane.

The extractor fits a rectangle along the footprint edge that gives the smallest enclosing area. Courtyards and wings are simplified. IGN's `hauteur` supplies the height when available. Missing heights use 3 m per reported floor or 6 m if no floor count is available. The game models the roofs and façades. A building may be omitted to keep a route clear.

## Rebuild

Run these commands from the repository root with the [piste and lift extracts](MAPS.md) in place.

```sh
cache="$(mktemp -d)"
python3 -B tools/buildings.py "$cache"
```

The script uses Python's standard library to request `BDTOPO_V3:batiment` from [IGN's WFS service](https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetCapabilities) in EPSG 4326. It caches the GeoJSON pages in the supplied directory. Reuse that directory for an identical rebuild with the same game network. A fresh export may change as IGN revises the data.

The extract keeps buildings in service within approximately 650 m of a mapped route or lift. The filter samples segments at intervals of at most 80 m. It excludes boxes under 30 m², narrower than 3.5 m, longer than 155 m, wider across the short side than 90 m or outside the 2.5–70 m height range.
