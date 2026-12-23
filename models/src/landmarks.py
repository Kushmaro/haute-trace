"""Village landmarks in metres. Use the same stone, timber and snow as the mapped façades."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from build import *
from math import sin, cos, pi, atan

fresh(1, (64, 64))
sheet = material()
ink, gold = (.038,.044,.052), (1,.64,.19)


def crown(b, x, z, y, width, rise):
    # A slate pyramid with a flared skirt. Ribs of snow stay on the hips.
    b.box((x,y-.16,z),(width,.16,width),BEAM)
    for i in range(4):
        def point(u,v,w):
            return roty(i*pi/2) @ (u,v,w) + (x,y,z)
        for a,c,h,t in [(width,width*.82,0,.53),(width*.82,.04,.53,rise)]:
            p=[point(-a,h,a),point(a,h,a),point(c,t,c),point(-c,t,c)]
            b.poly(p,[(0,0),(1,0),(1,1),(0,1)],SLATE)
            b.poly([point(-a,h,a+.025),point(-a*.88,h,a+.025),point(-c*.88,t,c+.025),
                    point(-c,t,c+.025)],[(0,0),(.13,0),(.13,1),(0,1)],SNOW)
    b.box((x,y+rise+.34,z),(.067,.41,.067),METAL,gold)


def sides(b,x,z,h):
    corners=[(x-h,z+h),(x+h,z+h),(x+h,z-h),(x-h,z-h)]
    return [Wall(b,a,e) for a,e in zip(corners,corners[1:]+corners[:1])]


def arch(w,x,y,r,h,depth,tile,col=(1,1,1)):
    # Recessed round head over the belfry openings, doors and tall glass.
    w.rect(x-r,x+r,y,y+h,depth,tile,col,fit=True)
    p=[(cos(a),sin(a)) for a in np.linspace(0,pi,13)]
    w.b.poly([w.p(x+r*u,y+h+r*v,depth) for u,v in p],[(.5+.45*u,.5+.45*v) for u,v in p],tile,col)


def clock(w,y,r):
    x=w.L/2
    circle=[(cos(a),sin(a)) for a in np.linspace(0,2*pi,41)[:-1]]
    for size,depth,col in [(1.09,.042,ink),(1.05,.05,gold),(1,.06,(1,.96,.78))]:
        w.b.poly([w.p(x+r*size*u,y+r*size*v,depth) for u,v in circle],
                 [(.5+.45*u,.5+.45*v) for u,v in circle],PLAS,col)
    def line(theta,a,c,width,depth):
        s,t=sin(theta),cos(theta)
        def p(u,v): return w.p(x+r*(u*t+v*s),y+r*(v*t-u*s),depth)
        length=math.dist(a,c)
        du,dv=(c[1]-a[1])*width/length,(a[0]-c[0])*width/length
        w.b.poly([p(u+sign*du,v+sign*dv) for (u,v),sign in [(a,-1),(a,1),(c,1),(c,-1)]],
                 [(0,0),(.2,0),(.2,1),(0,1)],PLAS,ink)
    for j,number in enumerate(('XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI')):
        a=j*pi/6
        line(a,(0,.91),(0,.99),.022,.075)
        for i,k in enumerate(number):
            u=(i-(len(number)-1)/2)*.094
            if k=='I': line(a,(u,.68),(u,.87),.019,.08)
            else:
                for s in (-1,1): line(a,(u+s*.04,.87),(u-(s*.04 if k=='X' else 0),.68),.016,.08)
    for a,h in [(-.925,.54),(1.05,.77)]: line(a,(0,-.12),(0,h),.034,.1)


def arc_clock():
    b=B()
    b.box((0,7.8,0),(2.89,12,2.89),STONE)
    b.box((0,22.72,0),(2.87,2.99,2.87),PL,(.9,.75,.66))
    for w in sides(b,0,0,2.87):
        for x in (.12,w.L-.12):
            w.bar(x-.14,x+.14,19.5,26,0,.24,BEAM)
        for y in (19.76,20.15,25.25,25.77):
            w.bar(-.1,w.L+.1,y-.12,y+.12,0,.24,BEAM)
            w.bar(-.1,w.L+.1,y+.12,y+.23,.02,.23,SNOW)
        clock(w,22.71,2.01)
        for i in range(6):
            w.bar(.45+i*.96,.58+i*.96,25.18,26,.17,.62,BEAM)
        for y in (6.6,10.4,14.2):
            for x in (2.24,3.54):
                arch(w,x,y,.44,1.52,.04,PLAS,(.84,.77,.6))
                arch(w,x,y+.08,.31,1.41,.054,SLATE,ink)
        arch(w,2.89,-1,1.78,4.5,.04,PLAS,(.84,.77,.6))
        arch(w,2.89,-1,1.55,4.48,.06,PL,DARK)
    crown(b,0,0,26.24,3.52,6.45)
    return b.done('arc_horloge',sheet)


def boisses():
    b=B()
    # The nave opens south-southeast. The narrower apse and tower sit at the north end.
    b.box((0,1.65,4.75),(8.85,5.75,10.5),STONE)
    b.box((.3,1.7,-10.25),(4.86,5.75,4.84),STONE)
    roof(b,-15.25,5.75,-8.85,8.85,7.4,atan(.46),.75,.39,axis='z')
    for s in (-1,1):
        gable(b,-8.85,8.85,15.25 if s==1 else -5.75,7.4,atan(.46),STONE,s)
        w=Wall(b,(-8.85*s,15.25*s+4.75*(1-s)),(8.85*s,15.25*s+4.75*(1-s)))
        if s==1:
            for r,tile,col,d in [(2.25,CONC,(1,.94,.82),.04),(1.91,PL,DARK,.08)]:
                arch(w,8.85,-1,r,4.25,d,tile,col)
            w.bar(8.8,8.9,-1,4.95,.08,.2,BEAM)
            w.bar(8.76,8.94,5.76,8.95,0,.24,BEAM)
            w.bar(7.85,9.85,7.8,8,0,.24,BEAM)
        for x in (3.4,14.3):
            arch(w,x,2.4,.74,2.65,.03,CONC)
            arch(w,x,2.53,.59,2.49,.05,SLATE,ink)
        w=Wall(b,(8.85*s,4.75+10.5*s),(8.85*s,4.75-10.5*s))
        for x in (3,8,13,18):
            arch(w,x,2.15,.84,3.1,.03,CONC)
            arch(w,x,2.27,.68,2.94,.05,SLATE,ink)
            w.bar(x-.04,x+.04,2.27,5.82,.05,.1,METAL)
    roof(b,5.75,15.09,-4.56,5.16,7.45,atan(.46),.6,.37,axis='z')
    gable(b,-4.56,5.16,-15.09,7.45,atan(.46),STONE,-1)
    x,z=2.24,-8.35
    b.box((x,12,z),(2.93,10.95,2.93),STONE)
    for w in sides(b,x,z,2.93):
        for y in (11,16.9,17.4,22.1,22.55):
            w.bar(-.12,w.L+.12,y-.08,y+.12,0,.16,CONC)
        clock(w,13.97,1.53)
        for j in (1.72,4.14):
            arch(w,j,17.96,.97,2.64,.04,CONC)
            arch(w,j,18.1,.82,2.49,.06,SLATE,ink)
            for i in range(6): w.bar(j-.8,j+.8,18.13+.28*i,18.22+.28*i,.08,.16,BEAM)
    crown(b,x,z,23.2,3.56,9.4)
    b.box((x,33.6,z),(.09,1,.09),METAL)
    b.box((x,33.96,z),(.72,.08,.09),METAL)
    return b.done('saint_jacques',sheet)


def dormer():
    b=B()
    b.box((0,.63,-2.36),(3.48,1.65,3.22),PL)
    roof(b,-.86,5.65,-3.48,3.48,2.28,atan(.53),.53,.36,axis='z',detail=1)
    gable(b,-3.48,3.48,.86,2.28,atan(.53),PL)
    w=Wall(b,(-3.48,.86),(3.48,.86),1)
    for x in (1.47,3.48,5.49): w.opening(x,.02,1.73,2,DDARK)
    for x in (.22,2.47,4.49,6.74): w.bar(x-.1,x+.1,-.7,2.28,0,.19,BEAM)
    w.bar(0,w.L,2.12,2.3,0,.34,BEAM)
    w.bar(3.35,3.61,2.3,4,0,.23,BEAM)
    return b.done('oursons_lucarne',sheet)


def rosset():
    b=B()
    # Fan-shaped concrete plan and a lantern above the round end towards the lake.
    edge=[(-6,-21),(-9.65,0)]+[(9.65*cos(a),9.65*sin(a)) for a in np.linspace(pi,0,19)[1:]]+[(6,-21)]
    for i,(a,e) in enumerate(zip(edge,edge[1:]+edge[:1])):
        w=Wall(b,a,e)
        w.rect(0,w.L,-4,2,0,STONE)
        w.rect(0,w.L,2,9.12,0,CONC)
        w.rect(0,w.L,9.12,9.55,0,METAL)
        w.rect(0,w.L,9.55,9.99,0,SNOW)
        if i in (0,19):
            for x in range(1,21,2):
                w.rect(x-.35,x+.35,3.8,8.35,.04,WDARK,fit=True)
        if i in (3,5,7,12,14,16):
            w.rect(.54,1.14,3.8,8.35,.04,WDARK,fit=True)
        if i==10:
            w.bar(-.1,.1,3.6,8.82,0,.2,METAL)
            w.bar(-1.35,1.35,7.12,7.33,0,.24,METAL)
        if i==20: w.opening(w.L/2,.12,3,3.25,DDARK)
        b.poly([(a[0],9.99,a[1]),(e[0],9.99,e[1]),(0,10.6,0)],[(0,0),(1,0),(.5,1)],SNOW)
    for i in range(16):
        a,c=i*pi/8,(i+1)*pi/8
        w=Wall(b,(1.93*sin(a),3+1.93*cos(a)),(1.93*sin(c),3+1.93*cos(c)))
        w.rect(0,w.L,9.9,11.58,0,WDARK,fit=True)
        w.rect(0,w.L,11.58,11.98,0,SNOW)
        b.poly([w.p(0,11.98),w.p(w.L,11.98),(0,12.33,3)],[(0,0),(1,0),(.5,1)],SNOW)
    # Freestanding campanile. The four piers frame the open bell chamber.
    tower=len(b.v)
    for x in (-1,1):
        for z in (-1,1): b.box((x*1.76,8.3,z*1.76),(.41,12.1,.41),CONC)
    for w in sides(b,0,0,1.76):
        w.rect(0,w.L,-3.7,14.4,0,CONC)
        w.rect(1.6,1.92,.1,12.61,.07,SLATE,ink)
    for y in (14.6,19.92):
        b.box((0,y,0),(2.21,.24,2.21),CONC)
    b.box((0,20.44,0),(2.28,.21,2.28),SNOW)
    b.box((0,21.5,0),(.09,1,.09),METAL)
    b.box((0,21.91,0),(.63,.08,.09),METAL)
    for w in sides(b,0,0,.7):
        w.rect(0,w.L,16.3,18.6,0,METAL)
        w.bar(-.21,w.L+.21,16.2,16.5,0,.18,METAL)
    # Align its local axes to the small oblique footprint at (732, -1023.9).
    offset=roty(.2563)@(-4.4,.23,-19.8)
    for k in range(tower,len(b.v)):
        b.v[k]=tuple(roty(-.258)@b.v[k]+offset)
    return b.done('transfiguration',sheet)


objects=[arc_clock(),boisses(),dormer(),rosset()]
active(objects[0])
for ob in objects[1:]: ob.hide_set(True)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        view=area.spaces.active
        view.region_3d.view_distance=46
        view.region_3d.view_location=(0,0,15)
        view.shading.color_type='TEXTURE'
save('landmarks')
for ob in objects: ob.hide_set(False)
active(*objects)
bpy.ops.export_scene.gltf(filepath=out('glb','landmarks.glb'),export_format='GLB',use_selection=True,
    export_yup=True,export_apply=True,export_animations=False,export_image_format='NONE',export_vertex_color='ACTIVE')
