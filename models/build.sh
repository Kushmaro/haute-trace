#!/bin/sh
# Rebuilds the game's models from their Blender scripts, then packs them into dist/models.
#   models/build.sh            everything
#   models/build.sh trees      one group: riders, rocks, trees, buildings, landmarks, snow, park, lifts, spray or panorama
#   models/build.sh pack       only repack, for example after editing a .blend by hand
# Set BLENDER if it isn't in the usual macOS place.
set -e
cd "$(dirname "$0")"
mkdir -p blend glb tex renders
BLENDER=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
run() { script=$1; shift; echo "== $script $*"; "$BLENDER" -b --python-exit-code 3 -P "src/$script.py" -- "$@"; }
want() { [ "$group" = all ] || [ "$group" = "$1" ]; }
group=${1:-all}
case $group in all|riders|rocks|trees|buildings|landmarks|snow|park|lifts|spray|panorama|pack) ;; *) sed -n '2,6p' build.sh; exit 2;; esac

if want riders; then
  run rider_motion
  node src/dump_poses.mjs
  run rider_geo jacket; run rider_geo pants
  run rider_build ski; run rider_build board
  run rider_wear
fi
if want rocks; then
  for rock in rock_a rock_b rock_c crag_a crag_b; do run rocks $rock; done
  run rocks all
fi
if want trees; then run trees twig; run trees tree; fi
if want buildings; then run tiles; run hotels; fi
if want landmarks; then run landmarks; fi
if want snow; then run snow; fi
if want park; then run park; fi
if want lifts; then run lifts; fi
if want spray; then run spray puff; run spray fan; fi
if want panorama; then run panorama; fi
run pack
