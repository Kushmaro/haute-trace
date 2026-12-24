"""Conifers built from needle-branch cards. Stage 'twig' renders the needle textures; stage 'tree' builds the trees."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
import openvdb as vdb
stage=sys.argv[-1]
u3=lambda v:v/np.linalg.norm(v)

def pillows(limbs,seed):
    """Mesh the connected, wind-smoothed snow overhanging each bough."""
    step=.0035
    lo=np.array([-.10,-.122,-.47])
    grid=np.full((364,97,270),.1,dtype='f')
    for a,b,r in limbs:
        w=r+.026
        start=np.maximum(0,np.floor((np.minimum(a,b)-lo-w)/step).astype(int))
        end=np.minimum(grid.shape,np.ceil((np.maximum(a,b)-lo+w)/step).astype(int))
        sl=tuple(slice(i,j) for i,j in zip(start,end))
        # Lower the snow on short side twigs; only the stout spine can
        # hold a round crown. Blend overlapping caps before weathering.
        loc=np.stack(np.meshgrid(*[np.arange(i,j) for i,j in zip(start,end)],indexing='ij'),-1)
        p=lo+loc*step; p[...,1]=a[1]+1.37*(p[...,1]-a[1])
        grid[sl]=smin(grid[sl],cone(p,a,b,r,r*.68),.023)
    skin=abs(grid)<.028
    p=lo+np.column_stack(np.where(skin))*step
    grid[skin]+=.015*fbm(p*15,3,seed)+.003*vnoise(p*90,seed+3)
    g=vdb.FloatGrid(float(.02))
    g.copyFromArray(np.clip(grid,-.02,.02))
    v,f=g.convertToQuads(0.)
    o=mesh('Snow',v*step+lo,f,mat_=pbr('Snow',0xf3f8ff,.81))
    apply(o,'SMOOTH',factor=.44,iterations=2)
    return o

def twig(seed,snow,wide=.31):
    """Grow a feathery, drooping bough with pockets of partial snow."""
    g=np.random.default_rng(seed);segs=[];cl=[]
    stem=lambda t:np.array([t,.020*math.sin(5*t+seed),.028*math.sin(5*t+seed)])
    for i in range(20):
        a,b=stem(i/20),stem((i+1)/20)
        segs.append((a,b,.012*(1-i/22)))
    # Catch snow in the crooks, leaving gaps over the unsupported shoots.
    for i in range(15):
        t=.04+.83*(i+g.uniform(-.26,.26))/15
        length=wide*(1-t**1.3)**.9*g.uniform(.52,1.15)+.018
        angle=g.uniform(.76,1.41)*(1 if i%2 else -1)
        rise=g.uniform(-.19,.06)
        start=stem(t)
        def limb(s):
            a=angle*(1-.23*s)
            return start+length*s*np.array([math.cos(a),rise+.23*s,math.sin(a)])
        root=g.uniform(-.05,.41)
        limit=root+g.uniform(.24,.54)*(.63+.73*snow)
        loaded=g.random()<min(1,snow*1.22)
        scale=(.57+.62*snow)*(.93-.22*t)
        if loaded:
            # Snow drifts gather behind intersecting sprays. The slumped
            # edges sit below the curved tips of nearby green needles.
            r=g.uniform(.048,.092)*scale
            lift=[0,.031,0]
            cl.append((limb(root)+lift,limb(limit)+lift,r))
            if root<.14:
                cl.append((stem(t)+lift,stem(t+.063)+lift,.72*r))
        n=max(3,round(length*21))
        for j in range(n):
            a,b=limb(j/n),limb((j+1)/n)
            segs.append((a,b,.005*(1-.68*j/n)))
            for side in (-1,1):
                az=angle*(1-j/n*.41)+side*g.uniform(.47,1.05)
                end=b+np.array([math.cos(az),g.uniform(-.41,.63),math.sin(az)])*(1-.72*j/n)*g.uniform(.053,.108)
                segs.append((b,end,.0029))
                if loaded and root<j/n<limit and g.random()<.54:
                    cl.append((b+lift,end+[0,.015,0],r*g.uniform(.25,.5)))
    V=[];F=[];Cc=[]
    for a,b,r in segs:
        d=b-a; L=np.linalg.norm(d); d=d/L; o=np.cross(d,[0,1,0]); k=len(V); br=srgb(0x5b4835)
        V+= [a-o*r,b-o*r,b+o*r,a+o*r]; F.append((k,k+1,k+2,k+3)); Cc+=[br]*4
        frosted=g.random()<snow*.56
        for j in range(int(L*625)):
            t=g.uniform(0,1); ph=g.uniform(-1.35,1.35); q=a+d*L*t
            nd=u3(d*g.uniform(.33,.90)+o*math.sin(ph)+np.array([0,math.cos(ph)*.62,0]))
            ln=g.uniform(.023,.039)
            w=np.cross(nd,[0,1,0]); w=u3(w)*.00163 if np.linalg.norm(w)>.1 else np.array([.0016,0,0]); k=len(V); e=q+nd*ln
            V+=[q-w,q+w,e+w*.45,e-w*.45]; F.append((k,k+1,k+2,k+3))
            c=srgb([0x36554a,0x456843,0x234838,0x5a7947][g.integers(4)])*g.uniform(.75,1.2)*(.75+.5*max(nd[1],0))
            if frosted and nd[1]>.19:
                c+=srgb(0xafc5d7)*g.uniform(.27,.75)
            Cc+=[c*.65,c*.65,c*1.35,c*1.35]
    mesh('Needles',np.array(V),F,np.array(Cc),smooth=False,mat_=pbr('Needle',rough=.65,vcol=True))
    if cl:pillows(cl,seed)

def bleed(a):
    # Extend opaque colour into clear texels before mip generation.
    rgb,al=a[...,:3].copy(),a[...,3]
    m=al>.3
    for _ in range(14):
        acc=np.zeros_like(rgb); w=np.zeros_like(al)
        for dx,dy in((1,0),(-1,0),(0,1),(0,-1)):
            acc+=np.roll(rgb*m[...,None],(dx,dy),(0,1)); w+=np.roll(m,(dx,dy),(0,1))
        n=(~m)&(w>0); rgb[n]=acc[n]/w[n][:,None]; m|=n
    rgb[~m]=(.17,.25,.2)
    return np.dstack([rgb,al])

def sheet(name,pixels):
    h,w,_=pixels.shape
    im=bpy.data.images.new(name,w,h,alpha=True)
    im.alpha_mode='CHANNEL_PACKED';im.pixels.foreach_set(pixels.ravel())
    im.filepath_raw=out('tex',name+'.png');im.file_format='PNG';im.save()

# The open strip between the first two bough rows can carry the trunks.
# Height runs along U. Wrap the other axis around the trunk without a seam.
def paint_bark(atlas):
    x,t=np.meshgrid(np.linspace(-1.3,7.15,1296),np.arange(-6,150)/144)
    a=t*2*math.pi
    p=np.stack([x,np.cos(a),np.sin(a)],axis=-1)
    def grain(u,v,seed):return vnoise(p*[u,v,v],seed)
    twist=.016*grain(1.6,1.94,8)+.008*grain(4.5,2.1,2)
    u=23*(t+twist)+.129*grain(17,7,3)
    v=5.8*x+.87*grain(2.6,4.2,7)+.21*grain(11,7,9)
    # Overlapping vertical plates of scaly bark separated by dark fissures.
    first,last,tag=np.inf,np.inf,0
    for i in (-1,0,1):
        for j in (-1,0,1):
            pu,pv=np.floor(u)+i,np.floor(v)+j
            v0=np.stack([pu%23,pv,np.zeros_like(pv)],axis=-1)
            r=pu-u+.48+.355*vnoise(v0,41)
            s=pv-v+.5+.423*vnoise(v0,23)
            d=np.hypot(r,s)
            tag=np.where(d<first,vnoise(v0,11),tag)
            last=np.minimum(last,np.maximum(d,first))
            first=np.minimum(first,d)
    crack=np.clip((last-first)*9,0,1)
    curl=np.clip(1-abs(last-first-.155)*7,0,1)
    tone=(.97+.245*tag+.29*grain(22,17,29)+.23*grain(97,22,17)+.17*grain(6,4,14))
    tone*=.47+.53*crack+.175*curl
    warm=np.array([.461,.308,.205])
    cool=np.array([.386,.381,.349])
    lichen=np.clip(.45+grain(3.2,2.8,14)+.46*grain(27,15,12),0,1)[...,None]
    scales=np.clip(.45+grain(17,9,38),0,1)*grain(5,17,73)
    bark=(warm+lichen*(cool-warm))*(tone+.38*scales)[...,None]
    assert not np.any(atlas[578:734,:,3])
    atlas[578:734,:1296,:3]=bark

# Two columns of six distinct boughs. Bare, lightly dusted and loaded
# profiles are also reused for the curtains of dry growth underneath.
loads=(.63,.37,.075,.94,.18,.81)
if stage=='twig':
    tiles=[]
    for i,sn in enumerate(loads):
        s=fresh(48,(1024,680),'None');s.view_settings.view_transform='Standard'
        s.render.film_transparent=True
        twig(i+21,sn,.24 if i==4 else .31)
        sky(0xc0d7fa,0xd7e9ff,.59); sun((-.23,.96,.62),1.60,(1,.97,.91),17)
        # View along the stem so the curved snow lip and its blue underside
        # stay visible when the viewer gets close to a hanging branch.
        angle=.452 if sn>.25 else .24
        camera((.50+3*math.sin(angle),3*math.cos(angle),0),(.50,0,0),ortho=1.24)
        s.camera.rotation_euler=(0,angle,0)
        p=out('tex',f'_twig{i}.png');s.render.image_settings.color_mode='RGBA';render(p)
        im=bpy.data.images.load(p)
        tiles.append(bleed(np.array(im.pixels[:],np.float32).reshape(680,1024,4)))
        os.remove(p)
    atlas=np.concatenate([np.concatenate(tiles[i:i+2],1) for i in range(0,6,2)],0)
    atlas=np.pad(atlas,((4,4),(0,0),(0,0)))
    paint_bark(atlas)
    sheet('conifer_branches',atlas)
    sys.exit()

fresh(36,(512,1024));H=7.15
bm=texmat('Needles',out('tex','conifer_branches.png'),rough=.75,alpha=True)
atlas=np.empty((2048,2048,4),dtype='f')
texture=bpy.data.images['conifer_branches.png']
texture.alpha_mode='CHANNEL_PACKED'
texture.pixels.foreach_get(atlas.ravel())
# The alpha and brightness of these particular needles determine where a
# solid snow drift can sit. Sample a neighbourhood to soften tiny gaps.
caps=atlas[...,3]*np.clip((atlas[...,2]-.1)*2.8,0,1)
caps=caps.reshape(128,16,128,16).mean((1,3))
caps=sum(np.roll(caps,(x,y),(0,1)) for x in (-2,0,2) for y in (-2,0,2))/9
del atlas
bark=texmat('Bark',texture,rough=.95)
up=np.array([0.,1.,0.])

def tree(name,seed,R0,rows,per,heavy,base,shape,droop,lean,low=False):
    g=np.random.default_rng(seed)
    V=[];N=[];UV=[];F=[];shade=[]
    tv=[];tc=[];nt=[];tf=[];bark_uv=[]

    def spine(y):
        f=y/H
        return np.array([lean*f**1.4+.037*math.sin(1.7*y+seed)*f,y,.074*math.sin(1.3*y+seed)*f])

    def card(b,a,L,pitch,roll,k,w,steps=1,bow=0,curl=0):
        d=np.array([math.cos(a),0,math.sin(a)])
        side=np.cross(d,up)
        s0=len(V)
        # Spend vertices on the long, heavily laden boughs nearest eye level.
        loaded=steps>1 and loads[k]>.57 and L>1.29
        if loaded:steps=4
        elif steps>1 and L<.82:steps=2
        profile=(-1,-.61,-.273,0,.265,.61,1) if loaded else (-1,-.28,.25,1) if steps>2 else (-1,0,1)
        n=len(profile)
        sweep=math.sin(13*a+seed)
        flip=-1 if math.cos(a*23)>0 else 1
        def axis(t):
            return b+L*(d*(math.cos(pitch)*t)+up*(math.sin(pitch)*t+bow*t*(1-t)*(1-2*t)*5)+side*curl*t*t)
        lift=up*math.cos(pitch)-d*math.sin(pitch)
        # Crop away transparent borders while retaining a mip-safe margin
        # around each twig silhouette, including the widest needle spray.
        width=(.365,.318,.368,.412,.303,.414)[k]
        start,end=(.082,.924) if loads[k]<.25 else (.09,.913)
        for i in range(steps+1):
            t=i/steps; angle=roll*(.55+t)
            # Fold the branch along its central stem. The leading tips and
            # fine sprays get thinner UVs to reduce canopy overdraw.
            span=width*(1-.83*max(0,t-.56)) if steps>1 else width
            for j in profile:
                offset=j*span
                u=.5*(k%2+start+(end-start)*t)
                v=(4+680*(k//2+.5+flip*offset))/2048
                cap=caps[int(128*v),int(128*u)] if steps>1 else 0
                fall=(.52+.48*t+.12*sweep*j)*abs(offset)**1.44
                # A drift pushes outward normal to its supporting limb.
                rise=cap*(.052+.058*loads[k])*(1-.37*abs(j))
                p=axis(t)+w*L*.82*(side*offset*math.cos(angle)+up*(offset*math.sin(angle)-fall)
                                     +d*.12*offset*sweep+rise*lift)
                V.append(p); r=p-spine(max(0,p[1]));r[1]=0
                radius=np.linalg.norm(r);r/=max(radius,.05)
                normal=.78*r+up*(1.12-.92*abs(offset))+(.53+cap)*offset*side
                if low:normal+=.21*lift+.56*d
                N.append(u3(normal))
                UV.append((u,v))
                exposure=min(1.,radius/(R0*max(.055,1-p[1]/H)+.12))
                value=(.35+.74*exposure**1.05)*(1-.34*abs(offset))
                if low:value*=1+.098*max(0,base-1.47)
                shade.append((value*(.86+.14*exposure),value*(.91+.09*exposure),value,1.))
        if steps>1:
            # Mix the rolled edge normals with the broad shape of the tree.
            surface=np.array(V[s0:]).reshape(steps+1,n,3)
            along,across=np.gradient(surface,axis=(0,1))
            shape=np.cross(across,along).reshape(-1,3)
            for i,normal in enumerate(shape,s0):
                N[i]=u3(N[i]+u3(normal)*(.92 if loaded else .52))
        for i in range(steps):
            for j in range(n-1):
                q=s0+i*n+j
                F.append((q,q+n,q+n+1,q+1))
        return axis

    # Use the same seeded whorls at both distances. Only the near model
    # carries individual hanging branchlets and three-dimensional snow.
    for k in range(rows):
        t=k/(rows-1)
        y=base+(H-.49-base)*(1-(1-t)**1.32)+.097*math.sin(3.47*k)*math.sin(t*math.pi)
        q=(y-base)/(H-base)
        count=round(per*(1-q)**.64+3)
        radius=(R0*(1-q)**shape+.19)*g.uniform(.835,1.12)
        for j in range(count):
            a=2*math.pi*(j+g.uniform(-.29,.29))/count+k*2.39996
            L=radius*g.uniform(.79,1.12)*(1+.13*math.cos(a+seed)+.05*math.cos(3*a+y))
            kind=g.choice(6,p=heavy);load=loads[kind]
            pitch=-droop*(1-.84*q)+.76*max(q-.84,0)/.16+g.uniform(-.24,.15)-.28*load
            b=spine(y+g.uniform(-.12,.12))
            roll=g.uniform(-.42,.51)
            w=g.uniform(1.06,1.31)
            if low:
                # The middle mesh replaces the hanging sprays with a
                # broader silhouette, especially where the needles are bare.
                L*=1.029
                w*=(1.34 if rows<=12 else 1.27)-.13*load
            sag=(.053+.076*load)*(1-.47*q)
            axis=card(b,a,L,pitch,roll,kind,w,1 if low else 3,sag,g.uniform(-.11,.11))
            for s in (-1,1):
                along=g.uniform(.23,.71)
                angle=a+s*g.uniform(.68,1.27)
                length=L*(1-along)*g.uniform(.79,1.09)
                hang=g.uniform(-1.57,-1.03)+.36*q
                tile=g.choice([1,2,4],p=[.09+.35*load,.64-.35*load,.27])
                if low:continue
                if s==-1 and load>.57 and L>1.16:
                    # A second stem lies just below the laden spine. Leave
                    # the opposing spray free to hang under its own weight.
                    card(axis(.23)-up*.043*L,a+.174*math.sin(5.4*a),L*.746,
                         pitch-.117,roll-.138,2 if tile!=4 else 4,w*1.014)
                else:card(axis(along),angle,length,hang,s*.40,tile,1.03)
        # Tufts of short, suppressed growth between successive whorls.
        roll=g.uniform(-.54,.54)
        for i in range((2 if q>.72 or rows<=12 else 1) if low else 3):
            card(spine(y-.02),k*1.7+i*2.33,.73+.42*(1-q),-1.09+.51*math.sin(3*k+i),roll,(2,4,1)[i],1.22)
    # Leader and shorter upward shoots at the crown.
    for j in range(6):
        card(spine(H-.65),j*2.4,.68 if j%2==0 else .46,1.36 if j%2==0 else .83,.27,4 if j%2 else 1,.88)

    # Fluted trunk with warm sun-facing ridges and dark vertical valleys.
    n=5 if low else (18 if base>2 else 11)
    rings=[(-1.3,.19),(.03,.183),(.32,.147),(1.2,.124),(2.3,.105),(3.8,.072),(5.4,.046),(H-.36,.015)]
    if low:rings=[rings[j] for j in (0,1,3,5,7)]
    elif base>2:
        rings[3:3]=[(.49,.136),(.67,.128),(.94,.126)]
    offset=len(tv)
    for y,r in rings:
        for i in range(n):
            a=2*math.pi*i/n
            normal=np.array([math.cos(a),0,math.sin(a)])
            ridge=.17*math.cos(i*3+.74*y)+.13*math.sin(i*8+seed)+.12*math.cos(1.7*i+11*y)
            tv.append(spine(max(0,y))+up*min(0,y)+normal*r*(1+.52*ridge))
            tone=(.68+ridge+.12*math.sin(y*7+i))*(.60+.40*min(1,max(0,(base-y)/.78)))
            tc.append([tone*.92,tone,tone])
            nt.append(normal)
            bark_uv.append(((y+1.3)/8.45,i/n))
    for k in range(len(rings)-1):
        for i in range(n):
            a=offset+k*n+i;b=offset+k*n+(i+1)%n
            tf.append((a,b,b+n,a+n))

    if not low and base>1.5:
        # Snapped limbs remain visible through the gaps at the base.
        for j in range(7):
            a=2.4*j+seed
            d=np.array([math.cos(a),0,math.sin(a)])
            side=np.cross(d,up)
            b=spine(base*(.85-.108*j))
            length=.301+.087*math.cos(a*2)
            rise=.082*math.sin(a*4)
            k=len(tv)
            for u in (0,1):
                for i in range(5):
                    angle=2*math.pi*i/5
                    normal=side*math.cos(angle)+up*math.sin(angle)
                    t=.078 if not u else length+.036*math.sin(5*i+2*j)
                    tv.append(b+d*t+up*(rise*u)+normal*(.058-.034*u))
                    bark_uv.append(((b[1]+1.3+t)/8.45,(j%4)*.23+i*.039))
                    nt.append(u3(normal+.42*d*u))
                    tc.append([.63+.29*u,.60+.27*u,.54+.21*u])
            tf.extend((k+i,k+(i+1)%5,k+5+(i+1)%5,k+5+i) for i in range(5))
            tf.append(tuple(range(k+5,k+10)))

    ob=mesh(name,np.array(V),F,mat_=bm);me=ob.data
    uv=me.uv_layers.new(name='UV')
    vi=np.empty(len(me.loops),np.int32)
    me.loops.foreach_get('vertex_index',vi)
    uv.data.foreach_set('uv',np.array(UV)[vi].ravel())
    ca=me.color_attributes.new('Color','FLOAT_COLOR','POINT')
    ca.data.foreach_set('color',np.array(shade).ravel())
    tr=mesh(name+'_t',np.array(tv),tf,np.array(tc),mat_=bark)
    uv=tr.data.uv_layers.new(name='UV')
    for f in tr.data.polygons:
        wrap=max(bark_uv[i][1] for i in f.vertices)>.5
        for j in f.loop_indices:
            u,t=bark_uv[tr.data.loops[j].vertex_index]
            if wrap and t==0:t=1
            uv.data[j].uv=((8+1280*u)/2048,(584+144*t)/2048)
    active(tr,ob);bpy.ops.object.join()
    ob.data.normals_split_custom_set_from_vertices(G2B(N+nt).tolist())
    return ob
# Blender and the game both multiply the branch atlas by crown shade.
for material in [bm,bark]:
    nt=material.node_tree
    b=nt.nodes['Principled BSDF']
    tx=next(n for n in nt.nodes if n.type=='TEX_IMAGE')
    vc=nt.nodes.new('ShaderNodeVertexColor')
    vc.layer_name='Color'
    mx=nt.nodes.new('ShaderNodeMix')
    mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1
    nt.links.new(tx.outputs[0],mx.inputs[6])
    nt.links.new(vc.outputs[0],mx.inputs[7])
    nt.links.new(mx.outputs[2],b.inputs['Base Color'])
    if material==bm:
        rd=nt.nodes.new('ShaderNodeMath')
        rd.operation='GREATER_THAN'
        rd.inputs[1].default_value=.42
        nt.links.new(tx.outputs[1],rd.inputs[0])
        nt.links.new(rd.outputs[0],b.inputs['Alpha'])
spec={
    'pine':dict(seed=5,R0=1.59,shape=.59,rows=16,per=6,heavy=[.22,.31,.16,.09,.13,.09],droop=.39,base=2.26,lean=.36),
    'fir':dict(seed=9,R0=1.81,shape=.71,rows=15,per=6,heavy=[.34,.12,.07,.17,.08,.22],droop=.51,base=1.47,lean=-.14),
    'sapling':dict(seed=14,R0=1.99,shape=.75,rows=12,per=5,heavy=[.21,.17,.11,.21,.08,.22],droop=.36,base=1.17,lean=.21),
}
obs=[];imp=[]
for n,k in spec.items():
    obs.extend((tree(n,**k),tree(n+'_lod1',**k,low=True)))
sc=bpy.context.scene
sc.render.film_transparent=True
sc.view_settings.view_transform='Standard'
sc.view_settings.look='None'
sc.render.image_settings.color_mode='RGBA'
sc.cycles.transparent_max_bounces=36
sky(0xe4eeff,0xdbe7f3,.931)
sun((-.52,1.15,.84),1.13,(1,.97,.92),7)
for o in obs:o.hide_render=True
for i,n in enumerate(('pine','fir')):
    # Photograph the actual crowns for the two crossed far cards.
    o=bpy.data.objects[n];o.hide_render=False
    camera((0,H/2,20),(0,H/2,0),ortho=8.8)
    p=out('tex',f'_imp{i}.png');render(p);o.hide_render=True
    pixels=np.array(bpy.data.images.load(p).pixels[:],np.float32).reshape(1024,512,4)
    imp.append(bleed(pixels));os.remove(p)
sheet('conifer_far',np.concatenate(imp,1))
fm=texmat('FarTree',out('tex','conifer_far.png'),rough=.8,alpha=True)
for i,n in enumerate(('pine','fir')):
    w=2.2;lo_,hi_=H/2-2*w,H/2+2*w
    V=[(-w,lo_,0),(w,lo_,0),(w,hi_,0),(-w,hi_,0),(0,lo_,-w),(0,lo_,w),(0,hi_,w),(0,hi_,-w)]
    o=mesh(n+'_lod2',np.array(V,float),[(0,1,2,3),(4,5,6,7)],mat_=fm)
    uv=o.data.uv_layers.new(name='UV')
    U=[(0,0),(1,0),(1,1),(0,1)]*2
    for i0,l in enumerate(o.data.loops):
        u,v=U[l.vertex_index]
        uv.data[i0].uv=(.5*(i+u),v)
    o.data.normals_split_custom_set_from_vertices([tuple(G2B(u3(np.array([x*.33,.76,z*.33])))) for x,y,z in V])
    obs.append(o)
for o in obs:o.hide_render=False
save('trees');export('trees',obs)
