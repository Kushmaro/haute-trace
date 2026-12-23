"""Snowpark furniture in game metres. The riding surface is y=0 on the
six-metre jibs. The timber portal and feather banner stand on the snow."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from lib import *
from math import sin, cos, pi

fresh(1, (64, 64))
paint = pbr('ParkPaint', rough=.55, vcol=True)
metal = pbr('ParkMetal', rough=.30, metal=.62, vcol=True)
ink, black, steel, zinc, red, blue, milk, white = map(srgb, (
    0x18202d, 0x121418, 0x596877, 0xb9c7d1, 0xe8391d, 0x007fd0, 0xe2f3fc, 0xfffcf4))


class Parts:
    def __init__(self):
        self.v, self.f, self.c, self.groups, self.smooth = [], [], [], [], []

    def face(self, points, color, group=0, smooth=False):
        start = len(self.v)
        self.v.extend(points)
        self.f.append(tuple(range(start, start+len(points))))
        self.c.extend(np.broadcast_to(color, (len(points), 3)))
        self.groups.append(group)
        self.smooth.append(smooth)

    def bar(self, center, half, color, group=0, rotation=np.eye(3)):
        c = np.array(center)
        x, y, z = (rotation @ np.diag(half)).T
        for n, u, v in ((x,y,z), (y,z,x), (z,x,y)):
            for sign in (-1, 1):
                a, b = c+sign*n, u*sign
                self.face([a-b-v, a+b-v, a+b+v, a-b+v], color, group)

    def tube(self, a, b, r, color, group=1, sides=8, wear=False):
        a, b = np.array(a), np.array(b)
        w = (b-a)/np.linalg.norm(b-a)
        u = np.eye(3)[np.argmin(abs(w))]
        v = np.cross(w, u)
        ring = [r*(u*cos(t)+v*sin(t)) for t in np.arange(sides)*2*pi/sides]
        self.face([a+p for p in reversed(ring)], color, group)
        self.face([b+p for p in ring], color, group)
        # Reuse rim vertices for smooth cylindrical normals, separate from the caps.
        start = len(self.v)
        self.v.extend([q+p for q in (a,b) for p in ring])
        for i,p in enumerate(ring):
            j = (i+1) % sides
            self.f.append((start+i, start+j, start+sides+j, start+sides+i))
            self.c.extend([zinc if wear and p[1]+ring[j][1]>1.91*r else color]*4)
            self.groups.append(group)
            self.smooth.append(True)

    def finish(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata(G2B(self.v).tolist(), [], self.f)
        me.materials.append(paint)
        if any(self.groups): me.materials.append(metal)
        me.polygons.foreach_set('material_index', self.groups)
        me.polygons.foreach_set('use_smooth', self.smooth)
        me.update()
        cols = np.ones((len(me.loops),4), np.float32)
        cols[:,:3] = self.c
        me.color_attributes.new('Color','FLOAT_COLOR','CORNER').data.foreach_set('color',cols.ravel())
        ob = bpy.data.objects.new(name, me)
        bpy.context.collection.objects.link(ob)
        return ob


def jib(box):
    p = Parts()
    for z in (-2.67, -.9, .9, 2.67):
        p.bar((0,-.726,z), (.39,.024,.10), steel, 1)
        p.bar((0,-.685,z), (.15,.024,.085), ink)
        for side in (-1,1):
            x = side*(.27 if box else 0)
            if box or side == 1:
                p.bar((x,-.407,z), (.051,.3,.055), ink if box else red)
            if not box:
                p.tube((0,-.36,z), (side*.23,-.71,z), .026, red, 0)
                p.bar((side*.052,-.389,z), (.003,.029,.056), white)
        if not box:
            p.bar((0,-.157,z), (.063,.03,.127), red)
            p.bar((0,-.167,z), (.041,.022,.184), black)
    if box:
        p.bar((0,-.201,0), (.38,.141,2.994), ink)
        p.bar((0,-.234,0), (.35,.035,3), black)
        for i in range(-1,2):
            z = 2*i
            # Opal sliding sheets and the recessed bead under each sheet.
            p.bar((0,-.024,z), (.38,.024,.998), milk if i else white)
            p.bar((0,-.055,z), (.386,.008,.999), steel, 1)
            for s in (-1,1):
                p.bar((s*.383,-.174,z), (.012,.11,.995), blue)
                for d in (-.88,.88):
                    p.tube((s*.393,-.135,z+d), (s*.4,-.135,z+d), .014, zinc, 1, 6)
                for j in (-1,0,1):
                    p.bar((s*.396,-.169,z+.116*j), (.001,.089,.02), white, 0, rotx(.49))
        for s in (-1,1):
            p.tube((s*.378,-.022,-3), (s*.378,-.022,3), .022, zinc, 1, 12)
            p.bar((0,-.136,2.997*s), (.365,.07,.003), blue)
    else:
        p.tube((0,-.08,-2.989), (0,-.08,2.989), .08, ink, 1, 16, True)
        for s in (-1,1):
            p.tube((0,-.08,s*2.987), (0,-.08,s*3), .073, red, 0, 16)
    return p.finish('park_box' if box else 'park_rail')


def portal():
    p = Parts()
    wood, dark, honey = map(srgb, (0xb77343, 0x663820, 0xdd9c5e))
    # Tongue-and-groove cladding, stringers and zinc drip edge.
    p.bar((0,5.25,0), (4.39,.46,2.91), dark)
    for i in range(25):
        x = i*.35-4.2
        p.bar((x,4.77,0), (.172,.028,2.87), wood*(.78+.22*sin(8*i)))
    p.bar((0,5.75,-.005), (4.5,.047,2.995), ink)
    p.bar((0,5.824,0), (4.495,.027,2.98), milk)
    for side in (-1,1):
        p.bar((4.04*side,1.81,0), (.29,2.81,2.92), dark)
        for i in range(28):
            tint = .91+.16*sin(2.42*i)+.055*cos(.88*i)
            z = (i-13.5)*.208
            p.bar((4.35*side,1.86,z), (.044,2.8,.1015), wood*tint)
            p.bar((3.72*side,1.86,z), (.045,2.8,.1015), honey*tint)
        # Curves sweep down the interior planks. The lower kick plate sits in snow.
        p.bar((3.66*side,.03,0), (.02,.81,2.92), ink)
        for j in range(5):
            def wave(z):
                return 2.41+.34*sin(1.09*z+side*.4)+.32*sin(z*.79-j*.36)+.18*(j-2)
            for z in np.linspace(-2.87,2.87,25)[:-1]:
                a, b = z, z+5.74/24
                h = .073 if j==0 else .031
                coords = [(3.665*side,wave(t)+d,t) for t,d in ((a,-h),(b,-h),(b,h),(a,h))]
                p.face(coords[::side], black if j%2==0 else white)
    # Laminated frames and stainless end shoes stand clear of the track.
    for i,z in enumerate((-2.81,-1.62,0,1.62,2.81)):
        color = wood if i%2 else honey
        p.bar((0,4.62,z),(4.48,.12,.134),color)
        for side in (-1,1):
            p.bar((3.59*side,1.8,z), (.09,2.79,.125), color)
            p.bar((3.60*side,.18,z), (.11,.62,.129), ink)
            if i in (0,4):
                p.bar((4.*side,1.86,z), (.46,2.85,.136), wood)
                for j in range(5):
                    p.bar((side*(3.627+j*.185),1.85,z),(.089,2.84,.146),honey*(.94+.16*cos(j*4)))
                p.bar((4.*side,-.055,z), (.492,.945,.15), ink)
                for x in (3.64,4.36):
                    for y in (.22,.62,4.35):
                        p.tube((x*side,y,z), (x*side,y,z+math.copysign(.174,z)), .046, zinc, 1, 6)
    # Dark title panel on the uphill face. Lettering is drawn by the game.
    p.bar((0,5.17,2.947), (2.35,.44,.053), black)
    for s in (-1,1):
        p.bar((0,5.17+s*.49,2.94),(4.465,.049,.044),honey)
        p.bar((3.411*s,5.17,2.948), (1.06,.437,.034), black)
        # White contour lines curve from the fascia into each wing.
        for j in range(6):
            def line(t):
                return 5.17+(.085+.028*t)*(j-2.5)+.086*sin(t*5.2+.22*j)
            for i in range(12):
                h = .013+.007*(j%3==0)
                points = [(s*(2.36+2.10*t),line(t)+d,2.99)
                          for t,d in ((i/12,-h),((i+1)/12,-h),((i+1)/12,h),(i/12,h))]
                p.face(points[::s], white)
    return p.finish('spark_tunnel')


def banner():
    p = Parts()
    p.tube((0,-.25,0),(0,2.4,0),.018,ink,0)
    p.tube((0,-.25,0),(0,.3,0),.039,black,0)
    # Pin the luff to the spar and let the leech billow. Back faces keep
    # the banner visible from either direction with single-sided materials.
    def cloth(u,v):
        w = .51*(1-.83*v**8)
        return (.014+w*u, .39+.16*u+v*(2.01-.18*u), u*.11*sin(5*v+3*u))
    for j in range(14):
        for a,b in ((0,.91),(.91,1)):
            strip = [cloth(u,v/14) for u,v in ((a,j),(b,j),(b,j+1),(a,j+1))]
            color = ink if a or j in (0,1,13) else white
            for sign in (-1,1): p.face(strip[::sign],color)
    return p.finish('park_flag')


objects = [portal(), jib(True), jib(False), banner()]
active(objects[0])
for ob in objects[1:]: ob.hide_set(True)
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        view = area.spaces.active
        view.shading.color_type = 'VERTEX'
        view.region_3d.view_distance = 15
        view.region_3d.view_location = (0,0,2.5)
        view.overlay.show_floor = False
        view.overlay.show_axis_x = view.overlay.show_axis_y = False
save('park')
for ob in objects: ob.hide_set(False)
export('park', objects)
