"""Stage 3: low-poly, UVs, baked textures, skin weights, LODs and GLB. Usage: -- ski|board"""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
import lib
from rider_parts import *
kind=sys.argv[-1]; bd=kind=='board'; lib.fresh(1,(64,64)); sc=bpy.context.scene; R=2048; T0=time.time()
BONES=['torso','head','armL','armR','foreL','foreR','handL','handR','thighL','thighR','shinL','shinR','gearL','gearR','poleL','poleR']
I={b:i for i,b in enumerate(BONES)}
if bd:  # board gear is modelled at the origin, where the game's board rests
    pass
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
        arm=np.minimum(cone(v,sho[s],elb[s],.080,.063),cone(v,elb[s],wrist[s],.063,.044)); trunk=loft(q,[(-.12,.203,.176,.024),(-.02,.194,.160,.014),(.09,.168,.132,0),(.33,.205,.146,0),(.42,.185,.132,0),(.55,.09,.09,0)])
        a=sst(-.045,.095,(v-sho[s])@du)*sst(.045,-.025,arm-trunk)*(x>0)
        f=sst(-.045,.045,(v-elb[s])@unit(du+fore[s]))
        w[:,0]-=a; w[:,I['arm'+s]]=a*(1-f); w[:,I['fore'+s]]=a*f
    hem=.45*sst(.0,-.12,q[:,1])
    for s in S: k=hem*sst(-.09,.09,q[:,0]*sg[s])*(w[:,0]>.95); w[:,I['thigh'+s]]+=k; w[:,0]-=k
    return np.clip(w,0,1)
def wp(v):
    w=np.zeros((len(v),16)); q=xf(v,T)
    side=sst(-.035,.035,q[:,0])
    for s,m in(('L',1-side),('R',side)):
        dt=unit(knee[s]-hip[s]); ds=unit(ank[s]-knee[s])
        # The pant cuffs are built in ski rest space. Board mounts are in
        # deck space, so blending to them would pull the cuffs off the boots.
        a=sst(-.07,.10,(v-hip[s])@dt); b=sst(-.055,.055,(v-knee[s])@unit(dt+ds)); g=sst(.30,.44,(v-knee[s])@ds)*(.0 if bd else .6)
        w[:,0]+=m*(1-a); w[:,I['thigh'+s]]+=m*a*(1-b); w[:,I['shin'+s]]+=m*a*b*(1-g); w[:,I['gear'+s]]+=m*a*b*g
    return w
def reg(n,ob,target,wf):
    hi[n]=ob; l=dup(ob,n+'_lo'); decimate(l,target) if target else None; lo[n]=l; W[n]=wf
for n,t,wf in(('jacket',5800,wj),('pants',4400,wp)):
    z=np.load(out('blend','hi_'+n+'.npz')); ob=mesh(n,z['v'],z['f'])
    v=coords(ob); q=xf(v,T); y,zq=q[:,1],q[:,2]
    # Reinforce compression folds across the bent elbows and backs of knees.
    folds=np.zeros(len(v))
    for k in S:
        e,axis=(elb[k],fore[k]) if n=='jacket' else (knee[k],unit(ank[k]-knee[k]))
        d=v-e; u=d@axis; w=np.exp(-np.sum(d*d,1)/.034)
        folds+=w*(.006*np.sin(104*u+27*d[:,0]+21*d[:,2])+.0035*np.sin(157*u-38*d[:,0]))
        if n=='pants':
            # Flatten the rounded end of the simulation into a gaiter over the boot.
            cuff=sst(.31,.44,u)*(v[:,0]*sg[k]>0)
            center=ank[k]+(v[:,1:2]-.175)*axis/axis[1]
            v[:,[0,2]]+=(v-center)[:,[0,2]]*.07*cuff[:,None]
            v[:,1]+=cuff*.66*(.185-v[:,1])
    if n=='jacket':
        # Drop tail over the seat, short front hem clear of the thighs.
        v+=T[:3,1]*(.108*sst(.04,-.11,y)*sst(.07,-.12,zq))[:,None]
        folds+=.007*np.sin(123*y+28*zq)*sst(.20,.05,y)*sst(-.12,-.045,y)
    setcoords(ob,v+normals(ob)*folds[:,None]); reg(n,ob,t,wf)
bone=lambda n:'head' if n in('helmet','face','frame','lens','gstrap','buff') else 'torso' if n in('pack','straps','webbing','hood') else 'hand'+n[-1] if n.startswith('glove') else 'gearL' if n.startswith('sbind') else 'gear'+n[-1]     # both snowboard bindings stay on the deck when the back boot steps out
for n,d in P.items():
    if n.startswith(('sboot','sbind'))!=bd and n.startswith(('boot','bind','sboot','sbind')): continue
    reg(n,sdfmesh(n,d['f'],*d['b'],d['vox'],1),d['low'],one(n,bone(n)))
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
ids,posn=uvraster([lo[n] for n in names],R); print('raster',round(time.time()-T0,1),flush=True)
cache=out('blend',f'bake_{kind}.npz'); key=np.concatenate([coords(o)[:40].ravel() for o in L]+[np.array([tris(o) for o in L])])
if os.path.exists(cache) and (z:=np.load(cache))['key'].shape==key.shape and np.allclose(z['key'],key): nrm,ao=z['nrm'],z['ao']
else:
    tn.image=imgs['nrm']; sc.cycles.samples=1
    for n in names:
        h=hi[n]; h.hide_render=False; bpy.ops.object.select_all(action='DESELECT'); h.select_set(True); lo[n].select_set(True); bpy.context.view_layer.objects.active=lo[n]
        ex=.022 if n in('jacket','pants') else .008
        if n.startswith(('ski','pole','deck')): h.hide_render=True; continue
        for o in L: o.hide_render=o is not lo[n]
        bpy.ops.object.bake(type='NORMAL',use_selected_to_active=True,cage_extrusion=ex,max_ray_distance=ex*2,normal_space='TANGENT'); h.hide_render=True
    for o in L: o.hide_render=False
    nrm=arr(imgs['nrm'])[...,:3]; print('nrm',round(time.time()-T0,1),flush=True)
    tn.image=imgs['ao']; sc.cycles.samples=24; sc.world.light_settings.distance=.16
    active(*L); bpy.ops.object.bake(type='AO'); ao=arr(imgs['ao'])[...,0]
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
        c[:]=.88; r[:]=.68
        y,zq=q[:,1],q[:,2]
        arm=np.zeros(N,bool)
        for k in S:
            u=(p-sho[k])@unit(elb[k]-sho[k]); g=(p-elb[k])@fore[k]
            sel=(q[:,0]*sg[k]>.185)&(u>.025)
            arm|=sel
            # Shaped elbow patch, pass-pocket zip and articulated cuffs.
            elbow=np.maximum(np.abs(u-.27)-.089,.007-zq)
            c[sel&(elbow<0)]=.30
            c,h=seam(c,h,np.where(sel,elbow,9))
            c,h=seam(c,h,np.where(sel,u-.086,9))
            c,h=seam(c,h,np.where(sel,g-.168,9))
            c[sel&(g>.168)]=.22
            pocket=sel&(x>.25)&(np.abs(u-.15)<.058)
            c,h=seam(c,h,np.where(pocket,zq-.037,9))
            c[pocket&(np.abs(zq-.037)<.005)]=.03
            c[pocket&(np.abs(zq-.037)<.009)&(u<.112)]=.15
        yoke=.368-.40*np.maximum(0,x-.115)+.038*sst(-.08,.12,zq)
        c[y>yoke]=.095; c,h=seam(c,h,y-yoke)
        c[(y>yoke-.011)&(y<yoke-.005)]=.48
        fr=(zq<0)&~arm
        c[fr&(x<.011)]=.025; h[fr&(x<.011)]+=.0012
        c,h=seam(c,h,np.where(fr,x-.012,9))
        # Waterproof pockets leave the lower panel clear of the harness.
        pocket=fr&(np.abs(y-.225)<.078)
        edge=x-.067-.15*(y-.225)
        c,h=seam(c,h,np.where(pocket,np.abs(edge)-.010,9))
        c[pocket&(np.abs(edge)<.005)]=.035
        c[pocket&(np.abs(edge)<.009)&(y>.279)]=.12
        c,h=seam(c,h,np.where(~arm&~fr,y+.083,9))
        c[~arm&~fr&(y<-.083)]=.16
        r[c[:,0]<.1]=.78
    elif n=='hood':
        y,zq=q[:,1],q[:,2]
        edge=y-.571+.139*sst(-.07,.197,zq)-.005*np.sin(52*x+22*zq)
        c[:]=.65; c[edge<-.022]=.21
        c[np.hypot(x,(zq-.018)*.86)<.093+.059*sst(-.10,.10,zq)]=.04
        c,h=seam(c,h,edge+.022)
        c,h=seam(c,h,x-.066)
        r[:]=.69
    elif n=='pants':
        c[:]=navy; fixed=np.zeros(N,bool)
        for k in S:
            sel=(q[:,0]*sg[k]>0)
            a=(p-knee[k])@unit(ank[k]-knee[k]); z=p[:,2]-knee[k][2]; sx=(p[:,0]-knee[k][0])*sg[k]
            # Pre-shaped knee and high-wear scuff guard at each boot.
            e=np.maximum(np.abs(a+.007)-.105+.32*np.abs(sx),z-.043)
            patch=sel&(e<0); c[patch]=C(0x1b2535); r[patch]=.88
            c,h=seam(c,h,np.where(sel,e,9))
            c,h=seam(c,h,np.where(sel,a-.155-.25*sx,9))
            side=sel&(sx>.033); zipm=side&(np.abs(z-.063)<.004)&(a<-.033)&(a>-.198)
            c[zipm]=orange; h[zipm]+=.001
            c,h=seam(c,h,np.where(side,z-.075,9))
            edge=a-.329+.18*sx; cu=sel&(edge>0)
            c[cu]=C(0x263040); c[cu&(edge>.107)]=black
            c[cu&(sx>.054)&(edge<.028)]=C(0x566373)
            c,h=seam(c,h,np.where(sel,edge,9))
            c,h=seam(c,h,np.where(sel,edge-.107,9))
            fixed|=patch|zipm|cu
        own[:,0]=np.where(fixed,0,c[:,2]/navy[2])
    elif b=='helmet':
        q=xf(p,H); X=np.abs(q[:,0]); r[:]=.32
        # Narrow centre inlay and a darker rubber perimeter under the shell.
        edge=X-.012-.018*sst(-.08,.14,q[:,2])
        c[edge<0]=navy; c[(edge>0)&(edge<.004)]=orange
        pad=(q[:,1]<-.056); c[pad]=char*.7; r[pad]=.8
        ins=shell(q)<-.008; c[ins]=black; r[ins]=.9
        h-=.0012*line(edge,.0014); own[:,1]=(c==cream).all(1)
    elif b=='face': c[:]=C(0xc98f70); r[:]=.6
    elif b=='frame': c[:]=C(0x14171c); r[:]=.45; 
    elif b=='lens':
        q=xf(p,H); X,Y=q[:,0],q[:,1]
        # Gold mirror coating shifts to copper and plum at grazing angles.
        hzn=Y-.004+1.4*X**2+.005*vnoise(q*72,9)
        c=mixc(np.tile(C(0xffad27),(N,1)),C(0xb3221a),sst(.003,.051,hzn))
        c=mixc(c,C(0x762447),sst(.052,.105,np.abs(X)))
        c=mixc(c,C(0xff6832),sst(.001,-.020,hzn))
        c=mixc(c,C(0xffd17c),.34*line(hzn,.006))
        r[:]=.075; me[:]=.5
    elif b=='gstrap':
        q=xf(p,H); y=q[:,1]-.004-.12*q[:,2]
        c[:]=C(0x1a1e26); c[np.abs(y-.011)<.0025]=orange
        c[(np.abs(y)<.009)&((q[:,0]+y)%.022<.008)]=C(0x424e60)
        clip=(np.abs(q[:,0])<.014)&(q[:,2]>.159); c[clip]=C(0x283241); r[clip]=.31
        c[clip&(np.abs(y+.010)<.004)]=steel
    elif b=='buff':
        q=xf(p,H); c[:]=C(0x1c2738)
        c[(q[:,1]>-.090)&(q[:,1]<-.085)]=C(0x778698)
    elif b=='pack':
        X,y,z=q.T; back=z>.254
        # Ballistic base, coated nylon lid and zip following the empty shovel pocket.
        c[:]=C(0x283746); c[z>.276]=C(0x435768)
        c[(y<.075+.20*x)|(y>.354-.32*x)]=C(0x16212d)
        c,h=seam(c,h,y-.075-.20*x)
        c,h=seam(c,h,y-.354+.32*x)
        c,h=seam(c,h,z-.265)
        c[np.abs(z-.214)<.007]=black
        c,h=seam(c,h,np.abs(z-.214)-.010)
        zipline=y-.262+.042*(x/.110)**2
        c[back&(np.abs(zipline)<.008)]=black
        c[back&(np.abs(zipline)<.003)]=orange
        c,h=seam(c,h,np.where(back,np.abs(zipline)-.009,9))
        tab=back&(np.abs(X-.061+.18*zipline)<.007)&(zipline<.005)&(zipline>-.043)
        c[tab]=black; c[tab&(zipline<-.025)]=orange; h[tab]+=.002
        # Reflective mountain mark and daisy-chain loops.
        Y=y-.185
        for ox,hh in((-.017,.040),(.020,.030)):
            tri=back&(Y>-.018)&(Y+.018<hh-np.abs(X-ox)*1.35)&(Y+.018>hh-.017-np.abs(X-ox)*1.35)
            c[tri]=cream; r[tri]=.38
        st=back&(np.abs(x-.084)<.010)&(y>.068)&(y<.246)
        c[st]=black; h[st]+=.002
        c[st&(y%.043<.005)]=C(0x667380)
    elif b=='webbing':
        X,y,z=q.T
        c[:]=C(0x1b2029)
        slot=np.minimum(np.abs(y-.098-.23*(z-.25)),np.abs(y-.303+.25*(z-.25)))
        c[(slot<.008)&(y<.4)]=C(0xe56429) if not bd else C(0x36b1af)
        buckle=(z+.09*(y-.1)>.308)&(np.abs(x-.092)<.020)
        c[buckle]=C(0x111921); r[buckle]=.32
        c[buckle&(np.abs(x-.092)<.006)&(slot<.011)]=steel
    elif b=='straps':
        c[:]=C(0x202935); e=np.abs(np.abs(x-.115)-.014)
        c[(e<.0016)&(q[:,1]>.06)]*=2.2
        bk=(np.abs(q[:,1]-.035)<.012)&(x<.024)&(q[:,2]<0)
        c[bk]=C(0x495564); r[bk]=.4
        chest=(q[:,2]<0)&(np.abs(q[:,1]-.32)<.009)&(x<.026)
        c[chest]=orange
    elif b=='glove':
        q=xf(p,HF[s]); c[:]=C(0x20252e); d=(p-hand[s])@(-fore[s])
        c[d>.115]=C(0x12161a); c[(d>.099)&(d<.108)]=orange
        c,h=seam(c,h,d-.115); c,h=seam(c,h,d-.06)
        pal=q[:,0]<-.004; c[pal&(d<.06)]=C(0x7d5034)
    elif b in('boot','sboot'):
        q=xf(p,P[n]['M']); c[:]=C(0xe9ebec) if b=='boot' else C(0x4a4038); r[:]=.38 if b=='boot' else .85
        so=q[:,1]<.060; c[so]=black; r[so]=.8
        if b=='boot':
            x,y,z=q.T
            c[y>.135]=C(0x23303f)
            c[(z>.087)&(y>.065)]=C(0x334256)
            c[(np.abs(x)<.012)&(z>.097)&(y>.08)]=orange
            buckle=(np.abs(x)>.052)&(z<0)&((np.abs(y-.185)<.011)|(np.abs(y-.25)<.011)|(np.abs(y-.098)<.010)|(np.abs(y-.118)<.010))
            c[buckle]=steel; me[buckle]=1; r[buckle]=.35; c[y>.285]=black
            c[(y>.061)&(y<.070)]=char
        else: lc=(np.abs(q[:,0])<.034)&(q[:,2]<-.03)&(q[:,1]>.13); c[lc]=C(0xd9c9a4)*(.35+.65*(np.sin(q[lc,1]*250)>.0)[:,None]); c[(q[:,1]>.27)]=C(0x2a2522)
    elif b in('bind','sbind'):
        q=xf(p,P[n]['M']); c[:]=C(0x1b1f26); r[:]=.45
        x,y,z=q.T
        if b=='bind':
            c[(y>.056)&(y<.068)]=orange
            pl=(y<.042)|(np.abs(x)>.041); c[pl]=C(0x59636e); me[pl]=.6
            c[(z>.213)&(y>.09)]=C(0x465269)
            c[(z>.234)&(np.abs(x)<.017)&(y>.090)]=orange
        else:
            c[(z<.03)&(y>.07)]=C(0x2b323c)
            c[(y>.13)&(z>.092)]=C(0x374458)
            c[(y>.252)&(z>.091)]=cyan
            c[(np.abs(x)<.020)&(y>.14)&(y<.224)&(z>.132)]=black
            bk=(np.abs(x)>.071)&(y<.130); c[bk]=steel; me[bk]=.8
    elif b in('ski','deck'):
        q=p-(pos('ski'+s) if b=='ski' else 0); z=q[:,2]; X=q[:,0]; Y=q[:,1]; z0,z1=(-.89,.80) if bd else(-1,.885); tt=(z-z0)/(z1-z0); r[:]=.25
        w=(.146 if bd else .045); top=nrmz=None
        rock=(.085*np.maximum(0,(.13-tt)/.13)**1.7+.075*np.maximum(0,(tt-.87)/.13)**1.7) if bd else (.105*np.maximum(0,(.15-tt)/.15)**1.8+.028*np.maximum(0,(tt-.95)/.05)**1.6)
        under=Y-rock<.0075; edge=(Y-rock>=.0062)&(Y-rock<.0098)
        if bd:
            c[:]=orange; u=tt*1.69; ridge=lambda k,a,o:o+a*(np.abs(((X*k+.21*k)%1)-.5)*2-.5)
            c[tt>.30]=C(0xf7803a); c[(tt>.52)]=C(0xffb35c)                       # sunset bands
            far=tt>.60+ridge(5.2,-.10,0)*1; c[far]=C(0x5b86b4); near=tt>.70+ridge(8.3,-.12,0); c[near]=navy; cap=near&(tt<.70+ridge(8.3,-.12,0)+.022+.012*np.sin(X*160)); c[cap]=cream
            sunm=(X-.035)**2+((tt-.44)*1.69)**2<.055**2; c[sunm]=cream; c[tt<.10]=navy; c[(tt>.10)&(tt<.108)]=cream
            c[under]=navy; ch=under&(np.abs(((tt*1.69+np.abs(X)*.8)*3)%1-.5)<.17); c[ch]=orange
        else:
            c[:]=navy; d=tt+X*(1.3 if s=='R' else -1.3)
            c[(d>.10)&(d<.125)]=cream; c[(d>.135)&(d<.30)]=orange; c[(d>.31)&(d<.325)]=cyan; c[(d>.70)&(d<.715)]=cream; c[(d>.725)&(d<.80)]=cyan; c[(d>.81)&(d<.90)]=orange
            c[under]=C(0x15181e); ch=under&(np.abs(((tt*1.9+np.abs(X)*1.0)*3)%1-.5)<.14); c[ch]=cream
        c[edge]=steel; me[edge]=1; r[edge]=.3; own[:,2]=np.isclose(c,orange).all(1)
    elif b=='pole':
        y=xf(p-0,mat(np.linalg.qr(np.eye(3))[0],np.zeros(3)))[:,1]*0; A=unit(M['pole'+s][:3,1]); y=(p-pos('pole'+s))@A; c[:]=C(0xd7dde2); r[:]=.3; c[(y>.62)&(y<.86)]=orange; c[(y>.88)&(y<.90)]=navy; g=y>1.145; c[g]=C(0x15181d); r[g]=.8; bs=y<.08; c[bs]=black; r[bs]=.6
    if b in('jacket','hood','pants','pack','webbing','straps','glove','buff'):
        grid=ripstop(q); gain=.96+.14*f+.055*grid
        h+=.00028*vnoise(p*420,i)+.00013*grid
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
for n,o in lo.items():
    o.data.materials.clear(); o.data.materials.append(mj if n in ('jacket','hood') else mr)
    w=W[n](coords(o)); w/=w.sum(1,keepdims=True)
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
for i,t in enumerate((6000,1500)): o=dup(ob,f'{pre}_lod{i+1}'); decimate(o,t); lods.append(o)
for o in lods:
    o.data.validate(clean_customdata=False)    # remove coincident faces left by decimation
    o.parent=rig
    md=o.modifiers.new('rig','ARMATURE'); md.object=rig
save(pre); export(pre,[*lods,rig]); print('DONE',round(time.time()-T0,1))
