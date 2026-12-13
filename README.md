# Haute Trace

A browser-based downhill game with four arcade courses inspired by Tignes and Les Arcs in the French Alps. Pick skis or a snowboard, thread the gates and land tricks. Consecutive gates earn up to 5× points. Time saved at the finish adds a speed bonus.

## Play locally

Serve the static files from this directory.

```sh
python3 -m http.server 8765 --bind 127.0.0.1 --directory dist
```

Open [the game](http://127.0.0.1:8765/) in a WebGL 2 browser. The game bundles its fonts, Three.js and artwork. No install or build step is required.

| Action | Key |
| --- | --- |
| Start from the menu | Enter |
| Carve left or right | A / D or left / right |
| Tuck or brake | W / S or up / down |
| Jump higher | Hold Space, then release |
| Spin | Start a new turn in the air |
| Backflip or frontflip | Q / E while airborne |
| Safety grab or Indy | X while airborne |
| Switch camera | C |
| Trail map | M |
| Recover on the piste | R |
| Pause | Escape or P |

On touch devices, hold the turn, tuck and brake buttons. Release Jump to take off. Tap a direction in the air to spin or hold Grab. The pause menu opens the current trail map.

The browser stores records separately for each trail and rider. When you replay a trail, a translucent ghost follows your fastest run. It fades when it overlaps you or falls behind. Disable it in the pause menu. Playback covers the first five minutes.

## Development

Run `node --test tests/*.test.mjs` with Node.js 22.12 or later. These tests use the same courses, simulation, ghost recorder and scene geometry as the browser.

The game uses compressed distances and invented terrain. The route diagrams represent gameplay. Resort references include the [Tignes trail list](https://www.tignes.net/ski/domaine-skiable/ouvertures-temps-reel) and [Les Arcs ski area](https://www.lesarcs.com/fr/que-faire-aux-arcs/activites-dhiver-aux-arcs/ski-snowboard-aux-arcs).

## Assets

Original 3D models and animations use Three.js 0.170.0. Audio is synthesized in Web Audio. The menu and background paintings were made with the built-in image generator. See the [art briefs](ART.md). Three.js, Anton and Barlow licenses are bundled in [dist/vendor](dist/vendor).
