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


def bernard_tower(b):
    """The clock faces the southwest lane. Open arches frame the bell above."""
    x,z,half=8.209,1.968,2.659
    dressed=(.94,.949,.981)
    light=(.77,.745,.68)
    crown=24.14
    def openings(w,low,top,twin):
        # Build either a pair of small Romanesque arches or one large one.
        # Each stone return continues into the tower, shading the aperture.
        r=.427 if twin else .884
        spacing=r+.094 if twin else 0
        left,right=half-r-spacing,half+r+spacing
        sill=max(low+.426,top-2.85) if twin else low+.426
        spring=top-r-.609
        for a,end in ((0,left),(right,w.L)):w.rect(a,end,low,top,0,STONE,dressed)
        w.rect(left,right,low,sill,0,STONE,dressed)
        depth=-.436
        p=w.p(left,sill)
        b.rect(p,w.p(right,sill)-p,w.p(left,sill,depth)-p,STONE)
        for x0,a,c in ((left,0,depth),(right,depth,0)):
            p=w.p(x0,sill,a)
            b.rect(p,w.p(x0,sill,c)-p,(0,spring-sill,0),STONE)
        if twin:
            w.bar(half-.094,half+.094,sill,spring,depth,0,CONC,light,skip='bottom top')
            for y in (sill+.064,spring-.076):w.bar(half-.147,half+.147,y-.064,y+.082,depth,.052,CONC)
            w.rect(left-.46,right+.46,sill-.12,top,-.63,METAL,(.29,.26,.23))
        for center in ([half-spacing,half+spacing] if twin else [half]):
            angles=np.linspace(pi,0,7 if twin else 10)
            for a,c in zip(angles,angles[1:]):
                u,v=center+r*cos(a),center+r*cos(c)
                h,k=spring+r*sin(a),spring+r*sin(c)
                P=[w.p(u,h),w.p(v,k),w.p(v,top),w.p(u,top)]
                b.poly(P,[((t-left)*.5,(height-spring)*.564) for t,height in ((u,h),(v,k),(v,top),(u,top))],STONE,dressed)
                b.rect(w.p(u,h,depth),P[1]-P[0],P[0]-w.p(u,h,depth),STONE)
        if twin:w.rect(half-.094,half+.094,spring,top,0,STONE,dressed)

    for i,w in enumerate(sides(b,x,z,half)):
        w.rect(0,w.L,-1.69,12.41,0,STONE,dressed)
        if i==1:
            w.rect(0,w.L,12.41,17.74,0,STONE,dressed)
            clock(w,15.46,.913)
        else:openings(w,12.41,17.74,True)
        openings(w,17.74,20.63,True)
        openings(w,20.63,crown,False)
        # Interlocking lighter stone at each corner.
        for j in range(32):
            a,c=[-.77+t*(crown+.77)/32 for t in (j,j+1)]
            for q in (0,1):
                width=.386 if (q+j)%2 else .259
                start=w.L-width if q else 0
                w.rect(start,start+width,a,c,.016,STONE,(1.28,1.211,1.121))
        for y in (3.6,9.42):
            w.rect(half-.091,half+.091,y-.62,y+.54,.023,METAL,ink)
        for j in range(9):
            q=(j+.5)*w.L/9
            w.bar(q-.092,q+.092,crown-.346,crown-.065,0,.135,CONC,light,skip='back top')
        # A dark timber chamber behind each of the four bronze bells.
        w.rect(.32,w.L-.32,20.56,crown,-1.73,BEAM,(.218,.198,.176))
        w.bar(half-1.11,half+1.11,22.94,23.16,-1.18,-.827,BEAM,skip='')
        bell=w.p(half,21.46,-.946)
        rows=[[(bell[0]+radius*cos(a),bell[1]+h,bell[2]-radius*sin(a)) for a in np.linspace(0,2*pi,11)]
              for h,radius in ((0,.423),(.05,.581),(.127,.569),(.224,.471),
                               (.52,.358),(1.012,.302),(1.128,.261),(1.206,.124))]
        b.slab(rows[:3],CONC,(.44,.303,.146))
        b.slab(rows[2:],CONC,(.162,.166,.134))
        w.bar(half-.054,half+.054,21.225,23.121,-1.005,-.897,METAL,skip='top')
        w.bar(half-.094,half+.094,21.187,21.367,-1.038,-.846,METAL)
    b.box((x,20.866,z),(half-.05,.095,half-.05),BEAM)
    for y in (6.59,12.41,17.74,crown):
        size=half+(.225 if y==crown else .108)
        b.box((x,y-.088,z),(size,.087,size),SLATE)
        b.box((x,y+.035,z),(size+.026,.052,size+.026),SNOW,skip='bottom')

    # Taper the stone courses along the steep octagonal spire.
    ring=np.linspace(pi/8,2*pi+pi/8,9)
    def point(a,y,r):return (x+r*cos(a),y,z-r*sin(a))
    for y,t,r,s in [(crown,26.84,2.767,1.894),(26.84,29.52,1.894,1.028),(29.52,32.53,1.028,.051)]:
        for i,(a,c) in enumerate(zip(ring,ring[1:])):
            u,v=r*.134,s*.134
            b.poly([point(a,y,r),point(c,y,r),point(c,t,s),point(a,t,s)],
                   [(.5-u,0),(.5+u,0),(.5+v,1),(.5-v,1)],STONE,(.784,.689,.583))
            if y==29.52 and i%2:
                p=np.array(point(a,y,r))
                du=np.array(point(c,y,r))-p
                dv=np.array(point(a,t,s))-p
                origin=p+du*.408+dv*.097
                origin[1]+=.045
                b.rect(origin,du*.17,dv*.104,METAL,ink,fit=True)
    b.box((x,32.962,z),(.041,.662,.042),METAL)
    b.box((x,33.261,z),(.322,.045,.045),METAL)

def bernard_portal(w,x,main):
    """The central panelled oak door has a fanlight and fixed sidelights."""
    width=.958 if main else .565
    base=-.223
    spring=2.066 if main else 1.786
    radius=.535 if main else .486
    oak=(.72,.526,.371)
    arch(w,x,base,width+.147,spring-base,.01,STONE,(.65,.632,.625))
    arch(w,x,base,width,spring-base,.025,BEAM,(.715,.472,.365))
    arch(w,x,base,radius,spring-base,.047,LIGHTW,oak)
    for side in (-1,1):
        a,b=sorted([x+side*width,x+side*(width+.147)])
        w.bar(a,b,base,spring,.006,.173,STONE,(1,.992,.943),skip='back top bottom')
        post=x+side*(radius-.028)
        w.bar(post-.047,post+.047,base,spring,.032,.097,PL,skip='back bottom')
        if main:
            frame=x+side*.735
            for y in (.16,.64,1.12,1.6):
                w.rect(frame-.114,frame+.114,y-.167,y+.167,.057,PL,fit=True)
    # Individual radial stones. The keystone stands proud of its neighbours.
    angles=np.linspace(0,pi,12)
    for j,(a,b) in enumerate(zip(angles,angles[1:])):
        height=.269 if j==5 else .165+.026*cos(j*5)
        front=.226 if j==5 else .171
        def p(t,r,d):return w.p(x+r*cos(t),spring+r*sin(t),d)
        face=[p(t,r,front) for t,r in [(a,width),(a,width+height),(b,width+height),(b,width)]]
        w.b.poly(face,[(0,0),(.07,0),(.07,.1),(0,.1)],CONC,(.72,.69,.65) if j%2 else (.92,.883,.791))
        w.b.rect(p(b,width,.012),face[0]-face[3],face[3]-p(b,width,.012),STONE)
        if main and j%2==1:
            dark=[p(t,r,.046) for t,r in [(a,.621),(a,.866),(b,.866),(b,.621)]]
            w.b.poly(dark,[(0,0),(.4,0),(.4,.4),(0,.4)],PLAS,(.038,.052,.085))
    for y in (base+.17,.71,1.22,spring-.073):
        w.bar(x-radius+.055,x+radius-.055,y,y+.092,.044,.097,PL,skip='back')
    w.bar(x+radius-.24,x+radius-.184,.924,1.091,.084,.162,METAL,gold)
    w.bar(x-width-.157,x+width+.157,-1.32,base+.021,.008,.406,CONC)


def bernard_nave(b):
    """Stone west front with three arched timber portals under exposed purlins."""
    left,right=-10.396,5.558
    front,back=4.798,-15.86
    top=8.37
    pitch=atan(.434)
    hue=(.977,.964,.95)
    def glass(w,x,y,r,h,arched=True):
        # Cut these panes from a single dark bay to keep the reflections.
        head=[(cos(a),h+r*sin(a)) for a in np.linspace(0,pi,13)] if arched else [(1,h),(-1,h)]
        points=[(-1,0),(1,0)]+head
        uv=[(.27+.186*u,.119+.51*v/(h+r*arched)) for u,v in points]
        b.poly([w.p(x+r*u,y+v,.063) for u,v in points],uv,WDARK,(.66,.814,.981))

    def lancet(w,x,y,r,h):
        arch(w,x,y,r+.081,h,.027,STONE,(.51,.49,.468))
        glass(w,x,y+.04,r,h-.04)
        for t in (-.6,0,.6):
            w.rect(x+r*t-.024,x+r*t+.024,y,y+h+.76*r,.072,BEAM)
        for t in (.35,.75):w.rect(x-r,x+r,y+h*t,y+h*t+.042,.076,BEAM)
        w.bar(x-r-.096,x+r+.096,y-.087,y,.003,.149,SNOW,skip='back bottom')
    w=Wall(b,(left,front),(right,front))
    w.rect(0,w.L,-1.6,top,0,STONE,hue)
    middle=w.L/2
    for side in (-1,1):
        z=front if side>0 else back
        gable(b,left,right,z,top,pitch,STONE,side,col=hue)
        x=right if side>0 else left
        aisle=Wall(b,(x,z),(x,back if side>0 else front))
        aisle.rect(0,aisle.L,-1.78,top,0,STONE,hue)
        for p in (3.56,9.87,15.72):
            lancet(aisle,p,4.10,.484,2.03)
        for p in (1.45,7.21,13.43,19.34):
            aisle.bar(p-.338,p+.338,-1.51,top-.24,0,.234,STONE)
        w.bar(middle+side*7.54-.37,middle+side*7.54+.37,-1.52,top+.033,0,.33,STONE)
        lancet(w,middle+side*5.58,4.085,.408,1.227)
        w.rect(middle+side*.963-.28,middle+side*.963+.28,6.21,7.069,.046,BEAM)
        glass(w,middle+side*.963,6.279,.181,.735,False)
    arch(w,middle,6.201,.43,1.09,.053,BEAM)
    glass(w,middle,6.272,.335,.977)
    w.rect(middle-.4,middle+.4,7.123,7.212,.082,BEAM)
    w.bar(middle-.498,middle+.498,4.216,4.32,.004,.279,CONC)
    arch(w,middle,4.32,.32,.569,.032,METAL,(.45,.42,.39))
    w.bar(middle-.035,middle+.035,4.36,5.089,.046,.138,CONC,(.584,.602,.623))
    w.bar(middle-.176,middle+.176,4.825,4.897,.08,.146,CONC,(.584,.602,.623))
    w.bar(middle-.127,middle+.127,4.32,4.437,.042,.193,CONC)

    for side in (-1,0,1):bernard_portal(w,middle+side*5.696,side==0)

    # Roof coordinates run along -z. Timber ends sit beneath the barge boards.
    roof(b,-front,-back,left,right,top,pitch,.911,.584,axis='z',detail=1,seed=36)
    for x in np.linspace(left+.205,right-.205,9):
        y=top+min(x-left,right-x)*.434
        b.box((x,y-.187,front+.441),(.114,.162,.52),BEAM,DARK,skip='back top')
        brace(b,w.p(x-left,y-.645,.009),w.p(x-left,y-.193,.763),.078,BEAM,DARK)
    for side in (-1,1):
        ridge=w.p(middle,top+middle*.434,1.002)
        eave=w.p(middle+side*(middle+.911),top-.911*.434,1.002)
        brace(b,ridge,eave,.156,BEAM,DARK)
        for t in np.linspace(.035,.961,23):
            p=ridge+(eave-ridge)*t
            p[1]-=.129
            h=.17+.122*cos(t*54.5+side)+.049*sin(t*152)
            q=p+np.array([[.026,0,-.021],[0,0,.03],[-.026,0,-.021]])
            for i in range(3):
                b.poly([q[i],p+[0,-h,0],q[i-1]],[(.2,.3),(.22,.6),(.27,.3)],SNOW)
    b.box(((left+right)/2,top+3.99,front+.832),(.036,.693,.036),METAL)
    b.box(((left+right)/2,top+4.374,front+.832),(.30,.038,.038),METAL)
    b.rect((right,-1.16,back),(left-right,0,0),(0,top+1.16,0),STONE)

    # The lower choir, flanked by the two short side chapels.
    for a,c,z,height in ((-7.25,2.30,-29.65,7.19),(left,-7.25,-22.29,5.51),(2.30,right,-22.29,5.51)):
        b.box(((a+c)/2,(height-1.2)/2,(back+z)/2),((c-a)/2,(height+1.2)/2,(back-z)/2),STONE,skip='top bottom front')
        if z<-23:
            for start,end in [((c,-22.29),(c,z)),((a,z),(a,-22.29))]:
                wall=Wall(b,start,end)
                for center in (1.72,5.46):lancet(wall,center,3.34,.475,1.718)
                wall.bar(3.43,3.93,-1.2,height-.1,0,.187,STONE)
        w=Wall(b,(c,z),(a,z))
        lancet(w,w.L/2,2.51,.464,1.736)
        gable(b,a,c,z,height,pitch,STONE,-1)
        roof(b,-back,-z,a,c,height,pitch,.583,.484,axis='z',detail=1,end=(0,1),seed=13)

def saint_bernard():
    # IGN batiment.24643183, relative to the front section of the nave.
    b=B()
    bernard_nave(b)
    bernard_tower(b)
    # The survey fits the forecourt behind the tower into the same rectangle.
    # A low retaining wall keeps its collision boundary legible from the lane.
    for a,end in [((10.82,-.63),(10.82,-5.17)),((10.82,-5.17),(5.47,-5.17))]:
        w=Wall(b,a,end)
        w.bar(0,w.L,-1.6,1.669,-.322,.051,STONE,skip='bottom')
        w.bar(-.062,w.L+.062,1.669,1.902,-.368,.097,SNOW,skip='bottom')
    b.slab([[(x,1.26+.12*cos(3.5*x-z),z) for x in np.linspace(5.43,10.64,6)]
            for z in np.linspace(-.51,-5.02,6)])
    # Cool the grey schist and break up the repeated stone courses.
    uv=np.array(b.uv)
    stone=np.all(np.floor(4*uv)==[2,0],axis=1)
    wall=np.array(b.v)[stone]
    weathering=.96+.24*vnoise(wall*[.63,.19,.63],4)+.12*vnoise(wall*1.12,8)
    color=np.array(b.c)
    color[stone]*=weathering[:,None]*[.781,.849,.99]
    b.c=color
    rng=np.random.default_rng(1664)
    for face in b.f:
        if not stone[face[0]]:continue
        row=list(face)
        offset=rng.uniform(-.041,.041)
        u=uv[row,0]-.625
        uv[row,0]=.625+offset+u*rng.choice([-1,1])*(1-8*abs(offset))
    b.uv=uv
    return b.done('saint_bernard',sheet)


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


objects=[arc_clock(),boisses(),dormer(),rosset(),saint_bernard()]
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
