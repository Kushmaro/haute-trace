# Mountain restaurants and après-ski bars

The venue data comes from [OpenStreetMap](https://www.openstreetmap.org/copyright), © OpenStreetMap contributors, under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). It was retrieved through the [Overpass API](https://overpass-api.de/) on 14 December 2026. Keep the credit and share modified extracts under the same license.

| Extract | Venues | Après-ski | Placed in game |
| --- | ---: | ---: | ---: |
| [Tignes](dist/data/tignes-venues.json) | 71 | 15 | 57 |
| [Les Arcs](dist/data/les-arcs-venues.json) | 100 | 11 | 82 |

Each row contains `[x, z, kind, name]`, in metres in the [terrain grid](ELEVATION.md). `kind` is `food` for `amenity=restaurant`, `cafe` and `fast_food`, and `party` for `bar`, `pub`, `nightclub` and `biergarten`. La Folie Douce is mapped as a restaurant but is known for its terrace party, so it is the one name-based exception (`APRES` in the extractor). The extract keeps named venues within 250 m of a mapped piste or lift. A venue mapped twice within 12 m keeps its first name.

## In the game

Most venues sit inside a building from the [IGN extract](BUILDINGS.md). That building gets the sign and the terrace. Buildings that touch a piste, a lift line or a lift station are cleared to keep the routes open (see [BUILDINGS.md](BUILDINGS.md)). A venue in a cleared building, such as Le Panoramic at the top of the Grande Motte, gets a 12 × 9 m chalet on the nearest clear spot within 120 m. Neighbours share that chalet. Each building shows one venue, so some village restaurants that share a building with another venue are not drawn. Opening hours, menus and prices aren't modelled.

Terraces go on the wall facing down the slope when there is room. A terrace needs open snow, no more than 2.5 m of fall across the deck, and no piste, lift, lake or building in the way. Restaurants get parasols, tables, deckchairs and a ski rack. Bars get a DJ booth, speakers, string lights and a dancing crowd, and their music grows louder as you ski closer.

## Rebuild

Run these commands from the repository root with the [piste and lift extracts](MAPS.md) in place.

```sh
cache="$(mktemp -d)"
python3 -B tools/venues.py "$cache"
```

The script uses Python's standard library. It makes one Overpass request per resort, using the bounding boxes from `buildings.py`, and caches the responses in the supplied directory. Reuse the directory for an identical rebuild. Overpass sheds load with 429 and 50x responses, so the script waits and retries up to three times. OpenStreetMap changes daily, so a fresh export will differ. Review the printed counts before replacing a snapshot.
