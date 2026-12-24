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

## Lighting on snow and rock

The two `{resort}-relief.webp` files store lighting data in linear channels. Red measures visible skylight, green measures direct sunlight after ridge shadowing and blue estimates exposed rock from slope and curvature. The calculation uses an independent 5 m sample of IGN RGE ALTI® from 24 December 2026. Each 10 m texel averages four samples. The shader blends in this detail beyond the rider's immediate surroundings. It leaves board contact and navigation on the existing terrain.

Run `uv run --with numpy --with scipy --with pillow python tools/relief.py` from the repository root to regenerate both maps. Keep the sun bearings in that script aligned with `dist/view.js`. The two strips per resort share a boundary between pixels. Each pixel is centred half a step from the boundary.

## Woodlands

The tree cover layer is derived from [ESA WorldCover 10 m 2021 v200](https://doi.org/10.5281/zenodo.7254221) by Zanaga et al. (2022), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [credits](dist/data/alps.txt) are included in the game. The map describes the fraction of trees across an area. Individual trees and their snow cover are simulated, and the game keeps runs clear.

Download the [N45E006 Map tile](https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N45E006_Map.tif) and run `uv run --with numpy --with tifffile --with imagecodecs python tools/woodland.py ESA_WorldCover_10m_2021_v200_N45E006_Map.tif`. The conversion samples the tree class on a 5 m grid and averages it over each 20 m cell between elevation samples. The files `{resort}-woodland.bin` pack four cells per byte from west to east, starting with the low two bits. Rows run from north to south.

## The Alpine horizon

Free Ride surrounds the local surveys with a single [Copernicus GLO-30](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) elevation grid for the French–Italian Alps. Both worlds use the same physical summits, projected from their respective map centres. The playing surface and the physics still use the local IGN data.

[The terrain credit and liability notice](dist/data/alps.txt) accompany the distributed grid. Preserve them with copies of the game.

| Property | Value |
| --- | --- |
| File | `dist/data/alps.bin`, unsigned little-endian 16-bit heights in metres |
| Grid | 1,025 × 1,025 points at 100 m spacing, rows running south |
| Centre | 6.91° E, 45.51° N, at column 512 and row 512 |
| Source | GLO-30 cells N45 E006 and N45 E007, downloaded 24 December 2026 |

The [renderer](dist/horizon.js) joins the outer mesh to the local tiles at 8 km from the centre tile along each axis. The mesh spacing progresses from 100 to 200 to 400 m. It ends at 48 km on desktop or 40 km on touch devices. Haze softens the boundary where the grid ends sooner. Relief at this distance is approximate. Snow, cliff exposure and shadows are simulated. The illustrated panorama remains available for Arcade and as a fallback if the distant terrain fails to load.

The [renderer](dist/horizon.js) also reads `dist/data/alps-relief.webp`, a 2,048 × 2,048 light field with a 32 m spacing centred on the same point. Its channels store simulated reflected light from the sky, daytime sun and evening sun. This keeps small cliff faces and shaded gullies visible beyond the 8 km seam. It fades into the coarser elevation shading near the edge of the light field. The mesh remains usable if this image is unavailable.

From the repository root, run `uv run --with numpy --with scipy --with pillow --with tifffile --with imagecodecs python tools/alps.py` to rebuild both files from the two [Copernicus GeoTIFFs on AWS](https://registry.opendata.aws/copernicus-dem/). The elevation conversion combines a local mean with a smaller contribution from the highest sampled point to preserve narrow ridgelines.
