# Mountain restaurants and après-ski bars

The venue data comes from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). It was retrieved through the [Overpass API](https://overpass-api.de/) on 14 December 2026. Keep the credit and share modified extracts under the same license.

| Extract | Venues | Bar or party tags | Placed from extract |
| --- | ---: | ---: | ---: |
| [Tignes](dist/data/tignes-venues.json) | 71 | 15 | 56 |
| [Les Arcs](dist/data/les-arcs-venues.json) | 100 | 11 | 82 |

The Tignes venue snapshot predates the map extension. It includes La Folie Douce but covers only part of Val d’Isère. La Fruitière shares its surveyed building with La Folie Douce, so the game shows one sign there.

Each row contains `[x, z, kind, name]`, in metres in the [terrain grid](ELEVATION.md). `kind` is `food` for `amenity=restaurant`, `cafe` and `fast_food`, and `party` for `bar`, `pub`, `nightclub` and `biergarten`. La Folie Douce is mapped as a restaurant but is known for its terrace party, so it is the one name-based exception (`APRES` in the extractor). The extract keeps named venues within 250 m of a mapped piste or lift. A venue mapped twice within 12 m keeps its first name.

## In the game

Most venues sit inside a building from the [IGN extract](BUILDINGS.md). That building gets the sign and the terrace. Buildings that touch a piste, a lift line or a lift station are cleared to keep the routes open (see [BUILDINGS.md](BUILDINGS.md)). A venue in a cleared building, such as Le Panoramic at the top of the Grande Motte, gets a 12 × 9 m chalet on the nearest clear spot within 120 m. Neighbours share that chalet. Each building shows one venue, so some village restaurants that share a building with another venue are not drawn. Opening hours, menus and prices aren't modelled.

Ordinary terraces go on the wall facing down the slope when there is room. They need open snow, no more than 2.5 m of fall across the deck, and no piste, lift, lake or building in the way. Restaurants and bars get parasols, tables, deckchairs and a ski rack. The game treats the extract’s `party` category as a bar unless the venue is one of the outdoor DJ sites below.

## Outdoor après-ski

The four dance floors were checked against the operators’ and resorts’ descriptions. Map positions for both Folie Douce sites and L’Arpette come from the extracts above. The Tignes directory supplies one extra venue, bringing the totals to 57 venues on the Tignes – Val d’Isère map and 82 in Les Arcs, excluding park lodges.

| Resort | Venue and reference | Location in the game |
| --- | --- | --- |
| Tignes | [Cocorico](https://en.tignes.net/resort-guide/directory/going-out-in-tignes/bars-tignes/cocorico-apres-ski) | The Val Claret snow front at the foot of the Grande Motte funicular. The directory map gives 45.452236° N, 6.897982° E. |
| Val d’Isère | [La Folie Douce Val d’Isère](https://www.lafoliedouce.com/fr/val-isere-spectacle-apres-ski-clubbing.html) | In the courtyard about 45 m southeast of the Daille gondola’s upper station. |
| Les Arcs | [La Folie Douce Les Arcs](https://www.lafoliedouce.com/en/apres-ski-clubbing-les-arcs.html) | Arc 1800 near the Villards gondola. |
| Les Arcs | [L’Arpette](https://www.lesarcs.com/nl/verblijven/alle-winkels-en-restaurants/larpette) | Beside the Arpette run near the snow park. |

These are simulated performances with original music. A party is always in progress in the game. There is no live schedule or opening information. The 10 × 6 m stages, signage and crowds are artistic approximations. The decks sit within 40 m of the venue coordinates on the side of each building that leaves the runs, lifts and water clear. The decks block passing skiers. Choose an après-ski pin to start on snow facing the DJ. Music fades with distance from the deck and is silent beyond 240 m.

## Rebuild

Run these commands from the repository root with the [piste and lift extracts](MAPS.md) in place.

```sh
cache="$(mktemp -d)"
python3 -B tools/venues.py "$cache"
```

The script uses Python's standard library. It makes one Overpass request per resort, using the bounding boxes from `buildings.py`, and caches the responses in the supplied directory. Reuse the directory for an identical rebuild. Overpass sheds load with 429 and 50x responses, so the script waits and retries up to three times. OpenStreetMap changes daily, so a fresh export will differ. Review the printed counts before replacing a snapshot.
