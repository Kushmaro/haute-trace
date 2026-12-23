# Terrain data

The two elevation grids derive from [RGE ALTI® by IGN France](https://www.data.gouv.fr/datasets/rge-alti-r), available under the [Etalab Open Licence 2.0](https://github.com/etalab/licence-ouverte/blob/master/open-licence.md). IGN lists 1 October 2026 as the catalog update and says updates to the underlying model stopped in 2024. We retrieved the Les Arcs heights on 14 December 2026 and the Tignes – Val d’Isère heights on 24 December 2026. Preserve the linked IGN credit when redistributing these grids.

The source combines surveys with varying accuracy and 1 m or 5 m grid spacing. Our game samples the terrain every 20 m and rounds heights to whole metres. Steep ridges, small features and glacier surfaces can differ from conditions on the mountain. These grids are for gameplay only.

| File in `dist/data` | Origin longitude | Origin latitude | Elevation range |
| --- | ---: | ---: | ---: |
| `tignes-elevation.bin` | 6.900° E | 45.460° N | 1,370–3,850 m |
| `les-arcs-elevation.bin` | 6.810° E | 45.565° N | 697–3,774 m |

The [natural terrain layer](dist/terrain-features.js) adds simulated rollers, side hits, banks and mogul fields. They share a height function between rendering and board contact. Near the rider, those patches use 1 m mesh spacing. The underlying survey remains at 20 m spacing. The locations and snow profiles are gameplay choices, including the opening sequences on Double M and Aiguille Rouge.

Both files contain signed little-endian 16-bit heights in metres, with no header. The northwest sample is at (−9,000, −9,000) m. Rows increase southward to +9,000 m. Columns increase eastward to +9,000 m at Les Arcs (901 × 901 samples) and +15,000 m at Tignes – Val d’Isère (1,201 × 901). The extra 300 columns cover the eastern slopes and the Pissaillas glacier. In the far northeast, beyond all mapped routes, IGN has no data for a 238 × 75 sample rectangle. The backdrop repeats the nearest surveyed row there.

For longitude and latitude in degrees, the local coordinates are

```text
x = (longitude - originLongitude) * 111320 * cos(originLatitude * π / 180)
z = (originLatitude - latitude) * 111320
column = (x + 9000) / 20
row = (z + 9000) / 20
```

Run `python3 tools/elevation.py` from the repository root to regenerate the two files. The script uses the Python standard library and [IGN's raster WMS](https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities). It requests layer `ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES` in `IGNF:WGS84G` with the normal style and 32-bit BIL output. Half-cell padding places pixel centers on the game grid. The script checks the size and elevation range before writing each file.
