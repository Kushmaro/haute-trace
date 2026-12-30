"""Stage 3: low-poly, UVs, baked textures, skin weights, LODs and GLB. Usage: -- ski|board"""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
import lib
from rider_parts import *
kind=sys.argv[-1]; bd=kind=='board'; lib.fresh(1,(64,64)); sc=bpy.context.scene; R=2048; T0=time.time()
BONES=['torso','head','armL','armR','foreL','foreR','handL','handR','thighL','thighR','shinL','shinR','gearL','gearR','poleL','poleR']
I={b:i for i,b in enumerate(BONES)}
hi={};lo={};W={}
def one(n,b): 
    def f(v): w=np.zeros((len(v),16)); w[:,I[b]]=1; return w
    return f
unit=lambda v:v/np.linalg.norm(v)
def wj(v):
    q=xf(v,T); w=np.zeros((len(v),16)); w[:,0]=1
    for s in S:
        x=q[:,0]*sg[s]; du=unit(elb[s]-sho[s])
        # only cloth nearer the arm than the trunk follows the arm, so the hem stays with the hips
        arm=np.minimum(cone(v,sho[s],elb[s],.081,.070),cone(v,elb[s],wrist[s],.070,.049))
        trunk=loft(q,[(-.15,.209,.176,.024),(-.02,.202,.164,.012),(.09,.18,.143,0),(.33,.197,.15,0),(.42,.188,.132,0),(.55,.09,.09,0)])
        a=sst(-.054,.102,(v-sho[s])@du)*sst(.043,-.030,arm-trunk)*(x>0)
        f=sst(-.066,.066,(v-elb[s])@unit(du+fore[s]))
        w[:,0]-=a; w[:,I['arm'+s]]=a*(1-f); w[:,I['fore'+s]]=a*f
    # Ease the split hem around both thighs. Match the pants across the
    # hips and let the seat move a little more independently at the rear.
    belt=w[:,0]>.95
    for s in S:
        d=(v-hip[s])@unit(knee[s]-hip[s])
        hem=.12*sst(.065,-.08,q[:,1])+.77*sst(-.07,.10,d)*sst(.036,-.10,q[:,1])
        hem*=1-.72*sst(-.02,.13,q[:,2])      # the long back panel hangs from the waist
        k=hem*sst(-.070,.070,q[:,0]*sg[s])*belt
        w[:,I['thigh'+s]]+=k; w[:,0]-=k
    return np.clip(w,0,1)
def wp(v):
    w=np.zeros((len(v),16)); q=xf(v,T)
    span=.042-.030*sst(-.06,-.20,q[:,1])
    side=sst(-span,span,q[:,0])
    for s,m in(('L',1-side),('R',side)):
        dt=unit(knee[s]-hip[s]); ds=unit(ank[s]-knee[s])
        # The pant cuffs are built in ski rest space. Board mounts are in
        # deck space, so blending to them would pull the cuffs off the boots.
        # Leave slight tension all the way to the waistband. Helmet view
        # extracts the complete sealed garment from these thigh weights.
        a=.032+.968*sst(-.07,.10,(v-hip[s])@dt)*sst(.036,-.10,q[:,1])
        b=sst(-.074,.074,(v-knee[s])@unit(dt+ds))
        g=sst(.30,.44,(v-knee[s])@ds)*(.0 if bd else .6)
        w[:,0]+=m*(1-a); w[:,I['thigh'+s]]+=m*a*(1-b); w[:,I['shin'+s]]+=m*a*b*(1-g); w[:,I['gear'+s]]+=m*a*b*g
    return w
# Local cloth coordinates follow each thigh even in the skier's bent rest
# stance. The geometry and the texels share the same bellows pocket outline.
def cargo(p,k):
    down=unit(knee[k]-hip[k])
    out=sg[k]*unit(np.array([1.,0.,0.])-down*down[0])
    d=p-hip[k]
    u,v=d@down,d@np.cross(out,down)*sg[k]
    dx=np.abs(u-.234+.10*v)-.071
    dy=np.abs(v+.004)-.051
    edge=np.hypot(np.maximum(dx,0),np.maximum(dy,0))+np.minimum(np.maximum(dx,dy),0)-.014
    return out,u,v,edge,d@out>.043

def cutHem(v):
    # The softshell and the lumbar belt share one cut. Short in front
    # to clear bent knees and longer over the seat. The easing curve is
    # monotone, so the placket never folds back through the zip.
    q=xf(v,T)
    u=np.clip((.104-q[:,1])/(.104-HEM),0,1)
    lower=u*u*(2-u)
    front=sst(.14,-.095,q[:,2])
    v+=T[:3,1]*(.160*front*lower)[:,None]
    v[:,0]*=1+.03*front*lower
    return v

def shoulderPanels(o):
    # Cut the retroreflective insert into the shell itself. Both edges share
    # positions and skin weights, so it cannot float or flicker as arms rotate.
    bm=bmesh.new(); bm.from_mesh(o.data)
    for k in S:
        axis=unit(elb[k]-sho[k])
        # Limit the cutting planes to the upper sleeve, leaving the other
        # arm, front placket and lumbar panels untouched.
        def cut(at,normal):
            geom=[f for f in bm.faces if f.calc_center_median().x*sg[k]>.182 and f.calc_center_median().z>1.14]
            edges={e for f in geom for e in f.edges}
            bmesh.ops.bisect_plane(bm,geom=geom+[e for e in bm.edges if e in edges],
                plane_co=G2B(at),plane_no=G2B(normal),dist=.00001)
        for distance in (.063,.155): cut(sho[k]+axis*distance,axis)
        cut((sg[k]*.229,0,0),(1,0,0))
    bmesh.ops.remove_doubles(bm,verts=bm.verts[:],dist=.0002)
    bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>3])
    bm.to_mesh(o.data); bm.free(); o.data.update()

def openHem(o):
    # The simulated shell is sealed. Cut its base away so the skirt is hollow,
    # and even out the cut edge. Runs before cutHem shapes the hem line.
    up=T[:3,1]; bm=bmesh.new(); bm.from_mesh(o.data)
    # Everything below a level cut goes, with the rim that curls underneath.
    bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=G2B(T[:3,3]+up*(HEM+.034)),plane_no=G2B(up),clear_inner=True)
    loose=[w for w in bm.verts if not w.link_faces]; bmesh.ops.delete(bm,geom=loose,context='VERTS')
    for w in bm.verts:
        if w.is_boundary: p=B2G(np.array(w.co)); w.co=Vector(G2B(p+up*(HEM+.010-xf(p,T)[1])))
    bm.to_mesh(o.data); bm.free(); o.data.update()
def lining(o):
    # The inside of the skirt, a few millimetres in, meeting the shell at the hem.
    v=coords(o); n=normals(o); q=xf(v,T); u=q[:,1]+.250-.160*sst(.14,-.095,q[:,2])
    edges={}
    for f in o.data.polygons:
        for e in f.edge_keys: edges[e]=edges.get(e,0)+1
    hem=np.zeros(len(v),bool); hem[[i for e,k in edges.items() if k==1 for i in e]]=True
    w=v-n*(.009*sst(0,.014,u)*~hem)[:,None]
    keep=[tuple(f.vertices)[::-1] for f in o.data.polygons if q[list(f.vertices),1].max()<.05]
    ids=np.unique(np.concatenate([np.array(f) for f in keep])); at={int(k):i for i,k in enumerate(ids)}
    l=bpy.data.meshes.new('lining'); l.from_pydata(G2B(w[ids]).tolist(),[],[[at[int(i)] for i in f] for f in keep]); l.update()
    l.polygons.foreach_set('use_smooth',[True]*len(l.polygons))
    ob=bpy.data.objects.new('lining',l); bpy.context.collection.objects.link(ob); return ob
def pouch(q):
    # Bellows pockets on the front of the skirt. Negative inside.
    x=np.abs(q[:,0]); e=np.maximum(np.abs(x-.112-.10*(q[:,1]+.0))-.050,np.abs(q[:,1]-.006)-.052)
    return np.where(q[:,2]<-.02,e,9.)
def reg(n,ob,target,wf):
    hi[n]=ob; l=dup(ob,n+'_lo'); decimate(l,target) if target else None; lo[n]=l; W[n]=wf
for n,t,wf in(('jacket',9000,wj),('pants',7600,wp)):
    z=np.load(out('blend','hi_'+n+'.npz')); ob=mesh(n,z['v'],z['f'])
    if n=='jacket': openHem(ob)
    v=coords(ob); q=xf(v,T); y,zq=q[:,1],q[:,2]
    # Narrow the bib above the hip sockets. The simulated leg capsules
    # would otherwise poke up through the belt on a high knee lift.
    if n=='pants':
        waist=sst(-.092,.028,y)
        v[:,0]*=1-.23*waist
        v-=T[:3,2]*(zq*.10*waist)[:,None]
    # Reinforce compression folds across the bent elbows and backs of knees.
    folds=np.zeros(len(v))
    for k in S:
        e,axis=(elb[k],fore[k]) if n=='jacket' else (knee[k],unit(ank[k]-knee[k]))
        d=v-e; u=d@axis; w=np.exp(-np.sum(d*d,1)/.034)
        folds+=w*(.0045*np.sin(90*u+21*d[:,0]+16*d[:,2])+.0028*np.sin(146*u-36*d[:,0]))
        if n=='jacket':
            # A broad bias fold from the armpit and softer gathers just
            # above the cinched gauntlet. Fade before the taped insert.
            along=(v-sho[k])@unit(elb[k]-sho[k])
            sleeve=sst(.174,.236,v[:,0]*sg[k])
            bias=2.3*vnoise(v*14,7)
            folds+=.0041*sleeve*sst(.154,.203,along)*sst(.335,.286,along)*np.sin(104*along+35*zq+bias)
            folds+=.0044*sleeve*sst(.035,.107,u)*sst(.222,.171,u)*np.sin(115*u-23*d[:,0]-bias)
        else:
            outwards,a,z,edge,outer=cargo(v,k)
            flap=.008*sst(.047,.031,np.abs(a-.154+.14*z))
            v+=outwards*((.012+flap)*sst(.008,-.009,edge)*outer)[:,None]
            # Scuff guards flare out over the laces. The hem hangs a little
            # lower at the heel and gathers into soft diagonal folds above it.
            cuff=sst(.29,.44,u)*(v[:,0]*sg[k]>0)
            center=ank[k]+(v[:,1:2]-.175)*axis/axis[1]
            v[:,[0,2]]+=(v-center)[:,[0,2]]*.070*cuff[:,None]
            v[:,1]-=.18*cuff*(v[:,2]-center[:,2])
            folds+=.0055*np.sin(96*u-28*d[:,2])*sst(.12,.25,u)*(1-sst(.32,.44,u))*(v[:,0]*sg[k]>0)
    if n=='jacket':
        cutHem(v)
        folds+=.0040*np.sin(74*y+22*zq)*sst(.12,.02,y)*sst(-.20,-.10,y)
        # Vertical gathers fall from the drawcord at the waist.
        turn=np.arctan2(q[:,0],zq); folds+=.0050*np.sin(17*turn+2.2*vnoise(v*9,3))*sst(.05,-.12,y)*sst(HEM,HEM+.03,y)
        p=pouch(xf(v,T)); folds+=(.0085+.004*sst(.022,.034,xf(v,T)[:,1]))*sst(.006,-.007,p)
    setcoords(ob,v+normals(ob)*folds[:,None]); reg(n,ob,t,wf)
    if n=='jacket':
        shoulderPanels(lo[n]); inside=lining(lo[n]); reg('lining',inside,0,wj)
bone=lambda n:'head' if n in('helmet','face','frame','lens','gstrap','buff') else 'torso' if n in('pack','straps','webbing','hood') else 'hand'+n[-1] if n.startswith('glove') else 'gearL' if n.startswith('sbind') else 'gear'+n[-1]     # both snowboard bindings stay on the deck when the back boot steps out
for n,d in P.items():
    if n.startswith(('sboot','sbind'))!=bd and n.startswith(('boot','bind','sboot','sbind')): continue
    ob=sdfmesh(n,d['f'],*d['b'],d['vox'],1)
    if n=='straps': setcoords(ob,cutHem(coords(ob)))
    reg(n,ob,d['low'],one(n,bone(n)))
if bd: v,f=deck(1); reg('deck',mesh('deck',v,f,smooth=False),0,one('deck','gearL'))
else:
    for s in S:
        v,f=deck(0); reg('ski'+s,mesh('ski'+s,v+pos('ski'+s),f,smooth=False),0,one('','gear'+s))
        v,f=pole(); reg('pole'+s,mesh('pole'+s,v@M['pole'+s][:3,:3].T+pos('pole'+s),f),0,one('','pole'+s))
names=list(lo); print('low tris',{n:tris(o) for n,o in lo.items()},'total',sum(tris(o) for o in lo.values()),flush=True)
for o in list(lo.values()):
    if o.name.startswith(('ski','deck')): 
        o.data.polygons.foreach_set('use_smooth',[True]*len(o.data.polygons)); active(o); bpy.ops.object.shade_auto_smooth(angle=math.radians(38)); bpy.ops.object.modifier_apply(modifier=o.modifiers[-1].name)
L=list(lo.values()); active(*L); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(62),island_margin=.0,area_weight=.3)
bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.0022,rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
print('uv',round(time.time()-T0,1),flush=True)
imgs={k:bpy.data.images.new(k,R,R,float_buffer=True,is_data=True) for k in('pos','nrm','ao')}
mt=bpy.data.materials.new('bake'); mt.use_nodes=True; tn=mt.node_tree.nodes.new('ShaderNodeTexImage'); mt.node_tree.nodes.active=tn
for o in L: o.data.materials.clear(); o.data.materials.append(mt)
bk=sc.render.bake; bk.margin=5; bk.margin_type='EXTEND'; bk.use_clear=False
for o in hi.values(): o.hide_render=True
arr=lambda im:np.array(im.pixels[:],dtype=np.float32).reshape(R,R,4)
ids,posn=uvraster([lo[n] for n in names],R); atlas=ids.copy(); print('raster',round(time.time()-T0,1),flush=True)
worn=('helmet','gstrap','buff','pack','webbing','straps')
cache=out('blend',f'bake_{kind}.npz'); key=np.concatenate([coords(o)[:40].ravel() for o in L]+[np.array([tris(o) for o in L])])
if os.path.exists(cache) and (z:=np.load(cache))['key'].shape==key.shape and np.allclose(z['key'],key): nrm,ao=z['nrm'],z['ao']
else:
    tn.image=imgs['nrm']; sc.cycles.samples=1
    for n in names:
        h=hi[n]; h.hide_render=False; bpy.ops.object.select_all(action='DESELECT'); h.select_set(True); lo[n].select_set(True); bpy.context.view_layer.objects.active=lo[n]
        ex=.022 if n in('jacket','pants') else .008
        if n.startswith(('ski','pole','deck','lining')): h.hide_render=True; continue
        for o in L: o.hide_render=o is not lo[n]
        bpy.ops.object.bake(type='NORMAL',use_selected_to_active=True,cage_extrusion=ex,max_ray_distance=ex*2,normal_space='TANGENT'); h.hide_render=True
    for o in L: o.hide_render=False
    nrm=arr(imgs['nrm'])[...,:3]; print('nrm',round(time.time()-T0,1),flush=True)
    tn.image=imgs['ao']; sc.cycles.samples=24; sc.world.light_settings.distance=.16
    # The game can take these off, so they leave no shade on what is beneath.
    off=[lo[n] for n in names if n in worn]
    for group in (off,[o for o in L if o not in off]):
        for o in off: o.hide_render=group is not off
        active(*group); bpy.ops.object.bake(type='AO')
    for o in off: o.hide_render=False
    ao=arr(imgs['ao'])[...,0]
    np.savez(cache,key=key,nrm=nrm.astype(np.float16),ao=ao.astype(np.float16)); print('ao',round(time.time()-T0,1),flush=True)

# ---- paint every texel from its position on the rider
tint=np.zeros((R,R,3),np.float32)      # how much of each texel is pants, helmet or deck colour, so the game can swap it
col=np.zeros((R,R,3),np.float32)+.5; rough=np.full((R,R),.8,np.float32); metal=np.zeros((R,R),np.float32); hgt=np.zeros((R,R),np.float32)
C=lambda h:srgb(h).astype(np.float32)
navy,char,black,orange,cyan,cream,steel=map(C,(0x1c2b46,0x272d36,0x101318,0xf0561f,0x2bb3c4,0xf3efe4,0x9aa4ad))
def line(d,w): return np.clip(1-np.abs(d)/w,0,1)          # soft line where d crosses zero
def mixc(c,k,m): return c*(1-m[:,None])+k*m[:,None]
def seam(c,h,d,w=.0028,dark=.55):
    m=line(d,w); st=line(np.abs(d)-.0055,.0011); return c*(1-dark*m[:,None])*(1-.25*st[:,None]),h-.0016*m+0*st
def ripstop(q):
    # Raised warp and weft yarns in the nylon shell.
    u,v=q[:,0]+.68*q[:,2],q[:,1]-.28*q[:,2]
    return np.maximum(line(u%.012-.006,.002),line(v%.012-.006,.002))
for i,n in enumerate(names):
    m=ids==i; p=posn[m].astype(np.float64); N=len(p); h=np.zeros(N); me=np.zeros(N); own=np.zeros((N,3)); f=vnoise(p*30,i)*.5+vnoise(p*90,i+9)*.3
    b=n.rstrip('LR'); s=n[-1] if n[-1] in 'LR' else 'L'; q=xf(p,T); x=np.abs(q[:,0]); c=np.tile(cream,(N,1)).astype(float); r=np.full(N,.8)
    if n=='jacket':
        # The shell uses the player's selected colour. Its welded sleeve
        # inserts live on the untinted material, like the rescue kit.
        y,zq=q[:,1],q[:,2]
        c[:]=.985; r[:]=.63
        yoke=y-.379+.27*np.maximum(0,x-.114)-.083*zq
        c[yoke>.0]=.52
        c[(yoke>0)&(yoke<.016)]=.15
        c,h=seam(c,h,yoke)
        arm=np.zeros(N,bool)
        for k in S:
            u=(p-sho[k])@unit(elb[k]-sho[k])
            g=(p-elb[k])@fore[k]
            sel=(q[:,0]*sg[k]>.199)&(u>.025)
            arm|=sel
            elbow=np.maximum(np.abs(u-.288)-.084,.007-zq)
            c[sel&(elbow<0)]=.29
            c,h=seam(c,h,np.where(sel,elbow,9))
            c[sel&(g>.154)]=.22
            c,h=seam(c,h,np.where(sel,g-.154,9))
            strip=sel&(x>.229)&(u>.063)&(u<.155)
            c[strip]=cream; r[strip]=.44
            c[strip&(u>.129)]=orange
            c[strip&(u>.125)&(u<.130)]=navy
            c,h=seam(c,h,np.where(sel&(x>.226),u-.063,9),dark=.32)
            c,h=seam(c,h,np.where(sel&(x>.226),u-.155,9),dark=.32)
            # Waterproof pass pocket over the outside of the left triceps.
            if k=='L':
                pocket=sel&(x>.315)&(np.abs(u-.209)<.061)
                c,h=seam(c,h,np.where(pocket,zq-.037,9))
                c[pocket&(np.abs(zq-.037)<.006)]=.03
                c[pocket&(np.abs(zq-.037)<.010)&(u<.173)]=.14
        fr=(zq<0)&~arm
        c[fr&(x<.011)]=.023; h[fr&(x<.011)]+=.0012
        c,h=seam(c,h,np.where(fr,x-.012,9))
        # Waterproof pockets leave the lower panel clear of the harness.
        pocket=fr&(np.abs(y-.225)<.078)
        edge=x-.067-.15*(y-.225)
        c,h=seam(c,h,np.where(pocket,np.abs(edge)-.010,9))
        c[pocket&(np.abs(edge)<.005)]=.035
        c[pocket&(np.abs(edge)<.009)&(y>.279)]=.12
        # Taped side seams follow the angled panel into the shoulder.
        sidewall=np.abs(zq+.15*y)
        d=sidewall-.044-.08*y
        side=(x>.123)&~arm
        c[side&(d<0)]*=.61
        c,h=seam(c,h,np.where(side,d,9))
        lower=y-HEM-.030-.155*sst(.14,-.095,zq)
        c,h=seam(c,h,np.where(~arm,lower,9))
        c[~arm&(lower<0)]=.14
        # Flap pockets with a pull tab, and a drawcord channel round the waist.
        rimline=pouch(q); flap=y-.026
        c[(rimline<0)&(flap>0)]*=.80
        c,h=seam(c,h,np.where(~arm,rimline,9)); c,h=seam(c,h,np.where((rimline<0)&~arm,flap,9),.004)
        c[(rimline<-.004)&(np.abs(flap)<.009)&(np.abs(x-.112)<.008)]=.05
        c,h=seam(c,h,np.where(~arm,np.abs(y-.076)-.010,9),dark=.35)
        r[c[:,0]<.10]=.78
    elif n=='lining':
        c[:]=.20; r[:]=.62
        a=np.arctan2(q[:,0],q[:,2])*.2; c,h=seam(c,h,(q[:,1]+a)%.05-.025,dark=.35); c,h=seam(c,h,(q[:,1]-a)%.05-.025,dark=.35)
    elif n=='hood':
        y,zq=q[:,1],q[:,2]
        edge=y-hoodLid(q)
        c[:]=1.; c[edge<-.022]=.55
        c[(edge<-.02)&(edge>-.028)]=.22
        c[np.hypot(x,(zq-.025)*.90)<.115+.043*sst(-.11,.13,zq)]=.095
        c,h=seam(c,h,edge+.022)
        c,h=seam(c,h,x-.066)
        r[:]=.66
    elif n=='pants':
        c[:]=navy; fixed=np.zeros(N,bool)
        for k in S:
            sel=(q[:,0]*sg[k]>0)
            a=(p-knee[k])@unit(ank[k]-knee[k]); z=p[:,2]-knee[k][2]; sx=(p[:,0]-knee[k][0])*sg[k]
            # Pre-shaped knee and high-wear scuff guard at each boot.
            e=np.maximum(np.abs(a+.007)-.118+.32*np.abs(sx),z-.043)
            patch=sel&(e<0); c[patch]=navy*.61; r[patch]=.88
            c,h=seam(c,h,np.where(sel,e,9))
            c,h=seam(c,h,np.where(sel,a-.155-.25*sx,9))
            _,u,v,rim,side=cargo(p,k)
            flap=u-.192+.14*v
            stitched=side&(rim<0)
            c[stitched]=navy*.78
            c[stitched&(flap<0)]=C(0x31445b)
            c,h=seam(c,h,np.where(side,rim,9))
            c,h=seam(c,h,np.where(stitched,flap,9),.005)
            zipline=side&(np.abs(v+.062)<.006)&(u>.166)&(u<.290)
            c[zipline]=orange; h[zipline]+=.001
            tab=side&(np.abs(v+.023)<.022)&(flap<-.004)&(flap>-.023)
            c[tab]=C(0x637687)
            c[tab&(v<-.037)]=cream
            edge=a-.329+.18*sx; cu=sel&(edge>0)
            c[cu]=C(0x263040); c[cu&(edge>.107)]=black
            c[cu&(sx>.054)&(edge<.028)]=C(0x566373)
            c,h=seam(c,h,np.where(sel,edge,9))
            c,h=seam(c,h,np.where(sel,edge-.107,9))
            fixed|=zipline|tab|cu|(stitched&(flap<0))
        own[:,0]=np.where(fixed,0,c[:,2]/navy[2])
    elif b=='helmet':
        q=xf(p,H); X=np.abs(q[:,0]); Y,Z=q[:,1],q[:,2]; r[:]=.46
        # Satin shell with dark EPS under the vents, soft pads below the
        # ears, a rubber brim and a small recessed rear exhaust.
        edge=Y+.034-.27*(Z-.1)
        pad=(Y<-.032)&(Z<.064); c[pad]=char*.7; r[pad]=.83
        rim=(edge<-.001)&(Z>.072)
        c[rim]=C(0x263044); c[rim&(edge<-.02)]=char*.5
        c[(Y<.074)&(Z<-.090)]=navy
        ins=shell(q)<-.005; c[ins]=black; r[ins]=.9
        vent=(X>.077)&(Y>.046)&(Y<.084)&(Z<.065)&(Z>-.024)
        c[vent&(Z-.7*Y>-.023)&(Z-.7*Y<-.010)]=orange
        c[vent&(Z-.7*Y<-.027)&(Z-.7*Y>-.046)]=navy
        h-=.0010*line(edge,.0014); own[:,1]=(c==cream).all(1)
    elif b=='face':
        q=xf(p,H); X,Y,Z=np.abs(q[:,0]),q[:,1],q[:,2]
        c[:]=C(0xcf9879); r[:]=.56
        cold=np.maximum(sst(.030,.006,np.hypot(X-.040,np.hypot(Y+.030,Z+.080))),sst(.020,.004,np.linalg.norm(q-[0,-.028,-.116],axis=1)))
        c=mixc(c,C(0xc9614f),.55*np.maximum(cold,.8*sst(.078,.090,X)))     # wind-chilled cheeks, nose and ears
        c=mixc(c,C(0xa84a47),sst(.0095,.0050,np.abs(Y+.061))*sst(.026,.018,X)*(Z<-.080))
        c[(np.abs(Y+.0608)<.0012)&(X<.021)&(Z<-.075)]=C(0x5a2222)
        c=mixc(c,C(0x3a2114),.85*sst(.006,.003,np.abs(Y-.024+.10*np.maximum(X-.030,0)))*sst(.048,.042,X)*sst(.008,.013,X)*(Z<-.06))
        c=mixc(c,C(0x5b3a2a),.30*sst(-.055,-.085,Y)*sst(.0,-.05,Z)*(.5+.5*vnoise(p*700,3)))
    elif b=='frame': c[:]=C(0x14171c); r[:]=.45; 
    elif b=='lens':
        q=xf(p,H); X,Y=q[:,0],q[:,1]
        # Gold mirror coating shifts to copper and plum at grazing angles.
        hzn=Y-.004+1.4*X**2+.005*vnoise(q*72,9)
        c=mixc(np.tile(C(0xffad27),(N,1)),C(0xb3221a),sst(.003,.051,hzn))
        c=mixc(c,C(0x762447),sst(.052,.105,np.abs(X)))
        c=mixc(c,C(0xff6832),sst(.001,-.020,hzn))
        # A low alpine skyline in the amber coating, under the live sky
        # reflection. It thins towards both edges of the wraparound lens.
        rangeLine=hzn+.010*vnoise(q*35,12)+.003*vnoise(q*102,2)
        c=mixc(c,C(0x6a2842),.72*sst(-.014,-.001,rangeLine)*sst(.006,-.003,rangeLine))
        c=mixc(c,C(0xffdc9a),.56*line(rangeLine+.006,.006))
        r[:]=.10; me[:]=.52
    elif b=='gstrap':
        q=xf(p,H); X,Y,Z=q.T; y=Y-.006-.10*Z
        c[:]=C(0x152132)
        c[np.abs(y)<.014]=C(0x252f41)
        c[np.abs(y+.014)<.003]=orange
        # A woven chevron slants forward at each temple.
        tape=(np.abs(y)<.012)&(Z<.064)
        phase=Z+.6*y
        c[tape&((phase+.048)%.062<.018)]=cream
        c[tape&((phase+.048)%.062>.050)]=orange
        c[(Z>.069)&(np.abs(y)<.003)]=C(0x626e76)
        clip=((np.abs(X)<.014)&(Z>.153))|((Z>.112)&(Z<.131)&(np.abs(np.abs(X)-.083)<.018))
        c[clip]=C(0x202c3e); r[clip]=.32
        c[clip&(np.abs(y+.009)<.003)]=steel
        dial=(Z>.127)&(y<-.041); c[dial]=black
        c[dial&(np.hypot(X,y+.066)<.015)]=C(0x344653)
    elif b=='buff':
        q=xf(p,H); c[:]=C(0x1c2738)
        c[(q[:,1]>-.090)&(q[:,1]<-.086)]=C(0x667488)
        c[q[:,1]<-.118]=C(0x101828)
    elif b=='pack':
        X,y,z=q.T; back=z>.247
        # Ballistic skid plate, a slate shell and a separate shovel sleeve.
        c[:]=C(0x354854); r[:]=.69
        lip=y+.38*x-.320
        c[(z>.262)&(lip<0)]=C(0x84949c)
        c,h=seam(c,h,np.where(back,lip,9))
        gusset=(z<.249)&(z>.202)&(y>.105)&(y<.328)
        c[gusset]=C(0x61717f)
        # Diagonal cord sleeves and a reflective piping along the back yoke.
        trim=y-.363+.34*x
        c[back&(np.abs(trim+.013)<.004)]=C(0xa6b6b9)
        c[gusset&(np.abs(y-.14-.7*(z-.20))<.010)]=char
        c[(y<.075+.18*x)|(y>.363-.34*x)]=C(0x192331)
        c,h=seam(c,h,y-.075-.18*x)
        c,h=seam(c,h,y-.363+.34*x)
        c,h=seam(c,h,z-.260)
        c[np.abs(z-.194)<.008]=black
        c[(np.abs(z-.194)<.0025)&(y>.109)]=C(0x77848d)
        c,h=seam(c,h,np.abs(z-.194)-.011)
        zipline=y-.254+.047*(x/.110)**2
        c[back&(np.abs(zipline)<.008)]=black
        c[back&(np.abs(zipline)<.003)]=C(0x8c9797)
        c,h=seam(c,h,np.where(back,np.abs(zipline)-.009,9))
        # A small reflective summit, visible above the lash points.
        Y=y-.163
        for ox,hh in((-.018,.046),(.020,.034)):
            mark=back&(Y>-.016)&(Y+.016<hh-np.abs(X-ox)*1.28)&(Y+.016>hh-.017-np.abs(X-ox)*1.28)
            c[mark]=cream; r[mark]=.34
        belt=back&(x>.069)&(np.abs(y-.175)<.070)
        c[belt]=C(0x2a3641)
        c,h=seam(c,h,np.where(back,x-.069,9))
    elif b=='webbing':
        X,y,z=q.T
        c[:]=C(0x191f2a)
        slot=strapLine(q)
        c[(slot<.010)&(y<.4)]=orange
        buckle=(z+.09*(y-.1)>.289)&(np.abs(x-.095)<.019)&(slot<.019)
        c[buckle]=C(0x111921); r[buckle]=.32
        c[buckle&(np.abs(x-.095)<.005)&(slot<.010)]=steel
        c[(np.abs(x-.086)<.011)&(y>.115)&(y<.262)&(y%.042<.008)]=C(0x81939e)
        cord=(x>.088)&(x<.151)&(z>.235)&(slot>.011)&(y>.104)&(y<.282)
        c[cord]=C(0x526576)
        c[cord&(z>.264)]=C(0x9cadb2)
        pull=((z>.28)&(x<.074))|((X<-.120)&(y>.279)&(z<.22)&(slot>.012))
        c[pull]=orange
        c[pull&((y<.198)|((y<.298)&(y>.264)))]=cream
    elif b=='straps':
        y,zq=q[:,1],q[:,2]; c[:]=C(0x202935)
        web=np.abs(x-.115)
        c[(np.abs(web-.014)<.0017)&(y>.06)]*=2.6
        loop=(web<.021)&(np.abs(y-.250)<.025)&(zq<-.070)
        c[loop]=C(0x121921)
        c[loop&(web<.012)&(y>.248)]=C(0x617587)
        bk=(np.abs(y-.052)<.021)&(x<.035)&(zq<-.156)
        c[bk]=char; r[bk]=.36
        c[bk&(x>.018)&(x<.025)]=steel
        chest=(zq<0)&(np.abs(y-.32)<.014)&(x<.028)
        c[chest]=char; c[chest&(x<.018)&(np.abs(y-.32)<.009)]=orange
    elif b=='glove':
        q=xf(p,HF[s]); X,Y,Z=q.T; d=(p-hand[s])@(-fore[s])
        # Synthetic knuckle guard, split goatskin palm and elastic leash.
        c[:]=C(0x263448); r[:]=.70
        top=Z-.033+.36*Y
        c[(d<.063)&(top>0)]=C(0x171f2d)
        patch=(X>.021)&(np.abs(Y)<.035)&(np.abs(Z-.001)<.022)
        c[patch]=C(0x495c70)
        logo=Y+Z*.63
        c[patch&(np.abs(logo-.008)<.006)]=cream
        c[patch&(np.abs(logo+.008)<.005)]=orange
        c,h=seam(c,h,np.where(X>.011,top,9))
        # Articulated knuckle panels and a raised rubber fingertip cap.
        cap=(X>.002)&(Z>.042-.15*Y)
        c[cap]=C(0x35485c)
        c[cap&(Y>.027)]=C(0x202831)
        c,h=seam(c,h,np.where(X>.002,Z-.042+.15*Y,9))
        c,h=seam(c,h,np.where(Z>.033,Y-.026,9))
        palm=(X<-.005)&(d<.066)
        c[palm]=C(0xa17849); r[palm]=.87
        c[palm&((Z>.036)|(Y<-.034))]=C(0x634736)
        c[palm&(Y>.036)]=C(0xb78b56)
        c[palm&(Y>.038)&(Z>.023)]=C(0x705038)
        c,h=seam(c,h,np.where(palm,Z-.028+.21*Y,9),dark=.27)
        c[d>.115]=C(0x151d27)
        c[np.abs(d-.082)<.014]=black
        c[np.abs(d-.105)<.005]=orange
        c[(d>.125)&(d<.141)]=C(0x4d6072)
        c[(X>.039)&(np.abs(d-.082)<.009)]=C(0x566879)
        c[(X>.045)&(np.abs(d-.082)<.004)]=cream
        c,h=seam(c,h,d-.115); c,h=seam(c,h,d-.061)
    elif b in('boot','sboot'):
        q=xf(p,P[n]['M']); c[:]=C(0xe9ebec); r[:]=.38
        so=q[:,1]<.060; c[so]=black; r[so]=.8
        if b=='boot':
            x,y,z=q.T
            c[y>.135]=C(0x23303f)
            c[(z>.087)&(y>.065)]=C(0x334256)
            c[(np.abs(x)<.012)&(z>.097)&(y>.08)]=orange
            buckle=(np.abs(x)>.052)&(z<0)&((np.abs(y-.185)<.011)|(np.abs(y-.25)<.011)|(np.abs(y-.098)<.010)|(np.abs(y-.118)<.010))
            c[buckle]=steel; me[buckle]=1; r[buckle]=.35; c[y>.285]=black
            c[(y>.061)&(y<.070)]=char
        else:
            x,y,z=q.T
            c[:]=C(0x414754); r[:]=.68
            rand=y-.075+.38*np.maximum(.0,z+.096)
            c[(rand<.003)|(z<-.13)]=C(0x151d27)
            c[(y>.078)&(z<-.133)]=C(0x1e2a36)
            c[so]=black
            c[(y>.049)&(y<.059)]=C(0x687076)
            c,h=seam(c,h,rand,.003)
            c,h=seam(c,h,z+.13,.003)
            lc=(np.abs(x)<.042)&(z<-.03)&(y>.120)&(y<.233)
            c[lc]=C(0xc9d2cd)*(.26+.74*(np.cos((y[lc]+.34*np.abs(x[lc])-.133)*286)>.33)[:,None])
            c[y>.249]=C(0x222a34)
    elif b in('bind','sbind'):
        q=xf(p,P[n]['M']); c[:]=C(0x1b1f26); r[:]=.45
        x,y,z=q.T
        if b=='bind':
            c[(y>.056)&(y<.068)]=orange
            pl=(y<.042)|(np.abs(x)>.041); c[pl]=C(0x59636e); me[pl]=.6
            c[(z>.213)&(y>.09)]=C(0x465269)
            c[(z>.234)&(np.abs(x)<.017)&(y>.090)]=orange
        else:
            c[(z<.022)&(y>.071)]=C(0x4c6071)
            # Ribbed ankle strap and toe cap. The toothed inner ladder
            # feeds into the metal ratchet on the outside of each boot.
            outer=x*sg[s]
            ankle=.80*(y-.119)+.60*(z+.03)
            toe=.45*(y-.090)+.89*(z+.112)
            strap=(z<.025)&(y>.075)
            pad=strap&(np.abs(ankle)<.024)
            c[pad]=C(0xd0d9d7)
            c[pad&(np.abs(ankle)>.015)]=C(0x586673)
            c[pad&(np.abs(x)<.027)&(np.abs(ankle)<.007)]=C(0x2c3949)
            cap=strap&(np.abs(toe)<.020)
            c[cap]=C(0x465b6b)
            c[cap&(np.abs(toe)<.011)]=C(0xd0d9d7)
            c[cap&(np.abs(x)<.021)&(np.abs(toe)<.007)]=C(0x778893)
            c,h=seam(c,h,np.where(pad,np.abs(ankle)-.015,9))
            c,h=seam(c,h,np.where(cap,np.abs(toe)-.011,9))
            ladder=strap&(outer<-.049)&((np.abs(ankle)<.012)|(np.abs(toe)<.012))
            c[ladder]=C(0x141b25)
            c[ladder&(y%.008<.004)]=C(0x596572)
            c[(z>.052)&(y>.097)]=C(0x334759)
            arc=y+.31*np.abs(x)
            c[(arc>.242)&(z>.048)]=cream
            c[(arc>.267)&(z>.047)]=orange
            c[(np.abs(x)<.022)&(y>.14)&(y<.218)&(z>.122)]=black
            c[(np.abs(x)<.016)&(np.abs(y-.202)<.006)&(z>.13)]=steel
            cup=(z>.105)&(y<.129)
            c[cup]=C(0x212b39)
            c[cup&(np.abs(y-.100)<.006)]=C(0x84939a)
            c[(np.abs(x)>.071)&(y<.143)]=steel
            bk=(outer>.075)&(y<.145)&(z<.047)
            c[bk]=orange; me[bk]=.38
            c[bk&(outer>.081)&(np.abs(z+.054)<.043)]=char
            c[(outer<-.073)&(y<.143)&(z<.045)]=char
            c[(y<.033)&(y>.025)]=C(0x73818b)
    elif b in('ski','deck'):
        q=p-(pos('ski'+s) if b=='ski' else 0); z=q[:,2]; X=q[:,0]; Y=q[:,1]; z0,z1=(-.89,.80) if bd else(-1,.885); tt=(z-z0)/(z1-z0); r[:]=.25
        rock=(.085*np.maximum(0,(.13-tt)/.13)**1.7+.075*np.maximum(0,(tt-.87)/.13)**1.7) if bd else (.105*np.maximum(0,(.15-tt)/.15)**1.8+.028*np.maximum(0,(tt-.95)/.05)**1.6)
        under=Y-rock<.0075; edge=(Y-rock>=.0062)&(Y-rock<.0098)
        if bd:
            # Die-cut two-colour base and an illustrated topsheet. Large
            # diagonal breaks read from the chase view. The contour lines,
            # wax and brush marks resolve on close helmet grabs.
            c[:]=orange
            slope=tt-.24*X
            cap=slope<.08
            c[cap]=navy
            c[(slope>=.08)&(slope<.093)]=cream
            c[slope>.32]=C(0xead8b4)
            c[(X-.039)**2+((tt-.46)*1.69)**2<.064**2]=orange
            ridge=.54+.030*np.sin(X*21)+.014*np.cos(X*54)+.009*np.sin(X*101)
            mountains=tt>ridge
            c[mountains]=C(0x799aa9)
            near=tt>.63+ridge-.54+.035*np.sin(X*52)
            c[near]=navy
            c[mountains&(tt<ridge+.012)]=cream
            c[(slope>.83)&(slope<.85)]=cream
            c[slope>=.85]=orange
            marked=np.minimum(np.abs(slope-.187),np.abs(slope-.924))
            c[(marked<.031)&(np.abs(X)<.032)]=navy
            c[(marked<.018)&(np.abs(X)<.017)]=cream
            c[under]=navy
            stripe=np.minimum(np.abs(slope-.208),np.abs(slope-.755))
            c[under&(stripe<.102)]=orange
            c[under&(stripe>.117)&(stripe<.135)]=cream
            # Twin peaks under the waist.
            peaks=np.minimum(np.abs(z-.011-.065),np.abs(z-.011+.058))
            ink=X-.062+1.24*peaks
            c[under&(np.abs(ink)<.039)&(X>-.092)&(np.abs(z)<.22)]=cream
            c[edge]=steel
            topo=z+.12*np.sin(X*24+z*2)+.052*np.cos(X*44-z*3)
            contour=(~under)&(tt>.096)&(np.abs((topo%.038)-.019)<.0021)
            c[contour]*=.81
            r[:]=np.where(under,.47,.35)+.035*f
            h[~under]=.00010*vnoise(q[~under]*np.array([380,1,7]),6)
        else:
            # A paired ridgeline joins across the two skis.
            c[:]=navy
            both=X+sg[s]*.062
            ridge=.205+np.abs(both-.012)*.49+.009*np.sin(124*both)
            c[(tt>.080)&(tt<ridge)]=orange
            c[(tt>.080)&(tt<.091)]=cream
            c[(tt>ridge)&(tt<ridge+.075)]=C(0x50687a)
            c[(tt>ridge)&(tt<ridge+.013)]=cream
            c[(tt>ridge+.064)&(tt<ridge+.075)]=cyan
            d=tt-.62*X*sg[s]
            c[(d>.695)&(d<.709)]=cream
            c[(d>.709)&(d<.83)]=C(0x50687a)
            c[(d>.83)&(d<.925)]=orange
            c[(d>.925)&(d<.935)]=cream
            c[under]=navy
            c[under&(np.abs(d-.18)<.090)]=orange
            c[under&(np.abs(d-.822)<.084)]=cream
            c[under&(np.abs(d-.822)<.072)]=orange
        c[edge]=steel; me[edge]=1; r[edge]=.3
        own[:,2]=np.isclose(c,orange).all(1)
        if bd: own[contour,2]=np.isclose(c[contour],orange*.81).all(1)*.81
    elif b=='pole':
        y=xf(p-0,mat(np.linalg.qr(np.eye(3))[0],np.zeros(3)))[:,1]*0; A=unit(M['pole'+s][:3,1]); y=(p-pos('pole'+s))@A; c[:]=C(0xd7dde2); r[:]=.3; c[(y>.62)&(y<.86)]=orange; c[(y>.88)&(y<.90)]=navy; g=y>1.145; c[g]=C(0x15181d); r[g]=.8; bs=y<.08; c[bs]=black; r[bs]=.6
    if b in('jacket','hood','pants','pack','webbing','straps','glove','buff'):
        grid=ripstop(q); gain=.95+.19*f+.074*grid
        h+=.00031*vnoise(p*320,i)+.00018*grid
        c*=gain[:,None]; own*=gain[:,None]
        r+=.065*f
    col[m]=c; tint[m]=own; rough[m]=r; metal[m]=me; hgt[m]=h
print('paint',round(time.time()-T0,1),flush=True)
# seams and stitching go into the normal map with the simulated folds
ua=sum(sum(abs((lambda a:(a[1]-a[0])[0]*(a[2]-a[0])[1]-(a[1]-a[0])[1]*(a[2]-a[0])[0])([np.array(o.data.uv_layers.active.data[k].uv) for k in list(p.loop_indices)[:3]]))/2 for p in o.data.polygons if len(p.vertices)==3) for o in [lo['jacket']])
wa=sum(p.area for p in lo['jacket'].data.polygons if len(p.vertices)==3); mpt=math.sqrt(wa/ua)/R; print('mm per texel',mpt*1000)
same=lambda ax_:(np.roll(ids,1,ax_)==ids)&(np.roll(ids,-1,ax_)==ids)
gx=np.where(same(1),(np.roll(hgt,-1,1)-np.roll(hgt,1,1))/(2*mpt),0); gy=np.where(same(0),(np.roll(hgt,-1,0)-np.roll(hgt,1,0))/(2*mpt),0)
nn=nrm*2-1; bad=(np.abs(nn).sum(-1)<.1)|(ids<0)|(nn[...,2]<.05); nn[bad]=(0,0,1); lim=lambda g:np.clip(g,-.9,.9)
nn[...,0]-=lim(gx); nn[...,1]-=lim(gy); nn/=np.linalg.norm(nn,axis=-1,keepdims=True)
shade=(.42+.58*np.clip(ao*1.15,0,1))[...,None]; col*=shade; tint*=shade
def write(name,a,data):
    im=bpy.data.images.new(name,R,R,alpha=False,is_data=data); a=np.clip(a,0,1)
    if not data: a=np.where(a<=.0031308,a*12.92,1.055*np.maximum(a,1e-6)**(1/2.4)-.055)
    b=np.ones((R,R,4),np.float32); b[...,:3]=a; im.pixels.foreach_set(b.ravel()); im.filepath_raw=out('tex',name+'.png'); im.file_format='PNG'; im.save(); return out('tex',name+'.png')
pre='rider_'+kind
write(pre+'_tint',tint,True); a=write(pre+'_color',col,False); nm=write(pre+'_normal',nn*.5+.5,True); orm=write(pre+'_orm',np.stack([np.ones_like(rough),rough,metal],-1),True)
# ---- final materials, weights, LODs
def finalmat(name,tint=None):
    m=texmat(name,a,nm,tint=tint); t=m.node_tree; b=t.nodes['Principled BSDF']; n=t.nodes.new('ShaderNodeTexImage'); n.image=bpy.data.images.load(orm,check_existing=True); n.image.colorspace_settings.name='Non-Color'
    k=t.nodes.new('ShaderNodeSeparateColor'); t.links.new(n.outputs[0],k.inputs[0]); t.links.new(k.outputs[1],b.inputs['Roughness']); t.links.new(k.outputs[2],b.inputs['Metallic']); return m
mj=finalmat('Jacket',0x008698 if bd else 0xff3914); mr=finalmat('Rider')
# The game shows or hides these: a helmet, a buff and a pack.
mh,mb,mp=finalmat('Helmet'),finalmat('Buff'),finalmat('Pack')
worn=dict(zip(worn,(mh,mh,mb,mp,mp,mp)))
def wind(n,v):
    """Red: how freely the wind moves this cloth. Blue: an inside face, whose normal points the other way."""
    q=xf(v,T); y,z=q[:,1],q[:,2]; a=np.zeros(len(v))
    if n in('jacket','lining'):
        trunk=.20*sst(.47,.34,y)*sst(-.02,.08,z)+.08*sst(.44,.30,y)
        a=np.maximum(trunk,sst(.075,HEM,y+.05*sst(.05,-.1,z)))
        for k in S:
            u=(v-sho[k])@unit(elb[k]-sho[k]); g=(v-elb[k])@fore[k]
            s=sst(.02,.05,cone(v,sho[k],elb[k],.02,.02)); sleeve=(q[:,0]*sg[k]>.20)*sst(.06,.17,u)*sst(.19,.09,g); a=np.where(q[:,0]*sg[k]>.20,.42*sleeve,a)
    elif n=='pants':
        for k in S:
            u=(v-hip[k])@unit(knee[k]-hip[k]); g=(v-knee[k])@unit(ank[k]-knee[k])
            leg=sst(.10,.26,u)*sst(.0,.0001,q[:,0]*sg[k]); back=.5+.5*sst(-.03,.07,(v-knee[k])[:,2]); a=np.maximum(a,.62*leg*back*sst(.40,.30,g))
    elif n=='hood': a=.25*sst(.02,.14,z)
    return a
for n,o in lo.items():
    o.data.materials.clear(); o.data.materials.append(mj if n in ('jacket','hood','lining') else worn.get(n,mr))
    if n=='jacket':
        o.data.materials.append(mr)
        centers=B2G([poly.center for poly in o.data.polygons])
        mask=np.zeros(len(centers),bool)
        for k in S:
            u=(centers-sho[k])@unit(elb[k]-sho[k])
            mask|=(centers[:,0]*sg[k]>.229)&(u>.063)&(u<.155)
        o.data.polygons.foreach_set('material_index',mask.astype(np.int32))
    co=coords(o); col=np.zeros((len(co),4),np.float32); col[:,0]=wind(n,co); col[:,2]=n=='lining'; col[:,3]=1
    o.data.color_attributes.new('Color','FLOAT_COLOR','POINT').data.foreach_set('color',col.ravel())
    w=W[n](co); w/=w.sum(1,keepdims=True)
    for b in np.nonzero(w.max(0)>0)[0]:
        g=o.vertex_groups.new(name=BONES[b])
        for v in np.nonzero(w[:,b]>.002)[0]: g.add([int(v)],float(w[v,b]),'REPLACE')
bpy.data.batch_remove([o for o in hi.values()])
active(*L[::-1]); bpy.ops.object.join(); ob=bpy.context.object; ob.name=pre
for o in [o for o in bpy.data.objects if o is not ob]: bpy.data.objects.remove(o)
am=bpy.data.armatures.new('rig'); rig=bpy.data.objects.new('rig',am); bpy.context.collection.objects.link(rig); active(rig); bpy.ops.object.mode_set(mode='EDIT')
ends={'torso':(T[:3,3],T[:3,3]+T[:3,1]*.5),'head':(H[:3,3],H[:3,3]+H[:3,1]*.15)}
for s in S: ends.update({'arm'+s:(sho[s],elb[s]),'fore'+s:(elb[s],wrist[s]),'hand'+s:(wrist[s],hand[s]),'thigh'+s:(hip[s],knee[s]),'shin'+s:(knee[s],ank[s]),'gear'+s:(pos('ski'+s)*(not bd),pos('ski'+s)*(not bd)+np.array([0,.1,0])),'pole'+s:(hand[s],pos('pole'+s))})
for b in BONES: e=am.edit_bones.new(b); e.head,e.tail=[Vector(G2B(np.array(v))) for v in ends[b]]
bpy.ops.object.mode_set(mode='OBJECT')
lods=[ob]
def keepInside(o):
    # A simplified triangle can cut a corner in the texture and pick up another
    # part's colours. Shrink its share of the texture until it stays at home.
    me=o.data; bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm,faces=bm.faces); bm.to_mesh(me); bm.free(); n=len(me.loops); uv=np.empty(n*2,np.float32); layer=me.uv_layers.active.data; layer.foreach_get('uv',uv)
    tri=uv.reshape(-1,3,2).astype(float); part=lambda q:atlas[tuple(np.clip((q*R).astype(int),0,R-1)[...,k] for k in(1,0))]
    w=np.random.default_rng(2).dirichlet((1,1,1),48)
    home=np.array([np.bincount(a+1).argmax()-1 for a in part(tri@np.eye(2))]); mid=tri.mean(1); area=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])[...,None],axis=-1)
    stray=lambda v:(part(np.einsum('sk,fkd->fsd',w,v))!=home[:,None]).mean(1)
    # Shrink towards whichever corner or centre is safely inside.
    first=stray(tri); best,least=tri.copy(),first.copy()
    for k in(.7,.4,.15,.02):
        for c in(mid,tri[:,0]*.8+mid*.2,tri[:,1]*.8+mid*.2,tri[:,2]*.8+mid*.2):
            v=c[:,None]+(tri-c[:,None])*k; s=stray(v); m=(least>.02)&(s<least-.01); best[m]=v[m]; least[m]=s[m]
    layer.foreach_set('uv',best.astype(np.float32).ravel()); print(o.name,'triangles reading another part:',int((first>.02).sum()),'->',int((least>.02).sum()),'of',len(tri),flush=True)
for i,t in enumerate((7600,1900)): o=dup(ob,f'{pre}_lod{i+1}'); decimate(o,t); keepInside(o); lods.append(o)
for o in lods:
    o.data.validate(clean_customdata=False)    # remove coincident faces left by decimation
    o.parent=rig
    md=o.modifiers.new('rig','ARMATURE'); md.object=rig
for image in bpy.data.images:
    if image.source=='FILE' and image.filepath:
        image.filepath_raw=bpy.path.relpath(image.filepath,start=out('blend'))
save(pre); export(pre,[*lods,rig]); print('DONE',round(time.time()-T0,1))
