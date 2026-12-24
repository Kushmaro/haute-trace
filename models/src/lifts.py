"""Lifts in game metres. The hanger grips the cable at y=0. Tower height is scaled
to put y=10.86 at the haul rope, with the two lines at x=±3 before scaling."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
from terminal import station
from mathutils.bvhtree import BVHTree

fresh(1,(64,64))
paint=pbr('LiftPaint',rough=.42,vcol=True)
glass=pbr('LiftGlass',rough=.12,vcol=True,Metallic=.35)
RED,NAVY,ICE,STEEL,DARK,WHITE,SNOWC,CONC=map(srgb,(0xd52d20,0x24364a,0xc9d6e0,0x93a1ac,0x1b2029,0xf1efe8,0xf5f9fe,0xa3a5a4))
RUBBER,ALLOY,ORANGE,PAD=map(srgb,(0x12171e,0x627889,0xf0661f,0x303743))

class K:
    def __init__(s): s.v=[]; s.f=[]; s.c=[]; s.g=[]; s.s=[]
    def face(s,P,c,g=0):
        k=len(s.v); s.v.extend(P); s.f.append(tuple(range(k,k+len(P))))
        s.c.append(c); s.g.append(g); s.s.append(False)

    def box(s,c,h,col,R=np.eye(3)):
        c=np.array(c,float); X,Y,Z=(R@np.diag(h)).T
        for o,U,V in((c-X-Y+Z,2*X,2*Y),(c+X-Y-Z,-2*X,2*Y),(c+X-Y+Z,-2*Z,2*Y),(c-X-Y-Z,2*Z,2*Y),(c-X+Y+Z,2*X,-2*Z),(c-X-Y-Z,2*X,2*Z)):
            s.face([o,o+U,o+U+V,o+V],col)

    def loft(s,rows,colors,windows=()):
        """Counterclockwise rings looking back down the extrusion. Flat end caps."""
        n=len(rows[0]); base=len(s.v)
        for ring in rows: s.v.extend(ring)
        for j,c in enumerate(colors):
            # Interpolate glazing between adjacent rings, without blending the seals.
            bottom=colors[j-1] if j in windows and j-1 in windows else c
            for i in range(n):
                a=base+j*n+i; b=base+j*n+(i+1)%n
                s.f.append((a,b,b+n,a+n)); s.c.append((bottom,bottom,c,c)); s.g.append(int(j in windows)); s.s.append(True)
        s.face(rows[0][::-1],colors[0]); s.face(rows[-1],colors[-1])

    def tube(s,pts,r,col,n=8):
        pts=np.array(pts,float); r=np.broadcast_to(r,len(pts)); rows=[]
        # Transport the cross section through the bends without twisting the rail.
        a=np.array([.31,.2,.93])
        for i,p in enumerate(pts):
            d=pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]; d/=np.linalg.norm(d)
            a=a-(a@d)*d; a/=np.linalg.norm(a); b=np.cross(d,a)
            rows.append([p+r[i]*(a*math.cos(t)+b*math.sin(t)) for t in np.arange(n)*math.tau/n])
        s.loft(rows,[col]*(len(rows)-1))

    def done(s,name,det):
        me=bpy.data.meshes.new(name); me.from_pydata(G2B(s.v).tolist(),[],s.f)
        me.materials.append(paint); me.materials.append(glass)
        me.polygons.foreach_set('material_index',s.g); me.polygons.foreach_set('use_smooth',s.s)
        me.update()
        # Bake local shadowing into the vertex colours. Keep a single paint draw
        # for all seats, steelwork and rubber, even on a full eight-place chair.
        cols=np.ones((len(me.loops),4),np.float32)
        for p,c in zip(me.polygons,s.c): cols[p.loop_start:p.loop_start+p.loop_total,:3]=c
        if det:
            tree=BVHTree.FromPolygons([v.co for v in me.vertices],s.f)
            directions=[Vector((math.cos(i*2.4)*math.sqrt(1-z*z),math.sin(i*2.4)*math.sqrt(1-z*z),z))
                        for i,z in enumerate(np.linspace(-.97,.97,32))]
            for i,v in enumerate(me.loops):
                n=me.corner_normals[i].vector; p=me.vertices[v.vertex_index].co+n*.003
                occ=0
                for d in directions:
                    w=n.dot(d)
                    if w<=0: continue
                    dist=tree.ray_cast(p,d,.32)[3]
                    if dist is not None: occ+=w*(1-dist/.32)
                cols[i,:3]*=max(.32,1-occ*.092)
        a=me.color_attributes.new('Color','FLOAT_COLOR','CORNER'); a.data.foreach_set('color',cols.ravel())
        ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob)
        return ob

def rounded(w,d,r,n=2):
    """A rounded rectangle with evenly sampled corners and straight sides."""
    for x,z,i in ((1,1,0),(-1,1,1),(-1,-1,2),(1,-1,3)):
        for t in np.linspace(i*math.pi/2,(i+1)*math.pi/2,n+1):
            yield x*(w-r)+r*math.cos(t),z*(d-r)+r*math.sin(t)

def snowpad(k,c,w,d,h):
    rows=[[(c[0]+u*q,c[1]+h*y,c[2]-v*q) for u,v in rounded(w,d,min(w,d)*.58)] for y,q in ((0,1),(.72,.93),(1,.73))]
    k.loft(rows,[SNOWC,SNOWC])

def hanger(k,bottom,det):
    """Detachable grip, running rollers, suspension and lower pivot."""
    # Both travel directions put the tower to the right of the carrier.
    pts=[(-.12,0,0),(-.32,-.20,0),(-.48,-.50,0),(-.48,bottom+.57,0),(-.32,bottom+.30,0),(0,bottom,0)]
    k.tube(pts,[.065,.07,.07,.07,.075,.09],ALLOY,9 if det else 5)
    k.box((-.08,0,0),(.12,.078,.31),STEEL)
    if not det: return
    k.box((-.18,.08,0),(.052,.05,.38),NAVY)
    for z in (-.26,.26):
        k.box((.0,-.025,z),(.096,.065,.045),ALLOY)
        k.tube([(-.2,.08,z),(-.31,.08,z)],.09,RUBBER,10)
        k.tube([(-.30,.08,z),(-.325,.08,z)],.049,ICE,8)
    k.tube([(-.1,.04,0),(-.48,.23,0)],.034,STEEL,6)
    k.tube([(-.48,.23,-.05),(-.48,.23,.05)],.064,DARK,8)
    k.tube([(0,bottom,-.125),(0,bottom,.125)],.12,NAVY,10)
    k.tube([(0,bottom,-.14),(0,bottom,.14)],.058,ICE,8)

def gondola(det=1):
    k=K()
    # Tapered cabin with a recessed panoramic window, rubber seals, rub rail
    # and a footwell that rolls under the chassis.
    profile=[(-4.02,.68,DARK),(-3.96,.84,RUBBER),(-3.88,.925,RUBBER),
             (-3.81,.951,RED),(-3.35,.993,RED),(-3.31,1,WHITE),(-3.26,1,WHITE),
             (-3.24,1.005,DARK),(-3.195,1.005,DARK),(-3.18,.99,DARK),
             (-2.96,.991,srgb(0x314454)),(-2.61,.98,srgb(0x284152)),
             (-2.24,.95,srgb(0x43637c)),(-2.13,.934,srgb(0x4c6a85)),
             (-2.115,.95,DARK),(-2.055,.946,DARK),(-2.00,.934,RED),
             (-1.93,.89,WHITE),(-1.85,.78,WHITE),(-1.80,.58,WHITE)]
    if not det: profile=[profile[i] for i in (0,2,4,6,9,12,13,16,19)]
    rows=[[(x*r,y,-z*r) for x,z in rounded(1.16,1,.41,6 if det else 2)] for y,r,c in profile]
    k.loft(rows,[c for y,r,c in profile[1:]],[i for i in range(len(profile)-1) if -3.18<=profile[i][0]<-2.13])
    if det:
        snowpad(k,(0,-1.88,0),.96,.80,.15)
        # Insulated ceiling, handrails and two facing upholstered benches.
        k.box((0,-2.066,0),(.95,.029,.76),PAD)
        k.box((0,-3.856,0),(.86,.06,.82),DARK)
        for s in (-1,1):
            k.box((0,-3.49,s*.53),(.91,.065,.258),RUBBER)
            k.box((0,-3.32,s*.825),(.88,.371,.038),NAVY,rotx(.08*s))
            for x in (-.6,0,.6):
                k.box((x,-3.393,s*.56),(.292,.045,.22),PAD)
                k.box((x,-3.124,s*.77),(.287,.17,.029),PAD,rotx(.08*s))
                k.box((x,-3.00,s*.728),(.276,.009,.012),ALLOY)
            k.tube([(-.84,-2.125,s*.56),(-.84,-2.25,s*.56),(.84,-2.25,s*.56),(.84,-2.125,s*.56)],.017,STEEL,6)
            k.box((s*1.04,-3.504,0),(.026,.32,.49),NAVY)
            k.box((s*1.018,-3.184,0),(.037,.013,.49),ALLOY)
        # Door frames and seals follow the curvature of the glass.
        for s in (-1,1):
            for z in (-.56,0,.56):
                k.tube([(s*r*1.16,y,z*r) for y,r,c in profile[2:17]],.025 if z else .018,DARK,5)
            for x in (-.75,.75):
                k.tube([(x*r,y,s*r) for y,r,c in profile[9:15]],.038,DARK,6)
            k.box((0,-3.85,s*.94),(.58,.035,.025),DARK)
            k.box((s*.50,-3.995,0),(.045,.037,.81),DARK)
            for x in (-.5,.5):
                k.box((x,-3.91,s*.90),(.07,.022,.022),ICE)
            # Twin-peak badge and louvres follow the taper of the footwell.
            crest=[(-.24,-.084),(-.072,.106),(.015,.006),(.085,.074),(.224,-.084),
                   (.16,-.084),(.082,.005),(.015,-.061),(-.072,.037),(-.176,-.084)]
            k.face([(x,y-3.57,s*(.978+.091*y)) for x,y in crest[:: -s]],WHITE)
            for x in (-.50,.50):
                for i in range(3): k.box((x,-3.50-i*.05,s*(.98-i*.0046)),(.119,.012,.008),DARK,rotz(-.15))
            # Individual ski pockets, waist-height retaining rail and curved tips.
            for z in (-.56,.56):
                k.box((s*1.20,-3.64,z),(.13,.04,.03),STEEL)
                k.box((s*1.21,-2.61,z),(.13,.027,.02),STEEL)
            k.box((s*1.32,-2.61,0),(.02,.027,.58),STEEL)
            k.box((s*1.295,-3.66,0),(.06,.045,.58),STEEL)
            for z,col in ((-.39,srgb(0x078391)),(-.02,srgb(0xdd671b)),(.36,WHITE)):
                k.box((s*1.27,-3.55,z),(.078,.132,.138),DARK)
                k.box((s*1.27,-3.433,z),(.088,.02,.146),PAD)
                for q in (z-.057,z+.057):
                    k.box((s*1.26,-2.74,q),(.012,.71,.05),col)
                    k.box((s*1.286,-1.964,q),(.011,.078,.048),col,rotz(-s*.36))
                    k.box((s*1.277,-2.20,q),(.006,.045,.049),NAVY)
                    for y in (-2.77,-3.05): k.box((s*1.295,y,q),(.031,.055,.033),RUBBER)
    k.box((0,-1.74,0),(.46,.078,.33),DARK)
    k.box((0,-1.64,0),(.29,.089,.16),STEEL)
    hanger(k,-1.55,det)
    return k

def cushion(k,c,R):
    # A red wraparound shell, black piping and inset foam. Both cushions
    # are sculpted in the same frame, with the seating surface facing -Z.
    rows=[]
    for z,w,h in ((.059,.248,.232),(.033,.287,.266),(-.029,.287,.266),(-.054,.256,.237),(-.069,.222,.218)):
        rows.append([c+R@np.array([x,-y,z]) for x,y in rounded(w,h,.055)])
    k.loft(rows,[RED,RED,DARK,PAD])

def chair(det=1,seats=4):
    """0.60 m pitch. Rider origin y=-3.12, ski base y=-3.64 in this frame."""
    k=K(); h=seats*.3; centers=[(i-(seats-1)/2)*.6 for i in range(seats)]
    hanger(k,-1.89,det)
    k.box((0,-1.963,.035),(h+.035,.046,.048),ALLOY)
    k.box((0,-3.23,.135),(h,.045,.045),ALLOY)
    for s in (-1,1):
        x=s*(h+.016)
        k.tube([(x,-1.94,.04),(x,-2.16,.19),(x,-2.55,.29),(x,-3.13,.205),(x,-3.23,.117),(x,-3.23,-.32)],.034,STEEL,7 if det else 4)
    if not det:
        k.box((0,-3.18,-.116),(h,.059,.26),PAD,rotx(.08))
        k.box((0,-2.84,.22),(h,.27,.055),RED,rotx(.16))
        k.box((0,-2.84,.165),(h-.025,.22,.02),PAD,rotx(.16))
        k.box((0,-2.825,-.46),(h,.027,.027),DARK)
        return k
    for x in centers:
        cushion(k,np.array((x,-3.182,-.104)),rotx(math.pi/2+.065))
        cushion(k,np.array((x,-2.84,.218)),rotx(.16))
        k.box((x,-2.70,.301),(.204,.018,.012),WHITE,rotx(.16))
    k.tube([(-h,-3.247,-.30),(h,-3.247,-.30)],.031,STEEL)
    k.tube([(-h,-2.85,.30),(h,-2.85,.30)],.037,ALLOY)
    k.tube([(-h,-2.585,.31),(h,-2.585,.31)],.031,NAVY)
    for s in (-1,1):
        x=s*(h+.016)
        k.tube([(x-.055,-2.535,.29),(x+.055,-2.535,.29)],.076,NAVY,10)
        k.tube([(x-.065,-2.535,.29),(x+.065,-2.535,.29)],.038,ICE,8)
        k.tube([(x,-2.535,.29),(x,-2.79,-.40),(x,-2.815,-.46)],.024,STEEL)
        k.tube([(x,-2.718,-.205),(x,-2.768,-.341)],.037,RUBBER)
        k.tube([(x,-2.84,.294),(s*h*.63,-3.13,.263),(s*h*.53,-3.23,.135)],.022,ALLOY,6)
    k.tube([(-h-.034,-2.815,-.46),(h+.034,-2.815,-.46)],.027,STEEL)
    for x in centers:
        k.tube([(x-.202,-2.815,-.46),(x+.202,-2.815,-.46)],.039,DARK)
        k.tube([(x,-2.818,-.46),(x,-3.045,-.541),(x,-3.56,-.59),(x,-3.658,-.59)],.017,STEEL,6)
        k.tube([(x,-2.865,-.48),(x,-3.014,-.535)],.029,ORANGE,6)
        k.box((x,-3.658,-.59),(.225,.025,.048),DARK,rotx(.13))
    snowpad(k,(0,-2.58,.257),h-.025,.063,.029)
    return k

def pylon(det=1):
    k=K(); n=20 if det else 8
    k.box((0,-1.2,0),(.95,2.0,.95),CONC)
    k.tube([(0,.7,0),(0,5.4,0)],[.52,.44],STEEL,n)
    k.tube([(0,5.34,0),(0,5.54,0)],.50,ALLOY,n)
    k.tube([(0,5.5,0),(0,10.45,0)],[.44,.34],STEEL,n)
    k.tube([(0,.98,0),(0,2.91,0)],[.58,.55],ORANGE,n)
    k.box((0,10.21,0),(3.23,.16,.19),ALLOY)
    if det:
        snowpad(k,(0,.79,0),.97,.97,.15)
        k.tube([(0,.8,0),(0,.96,0)],.72,ALLOY,n)
        for y in (1.2,2.72):
            k.tube([(0,y,0),(0,y+.045,0)],.585 if y<2 else .56,DARK,n)
        for y in (5.36,5.51): k.tube([(0,y,0),(0,y+.028,0)],.54,STEEL,n)
        for y in (10.04,10.385): k.box((0,y,0),(3.24,.026,.267),STEEL)
        snowpad(k,(0,10.4,0),3.21,.251,.084)
        # Ladder with mounting brackets and a safety cage on the upper part.
        for x in (-.22,.22):
            k.tube([(x,.91,.73),(x,11.31,.73)],.022,ALLOY,6)
            for y in (1.1,3.8,6.6,9.7): k.box((x,y,.46),(.022,.035,.275),ALLOY)
        for i in range(32):
            y=1.19+i*.32
            k.tube([(-.22,y,.73),(.22,y,.73)],.016,ICE,4)
        for y in (4.65,5.95,7.25,8.55,9.85):
            k.tube([(.22,y,.73),(.37,y,1.05),(.26,y,1.31),(0,y,1.405),(-.26,y,1.31),(-.37,y,1.05),(-.22,y,.73)],.022,ALLOY,4)
        for x in (-.26,.26): k.tube([(x,4.65,1.31),(x,9.85,1.31)],.016,ALLOY,4)
        for z in (-.49,.762):
            k.box((0,3.70,z),(.255,.255,.018),DARK)
            k.box((0,3.70,z),(.23,.23,.023),srgb(0xffc526))
            k.box((0,3.76,z),(.026,.10,.03),DARK)
            k.box((0,3.575,z),(.026,.026,.03),DARK)
        k.box((0,10.42,.47),(.39,.036,.25),ALLOY)
    for s in (-1,1):
        k.tube([(s*.23,9.08,0),(s*2.15,10.13,0)],.097,ALLOY,8 if det else 4)
        k.box((3*s,10.415,0),(.072,.101,1.76),NAVY)
        for z in ((-1.5,-.9,-.3,.3,.9,1.5) if det else (-1.35,1.35)):
            def disc(w,r,c,steps):
                k.tube([(3*s-w,10.64,z),(3*s+w,10.64,z)],r,c,steps)
            disc(.065,.22,RUBBER,14 if det else 6)
            if det:
                disc(.079,.174,STEEL,12)
                disc(.091,.087,ALLOY,8)
                disc(.15,.048,ICE,6)
        if not det: continue
        # Paired rocker plates, axle pins and keepers, all clear of the haul rope.
        for z in (-1.20,0,1.20):
            for x in (3*s-.114,3*s+.114):
                k.box((x,10.61,z),(.02,.068,.37),ALLOY)
                k.box((x,10.49,z),(.027,.09,.11),STEEL)
            k.tube([(3*s-.155,10.48,z),(3*s+.155,10.48,z)],.048,ORANGE,8)
        # Cantilevered maintenance walkway and continuous handrail.
        k.box((2.30*s,9.99,0),(.388,.04,1.78),ALLOY)
        for z in (-1.74,0,1.74):
            k.box((2.30*s,9.91,z),(.377,.045,.039),STEEL)
            k.tube([(1.73*s,9.87,0),(2.3*s,9.91,z)],.046,STEEL,6)
            k.tube([(1.95*s,9.99,z),(1.95*s,11.07,z)],.024,STEEL,6)
        for y in (10.58,11.07):
            k.tube([(2.63*s,y,-1.74),(1.95*s,y,-1.74),(1.95*s,y,1.74),(2.63*s,y,1.74)],.022,STEEL,6)
        for z in (-1.74,1.74): k.tube([(2.63*s,9.99,z),(2.63*s,11.07,z)],.024,STEEL,6)
    return k

obs=[]; models={'station':lambda d: station(K,d,rounded),'gondola':gondola,'pylon':pylon,**{f'chair_{n}':lambda d,n=n: chair(d,n) for n in range(1,9)}}
for n,f in models.items():
    for d in (1,0): obs.append(f(d).done(n+('' if d else '_lod1'),d))
save('lifts'); export('lifts',obs)
