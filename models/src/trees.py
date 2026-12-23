"""Conifers built from needle-branch cards. Stage 'twig' renders the needle textures; stage 'tree' builds the trees."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
stage=sys.argv[-1]
def twig(seed,snow,long=1.,wide=.36):
    """A bough lying in the XZ plane, stem along +X from 0 to 1."""
    g=np.random.default_rng(seed); segs=[]
    stem=lambda t:np.array([t*long,.02*math.sin(t*5),.018*math.sin(t*4+seed)])
    for i in range(24): segs.append((stem(i/24),stem((i+1)/24),.009*(1-i/26),1))
    for i in range(18):
        t=.05+.92*(i+g.uniform(-.3,.3))/18; s=1 if i%2 else -1
        L=wide*(1-t**1.5)**.83*(.55+.45*min(t/.22,1))*g.uniform(.66,1.17)+.035
        a=g.uniform(.8,1.25)*s; b=stem(t); d=np.array([math.cos(a),g.uniform(-.13,.09),math.sin(a)])
        n=max(3,int(L/.035))
        pts=[b+d*L*k/n+np.array([.22*L*(k/n)**2,-.02*(k/n),0]) for k in range(n+1)]
        for k in range(n):
            segs.append((pts[k],pts[k+1],.0045,.9))
            if L>.13 and 0<k<n-1 and k%2:
                for s2 in(-1,1):
                    a2=a+g.uniform(.58,.85)*s2; e=pts[k]+np.array([math.cos(a2),.12,math.sin(a2)])*L*.36*(1-k/n)
                    segs.append((pts[k],e,.003,0))
    V=[];F=[];Cc=[]
    for a,b,r,_ in segs:
        d=b-a; L=np.linalg.norm(d); d=d/L; o=np.cross(d,[0,1,0]); k=len(V); br=srgb(0x4b3a2c)
        V+= [a-o*r,b-o*r,b+o*r,a+o*r]; F.append((k,k+1,k+2,k+3)); Cc+=[br]*4
        for j in range(int(L*670)):
            t=g.uniform(0,1); ph=g.uniform(-1.25,1.25); q=a+d*L*t; fw=g.uniform(.45,.95); nd=u3(d*fw+o*math.sin(ph)*1.0+np.array([0,math.cos(ph)*.55,0])); ln=g.uniform(.026,.040)
            w=np.cross(nd,[0,1,0]); w=u3(w)*.00165 if np.linalg.norm(w)>.1 else np.array([.0016,0,0]); k=len(V); e=q+nd*ln
            V+=[q-w,q+w,e+w*.45,e-w*.45]; F.append((k,k+1,k+2,k+3)); y=max(nd[1],0); c=srgb([0x36554a,0x456843,0x234838,0x5a7947][g.integers(4)])*g.uniform(.75,1.2)*(.75+.5*y); Cc+=[c*.65,c*.65,c*1.35,c*1.35]
    o=mesh('needles',np.array(V),F,np.array(Cc),smooth=False,mat_=pbr('needle',rough=.65,vcol=True)); obs=[o]
    if snow>0:
        cl=[]
        # Snow bridges the stout inner twigs in drifts, leaving the fine shoots exposed.
        for a,b,r,support in segs:
            if support and g.random()<snow*support:
                # Large pillows form against the spine and break up at the tips.
                inward=max(0,1-4*abs(a[2]))
                cl.append((a+[0,.02,0],b+[0,.02,0],g.uniform(.012,.029)*(.62+snow*(.56+.92*inward))))
        def f(p):
            d=np.full(p.shape[:-1],9.)
            q=p+.013*np.stack([vnoise(p*38,1),0*p[...,0],vnoise(p*38,2)],-1)
            for a,b,r in cl:
                lo_,hi_=np.minimum(a,b)-r-.05,np.maximum(a,b)+r+.05
                m=((p>=lo_)&(p<=hi_)).all(-1)
                if m.any(): d[m]=smin(d[m],cone(q[m],a,b,r,r),.012)
            return d+.012*vnoise(p*11,seed)+.004*vnoise(p*70,5)
        obs.append(sdfmesh('snow',f,(-.09,-.14,-.5),(1.13,.15,.5),.0055,2,pbr('snow',0xf7fbff,.8)))
    return obs
u3=lambda v:v/np.linalg.norm(v)
if stage=='twig':
    R=1024; tiles=[]
    for i,(sd,sn) in enumerate(((1,.72),(2,.43),(3,.13),(4,.95))):
        s=fresh(40,(R,R),'None'); s.view_settings.view_transform='Standard'; s.render.film_transparent=True; twig(sd,sn)
        s.world.use_nodes=True; bg=s.world.node_tree.nodes.get('Background') or None
        sky(0xc0d7fa,0xc0d7fa,.56); sun((1,.78,.28),2.55,(1,.97,.91),8)
        camera((.53,3,0),(.53,0,-.0001),ortho=1.22); bpy.context.scene.camera.rotation_euler=(0,0,0)
        p=out('tex',f'_twig{i}.png'); s.render.image_settings.color_mode='RGBA'; render(p)
        im=bpy.data.images.load(p); a=np.array(im.pixels[:],np.float32).reshape(R,R,4); tiles.append(a)
    A=np.concatenate([np.concatenate(tiles[:2],1),np.concatenate(tiles[2:],1)],0); rgb,al=A[...,:3].copy(),A[...,3]
    for _ in range(12):                                    # bleed colour outwards to avoid dark halos in mips
        m=al>.3 if _==0 else m2
        acc=np.zeros_like(rgb); w=np.zeros(m.shape)
        for dx,dy in((1,0),(-1,0),(0,1),(0,-1)): r=np.roll(rgb*m[...,None],(dx,dy),(0,1)); acc+=r; w+=np.roll(m,(dx,dy),(0,1))
        n=(~m)&(w>0); rgb[n]=acc[n]/w[n][:,None]; m2=m|n
    rgb[~m2]=(.17,.25,.2)
    np.save(out('blend','twig_atlas.npy'),np.dstack([rgb,al]).astype(np.float32))
    im=bpy.data.images.new('conifer',R*2,R*2,alpha=True); im.alpha_mode='CHANNEL_PACKED'; im.pixels.foreach_set(np.dstack([rgb,al]).ravel()); im.filepath_raw=out('tex','conifer_branches.png'); im.file_format='PNG'; im.save()
    for i in range(4): os.remove(out('tex',f'_twig{i}.png'))
    sys.exit()
fresh(32,(512,1024)); H=7.15
bm=texmat('Needles',out('tex','conifer_branches.png'),rough=.75,alpha=True); bark=pbr('Bark',rough=.95,vcol=True)
cell={0:(0,0),1:(.5,0),2:(0,.5),3:(.5,.5)}
def tree(name,seed,R0,rows,per,heavy,base,shape,droop,lean,low=False):
    g=np.random.default_rng(seed); V=[];N=[];UV=[];F=[];shade=[]
    up=np.array([0.,1.,0.])
    def spine(y):
        return np.array([lean*(y/H)**1.4,y,.052*math.sin(1.3*y+seed)*y/H])
    def card(b,a,L,pitch,roll,k,w,steps=1,bow=0,curl=0):
        d=np.array([math.cos(a),0,math.sin(a)]); side=np.cross(d,up)
        s0=len(V); cu,cv=cell[k]
        # The snow-loaded limb sags below the joint, but the growing tip turns up.
        def axis(t):
            return b+L*(d*(math.cos(pitch)*t)+up*(math.sin(pitch)*t-bow*4*t*(1-t))+side*curl*t*t)
        for i in range(steps+1):
            t=i/steps; angle=roll*(.55+t)
            # Trim the transparent corners. These cards overlap heavily in a stand.
            span=.355 if steps==1 else (.25,.375,.36,.19)[i]
            for j in(-1,0,1):
                offset=j*span/.45
                p=axis(t)+w*L*(side*offset*.5*math.cos(angle)+up*(offset*.5*math.sin(angle)-abs(offset)*(.14+.12*t)))
                V.append(p); r=p-spine(max(0,p[1])); r[1]=0
                radius=np.linalg.norm(r); r/=max(radius,.05)
                N.append(u3(.92*r+up*(1.15-.44*abs(offset))+.28*offset*side))
                UV.append((cu+.5*(.035+.93*t),cv+.5*(.5+span*j)))
                exposure=min(1.,radius/(R0*max(.06,1-p[1]/H)+.12))
                value=(.32+.68*exposure**1.25)*(1-.28*abs(offset))
                shade.append((value*(.87+.13*exposure),value*(.92+.08*exposure),value,1.))
        for i in range(steps):
            for j in(0,1): q=s0+i*3+j; F.append((q,q+3,q+4,q+1))
        return axis
    # Keep each whorl, branch direction and snow load when dropping to the middle LOD.
    # Only the folds and small pendant sprays lose geometry.
    for k in range(rows):
        t=k/(rows-1); y=base+(H-.38-base)*(1-(1-t)**1.22)
        q=(y-base)/(H-base); n=round(per*(1-t)**.65+4)
        r=(R0*(1-q)**shape+.26)*g.uniform(.89,1.08)
        for j in range(n):
            a=2*math.pi*(j+g.uniform(-.29,.29))/n+k*2.39996
            L=r*g.uniform(.75,1.15); kind=g.choice(4,p=heavy)
            load=(.74,.44,.06,.98)[kind]
            pitch=-droop*(1-.82*q)+.50*max(q-.79,0)/.21+g.uniform(-.14,.20)-.19*load
            b=spine(y+g.uniform(-.14,.14)); roll=g.uniform(-.56,.56)
            width=g.uniform(.96,1.20)*(1.21 if low else 1)
            sag=(.04+.067*load)*(1-.5*q)
            # A single folded card at medium range aims through the centre of the curve.
            if low: pitch-=sag
            axis=card(b,a,L,pitch,roll,kind,width,1 if low else 3,sag,g.uniform(-.11,.11))
            # Small side branches curtain the underside of the loaded limb.
            for side in (-1,1):
                u=g.uniform(.32,.68); angle=a+side*g.uniform(.48,1.05)
                length=L*(1-u)*g.uniform(.60,.95)
                hang=g.uniform(-1.32,-.80)+.28*q
                tile=g.choice([1,2],p=[.12+load*.36,.88-load*.36])
                if not low:
                    card(axis(u),angle,length,hang,side*.69,tile,.95)
        for j in range(2 if q>.4 and rows>12 else 1):
            card(spine(y),k*1.7+j*3,.40+.52*(1-q),-1.25,g.uniform(-.54,.54),2,.94)
    for j in range(3): card(spine(H-.61),j*2.1,.64,1.44,.15,1,.43)
    ob=mesh(name,np.array(V),F,mat_=bm); me=ob.data; uv=me.uv_layers.new(name='UV'); vi=np.empty(len(me.loops),np.int32); me.loops.foreach_get('vertex_index',vi); uv.data.foreach_set('uv',np.array(UV)[vi].ravel())
    # Taper and flute the bark around a crooked trunk.
    n=5 if low else 10
    rows_=[(-1.3,.19),(.1,.17),(.45,.13),(1.8,.11),(3.2,.085),(5.4,.05),(H-.36,.017)]
    tv=[]; tc=[]; nt=[]
    for y,r in rows_:
        for i in range(n):
            a=2*math.pi*i/n; normal=np.array([math.cos(a),0,math.sin(a)])
            tv.append(spine(max(0,y))+up*min(0,y)+normal*r*(1+.11*math.cos(i*3)))
            tc.append(srgb(0x5d493a)*(.73+.24*math.cos(i*3)+.15*math.sin(y*5+i)))
            nt.append(normal)
    tf=[(i*n+k,i*n+(k+1)%n,(i+1)*n+(k+1)%n,(i+1)*n+k) for i in range(len(rows_)-1) for k in range(n)]
    tr=mesh(name+'_t',np.array(tv),tf,np.array(tc),mat_=bark); tr.data.uv_layers.new(name='UV')
    ca=me.color_attributes.new('Color','FLOAT_COLOR','POINT')
    ca.data.foreach_set('color',np.array(shade).ravel())
    NN=np.r_[np.array(N),np.array(nt)]
    active(tr,ob); bpy.ops.object.join(); me=ob.data; me.normals_split_custom_set_from_vertices(G2B(NN).tolist()); return ob
nt=bm.node_tree; b=nt.nodes['Principled BSDF']; tx=[n for n in nt.nodes if n.type=='TEX_IMAGE'][0]; vc=nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name='Color'; mx=nt.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1
nt.links.new(tx.outputs[0],mx.inputs[6]); nt.links.new(vc.outputs[0],mx.inputs[7]); nt.links.new(mx.outputs[2],b.inputs['Base Color'])
rd=nt.nodes.new('ShaderNodeMath'); rd.operation='GREATER_THAN'; rd.inputs[1].default_value=.42; nt.links.new(tx.outputs[1],rd.inputs[0]); nt.links.new(rd.outputs[0],b.inputs['Alpha'])   # the game's alphaTest
spec={
    'pine':dict(seed=5,R0=1.68,shape=.71,rows=18,per=7,heavy=[.23,.37,.31,.09],droop=.49,base=1.38,lean=.19),
    'fir':dict(seed=9,R0=1.56,shape=.85,rows=19,per=7,heavy=[.46,.22,.11,.21],droop=.36,base=.79,lean=-.11),
    'sapling':dict(seed=14,R0=2.02,shape=.81,rows=12,per=5,heavy=[.37,.30,.15,.18],droop=.32,base=.67,lean=.24),
}
obs=[]; imp=[]
for n,k in spec.items(): obs+= [tree(n,**k),tree(n+'_lod1',**k,low=True)]
sc=bpy.context.scene; sc.render.film_transparent=True; sc.view_settings.view_transform='Standard'; sc.view_settings.look='None'; sc.render.image_settings.color_mode='RGBA'; sky(0xdfeaff,0xc9d6ea,.93); sun((-.6,1.1,.8),1.75,(1,.97,.92),5)
for o in obs: o.hide_render=True
for i,n in enumerate(('pine','fir')):                      # far impostors photographed from the near model
    o=bpy.data.objects[n]; o.hide_render=False; c=camera((0,H/2,20),(0,H/2,0),ortho=8.4); p=out('tex',f'_imp{i}.png'); render(p); o.hide_render=True
    a=np.array(bpy.data.images.load(p).pixels[:],np.float32).reshape(1024,512,4); m=a[...,3]>.35; a[~m,:3]=a[m][:,:3].mean(0); imp.append(a); os.remove(p)
im=bpy.data.images.new('far',1024,1024,alpha=True); im.alpha_mode='CHANNEL_PACKED'; im.pixels.foreach_set(np.concatenate(imp,1).ravel()); im.filepath_raw=out('tex','conifer_far.png'); im.file_format='PNG'; im.save()
fm=texmat('FarTree',out('tex','conifer_far.png'),rough=.8,alpha=True)
for i,n in enumerate(('pine','fir')):
    w=2.1; lo_,hi_=H/2-2*w,H/2+2*w; V=[(-w,lo_,0),(w,lo_,0),(w,hi_,0),(-w,hi_,0),(0,lo_,-w),(0,lo_,w),(0,hi_,w),(0,hi_,-w)]
    o=mesh(n+'_lod2',np.array(V,float),[(0,1,2,3),(4,5,6,7)],mat_=fm); uv=o.data.uv_layers.new(name='UV'); vi=[l.vertex_index for l in o.data.loops]; U=[(0,0),(1,0),(1,1),(0,1)]*2
    for l,v in enumerate(vi): uv.data[l].uv=(.5*(i+U[v][0]),U[v][1])
    o.data.normals_split_custom_set_from_vertices([tuple(G2B(np.array(u3(np.array([x*.3,.6,.6+z*.1]))))) for x,y,z in V]); obs.append(o)
for o in obs: o.hide_render=False
save('trees'); export('trees',obs)
