"""Bake the rider's additive pose controls with Blender's Action editor curves.

Run with blender -b --python-exit-code 1 -P models/src/rider_motion.py.
Keys use centimetres and degrees in rider space. Each wrist target is relative
to its shoulder, in the horizontal frame of the chest. IK runs after blending.
"""
from pathlib import Path
from math import radians
import bpy

# Frame, pelvis (height, fore/aft), chest XYZ, gaze XY, front and rear wrist XYZ.
neutral = (0, 0,0, 0,0,0, 0,0, 0,0,0, 0,0,0)
clips = {
    # Two breaths, with a different rhythm in the shoulders and hands.
    'glide': [
        neutral,
        (10,  1,-1,  1, 1, 1, -1, 1, -1, 2,-2,  1,-1, 1),
        (24, -2,-3, -2,-2,-1,  2,-1, -4,-4,-1,  2, 3, 5),
        (33, -1, 0, -1,-4,-2,  1, 2, -3,-2, 1,  5, 6, 4),
        (50,  2, 2,  2, 3, 1, -1,-2,  2, 4,-2, -2, 0,-3),
        (66,  0,-1,  1, 2, 2, -1,-3,  3, 1,-3, -2,-2,-1),
        (80, -1,-2, -2,-1, 1,  1,-1, -2,-3, 2,  3, 3, 1),
        (96, *neutral[1:]),
    ],
    # Pressure drives these two actions. The forward hand drops into the toe
    # turn. On heels, sit into the highbacks and open up to the valley.
    'toe': [
        neutral,
        (4,   1,-3, -1,-4, 2,  0,-5, -6, 4,-4, -2,-1, 3),
        (10, -3,-6, -2,-9, 5,  1,-5,-11,-7,-7,  4, 7, 6),
        (16, -5,-3, -3,-7, 4,  2,-2, -7,-9,-9,  8,14, 7),
        (20, -4, 1, -4,-3, 1,  2, 0, -4,-8,-7,  7,17, 5),
    ],
    'heel': [
        neutral,
        (4,  -1,-3, -1, 6,-2, -1, 4, -6, 3,-6,  1,-3, 3),
        (10, -3,-5, -3, 8,-6,  0, 5,-10, 8,-9,  7,-9, 7),
        (15, -3,-2, -4, 7,-8,  1, 3, -8,11,-8,  7,-8,11),
        (20, -1, 2, -4, 5,-6,  1, 1, -4,14,-6,  4,-7, 9),
    ],
    # Knees load before the torso folds. Keep the eyes up as the hands
    # gather behind the lead knee, then drive off the loaded binding.
    'prepare': [
        neutral,
        (5,  -2,-2,  1, 2, 0,  1, 0, -2, 4, 1,  1, 3, 0),
        (11, -3, 1, -2, 1,-2,  2,-1, -1, 2, 0,  7, 5, 3),
        (16, -1, 3, -4,-3,-3,  2,-2, -3,-4,-3, 10, 7, 5),
        (20,  0, 3, -4,-4,-2,  1,-1, -5,-4,-2, 11,10, 6),
    ],
    # Sample against the release of the tail. Wrists trail the legs,
    # then the forward arm rises before the trailing arm catches up.
    'extend': [
        neutral,
        (4,   1, 0, -3,-1,-1,  0, 0,  1,-6, 0,  3,-8, 4),
        (9,   2,-3, -1, 3,-2, -1, 1, -4, 1,-2,  5,-7, 6),
        (14,  1,-3,  2, 5, 1, -2, 2, -7,13,-4,  6, 1, 5),
        (17, -1,-2,  1, 3, 2, -1, 1, -4,11,-2,  5, 8, 4),
        (20, *neutral[1:]),
    ],
    # Fold after takeoff. Lift the front knee first, trailing arm following.
    'retract': [
        neutral,
        (4,    1,-2, -1,-3, 1, -1, 2, -9, 8,-4,  2, 1, 6),
        (8,   -2,-4, -4,-6, 4,  1, 3, -9,11,-6, 10, 6, 9),
        (15,  -5,-3, -6,-4, 5,  2, 2, -4, 2,-4, 12,13, 5),
        (20,  -6, 0, -7, 1, 3,  1, 0,  2,-5,-5,  6,10, 3),
    ],
    # Keep travelling over the lead knee after retraction. The eyes pick
    # up the knuckle before the chest opens and the rear hand drops.
    'float': [
        neutral,
        (6,   -2,-3, -2,-5, 4, -2,-3, -9, 9,-6,  8, 8, 3),
        (11,  -3,-1, -4,-8, 3, -5,-1, -6,14,-4, 10, 3, 5),
        (16,   0, 2,  1, 1,-2, -7, 2, -1, 8, 0,  6,-9,-3),
        (20,   3, 1,  3, 4,-4, -6, 1, -4, 4,-3,  8,-4,-7),
    ],
    # One cycle per inversion. The shoulders start the dive, knees draw
    # in, then the chin comes over the chest ahead of the feet. Keep a
    # free trailing hand for balance when the board flattens out.
    'frontRoll': [
        neutral,
        (2,    2,-5,  -8,-4, 3,  -7,-5, -12, -9,-8,  14,12,10),
        (5,    4,-6,  -7,-5, 1, -10,-8,  -8,-14,-2,  12, 4,-5),
        (9,    6,-3,  -2,-3,-5, -12,-6,  -3, -9, 3,   4,-7,-4),
        (12,   5, 2,   4, 3,-4, -19, 3,  -1, -7, 0,   3,-5, 2),
        (15,   4, 6,  -2, 8, 3, -34, 8,  -7,-15,-5,  11, 6,11),
        (18,   1, 3,  -5, 4, 2, -39, 3, -12,-18,-7,  18,17, 7),
        (20,   0, 0,   0, 0, 0,   0, 0,   0,  0, 0,   0, 0, 0),
    ],
    # A backflip opens through the hips. Look over the trailing shoulder
    # before bringing the feet back into sight underneath the rider.
    'backRoll': [
        neutral,
        (2,    1, 4,  12, 3,-4,   8, 7,  -6,14,-4,  15,21, 6),
        (5,    3, 5,   7, 6,-2,  13, 9, -12,11, 4,   9, 9, 2),
        (9,    6, 1,  -6, 1, 2,   8, 5,  -2,-9,-5,   5,-9,-4),
        (12,   5,-4,  -8,-5, 4,  14,-4,  -4,-6,-2,   4,-3, 3),
        (15,   3,-4,   3,-8, 5,  16,-8, -15, 8, 5,   8,-7, 4),
        (18,   1, 1,   5,-3, 2,   7,-3, -11, 4,-3,  16,13, 7),
        (20,   0, 0,   0, 0, 0,   0, 0,   0, 0, 0,   0, 0, 0),
    ],
    # Hold the grab with one hand. The other sweeps across the direction
    # of rotation, then drops as the eyes pick out the landing. The first
    # seven channels never move the pelvis or torso off the held edge.
    'hold': [
        neutral,
        (4,   0,0, 0,0,0,  3,-4,  3, 9, 6,  -3, 8, 6),
        (9,   0,0, 0,0,0,  1, 0, -2, 4,-5,   2, 3,-5),
        (15,  0,0, 0,0,0, -5, 6,  5,-8,-8,  -5,-9,-8),
        (20,  0,0, 0,0,0, -8, 8,  4,-5,-3,  -4,-6,-3),
    ],
    # The free arm catches the rotation as the base makes contact.
    # Knees travel first. The rear wrist stays high through compression,
    # while the front hand drops with the chest and recovers first.
    'rideOut': [
        neutral,
        (2,    1, 2,  1,-3, 2,  3, 1, -4,10, 4,   7,19, 9),
        (4,    0, 4, -3,-4, 4,  4, 2, -3, 5,-5,  13,27,17),
        (6,   -2, 4, -7, 0, 3,  3, 3,  6,-6,-8,   9,22,18),
        (9,   -4, 1, -6, 4,-2,  1, 2,  6,-6,-8,   1, 6,11),
        (12,  -3,-3, -2, 3,-3,  0,-1, -3, 5,-4,  -4,-7,-3),
        (16,  -1,-2,  1,-1, 1, -1, 0, -3, 3, 3,   1,-1,-3),
        (20, *neutral[1:]),
    ],
    # A six-metre rail. Sink below the lead shoulder, let the rear elbow
    # sweep behind the ribs, then unload as the front foot reaches the end.
    'rail': [
        (0,    1, 0,  -1, 0, 0,  1, 0,  21,-31,-2, -25,-36,-5),
        (3,   -2,-1,  -3,-5, 3, -1, 2,  18,-34,-2, -21,-23, 3),
        (6,   -6,-3,  -5,-8, 5,  2, 3,  23,-39,-4, -11,-15, 7),
        (10,  -1,-4,  -1,-4, 3,  2, 4,  26,-30,-7,  -8, -9,12),
        (14,   1,-4,   3, 3,-1, -2, 1,  18,-19,-9, -15, -3,15),
        (18,  -4,-3,   0, 9,-3, -4,-3,  18,-13,-6, -12,  4,10),
        (21,  -3,-3,   1,11,-4, -3,-4,  23,-11,-4,  -8,  8, 8),
        (24,   2,-2,   4, 9,-2,  1,-2,  14,-13,-2,  -7,  5, 9),
    ],
    # A slow balance recovery over the loaded foot. Wrist corrections
    # trail the knees and chest. The player's steering adds the larger tilt.
    'balance': [
        neutral,
        (5,   -2, 0, -1, 0, 3,  2,-1,   2,-4,-1, -3,  5, 0),
        (11,  -1, 0,  0, 1, 2,  1, 0,   3,-7, 2,  3, 12,-4),
        (19,   2, 0,  1, 1,-2, -1, 1,   1, 2, 1,  3, -1, 4),
        (26,   0, 0,  0, 0,-4, -1, 0,  -3,10,-3,  1, -6,-1),
        (34,  -3, 0, -1,-1, 1,  1, 0,   3, 4, 2, -4,  2, 4),
        (41,  -2, 0,  0, 0, 3,  0,-1,   4,-6,-2,  3,  6, 2),
        (48,   2, 0,  1, 1, 0,  2, 0,   1,-4,-2,  2,  1,-3),
        (54, *neutral[1:]),
    ],
    # 30 fps. First boots, then hips, then shoulders settle. Wrists lag until
    # the legs have already started pushing back against the snow.
    'absorb': [
        neutral,
        (1,    1, 1,  3, 0, 1,  0, 0, -2, 7, 4,  1, 9, 4),
        (3,    0, 3,  1,-4, 3,  4, 1, -3,12, 4,  4,16, 7),
        (5,   -2, 4, -6,-4, 2,  3, 2,  2,-3,-5,  5, 8, 5),
        (7,   -3, 1, -7, 1,-2,  1, 1,  4,-9,-9,  1,-7,-5),
        (10,  -1,-4, -2, 5,-4, -1,-3, -3,-6,-6, -6,-9,-4),
        (13,   1,-3,  2, 3,-2, -1,-2, -5, 2, 2, -3,-2, 2),
        (16,   0,-1,  1,-1, 1,  0, 0, -1, 4, 3,  2, 5, 3),
        (20, *neutral[1:]),
    ],
}

bpy.ops.wm.read_factory_settings(use_empty=True)
output = ['// Generated by models/src/rider_motion.py. Rows store mm and milliradians.']
for name, keys in clips.items():
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    action.asset_mark()
    slot = action.slots.new('OBJECT', 'Rider')
    strip = action.layers.new('Pose').strips.new(type='KEYFRAME')
    curves = strip.channelbag(slot, ensure=True).fcurves
    for bone, channel, axes in [('torso','location',(1,2)), ('torso','rotation_euler',(0,1,2)),
                                ('head','rotation_euler',(0,1)), ('handL','location',(0,1,2)),
                                ('handR','location',(0,1,2))]:
        for axis in axes:
            curve = curves.new(f'pose.bones["{bone}"].{channel}', index=axis)
            for key in keys:
                value = key[len(curves)]
                value = radians(value) if channel == 'rotation_euler' else value * .01
                point = curve.keyframe_points.insert(key[0], value)
                point.interpolation = 'BEZIER'
                point.handle_left_type = point.handle_right_type = 'AUTO_CLAMPED'
            curve.update()
    # Control deltas at 21 evenly spaced samples, including both endpoints.
    output.append(f'export const {name}=[')
    for i in range(21):
        frame = keys[-1][0] * i / 20
        output.append('  ' + ','.join(str(round(c.evaluate(frame)*1000)) for c in curves) + ',')
    output.append('];')
target = Path(__file__).resolve().parents[2] / 'dist' / 'models' / 'rider-motion.js'
target.write_text('\n'.join(output)+'\n')
library = Path(__file__).resolve().parents[1] / 'blend' / 'rider-motion.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(library), compress=True)
