"""Boulders and crags: fractured, stratified stone with settled snow. Footprints match the game's colliders."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
fresh(1,(64,64))
def stone(seed,c,r,h,n=13,tilt=.18,bed=.17):
    """Convex block cut by joints along a tilted bedding plane; +Z faces downhill."""
    g=np.random.default_rng(seed); pl=[]
    Rm=rotz(tilt*g.uniform(-1,1))@rotx(tilt*g.uniform(-1,1))
    for i in range(n):
        a=2*math.pi*(i+g.uniform(-.25,.25))/n; e=g.choice([.0,.05,.22,.5],p=[.35,.3,.22,.13]); v=u3(np.array([math.cos(a),e,math.sin(a)])); 
        ext=1/math.sqrt((v[0]/r[0])**2+(v[2]/r[1])**2+1e-9)*g.uniform(.80,1.0) if e<.3 else None
        d=ext if ext else (h*v[1]+.52*r[0]*abs(v[0])+.52*r[1]*abs(v[2]))*g.uniform(.80,.98)
        pl.append((v,d))
    top=u3(Rm@np.array([g.uniform(-.2,.2),1,g.uniform(-.15,.25)])); pl.append((top,h*g.uniform(.86,.95)))
    c=np.array(c,float)
    def f(p):
        q=p-c; q=q+.045*np.stack([fbm(p*1.7,2,seed),0*p[...,0],fbm(p*1.7,2,seed+5)],-1)
        d=np.full(p.shape[:-1],-9.)
        for v,dd in pl: d=smax(d,q@v-dd,.022)
        s=q@Rm.T; lay=s[...,1]/bed+.35*fbm(p*1.3,2,seed+2); k=np.floor(lay); fr=lay-k
        step=(np.sin(k*12.9898+seed)*43758.5453)%1
        d=d+.13*step*min(r)
        d=d+.030*np.exp(-(np.minimum(fr,1-fr)/.10)**2)                     # bedding cracks
        w=np.abs(vnoise(p*np.array([2.6,1.1,2.6]),seed+7)); d=d+.05*np.exp(-(w/.035)**2)     # joints
        return d+.022*fbm(p*7,3,seed+3)+.028*fbm(p*2.4,2,seed+4)
    return f
u3=lambda v:v/np.linalg.norm(v)
def snowcap(rock,H,taper=.55):
    ks=np.linspace(0,H,5)
    def f(p):
        d=np.full(p.shape[:-1],9.)
        for k in ks[1:]: d=np.minimum(d,rock(p-np.array([0,k,0]))+taper*k+.035)
        return d+.018*fbm(p*2.2,2,77)
    return f
U=lambda *fs:(lambda p:np.minimum.reduce([f(p) for f in fs]))
defs={
 'rock_a':(U(stone(3,(0,0,0),(1.22,1.02),1.12)),(-1.5,-.75,-1.4),(1.5,1.6,1.4),.34,(900,240,90)),
 'rock_b':(U(stone(11,(-.18,0,.05),(1.0,.9),1.35,11),stone(12,(.72,0,.12),(.52,.6),.62,9)),(-1.5,-.75,-1.4),(1.5,1.9,1.4),.30,(1000,260,90)),
 'rock_c':(U(stone(21,(0,0,0),(1.25,.95),.72,12,bed=.12),stone(22,(-.55,0,.35),(.5,.5),.95,9)),(-1.6,-.75,-1.4),(1.6,1.4,1.4),.30,(900,240,90)),
 'crag_a':(U(stone(31,(0,0,-.12),(1.32,.93),1.62,14),stone(32,(-1.28,0,.15),(.92,.78),1.05,12),stone(33,(1.43,0,.04),(.82,.76),1.28,12),stone(34,(.39,0,.78),(.72,.48),.60,10)),(-2.5,-.8,-1.35),(2.5,2.2,1.6),.32,(2000,560,130)),
 'crag_b':(U(stone(41,(-.7,0,-.05),(1.15,.9),2.0,13,.3),stone(42,(.62,0,-.05),(1.05,.85),1.45,12,.3),stone(43,(1.65,0,.12),(.6,.66),.85,10),stone(44,(-1.65,0,.2),(.62,.6),.9,10)),(-2.6,-.8,-1.35),(2.6,2.6,1.6),.32,(2000,560,130)),
}
LOW=-.75
def high(n):
    rk,lo,hi,H,tg=defs[n]; sn=snowcap(rk,H); h=sdfmesh(n+'_hi',lambda p:np.minimum(rk(p),sn(p)),lo,hi,.030 if n[0]=='r' else .042,1)
    v=coords(h); v[v[:,1]<LOW+.12,1]=-2.3; np.savez(out('blend','hi_'+n+'.npz'),v=v,f=np.array([list(p.vertices) for p in h.data.polygons]))
if sys.argv[-1] in defs: high(sys.argv[-1]); print('ROCK',sys.argv[-1]); sys.exit()
pairs=[];fn=[]
for n,(rk,lo,hi,H,tg) in defs.items():
    z=np.load(out('blend','hi_'+n+'.npz')); h=mesh(n+'_hi',z['v'],z['f']); l=dup(h,n); apply(l,'SMOOTH',factor=.5,iterations=1); decimate(l,tg[0]); pairs.append((h,l)); fn.append((rk,snowcap(rk,H)))
for (h,l),(n,df) in zip(list(pairs),defs.items()):
    m=dup(h,n+'_lod1'); apply(m,'SMOOTH',factor=.5,iterations=3); decimate(m,int(df[4][1]*1.15)); pairs.append((h,m))
def paint(i,p):
    rk,sn=fn[i%len(fn)]; a,b=rk(p),sn(p); g=fbm(p*3.1,4,i); s=p[:,1]*7+1.2*fbm(p*1.1,2,i+4); band=.5+.5*np.sin(s*2.1)*np.sin(s*.83+1)
    c=srgb(0x59595c)*(1-band[:,None])+srgb(0x827d78)*band[:,None]; c=c*(1+.38*g+.22*fbm(p*17,2,i+9))[:,None]
    k=sst(.1,.9,fbm(p*1.4,3,i+20))[:,None]*.5; c=c*(1-k)+srgb(0x8d7356)*k              # iron staining
    up=np.clip((rk(p+np.array([0,.15,0]))-a)/.15,-1,1)
    m=sst(.030,-.012,b-a+.012*fbm(p*8,2,51))[:,None]; ledge=(sst(.42,.86,up+.20*fbm(p*6,2,50))*.94)[:,None]; m=np.maximum(m,ledge); w=srgb(0xf4f8fd)
    c=np.clip(c,0.01,1)*(1-m)+w*m; return c,np.full(len(p),.9)
bake_set('rocks',pairs,paint,2048,ex=.07,ao_dist=.7)
for h in {h for h,_ in pairs}: bpy.data.objects.remove(h)
obs=[]; vm=pbr('RockFar',rough=.9,vcol=True)     # mid and far levels carry vertex colours, like the game's current rocks
for i,(_,l) in enumerate(pairs):
    obs.append(l); n=l.name
    if n.endswith('_lod1'): continue
    z=np.load(out('blend','hi_'+n+'.npz'))
    for j,t in ((1,defs[n][4][2]),):
        o=mesh(f'{n}_lod{j+1}',z['v'],z['f'],mat_=vm); apply(o,'SMOOTH',factor=.5,iterations=2); decimate(o,t); me=o.data; nl=len(me.loops); cc=np.ones((nl,4))
        bc=np.random.default_rng(0).dirichlet((1,1,1),24); V=coords(o); me.calc_loop_triangles()   # same paint as the near model, averaged per face
        T=np.array([t.vertices[:] for t in me.loop_triangles]); pi=np.array([t.polygon_index for t in me.loop_triangles]); q=np.einsum('kj,tjc->tkc',bc,V[T]); col=paint(i,q.reshape(-1,3))[0].reshape(len(T),24,3).mean(1)
        for f in me.polygons:
            c=col[pi==f.index].mean(0); ny=float(sst(.35,.65,np.array(f.normal.z))); c=c*(1-.6*ny)+srgb(0xf1f6fc)*.6*ny
            for l in f.loop_indices: cc[l,:3]=c*.93
        a=me.color_attributes.new('Color','FLOAT_COLOR','CORNER'); a.data.foreach_set('color',cc.ravel()); me.polygons.foreach_set('use_smooth',[False]*len(me.polygons)); obs.append(o)
save('rocks'); export('rocks',obs)
