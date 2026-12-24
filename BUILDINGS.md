# Village buildings

The building data derives from [BD TOPO® by IGN France](https://www.data.gouv.fr/datasets/bd-topo-r) under the [Etalab Open Licence 2.0](https://github.com/etalab/licence-ouverte/blob/master/open-licence.md). We retrieved the Les Arcs data on 14 December 2026 and the Tignes – Val d’Isère data on 24 December 2026. Retain the source and retrieval date when redistributing these extracts.

| Extract | Building sections | Sections with IGN outlines | Sections with fitted rectangles |
| --- | ---: | ---: | ---: |
| [Tignes – Val d’Isère](dist/data/tignes-buildings.json) | 1,908 | 696 | 1,212 |
| [Les Arcs](dist/data/les-arcs-buildings.json) | 2,571 | 825 | 1,746 |

The Tignes extract includes the shared mountain and the villages of La Daille, Val d’Isère, Le Laisinant and Le Fornet.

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

## Village landmarks

The five models in [landmarks.blend](models/blend/landmarks.blend) use the existing building texture sheet. Rebuild them with `models/build.sh landmarks`. Run `node --test tests/landmarks.test.mjs` to check the exported meshes against the village footprints.

The original IGN sections still determine collisions and map outlines. Coordinates below are local metres. The three churches replace the corresponding generic façades. At Arc 1950 the clock tower and dormers attach to existing walls. The architecture is an interpretation based on photographs and mapped outlines. Heights, colours, window spacing and roof details are approximate. Clock faces are decorative.

| Landmark | Anchor (x, z) | References |
| --- | --- | --- |
| Place de l’Horloge, Arc 1950 | 1393.35, −821.78 | [Les Arcs](https://www.lesarcs.com/en/events/all-events/christmas-arc-1950), [village plan](https://www.1st-lifts.com/wp-content/uploads/2017/01/Plan_1950_ss_rep_hd.pdf), [Bourg-Saint-Maurice planning report, p. 141](https://data.geopf.fr/annexes/gpu/documents/DU_73054/c0537f1ab1054e7b003f283de613a4b9/73054_orientations_amenagement_20251020.pdf#page=141) |
| Le Hameau des Oursons, Arc 1950 | 1223.8, −924.9 | [Les Arcs](https://www.lesarcs.com/fr/tous-les-hebergements/le-hameau-des-oursons), [Alpage Collection](https://www.alpage-collection.com/nos-residences/le-hameau-des-oursons/) |
| Saint-Jacques-d’Assyrie, Tignes 1800 | 2049.2, −4049.6 | [Haute Tarentaise](https://www.hautetarentaise.fr/apidae/178136/5368-eglise-saint-jacques-d-assyrie.htm), [Tignes heritage guide](https://www.tignes.net/decouvrir/la-station/decouverte-de-tignes) |
| La Transfiguration, Tignes Le Lac | 736.4, −1004.1 | [Tignes heritage guide](https://www.tignes.net/decouvrir/la-station/decouverte-de-tignes), [church and separate campanile](https://www.schnablova.net/Sakralni%20architektura/Francie/Rhona/Tignes.html) |
| Saint-Bernard-de-Menthon, Val d’Isère | 6362.5, 1355.6 | [Fondation Facim](https://www.fondation-facim.fr/sommes/eglise-saint-bernard-menthon), [Haute Tarentaise](https://www.hautetarentaise.fr/apidae/178140/5368-eglise-saint-bernard-de-menthon.htm), [exterior views](https://www.schnablova.net/Sakralni%20architektura/Francie/Rhona/ValDIsereBernard.html) |

Placement was checked against [IGN France BD ORTHO®](https://www.data.gouv.fr/datasets/bd-ortho-r) on 23 December 2026 under the [Etalab Open Licence 2.0](https://github.com/etalab/licence-ouverte/blob/master/open-licence.md). Inspect the aerial views of [Arc 1950](https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ORTHOIMAGERY.ORTHOPHOTOS&STYLES=normal&CRS=IGNF:WGS84G&BBOX=6.8248842,45.5717373,6.8284769,45.5742526&WIDTH=1080&HEIGHT=1080&FORMAT=image/jpeg), [the square](https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ORTHOIMAGERY.ORTHOPHOTOS&STYLES=normal&CRS=IGNF:WGS84G&BBOX=6.8268345,45.5720877,6.8281946,45.5730399&WIDTH=1080&HEIGHT=1080&FORMAT=image/jpeg), [Les Boisses](https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ORTHOIMAGERY.ORTHOPHOTOS&STYLES=normal&CRS=IGNF:WGS84G&BBOX=6.9254865,45.4958157,6.9270233,45.4968936&WIDTH=1080&HEIGHT=1080&FORMAT=image/jpeg) and [Le Lac](https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ORTHOIMAGERY.ORTHOPHOTOS&STYLES=normal&CRS=IGNF:WGS84G&BBOX=6.9085937,45.4684890,6.9102586,45.4696568&WIDTH=1080&HEIGHT=1080&FORMAT=image/jpeg). The game ships no aerial images.

The [Val d’Isère aerial](https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ORTHOIMAGERY.ORTHOPHOTOS&STYLES=normal&CRS=IGNF:WGS84G&BBOX=6.9808818,45.4473132,6.9822393,45.4482654&WIDTH=1080&HEIGHT=1080&FORMAT=image/jpeg) was checked on 24 December 2026. Saint-Bernard uses three adjoining map sections from IGN building `batiment.24643183`. Its southwest bell tower has a clock facing the lane, paired arches and an octagonal masonry spire. The snow-covered courtyard wall follows the collision boundary behind the tower.
