# 3D models

The skier, snowboarder, trees, rocks, buildings, lifts, snow and distant mountains are made in Blender 5.3 from the Python scripts in `src/`. `build.sh` runs them and packs the result into `dist/models`, which is all the game loads (about 22 MB).

```sh
models/build.sh            # everything
models/build.sh trees      # one group, then repack
models/build.sh pack       # only repack
```

The groups are `riders`, `rocks`, `trees`, `buildings`, `landmarks`, `snow`, `park`, `lifts`, `spray` and `panorama`. The script needs Node.js and Blender. Set `BLENDER` if Blender isn't in `/Applications`.

## Inspect the models

Open `blend/rider_ski.blend`, `blend/rider_board.blend`, `blend/rider_wear.blend`, `blend/trees.blend`, `blend/rocks.blend` or `blend/lifts.blend` in Blender. Each opens with one full-detail mesh visible. In the Outliner, hide that mesh with the eye icon and show another, such as `station`, `chair_6` or `fir`. Select it and press Numpad . to frame it. Use Material Preview to see the jacket colours, lens coating and cut-out branches. For poses, show the rider’s `rig` and switch to Pose Mode.

The meshes share the same origin. The game packer exports all levels of detail, including hidden meshes. Keep the `tex/` directory beside `blend/` so Blender can find the linked maps.

## Change something

- **By hand.** Open a file in `blend/`, edit it, save it and run `models/build.sh pack`. Keep the object, material and bone names, because the game looks them up. Rebuilding that group from its script later overwrites your edit.
- **In the script.** Colours, sizes and shapes are near the top of each script. Run its group again.
- **A texture.** Edit the PNG in `tex/`, then run `models/build.sh pack`. To repack only the riders, run `blender -b -P models/src/pack.py -- rider`.

| Group | Scripts | Blender file | Used by |
| --- | --- | --- | --- |
| Riders | `rider_geo.py`, `rider_parts.py`, `rider_build.py`, `rider_wear.py` | `rider_ski`, `rider_board`, `rider_wear` | `dist/body.js`, `dist/clothes.js` |
| Rocks | `rocks.py` | `rocks` | `dist/landscape.js` |
| Trees | `trees.py` | `trees` | `dist/landscape.js` |
| Buildings | `tiles.py`, `build.py`, `hotels.py` | `buildings` | `dist/landscape.js`, `dist/facade.js` |
| Village landmarks | `landmarks.py` | `landmarks` | `dist/landmarks.js` |
| Lifts and stations | `lifts.py`, `terminal.py` | `lifts` | `dist/lifts.js` |
| Cliffs (buildings group) | `tiles.py` | textures only | `dist/alpine.js` |
| Snow | `snow.py` | textures only | `dist/alpine.js` |
| Snow parks | `park.py` | `park` | `dist/park-view.js`, `dist/park-signs.js` |
| Spray | `spray.py` | textures only | `dist/view.js` |
| Distant ranges | `panorama.py` | textures only | `dist/alpine.js` |

`world.py`, `posing.py` and `shots.py` render preview photos: `blender -b -P src/shots.py -- <folder> <shot>`. Set `DRAFT=1` for a quick one. `village.blend` belongs to those photos.

## How the game uses them

- Models are in metres with Y up and face −Z. Names ending in `_lod1` and `_lod2` are lighter versions for the distance.
- Open `blend/park.blend` for the timber SPARK tunnel. The Outliner also holds the flag, box and rail. Each six-metre jib has its riding surface at Y = 0. Keep it aligned with `dist/park-lines.js`, which shapes the snow under the hardware and supplies the same jump profile to the renderer and rider.
- Run `models/build.sh snow` to rebuild the 3 m groomed snow, 6 m wind drifts, 12 m powder banks and 24 m sheet of ski and board tracks. Keep those scales in sync with `dist/alpine.js`. The blue channel stores height for the banks and brightness for the groomed and powder normal maps. Blender uses the separate colour and normal PNGs.
- [Rider motion](src/rider_motion.py) keys additive Blender Actions for riding, loading, extending, tucking, holding a grab, balancing a press, sliding a rail, flipping forward and backward, spotting and absorbing a landing. Run `blender -b --python-exit-code 1 -P models/src/rider_motion.py` from the repository root to rebuild [the Action library](blend/rider-motion.blend) and `dist/models/rider-motion.js`. The riders build does this automatically.
- For a timing check, compare the entry, low point and release in the [carve](https://tenor.com/view/snowboard-carving-miles-fallon-red-bull-snowboard-turn-snowboard-trick-gif-22339923) with the takeoff, inversion, arm recovery and knee compression in the [front flip](https://tenor.com/view/tame-dog-miles-fallon-red-bull-front-flip-snowboard-trick-gif-22339824). These are slow-motion references. Use the order of the movements instead of copying the playback time. The [jump sequences](https://www.snowboardingdays.com/10-awesome-snowboard-jump-sequences-pics/) and [Method breakdown](https://snowboardaddiction.com/blogs/training-education/how-to-method-grab) show how the board comes up to the hand. Watch the shoulder turn, leg extension and hand recovery at the exit of the [rail slide](https://tenor.com/view/jibbing-red-bull-snowboarding-snowboard-stunt-winter-sports-gif-21418648). The rail action follows distance along the feature so a pop midway starts from the actual pose. The two roll actions follow inversion angle, with knees drawing in before the trailing hand opens. In the air the view centres the weighted joints and brings the pivot back along the slope normal before contact. All pose controls are original. No reference footage or tracked poses are distributed.
- The game blends those controls using edge pressure, flight phase and time since touchdown. [The pose solver](../dist/rider.js) then fits the knees and elbows to the boots and grips. [The skinning code](../dist/body.js) adds a separate pelvis to the 16-bone snowboard rig so shoulders can turn independently. Both bodies are modelled in the skier’s resting stance that `dump_poses.mjs` writes to `poses.json`. If you change that stance, rebuild the riders.
- The beanie, goggle strap, hair and scarf are in `rider_wear` and fit both riders. The scarf takes the place of the backpack and neck warmer, and the beanie takes the place of the helmet, so the rider's helmet, neck warmer and pack are separate materials that the game can leave out.
- [The clothing code](../dist/clothes.js) blows the clothes about. Each vertex colour says how loose the cloth is: red for ripples and billowing, green for trailing behind, blue for the jacket lining. `wind()` in `rider_build.py` paints it. The movement depends only on the ride's time, speed and wind direction, so a rewind replays it exactly.
- The jacket has its own material. Pants, helmet and board colours use the `_tint` textures, which mark what each picked colour replaces. Their starting colours are repeated in `dist/body.js`.
- `chair_1` to `chair_8` are chairs by seat count. Seats are 0.6 m apart in both `lifts.py` and `dist/lifts.js`.
- Mapped buildings keep their real outlines. `dist/facade.js` covers them with the same texture sheet, a lighter version of `footprint()` in `build.py`. Change both to change that style.
- If the models can't load, the game falls back to its original built-in shapes.

`glb/` (full-size exports for other tools), `renders/` and the caches in `blend/` are not in git. `build.sh` recreates the exports and caches.
