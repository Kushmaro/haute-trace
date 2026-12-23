"""Conifers built from needle-branch cards. Stage 'twig' renders the needle textures; stage 'tree' builds the trees."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
stage=sys.argv[-1]; g=np.random.default_rng(4)
def twig(seed,snow,long=1.,wide=.36):
    """A bough lying in the XZ plane, stem along +X from 0 to 1."""
    g=np.random.default_rng(seed); segs=[]
    stem=lambda t:np.array([t*long,.02*math.sin(t*5),.018*math.sin(t*4+seed)])
    for i in range(24): segs.append((stem(i/24),stem((i+1)/24),.009*(1-i/26),1))
    for i in range(24):
        t=.05+.92*i/24; s=1 if i%2 else -1; L=wide*(1-t**1.5)**.75*(.55+.45*min(t/.22,1))*g.uniform(.86,1.1)+.035; a=g.uniform(.80,1.02)*s; b=stem(t); d=np.array([math.cos(a),0,math.sin(a)]); n=max(3,int(L/.035))
        pts=[b+d*L*k/n+np.array([.25*L*(k/n)**2,-.02*(k/n),0]) for k in range(n+1)]
        for k in range(n):
            segs.append((pts[k],pts[k+1],.0045,.9))
            if L>.13 and 0<k<n-1 and k%2: 
                for s2 in(-1,1):
                    a2=a+.72*s2; e=pts[k]+np.array([math.cos(a2),0,math.sin(a2)])*L*.42*(1-k/n)+0; segs.append((pts[k],(pts[k]+e)/2,.0035,.9)); segs.append(((pts[k]+e)/2,e,.003,.9))
    V=[];F=[];Cc=[]
    for a,b,r,_ in segs:
        d=b-a; L=np.linalg.norm(d); d=d/L; o=np.cross(d,[0,1,0]); k=len(V); br=srgb(0x4b3a2c)
        V+= [a-o*r,b-o*r,b+o*r,a+o*r]; F.append((k,k+1,k+2,k+3)); Cc+=[br]*4
        for j in range(int(L*520)):
            t=g.uniform(0,1); ph=g.uniform(-1.25,1.25); q=a+d*L*t; fw=g.uniform(.45,.95); nd=u3(d*fw+o*math.sin(ph)*1.0+np.array([0,math.cos(ph)*.55,0])); ln=g.uniform(.026,.040)
            w=np.cross(nd,[0,1,0]); w=u3(w)*.00165 if np.linalg.norm(w)>.1 else np.array([.0016,0,0]); k=len(V); e=q+nd*ln
            V+=[q-w,q+w,e+w*.45,e-w*.45]; F.append((k,k+1,k+2,k+3)); y=max(nd[1],0); c=srgb([0x29492e,0x355a35,0x21402c,0x47693c][g.integers(4)])*g.uniform(.75,1.2)*(.75+.5*y); Cc+=[c*.8,c*.8,c*1.15,c*1.15]
    o=mesh('needles',np.array(V),F,np.array(Cc),smooth=False,mat_=pbr('needle',rough=.65,vcol=True)); obs=[o]
    if snow>0:
        cl=[]
        for a,b,r,_ in segs:
            if r==.009 or g.random()<snow: 
                m=(a+b)/2; cl.append((a+np.array([0,.012,0]),b+np.array([0,.012,0]),g.uniform(.011,.026)*(.7+.6*snow)))
        def f(p):
            d=np.full(p.shape[:-1],9.)
            q=p+.012*np.stack([vnoise(p*38,1),0*p[...,0],vnoise(p*38,2)],-1)
            for a,b,r in cl:
                lo_,hi_=np.minimum(a,b)-r-.05,np.maximum(a,b)+r+.05
                m=((p>=lo_)&(p<=hi_)).all(-1)
                if m.any(): d[m]=smin(d[m],cone(q[m],a,b,r,r),.012)
            return d+.004*vnoise(p*70,5)
        obs.append(sdfmesh('snow',f,(-.04,-.05,-.48),(1.12,.09,.48),.0055,2,pbr('snow',0xf7fbff,.8)))
    return obs
u3=lambda v:v/np.linalg.norm(v)
if stage=='twig':
    R=1024; tiles=[]
    for i,(sd,sn) in enumerate(((1,.75),(2,.42),(3,.12),(4,.98))):
        s=fresh(40,(R,R),'None'); s.view_settings.view_transform='Standard'; s.render.film_transparent=True; twig(sd,sn)
        s.world.use_nodes=True; bg=s.world.node_tree.nodes.get('Background') or None
        sky(0xdfeaff,0xdfeaff,.62); sun((-.5,1.3,.45),2.3,(1,.97,.92),6)
        camera((.53,3,0),(.53,0,-.0001),ortho=1.10); bpy.context.scene.camera.rotation_euler=(0,0,0)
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
def tree(name,seed,R0,rows,per,heavy,seg=3,width=.86,base=.55,shape=1.0,droop=.5):
    g=np.random.default_rng(seed); V=[];N=[];UV=[];F=[]
    def card(b,a,L,pitch,roll,k,bend,w):
        d=np.array([math.cos(a),0,math.sin(a)]); o=np.array([-math.sin(a),0,math.cos(a)]); s0=len(V); cu,cv=cell[k]
        for i in range(seg+1):
            t=i/seg; an=pitch-bend*t; c=b+(d*math.cos(pitch-bend*t*.5)+np.array([0,math.sin(pitch-bend*t*.5),0]))*L*t
            upv=np.array([0,math.cos(an),0])-d*math.sin(an)
            for j in(-1,0,1):
                p=c+(o*math.cos(roll)+upv*math.sin(roll))*j*w*L*.5-upv*abs(j)*w*L*.13
                V.append(p); r=np.array([p[0],0,p[2]]); r=r/max(np.linalg.norm(r),.05); N.append(u3(r*.75+upv*.75+np.array([0,.25,0])))
                x0,x1=.02,.98; UV.append((cu+.5*(x0+(x1-x0)*t),cv+.5*(.5+.46*j)))
        for i in range(seg):
            for j in(0,1): q=s0+i*3+j; F.append((q,q+3,q+4,q+1))
    for k in range(rows):
        t=k/(rows-1); y=base+(H-.40-base)*(1-(1-t)**1.28); n=max(5 if seg>2 else 4,round(per*(1-t)**.6+3)); q=(y-base)/(H-base); r=R0*(1-q)**shape*(.62+.38*min(1,q/.12+.35))+.20
        for j in range(n):
            a=2*math.pi*(j+g.uniform(-.28,.28))/n+k*2.39996; L=r*g.uniform(.80,1.16); pit=-.10-droop*(1-q*.75)*g.uniform(.65,1.2)+.75*max(q-.72,0)/.28
            kind=g.choice(4,p=heavy); card(np.array([0,y+g.uniform(-.12,.12),0]),a,L,pit,g.uniform(-.55,.55)*(1+.9*q),int(kind),.30*(1-t)+g.uniform(0,.22),width*g.uniform(.85,1.1)*(1 if L>.5 else 1.1))
        if q>.42:                                              # short inner boughs that hide the stem near the top
            for j in range(3 if seg>2 else 2): card(np.array([0,y+.10,0]),2*math.pi*j/(3 if seg>2 else 2)+k*1.7,.34+.42*(1-q),-1.02+.25*g.uniform(-1,1),g.uniform(-.3,.3),int(g.choice([1,2])),.1,1.0)
    for j in range(3): card(np.array([0,H-.62,0]),j*2.1,.66,1.40,g.uniform(-.3,.3),1,-.04,.36)   # leader
    ob=mesh(name,np.array(V),F,mat_=bm); me=ob.data; uv=me.uv_layers.new(name='UV'); vi=np.empty(len(me.loops),np.int32); me.loops.foreach_get('vertex_index',vi); uv.data.foreach_set('uv',np.array(UV)[vi].ravel())
    n=6 if seg>1 else 4; rows_=[(-1.3,.19),(.1,.17),(.45,.13),(3.2,.085),(H-.7,.02)]; tv=[(r*math.cos(6.283*i/n),y,r*math.sin(6.283*i/n)) for y,r in rows_ for i in range(n)]; tf=[(i*n+k,i*n+(k+1)%n,(i+1)*n+(k+1)%n,(i+1)*n+k) for i in range(4) for k in range(n)]
    tr=mesh(name+'_t',np.array(tv),tf,np.array([srgb(0x54453a)*(.75+.5*((i*7)%5)/5) for i in range(len(tv))]),mat_=bark); tr.data.uv_layers.new(name='UV')
    ca=me.color_attributes.new('Color','FLOAT_COLOR','POINT'); rad=np.hypot(np.array(V)[:,0],np.array(V)[:,2]); yy=np.array(V)[:,1]; ex=np.clip(rad/(R0*np.clip(1-yy/H,.06,1)+.12),0,1); s=.34+.66*ex**1.1; ca.data.foreach_set('color',np.c_[s,s,s,np.ones(len(s))].ravel())
    nt=np.array([(x,.1,z) for x,y,z in tv])/1.; NN=np.r_[np.array(N),nt/np.linalg.norm(nt,axis=1,keepdims=True)]
    active(tr,ob); bpy.ops.object.join(); me=ob.data; me.normals_split_custom_set_from_vertices(G2B(NN).tolist()); return ob
nt=bm.node_tree; b=nt.nodes['Principled BSDF']; tx=[n for n in nt.nodes if n.type=='TEX_IMAGE'][0]; vc=nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name='Color'; mx=nt.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1
nt.links.new(tx.outputs[0],mx.inputs[6]); nt.links.new(vc.outputs[0],mx.inputs[7]); nt.links.new(mx.outputs[2],b.inputs['Base Color'])
rd=nt.nodes.new('ShaderNodeMath'); rd.operation='GREATER_THAN'; rd.inputs[1].default_value=.42; nt.links.new(tx.outputs[1],rd.inputs[0]); nt.links.new(rd.outputs[0],b.inputs['Alpha'])   # the game's alphaTest
spec={ 'pine':dict(seed=5,R0=1.9,shape=.86,rows=25,per=8,heavy=[.18,.36,.43,.03],droop=.62), 'fir':dict(seed=9,R0=1.55,rows=26,per=8,heavy=[.42,.28,.16,.14],droop=.50,shape=.82,base=.42), 'sapling':dict(seed=14,R0=2.2,rows=14,per=7,heavy=[.40,.28,.12,.20],droop=.42,base=.25) }
low={ 'pine':dict(rows=12,per=5,seg=2,width=1.25), 'fir':dict(rows=13,per=5,seg=2,width=1.25), 'sapling':dict(rows=7,per=4,seg=2,width=1.2) }
obs=[]; imp=[]
for n,k in spec.items(): obs+= [tree(n,**k),tree(n+'_lod1',**{**k,**low[n]})]
sc=bpy.context.scene; sc.render.film_transparent=True; sc.view_settings.view_transform='Standard'; sc.view_settings.look='None'; sc.render.image_settings.color_mode='RGBA'; sky(0xdfeaff,0xc9d6ea,.75); sun((-.6,1.1,.8),1.9,(1,.97,.92),5)
for o in obs: o.hide_render=True
for i,n in enumerate(('pine','fir')):                      # far impostors photographed from the near model
    o=bpy.data.objects[n]; o.hide_render=False; c=camera((0,H/2,20),(0,H/2,0),ortho=7.6); p=out('tex',f'_imp{i}.png'); render(p); o.hide_render=True
    a=np.array(bpy.data.images.load(p).pixels[:],np.float32).reshape(1024,512,4); m=a[...,3]>.35; a[~m,:3]=a[m][:,:3].mean(0); imp.append(a); os.remove(p)
im=bpy.data.images.new('far',1024,1024,alpha=True); im.alpha_mode='CHANNEL_PACKED'; im.pixels.foreach_set(np.concatenate(imp,1).ravel()); im.filepath_raw=out('tex','conifer_far.png'); im.file_format='PNG'; im.save()
fm=texmat('FarTree',out('tex','conifer_far.png'),rough=.8,alpha=True)
for i,n in enumerate(('pine','fir')):
    w=1.9; lo_,hi_=H/2-3.8,H/2+3.8; V=[(-w,lo_,0),(w,lo_,0),(w,hi_,0),(-w,hi_,0),(0,lo_,-w),(0,lo_,w),(0,hi_,w),(0,hi_,-w)]
    o=mesh(n+'_lod2',np.array(V,float),[(0,1,2,3),(4,5,6,7)],mat_=fm); uv=o.data.uv_layers.new(name='UV'); vi=[l.vertex_index for l in o.data.loops]; U=[(0,0),(1,0),(1,1),(0,1)]*2
    for l,v in enumerate(vi): uv.data[l].uv=(.5*(i+U[v][0]),U[v][1])
    o.data.normals_split_custom_set_from_vertices([tuple(G2B(np.array(u3(np.array([x*.3,.6,.6+z*.1]))))) for x,y,z in V]); obs.append(o)
for o in obs: o.hide_render=False
save('trees'); export('trees',obs)
