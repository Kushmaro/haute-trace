"""Stage 4: beanie, hair and scarf, shared by the skier and the snowboarder. Usage: rider_wear.py
The cloth is pale so the game can multiply in the picked colours. The scarf tails hang straight down in
their own space from TOP, and dist/clothes.js bends them. Vertex colours say how the wind moves each
point: red for ripples and billow, green for how far it streams back, or how far down a scarf tail it is."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
import lib
sys.argv=[sys.argv[0],'--','ski']
from rider_parts import *
lib.fresh(1,(64,64))
R=1024; TOP=1.3; TAILS={'A':(.88,8),'B':(.66,7)}      # length in metres and segments; repeated in dist/clothes.js
BONES=['torso','head','pom']+[f'tail{k}{i}' for k,(_,n) in TAILS.items() for i in range(n+1)]
C=lambda h:srgb(h).astype(np.float32)
stack=lambda x,y,z:np.stack([x,y,z],-1)
# --- beanie, in head space
rim=lambda z:.050-.088*sst(-.080,.020,z)
def cap(q):
    d=ell(q,(0,.036,.010),(.101,.118,.121))
    return smin(d,ell(q,(0,.112,.082),(.060,.050,.058)),.075)          # slouches back over the crown
def beanie(q):
    x,y,z=q[...,0],q[...,1],q[...,2]
    a=np.arctan2(x,z-.008); up=y-rim(z)
    folds=.0032*np.sin(46*y+3.2*a+2.4*vnoise(q*15,2))*sst(.075,.14,up)
    body=cap(q)+folds+.0021*np.cos(a*42)*sst(.18,.10,y)
    fold=smax(cap(q)-.0115+.0026*np.cos(a*42),np.abs(up-.031)-.031,.010)
    return smin(smax(body,-up,.004),fold,.003)
def strap(q):
    x,y,z=ax(q),q[...,1],q[...,2]; g=y-.006-.10*z; f=cap(q)-.013
    band=np.maximum.reduce([f-.005,-f-.003,np.abs(g)-.0205,-.076-z])
    p=stack(x,g,z)
    return np.minimum(band,np.maximum.reduce([f-.0095,-f-.003,np.abs(g)-.0245,np.abs(z-.092)-.010]))
def pom(q):
    d=q-np.array([0,.186,.060]); r=np.linalg.norm(d,axis=-1); n=d/np.maximum(r,1e-6)[...,None]
    k=np.arange(210)+.5; phi=np.arccos(1-2*k/210); th=np.pi*(1+5**.5)*k
    tips=np.stack([np.cos(th)*np.sin(phi),np.cos(phi),np.sin(th)*np.sin(phi)],-1)
    near=np.max(n.reshape(-1,3)@tips.T,-1).reshape(r.shape)
    return r-(.031+.0145*sst(.972,.9995,near)+.003*vnoise(q*90,3))
def hair(q):
    d=np.full(q.shape[:-1],9.)
    rng=np.random.default_rng(4)
    for i in range(34):
        a=(-1+2*((i%17)+.5)/17)*2.28+rng.normal(0,.05); out_=1. if i<17 else .86
        s,c=math.sin(a),math.cos(a); z0=.008+.094*c*out_
        root=np.array([.082*s*out_,rim(z0)+.020,z0-.004*c]); drop=.118+.030*rng.random()-.026*(abs(a)>1.7)
        mid=root+[.012*s,-.52*drop,.010*c]; tip=root+[.004*s+.014*rng.normal(),-drop,.006*c+.010]
        d=smin(d,smin(cone(q,root,mid,.0165,.0150),cone(q,mid,tip,.0150,.0035),.010),.0055)
    a=np.arctan2(q[...,0],q[...,2]); return d+.0011*np.sin(a*150+7*vnoise(q*22,5))
# --- scarf, two loops round the neck in chest space, with the tails knotted behind the left shoulder
def wrap(q):
    x,y,z=q[...,0],q[...,1],q[...,2]; a=np.arctan2(x,-(z-NECK[2])); d=np.full(x.shape,9.)
    for y0,rx,rz,r,t,ph in((-.112,.101,.112,.038,.10,.4),(-.158,.114,.125,.036,-.09,2.)):
        rad=np.hypot(x/rx,(z-NECK[2]-(.006))/rz); e=(rad-1)*(rx+rz)/2
        h=y-(NECK[1]+y0+t*(z-NECK[2])+.007*np.sin(2*a+ph)); b=np.arctan2(h,e)
        rr=np.hypot(e*1.12,h*.86)
        d=smin(d,rr-r-.0085*np.sin(4*b+2.3*np.sin(a*2+ph)+1.3*a+ph)-.0045*np.sin(9*b-3.1*a+ph)-.004*vnoise(q*17,3),.004)
    k=KNOT-NECK
    knot=ell(q-NECK,k,(.043,.040,.034))+.004*np.sin(70*(q[...,1]+.6*x))
    return smin(d,knot,.012)
HT=np.linalg.inv(T)@H; NECK=HT[:3,3]; KNOT=NECK+[-.048,-.150,.128]
print('NECK in chest space',NECK.round(3),'KNOT',KNOT.round(3))
def stitches(u,v,p=.0125,s=.0105):
    c=(u/p)%1-.5; return np.sqrt(np.abs(np.cos(np.pi*c)))*(.55+.45*np.cos(2*np.pi*(v/s+1.1*np.abs(c))))
half=lambda s:.027+.023*sst(0,.20,s)                    # gathered at the knot
def crease(u,s,ph): return .0095*sst(.05,.24,s)*np.sin(1.9*u/half(s)+.9*np.sin(4.6*s+ph)+ph)     # a soft fold down its length
def tail(L,nu,nv,hi):
    """A flat knitted strip with rolled edges, front and back joined in a loop round each row."""
    V=[];F=[]; ring=2*nu
    for j in range(nv+1):
        s=L*j/nv
        t=np.arange(ring)/ring*2*np.pi; cs,sn=np.cos(t),np.sin(t)
        u=np.sign(cs)*np.abs(cs)**.8*half(s); th=(.0066+.0035*np.exp(-((np.abs(u)-half(s))/.012)**2))
        w=np.sign(sn)*np.abs(sn)**.45*th+(1-sst(0,.22,s))*.009*np.cos(u*260)+crease(u,s,9*L)   # pleats near the knot
        if hi: w=w+np.sign(sn)*.0026*(stitches(u,s)-.5)*sst(0,.2,np.abs(sn))
        V.append(stack(u,np.full(ring,TOP-s),w))
    for j in range(nv):
        for i in range(ring): k=(i+1)%ring; F.append((j*ring+i,j*ring+k,(j+1)*ring+k,(j+1)*ring+i))
    F+= [tuple(range(ring)),tuple(range(nv*ring,(nv+1)*ring))]
    return np.concatenate(V),F
def fringe(L,sides,rows):
    V=[];F=[]; rng=np.random.default_rng(9)
    for m in range(10):
        x=(m-4.5)*.0100; l=.066+.014*rng.random(); lean=rng.normal(0,.004,2); z=crease(x,L,9*L); base=len(V)*0+sum(len(v) for v in V)
        prof=[(-.006,.0026),(.004,.0056),(.012,.0034),(.030,.0052),(.050,.0046),(l,.0011)] if rows>3 else [(-.004,.0034),(.020,.0054),(l,.0018)]
        for y,r in prof:
            a=np.arange(sides)/sides*2*np.pi; V.append(stack(x+lean[0]*y/l+r*np.cos(a),np.full(sides,TOP-L-y),z+lean[1]*y/l+r*np.sin(a)))
        for j in range(len(prof)-1):
            for i in range(sides): k=(i+1)%sides; F.append((base+j*sides+i,base+j*sides+k,base+(j+1)*sides+k,base+(j+1)*sides+i))
        F.append(tuple(base+(len(prof)-1)*sides+i for i in range(sides)))
    return np.concatenate(V),F
# --- build: name -> material group, high mesh, low mesh, weights, wind
parts=[]
def sculpt(n,group,f,M_,lo,hi,vox,low,weigh,wind):
    b=bnd(M_,lo,hi); h=sdfmesh(n+'_hi',w2(M_,f),*b,vox,1); l=dup(h,n); decimate(l,low); parts.append((n,group,h,l,weigh,wind,M_)); print(n,tris(h),'->',tris(l),flush=True)
only=lambda b:(lambda v,q:{b:np.ones(len(v))})
calm=lambda v,q:(np.zeros(len(v)),np.zeros(len(v)))
sculpt('beanie','Hat',beanie,H,(-.13,-.06,-.14),(.13,.19,.17),.0022,4200,only('head'),lambda v,q:(.55*sst(.10,.17,q[:,1]+.5*q[:,2]),np.zeros(len(v))))
sculpt('pom','Hat',pom,H,(-.06,.12,-.01),(.06,.25,.13),.0024,1300,only('pom'),calm)
sculpt('gstrap','Hair',strap,H,(-.13,-.05,-.09),(.13,.06,.16),.0022,700,only('head'),calm)
def loose(v,q): t=sst(.0,-.135,q[:,1]-rim(q[:,2])); return .30*t,t**1.6
sculpt('hair','Hair',hair,H,(-.13,-.20,-.11),(.13,.08,.15),.0026,2600,only('head'),loose)
def lean(v,q): k=.55*sst(-.19,-.08,q[:,1]-NECK[1]); return {'torso':1-k,'head':k}
sculpt('wrap','Scarf',wrap,T,NECK+[-.18,-.23,-.18],NECK+[.18,-.05,.20],.0028,3200,lean,lambda v,q:(np.full(len(v),.12),np.zeros(len(v))))
hv=coords(parts[-1][2]); q=xf(hv,T)-NECK; a=np.arctan2(q[:,0],-q[:,2]); setcoords(parts[-1][2],hv+normals(parts[-1][2])*(.0030*(stitches(q[:,1]*1.0+.004*np.sin(3*a),a*.115)-.5))[:,None])
for k,(L,n) in TAILS.items():
    def chain(v,q,k=k,L=L,n=n):
        s=np.clip((TOP-v[:,1])/L*n,0,n); return {f'tail{k}{i}':np.clip(1-np.abs(s-i),0,1) for i in range(n+1)}
    for m,(h,l) in {'tail':(tail(L,60,int(L*560),True),tail(L,8,int(L*46),False)),'fringe':(fringe(L,12,6),fringe(L,5,6))}.items():
        h,l=mesh(m+k+'_hi',*h),mesh(m+k,*l); parts.append((m+k,'Scarf',h,l,chain,lambda v,q,L=L:(.0*v[:,1],np.clip((TOP-v[:,1])/L,0,1)),np.eye(4))); print(m+k,tris(h),'->',tris(l),flush=True)
def paint(i,p):
    n,_,_,_,_,_,M_=parts[i]; q=xf(p,M_); x,y,z=q.T; N=len(p); f=vnoise(p*60,i)*.6+vnoise(p*190,i+4)*.4; r=np.full(N,.93)
    if n=='beanie':
        c=np.full((N,3),.80); up=y-rim(z); a=np.arctan2(x,z-.008)
        c*=(.86+.14*np.cos(a*42))[:,None]
        band=(up>.082)&(up<.100); c[band]=1.0; c[(up>.104)&(up<.110)]=.36
        c[(np.abs(up-.064)<.0022)]*=.55
        tab=(np.abs(a+.55)<.17)&(np.abs(up-.030)<.017); c[tab]=.10; r[tab]=.7
        c[tab&(np.abs(a+.55)<.11)&(np.abs(up-.030+.09*np.abs(a+.55)-.004)<.004)]=.95
    elif n=='pom':
        d=np.linalg.norm(q-[0,.186,.060],axis=1); c=np.full((N,3),1.)*(.45+.55*sst(.026,.044,d))[:,None]
    elif n=='gstrap':
        g=y-.006-.10*z; c=np.tile(C(0x152132),(N,1)).astype(float); c[np.abs(g)<.014]=C(0x252f41); c[np.abs(g+.014)<.003]=C(0xf0561f)
        phase=(np.abs(z)+.6*g)%.062; tape=np.abs(g)<.011; c[tape&(phase<.018)]=C(0xf3efe4); c[tape&(phase>.050)]=C(0xf0561f)
        c[np.abs(z-.092)<.0105]=C(0x202c3e); r[:]=.72
    elif n=='hair':
        s=.5+.5*np.sin(np.arctan2(x,z)*150+7*vnoise(q*22,5)); t=sst(.0,-.13,y-rim(z))
        c=C(0x3a2114)*(1-t)[:,None]+C(0x8a5a33)*t[:,None]; c=c*(.62+.52*s*(.7+.3*f))[:,None]; r[:]=.58
    else:
        c=np.full((N,3),.78)
        if n[:4] in('tail','frin'):
            L=TAILS[n[-1]][0]; e=TOP-L-p[:,1]; s=-e     # distance up from the hem
            for lo_,hi_,k in((.050,.095,1.),(.105,.118,.30),(.128,.173,1.),(.40,.412,.30),(.42,.445,1.)): c[(s>lo_)&(s<hi_)]=k
            if n[:4]=='frin': c[:]=.92*(.78+.22*np.sin(p[:,1]*900+p[:,0]*300))[:,None]
        else:
            a=np.arctan2(x-NECK[0],-(z-NECK[2])); c[np.abs((a*.115+.02*np.sin(3*a))%.12-.06)<.012]=.36
    return c*(.94+.10*f)[:,None],r
bake_set('rider_wear',[(h,l) for _,_,h,l,_,_,_ in parts],paint,R=R,ex=.007,ao_dist=.05,ao_mix=.85,margin=.003)
mats={g:texmat(g,out('tex','rider_wear_color.png'),out('tex','rider_wear_normal.png'),rough=.93,tint=t) for g,t in(('Hat',0xf2b705),('Hair',None),('Scarf',0xc8322b))}
def dressed(l,g,weigh,wind,M_):
    v=coords(l); q=xf(v,M_); l.data.materials.clear(); l.data.materials.append(mats[g])
    for b,w in weigh(v,q).items():
        vg=l.vertex_groups.new(name=b)
        for i in np.nonzero(w>.002)[0]: vg.add([int(i)],float(w[i]),'REPLACE')
    a,b=wind(v,q); col=np.ones((len(v),4),np.float32); col[:,0]=a; col[:,1]=b; col[:,2]=0
    at=l.data.color_attributes.new('Color','FLOAT_COLOR','POINT'); at.data.foreach_set('color',col.ravel())
    l.data.polygons.foreach_set('use_smooth',[True]*len(l.data.polygons))
for n,g,h,l,weigh,wind,M_ in parts: dressed(l,g,weigh,wind,M_); bpy.data.objects.remove(h)
order=[l for g in('Hat','Hair','Scarf') for _,gg,_,l,_,_,_ in parts if gg==g]
active(*order[::-1]); bpy.ops.object.join(); ob=bpy.context.object; ob.name='rider_wear'
am=bpy.data.armatures.new('rig'); rig=bpy.data.objects.new('rig',am); bpy.context.collection.objects.link(rig); active(rig); bpy.ops.object.mode_set(mode='EDIT')
for b in BONES:
    e=am.edit_bones.new(b); at=T[:3,3] if b=='torso' else H[:3,3] if b=='head' else xf(np.zeros(3),np.linalg.inv(H))+H[:3,:3]@np.array([0,.15,.04]) if b=='pom' else np.array([0,TOP-TAILS[b[4]][0]/TAILS[b[4]][1]*int(b[5:]),0])
    e.head,e.tail=Vector(G2B(at)),Vector(G2B(at+np.array([0,.05,0])))
bpy.ops.object.mode_set(mode='OBJECT')
lods=[ob]
for i,t in enumerate((2600,520)): o=dup(ob,f'rider_wear_lod{i+1}'); decimate(o,t); lods.append(o)
for o in lods:
    o.data.validate(clean_customdata=False); o.parent=rig; m=o.modifiers.new('rig','ARMATURE'); m.object=rig
for im in bpy.data.images:
    if im.source=='FILE' and im.filepath: im.filepath_raw=bpy.path.relpath(im.filepath,start=out('blend'))
save('rider_wear'); export('rider_wear',[*lods,rig])
