# Lake outlines

The [lake extract](dist/data/lakes.json) combines shorelines from [BD TOPO® by IGN France](https://www.data.gouv.fr/datasets/bd-topo-r) with heights from the game's [IGN RGE ALTI® grids](ELEVATION.md). Both sources are available under the [Etalab Open Licence 2.0](https://github.com/etalab/licence-ouverte/blob/master/open-licence.md). Retain the IGN attribution and retrieval date when reusing the data.

On 14 December 2026 the IGN Géoplateforme WFS returned 479 water features for Tignes and 239 for Les Arcs. The layer is [BDTOPO_V3 surface hydrographique](https://geoservices.ign.fr/sites/default/files/2025-01/DC_BDTOPO_3-4.pdf#page=145). We kept named permanent lakes and dam reservoirs of at least 3,000 m² with their entire outer rings inside the playable bounds. This gives 19 polygons in the Tignes grid and 11 in the Les Arcs grid. Both grids extend beyond resort boundaries.

The extractor projects the outer rings into local metres, rounds each coordinate to 0.1 m and omits the duplicate closing point. Small islands are omitted. The height field in the extract records the median elevation of the terrain samples inside the outline. For example, the game grid puts Lac du Chevril at 1,778 m and Lac de Tignes at 2,085 m. The 3D view samples the shores on a 10 m grid and shades the existing terrain. It depicts [Lac de Tignes in winter](https://www.tignes.net/decouvrir/la-station/le-lac-de-tignes). Reservoir levels, ice and snow cover vary in reality.

## Rebuild

Run the following from the repository root with the elevation grids in place. The live service can return different shorelines after a survey update.

```sh
folder="$(mktemp -d)"
base='https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:surface_hydrographique&SRSNAME=CRS:84&OUTPUTFORMAT=application/json'
curl --fail --compressed "$base&BBOX=6.789,45.382,7.011,45.538,CRS:84" --output "$folder/haute-lakes-tignes.json"
curl --fail --compressed "$base&BBOX=6.699,45.487,6.921,45.643,CRS:84" --output "$folder/haute-lakes-les-arcs.json"
python3 -B tools/lakes.py "$folder"
```
