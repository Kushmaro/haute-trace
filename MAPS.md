# Pistes and lifts

The game ships two downloadable network extracts under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Keep the source credits and share modified databases under the same license.

| Network | Piste segments | Piste polygons | Lift lines | Official resort map |
| --- | ---: | ---: | ---: | --- |
| [Tignes – Val d’Isère](dist/data/tignes.json) | 377 | 73 | 81 | [Tignes](https://www.tignes.net/ski/domaine-skiable/plan-des-pistes) and [Val d’Isère](https://www.valdisere.com/live/plan-des-pistes/) |
| [Les Arcs](dist/data/les-arcs.json) | 476 | 83 | 75 | [Les Arcs – Peisey-Vallandry](https://www.lesarcs.com/fr/guide-pratique-les-arcs/domaines-et-remontees-mecaniques) |

Network data comes from [OpenSkiData](https://www.openskidata.org/) and [OpenSkiMap.org](https://openskimap.org/), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL), [Skimap.org](https://skimap.org/), [Who's On First](https://whosonfirst.org/) and © [Mapterhorn](https://mapterhorn.com/). The game renders elevations from a separate [IGN terrain grid](ELEVATION.md). The official resort maps above are references for comparison.

## What the counts mean

A single named piste may have several segments, branches and an area outline. Counts include connectors, snow parks, unnamed features and small lifts. The extractor selects the connected Tignes – Val d’Isère network and the Les Arcs sector of Paradiski, including Peisey-Vallandry. It skips selected rail passing loops and the Vanoise Express connection to La Plagne.

The Tignes and Val d’Isère tabs pan across one shared coordinate system. The game places the display boundary near the Tovière–Fresse ridge. The [operator](https://www.valdisere.ski/) describes the Tommeuses chair as a link via Tovière. The map shortcuts highlight Tovière with Creux and Tommeuses with Henri. The game also supports both directions on Leissières and joins the surface and tunnel ways of Funival into one ride.

The [Val d’Isère piste listing](https://www.valdisere.com/live/plan-des-pistes/) supplies the full Fontaine Froide lift name and red grade for Boarder X des Experts. Its gates and rollers and both P’tit Cross layouts are simulated along the mapped runs.

Village labels are anchored to nearby lift terminals. Arc 1950 is labelled at its centre. Le Hameau des Oursons uses the position of [OpenStreetMap way 963433193](https://www.openstreetmap.org/way/963433193). Zoom in to separate close labels. The extractor preserves `mogul` and `backcountry` grooming tags as `surface` on individual lines and polygons. These tags affect the snow texture and resistance. A piste can have several surfaces along its length.

The source's `operating` flag describes a facility's general status. The game has no live opening, snow or hazard feed. Coverage, grooming and difficulty tags can be incomplete. Use the resort maps for real-world trip planning.

## Off-piste tracks

The [nine purple tracks](dist/data/off-piste.json) use individual OpenStreetMap ways from the 23 December OpenSkiData export, under the same ODbL and credits as the networks above. The game draws them separately from the six simulated Powder starts. A `backcountry` grooming tag alone does not qualify a run for this layer. For example, [Les Arcs Natur’ pistes](https://www.lesarcs.com/fr/piste-natur) are marked runs.

| Area | Mapped sections and references |
| --- | --- |
| Tignes | [Vallons de la Sache](https://www.ucpa.com/blog/les-5-meilleurs-spots-de-horspiste-de-tignes) and the community-mapped [Anciens téléskis de Grande Balme](https://www.openstreetmap.org/way/245660040) |
| Val d’Isère | [Les Grands Vallons, Envers de Cugnaï, Vallée Perdue and Pays Désert](https://www.valdisere.com/en/experiences/off-piste-skiing-doing-it-the-right-way/) and [Couloir de la Table d’orientation](https://www.esfvaldisere.com/blog/meilleurs-itineraires-hors-piste/) |
| Les Arcs | [Col de la Chal](https://www.lesarcs.com/fr/sortie-hors-piste-en-famille-paradiski-haute-tarentaise) uses only the [ski-touring descent](https://www.openstreetmap.org/way/1101226944). [Vers Crêtes](https://www.openstreetmap.org/way/220869851) is a short community-mapped link. |

These references identify the areas. The game traces are approximate and may cover only part of an itinerary. The starts for Vallons de la Sache, Les Grands Vallons and Vers Crêtes skip the first 1, 8 and 2 source vertices respectively to clear simulated rocks or uphill terrain. Distance measures the displayed line in plan view. Vertical drop measures the difference between its endpoints on the 20 m height grid.

Use the tracks for game practice only. They cannot establish real-world access, snow cover or safety. Consult a local professional and the current avalanche bulletin before venturing off piste. See the guidance from [Tignes](https://en.tignes.net/skiing/ski-for-all/freeride-in-tignes/freeride-security), [Val d’Isère](https://www.valdisere.com/en/experiences/off-piste-skiing-doing-it-the-right-way/) and [Les Arcs](https://www.lesarcs.com/fr/decouvrir-les-arcs/les-actualites/securite-en-hors-piste).

## Signs and junctions

The [signs](dist/signposts.js) follow the marking conventions described by the [French Ministry of Sports](https://www.sports.gouv.fr/pratiquer-l-hiver-balisage-et-signalisation-697), [Tignes](https://en.tignes.net/skiing/safety/preventive-action) and [Les Arcs – Peisey-Vallandry](https://www.lesarcs-peiseyvallandry.com/fr/securite-des-pistes). The game infers locations from the piste network. It has no inventory of individual signs, nets or emergency markers.

Direction boards use shared vertices with at least two named downhill exits. The arrows compare the approach with the next 32 m of each branch. Where an unambiguous series of segments with the same name ends within 145 m of a village anchor or 65 m of a lift base, the board also names that destination. A sharp convergence can add a crossing warning and a short net if the shoulder is clear. Lift entrance boards use the station name and French lift code.

Round **SIM** discs count down towards the end of the mapped run, with gaps at obstacles and crowded junctions. Their numbers, the signs, and the simulated snow settings are for practising in the game only. Consult current resort information and actual piste markers on the mountain.

## Snow parks and boardercross

The mapped park boundaries, approach paths and boardercross routes come from the extracts above. The game places [freestyle features](dist/park-lines.js) inside those boundaries, with [course layouts](dist/boardercross.js) along the mapped bends. These game lines appear separately in the Pistes list. They do not change the source counts or downloaded data.

- **Tignes** — The [resort’s freestyle guide](https://www.tignes.net/ski/la-glisse-pour-tous/espaces-freestyle) puts XS and S by Grattalu and M and L by Col du Palet. The shapers move smaller tables and rails throughout winter. The [2019 shapers’ tour](https://www.youtube.com/watch?v=VIXWgPzLX8k) informed the three paired L/XL takeoffs, three red tables and rail lines. Three apparent earthworks on [IGN aerial imagery](https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=ORTHOIMAGERY.ORTHOPHOTOS&STYLES=normal&CRS=IGNF:WGS84G&BBOX=6.875666180343346,45.45218469277758,6.881429453419922,45.45443047071505&WIDTH=1800&HEIGHT=1000&FORMAT=image/jpeg) guided the expert line. Imagery © IGN France, consulted 23 December 2026, [Etalab Open Licence 2.0](https://github.com/etalab/licence-ouverte/blob/master/open-licence.md).
- **Les Arcs** — The two short Apocalypse Park segments lead to the mapped Snow Park. The game follows the [2026–27 resort guide](https://www.lesarcs.com/en/what-do-les-arcs/winter-activities-les-arcs/snowpark-les-arcs) for the timber tunnel, two three-jump lines, two box lines, a rail line and an expert hip, wall, rail and table sequence. The [separate SPARK listing](https://www.lesarcs.com/en/spark-snowpark-and-summerpark) describes a different jump count. The [Col de la Chal boardercross](https://www.lesarcs.com/fr/boardercross) uses gates, rollers and banked turns.

The viewing terraces represent the Chill Zone at Tignes and the [SPARK Chalet](https://www.lesarcs-peiseyvallandry.com/en/spark) at Les Arcs. Their locations are estimates using existing buildings beside the courses. The public descriptions do not establish the exact winter build. Jump heights, deck lengths, spacing, signs, tunnel dimensions, rail positions and individual boardercross obstacles are estimates fitted to the 20 m terrain grid. The game does not track daily changes.

## Fun slopes

Tignes has two free fun slopes that OpenStreetMap does not map: « Animaux super-héros » (bends, whoops and tunnels, from the top of the Bollin chairlift) and the Kästle race track (a parallel slalom, then tunnels and bells, at the foot of the Palafour chairlift at the bottom of the Anémone piste). The descriptions are from the resort's [fun areas page](https://en.tignes.net/skiing/ski-for-all/fun-areas), read on 14 December 2026. The resort publishes no plan of either, so [the game](dist/funslopes.js) draws each beside the real piste it runs along, from the real lift; the features' order and spacing are ours. They are added when the resort loads and are not part of `tignes.json`.

## Rebuild the extracts

Tignes – Val d’Isère uses OpenSkiData format `16.1.0` from the build completed on 23 December 2026 at 06:12 UTC. Les Arcs uses format `16.0.0` from 13 December 2026 at 23:51 UTC. Each OpenStreetMap snapshot is from 01:00 UTC that day. For identical output, use each build’s original `runs.geojson` and `lifts.geojson`. Pass `tignes` or `les-arcs` after the directory to rebuild a single network. The [published metadata](https://tiles.openskimap.org/metadata.json) and files change daily.

Run these commands from the project root for a fresh build. [OpenSkiData's download terms](https://www.openskidata.org/#downloads) allow automated downloads at most once per day. Reuse an existing local export when available. Allow about 1 GB of disk space.

```sh
export_dir="$(mktemp -d)"
curl --fail --location --compressed https://tiles.openskimap.org/metadata.json --output "$export_dir/meta.json"
curl --fail --location --compressed https://tiles.openskimap.org/geojson/runs.geojson --output "$export_dir/runs.geojson"
curl --fail --location --compressed https://tiles.openskimap.org/geojson/lifts.geojson --output "$export_dir/lifts.geojson"
python3 tools/trails.py "$export_dir"
python3 tools/off_piste.py "$export_dir"
```

[The extractor](tools/trails.py) uses the Python standard library. It expects one complete feature per line in the original GeoJSON layout. It uses endpoint elevations to orient pistes downhill and lifts uphill, keeps polygon exteriors, defaults missing difficulties to `easy`, shortens lift names and preserves upstream source IDs. Coordinates are local metres east and south of each file's `origin` longitude and latitude, rounded to two decimals. Check the printed counts against the table and review the network changes before replacing a snapshot.

## Lift details

Seat counts, bubbles and grips come from the OpenStreetMap ways behind each lift line. We retrieved them through the [Overpass API](https://overpass-api.de/) on 14 December 2026 for Les Arcs and 24 December 2026 for Tignes – Val d’Isère, © OpenStreetMap contributors (ODbL). For six chairs with missing tags, France’s CAIRN register supplies the seat counts and grip types for [Rosset](https://cairn.din.developpement-durable.gouv.fr/consultationInternet.do?d-3594431-p=12&method=Rechercher&noFamille=3), [Borsat, Glacier and Grand Pré](https://cairn.din.developpement-durable.gouv.fr/consultationInternet.do?d-3594431-p=13&method=Rechercher&noFamille=3) and [Rogoney and Village](https://cairn.din.developpement-durable.gouv.fr/consultationInternet.do?d-3594431-p=14&method=Rechercher&noFamille=3).

| Extract | Lifts with details | With seat counts |
| --- | ---: | ---: |
| [Tignes – Val d’Isère](dist/data/tignes-lift-details.json) | 56 | 50 |
| [Les Arcs](dist/data/les-arcs-lift-details.json) | 44 | 41 |

Each file maps a lift's source way (`way/…`, as in `sources`) to the `aerialway:occupancy`, `bubble`, `detachable`, `heating` and `capacity` tags it carries, as `seats`, `bubble`, `detachable`, `heating` and `capacity`. In the game a chair gets its real number of seats, a bubble when it has one and a smaller station and closer chairs when it is fixed-grip. A tram's cabin grows with its capacity. [Olympique](https://www.valdisere.ski/fr/coup-de-coeur-face-de-bellevarde) has circulating 30-person cabins on a three-rope system. The station signs use the French codes: TSD for a detachable chair, TSF for a fixed-grip one, TC for a gondola, TPH for a tram and TK for a drag lift. A chair with no tags is drawn as a detachable quad, and a gondola as an eight-seat cabin.

```sh
cache="$(mktemp -d)"
(cd tools && python3 -B lift_details.py "$cache")
```

The script reads the lift sources from the extracts above, makes one Overpass request per resort, caches each response in the supplied directory and retries when Overpass sheds load.
