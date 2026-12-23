"""Gondola, chair and pylon in the game's own hanging frame (cable at y=0; pylon cable at y=11)."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
fresh(1,(64,64)); paint=pbr('LiftPaint',rough=.42,vcol=True); glass=pbr('LiftGlass',rough=.06,vcol=True,Metallic=.35)
RED,NAVY,ICE,STEEL,DARK,WHITE,SNOWC,CONC=map(srgb,(0xd8321c,0x14243c,0xc9d6e0,0x8c98a3,0x20262e,0xf1efe8,0xf5f9fe,0xa3a5a4))
class K:
    def __init__(s): s.v=[];s.f=[];s.c=[];s.g=[];s.s=[]
    def face(s,P,c,g=0,sm=0): k=len(s.v); s.v+= [tuple(p) for p in P]; s.f.append(tuple(range(k,k+len(P)))); s.c.append(c); s.g.append(g); s.s.append(sm)
    def box(s,c,h,col,R=np.eye(3),bev=.0):
        c=np.array(c,float); X,Y,Z=(R@np.diag(h)).T
        for o,U,V in((c-X-Y+Z,2*X,2*Y),(c+X-Y-Z,-2*X,2*Y),(c+X-Y+Z,-2*Z,2*Y),(c-X-Y-Z,2*Z,2*Y),(c-X+Y+Z,2*X,-2*Z),(c-X-Y-Z,2*X,2*Z)): s.face([o,o+U,o+U+V,o+V],col)
    def tube(s,pts,r,col,n=8):
        pts=np.array(pts,float); r=np.broadcast_to(r,len(pts)); R=[]
        for i,p in enumerate(pts):
            d=pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]; d/=np.linalg.norm(d); a=np.cross(d,[.31,.2,.93]); a/=np.linalg.norm(a); b=np.cross(d,a); R.append([p+r[i]*(a*math.cos(6.2832*k/n)+b*math.sin(6.2832*k/n)) for k in range(n)])
        k0=len(s.v)
        for q in R: s.v+= [tuple(p) for p in q]
        for i in range(len(R)-1):
            for k in range(n): s.f.append((k0+i*n+k,k0+i*n+(k+1)%n,k0+(i+1)*n+(k+1)%n,k0+(i+1)*n+k)); s.c.append(col); s.g.append(0); s.s.append(1)
        for i,fl in((0,1),(len(R)-1,0)): s.face(R[i][::-1] if fl else R[i],col)
    def done(s,name):
        me=bpy.data.meshes.new(name); me.from_pydata(G2B(np.array(s.v)).tolist(),[],s.f); me.materials.append(paint); me.materials.append(glass); me.polygons.foreach_set('material_index',s.g); me.polygons.foreach_set('use_smooth',[bool(x) for x in s.s])
        a=me.color_attributes.new('Color','FLOAT_COLOR','CORNER'); a.data.foreach_set('color',np.array([[*s.c[i],1] for i,p in enumerate(me.polygons) for _ in p.loop_indices]).ravel()); bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
        ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob); return ob
def snowpad(k,c,w,d,h,n=10):
    rows=[[(c[0]+w*q*np.sign(math.cos(a))*abs(math.cos(a))**.5,c[1]+h*math.sqrt(max(0,1-q**3)),c[2]+d*q*np.sign(math.sin(a))*abs(math.sin(a))**.5) for a in np.linspace(0,2*math.pi,4*n+1)] for q in(.02,.5,.85,1)]
    k0=len(k.v); m=4*n+1
    for r in rows: k.v+=r
    for i in range(3):
        for j in range(m-1): k.f.append((k0+i*m+j,k0+i*m+j+1,k0+(i+1)*m+j+1,k0+(i+1)*m+j)); k.c.append(SNOWC); k.g.append(0); k.s.append(1)
def gondola(det=1):
    k=K(); n=48 if det else 16; W,D=1.16,1.0
    prof=[(-4.02,.62),(-3.97,.80),(-3.86,.92),(-3.60,.975),(-3.30,.995),(-3.24,1.0),(-3.16,1.0),(-2.60,.985),(-2.12,.94),(-2.02,.925),(-1.93,.88),(-1.84,.76),(-1.78,.5),(-1.77,.0)]
    if not det: prof=[prof[i] for i in(0,2,5,6,8,9,11,13)]
    def pt(a,y,r): c,s=math.cos(a),math.sin(a); e=.34; return (W*r*np.sign(c)*abs(c)**e,y,D*r*np.sign(s)*abs(s)**e)
    A=[2*math.pi*(i+.5)/n for i in range(n)]; k0=len(k.v)
    for y,r in prof: k.v+=[pt(a,y,r) for a in A]
    for j in range(len(prof)-1):
        ym=(prof[j][0]+prof[j+1][0])/2
        for i in range(n):
            a=(A[i]+A[(i+1)%n]+(2*math.pi if i==n-1 else 0))/2; c,s=abs(math.cos(a)),abs(math.sin(a)); pil=abs(c-s)<.20 or (s<.09); win=-3.16<ym<-2.10
            col=DARK if ym<-3.95 else RED if ym<-3.26 else WHITE if ym<-3.16 else (srgb(0x18222e) if pil else srgb(0x3d5f7d)*(.55+.9*(ym+3.2))) if win else RED if ym<-2.0 else WHITE*.95
            k.f.append((k0+j*n+i,k0+j*n+(i+1)%n,k0+(j+1)*n+(i+1)%n,k0+(j+1)*n+i)); k.c.append(col); k.g.append(1 if win and not pil else 0); k.s.append(1)
    k.face([pt(a,-4.02,.62) for a in A],DARK)
    snowpad(k,(0,-1.86,0),.98,.84,.20,6 if det else 2)
    if det:
        for s in(-1,1):
            k.box((s*1.185,-2.98,0),(.012,.95,.012),DARK); k.box((s*1.20,-3.50,0),(.045,.03,.62),STEEL); k.box((s*1.27,-3.62,0),(.07,.10,.60),DARK); k.box((s*1.24,-2.72,0),(.02,.02,.62),STEEL)
            for q,cc in((-.42,srgb(0x2bb3c4)),(-.33,srgb(0x2bb3c4)),(.10,srgb(0xf0761f)),(.19,srgb(0xf0761f)),(.45,srgb(0xe9e4d8)),(.54,srgb(0xe9e4d8))): k.box((s*1.28,-2.86,q),(.014,.80,.040),cc,rotx(.03))
        for z in(-1,1): k.box((0,-3.42,z*1.005),(.34,.10,.01),NAVY); 
    k.box((0,-1.66,0),(.42,.07,.30),DARK)
    k.tube([(0,-1.62,0),(.10,-1.45,0),(.34,-1.15,0),(.44,-.80,0),(.42,-.45,0),(.30,-.16,0),(.10,-.02,0)],[.075,.075,.07,.065,.065,.065,.06],NAVY,10 if det else 5)
    k.box((.06,.0,0),(.13,.09,.34),STEEL)
    if det:
        for z in(-.24,.24): k.tube([(-.10,.02,z),(-.02,.02,z)],.10,DARK,12)
    return k
def chair(det=1,seats=4):
    """Seats are .6 m apart, matching pitch in dist/lifts.js."""
    k=K(); h=seats*.3-.03; at=lambda n,w: [(i-(n-1)/2)*w for i in range(n)]
    k.tube([(0,0,0),(.12,-.25,0),(.30,-.7,0),(.30,-1.5,0),(.10,-1.95,0),(0,-2.05,0)],.05,NAVY,8 if det else 5); k.box((0,.0,0),(.11,.08,.26),STEEL); k.box((0,-2.06,.0),(h+.01,.04,.04),NAVY)
    for s in(-1,1): k.tube([(s*h,-2.06,0),(s*h,-2.9,.05),(s*h,-3.22,-.05),(s*h,-3.24,-.52)],.030,NAVY,6)
    for x in(at(seats,.6) if det else [0]):
        w=.285 if det else h-.06; k.box((x,-3.20,-.26),(w,.055,.26),RED,rotx(.10)); k.box((x,-2.90,.055),(w,.27,.045),RED,rotx(.16))
        if det: k.box((x,-3.145,-.27),(w*.9,.02,.22),DARK,rotx(.10)); k.box((x,-2.89,.0),(w*.88,.22,.02),DARK,rotx(.16))
    if det:
        b=h-.03; k.tube([(-b,-2.45,.0),(-b,-2.72,-.52),(b,-2.72,-.52),(b,-2.45,.0)],.022,STEEL,6); m=max(1,seats//2)
        for x in at(m,seats*.6/m): k.tube([(x,-2.72,-.52),(x,-3.45,-.62)],.018,STEEL,6); k.tube([(x-.24,-3.46,-.62),(x+.24,-3.46,-.62)],.022,STEEL,6)
    snowpad(k,(0,-2.62,.075),h-.05,.05,.05,2); return k
def pylon(det=1):
    k=K(); n=20 if det else 8; k.box((0,-1.2,0),(.95,2.0,.95),CONC); snowpad(k,(0,.80,0),.98,.98,.20,4 if det else 1); k.tube([(0,.6,0),(0,.72,0)],.80,STEEL,n)
    k.tube([(0,.7,0),(0,5.4,0)],[.52,.44],srgb(0x7d929f),n); k.tube([(0,5.36,0),(0,5.52,0)],.56,STEEL,n); k.tube([(0,5.5,0),(0,10.45,0)],[.44,.34],srgb(0x7d929f),n)
    k.tube([(0,1.5,0),(0,2.9,0)],[.525,.505],srgb(0xf0661f),n)
    k.box((0,10.40,0),(3.35,.20,.24),srgb(0x7d929f)); snowpad(k,(0,10.6,0),3.3,.24,.12,3 if det else 1)
    for s in(-1,1):
        a=np.array([s*.3,9.3,0]); b=np.array([s*2.1,10.25,0]); k.tube([a,b],.09,srgb(0x7d929f),8 if det else 4)
        k.box((3*s,10.52,0),(.07,.10,1.75),NAVY)
        for z in((-1.5,-.9,-.3,.3,.9,1.5) if det else (-1.2,1.2)):
            k.tube([(3*s-.07,10.78,z),(3*s+.07,10.78,z)],.215 if det else .22,DARK,16 if det else 6); 
            if det: k.tube([(3*s-.09,10.78,z),(3*s+.09,10.78,z)],.07,STEEL,8); k.box((3*s+.11*s,10.70,z),(.02,.12,.05),srgb(0xf0661f))
        if det:
            k.box((2.35*s,10.05,0),(.42,.02,1.5),STEEL); 
            for z in(-1.5,1.5): k.tube([(2.35*s,10.05,z),(2.35*s,11.0,z)],.02,STEEL,5)
            k.tube([(1.95*s,11.0,-1.5),(1.95*s,11.0,1.5)],.02,STEEL,5)
    if det:
        for x in(-.2,.2): k.tube([(x,1.0,.62),(x,10.2,.48)],.020,STEEL,5)
        for i in range(28): y=1.2+i*.32; z=.62-.14*(y-1)/9.2; k.tube([(-.2,y,z),(.2,y,z)],.014,STEEL,4)
        k.box((0,3.6,.50),(.30,.30,.02),srgb(0xf4c21c)); k.box((0,3.6,.525),(.06,.18,.005),DARK)
    return k
obs=[]; models={'gondola':gondola,'pylon':pylon,**{f'chair_{n}':lambda d,n=n: chair(d,n) for n in range(1,9)}}
for n,f in models.items():
    for d in(1,0): obs.append(f(d).done(n+('' if d else '_lod1')))
save('lifts'); export('lifts',obs)
