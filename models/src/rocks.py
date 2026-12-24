"""Fractured alpine gneiss with wind-loaded snow. Model units are metres, +Z faces downhill."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
import openvdb as vdb
fresh(1,(64,64))

# Seed, dip, snow depth, LOD budgets, and the exposed blocks of each outcrop.
# Each block gives centre x,z, half widths, crest height, strike angle and roof slope.
defs={
    'rock_a':(3,.34,.22,(1320,300,90),[
        (-.11,-.16,.95,.77,1.04,-.23,-.32),(.67,.0,.41,.69,.66,-.16,-.58),
        (.14,.57,.72,.43,.48,.28,-.43),(-.78,.41,.36,.36,.28,.09,.64)]),
    'rock_b':(11,-.541,.187,(1340,310,90),[
        (-.27,-.15,.59,.78,1.18,.27,.68),(.47,-.19,.47,.63,.94,.18,-.63),
        (-.73,.18,.38,.55,.72,.33,.31),(.28,.55,.68,.44,.49,-.35,.27),
        (-.44,.68,.32,.28,.27,.23,.47),(.85,.46,.25,.35,.28,.23,-.51)]),
    'rock_c':(21,.21,.226,(1180,290,90),[
        (-.08,-.14,1.09,.7,.76,-.22,-.19),(-.56,.36,.59,.5,.5,.23,.37),
        (.57,.56,.52,.33,.3,-.17,-.35),(-.71,-.21,.48,.56,.967,-.47,-.425),
        (-.16,.83,.3,.2,.17,.15,.17)]),
    'crag_a':(31,.48,.145,(2640,615,130),[
        (-.43,-.11,.82,.73,1.59,.18,-.55),(.63,-.26,.78,.62,1.14,-.27,-.48),
        (-1.39,.05,.49,.73,1.06,.12,.76),(-1.86,.19,.52,.47,.56,.26,.66),
        (1.51,-.08,.72,.68,.94,-.19,-.56),(1.72,.43,.55,.36,.33,-.28,-.38),
        (.14,.53,.78,.51,.73,-.22,-.42),(-1.07,.58,.46,.4,.43,-.19,-.57),
        (.95,.68,.33,.29,.45,.34,-.5),(-.41,.84,.38,.32,.32,-.17,-.46)]),
    'crag_b':(41,-.68,.12,(2740,650,130),[
        (-.67,-.05,.74,.72,1.57,-.15,.69),(.18,-.24,.5,.71,1.73,.25,-.68),
        (.86,-.12,.64,.75,1.23,.16,.51),(1.68,-.08,.55,.73,.68,-.08,-.6),
        (-1.43,.04,.48,.68,.92,-.31,.84),(-1.93,.16,.38,.44,.49,.27,.49),
        (-1.32,.54,.56,.41,.51,.38,.5),(.94,.56,.37,.31,.39,.2,.76),
        (-.42,.51,.61,.41,.99,.14,.62),(.36,.58,.42,.49,.46,.17,.61)])}

def strata(p,seed,dip):
    x,y,z=p.T
    bed=y+dip*x+.23*z+.047*fbm(p*1.7,3,seed)
    joint=x-.28*y+.34*z+.073*fbm(p*2.7,2,seed+7)
    return bed,joint

def fracture(v):
    return abs((v+.5)%1-.5)

def stone(p,seed,dip,blocks):
    x,y,z=p.T
    # Taper the roots below the snow. The entire exposed wall is sculpted
    # and unwrapped, including the downhill skirts of steep outcrops.
    root=sst(-.14,-1.55,y)
    X=x*(1+.19*root); Z=z*(1+.25*root)
    Y=np.maximum(y,-.11)
    # A common plinth beneath the blocks keeps feet of the outcrop
    # continuous where broken faces disappear into the slope.
    wide=max(b[0] for b in blocks)>1
    w,r,h=(2.18,.98,1.19) if wide else (1.095,1.08,.94)
    d=np.sqrt((X/w)**2+(Z/r)**2+(np.maximum(Y,0)/h)**2)-1.
    d+=.031*np.sin(7*X+seed)+.035*np.cos(5*Z-11*Y)
    for i,(cx,cz,w,r,h,angle,slope) in enumerate(blocks):
        c,s=math.cos(angle),math.sin(angle)
        u=(X-cx)*c-(Z-cz)*s-Y*.12*dip
        v=(X-cx)*s+(Z-cz)*c
        # Shear each buttress, part its corners into planar facets and
        # break the crest with a second opposing fracture plane.
        a=abs(u)+.14*Y-w
        b=abs(v)+.16*Y-r
        flank=np.maximum(np.maximum(a,b),.71*(a+b)+min(w,r)*(.32+.09*math.sin(i*2)))
        cap=y-h-u*slope+v*(.34+.24*math.sin(i*3.1+seed))
        crown=y-h+.58*u*slope-.42*v-.12*w
        d=np.minimum(d,np.maximum.reduce([flank,cap,crown,.71*(flank+cap)+.085*min(w,r)]))
    bed,joint=strata(p,seed,dip)
    # Discontinuous dipping layers with intercepts cut on steep faces.
    layer=bed/.31
    split=.052*np.sin(np.floor(layer)*7.31+seed)+.066*sst(.14,.015,fracture(layer))
    seam=sst(-.4,.74,np.sin(5.1*bed+seed)+.66*np.cos(7.7*joint))
    split+=(.074+.15*seam)*sst(.14,.008,fracture(joint/.59))
    fault=z+.42*x-.22*y+.027*np.sin(8.7*bed+seed)
    split+=(.041+.045*seam)*sst(.13,0,fracture(fault/.47))
    # Smooth the buried plinth so the simplifier can preserve the ledges
    # and overhangs that remain visible on the downhill side.
    flank=sst(-.63,-.03,y+(.52 if wide else .34)*z)
    return d+flank*(split+.048*fbm(p*4.3,3,seed+5))

def high(name):
    seed,dip,depth,_,blocks=defs[name]
    crag=name.startswith('crag')
    step=.023 if crag else .017
    lo=np.array([-2.8 if crag else -1.65,-1.60,-1.48])
    hi=np.array([-lo[0],2.26 if crag else 1.77,1.59])
    xyz=[np.arange(l,h,step) for l,h in zip(lo,hi)]
    grid=np.stack(np.meshgrid(*xyz,indexing='ij'),-1).astype('f')
    p=grid.reshape(-1,3)
    rock=np.concatenate([stone(q,seed,dip,blocks) for q in np.array_split(p,32)]).reshape(grid.shape[:3])
    # Lift the field in layers to settle snow on upward faces. A widening
    # erosion cone leaves steep joints clear and rounds the windblown lip.
    cap=np.full_like(rock,2.)
    for j in range(1,round(depth/step)+1):
        t=j*step/depth
        cap[:,j:]=np.minimum(cap[:,j:],rock[:,:-j]+.02+depth*(.36*t+.42*t**4))
    cap+=.021*np.concatenate([fbm(q*2.1,2,seed+23) for q in np.array_split(p,32)]).reshape(rock.shape)
    for _ in range(8):
        cap[1:-1,1:-1,1:-1]=(2*cap[1:-1,1:-1,1:-1]+cap[2:,1:-1,1:-1]+cap[:-2,1:-1,1:-1]+
            cap[1:-1,2:,1:-1]+cap[1:-1,:-2,1:-1]+cap[1:-1,1:-1,2:]+cap[1:-1,1:-1,:-2])/8
    field=np.minimum(rock,cap)
    # A closed base extends into steep terrain, with no cracks open to the sky.
    field[:,:3]=np.maximum(field[:,:3],np.array([2,1,0])[None,:,None]*step-.01)
    g=vdb.FloatGrid(float(step*4))
    g.copyFromArray(np.clip(field,-4*step,4*step))
    v,f=g.convertToQuads(0.)
    v=v*step+lo
    np.savez(out('blend','hi_'+name+'.npz'),v=v,f=f,lo=lo,step=step,snow=(rock-cap).astype('f'))
    print('ROCK',name,len(v),v.min(0),v.max(0),flush=True)

if sys.argv[-1] in defs:
    high(sys.argv[-1])
    sys.exit()

def sample(field,uvw):
    # Interpolate snow depth on decimated geometry from the sculpting grid.
    xyz=np.clip(uvw,0,np.array(field.shape)-1.001)
    i,j,k=xyz.astype(int).T
    a,b,c=(xyz-xyz.astype(int)).T
    def layer(q):
        return ((1-a)*field[i,j,q]+a*field[i+1,j,q])*(1-b)+((1-a)*field[i,j+1,q]+a*field[i+1,j+1,q])*b
    return layer(k)*(1-c)+layer(k+1)*c

def paint(i,p):
    name=list(defs)[i%len(defs)]
    seed,dip=defs[name][:2]
    grid,lo,step=fields[name]
    bed,joint=strata(p,seed,dip)
    grit=fbm(p*24,3,seed+7)
    stains=fbm(p*[3.,1.3,3.],3,seed+2)
    # Narrow mica plates break into short flakes. Broader quartz ribbons
    # cross several plates, dulled by the same joints as the stone.
    mineral=fbm(np.column_stack([p[:,0]*3,bed*23,p[:,2]*4]),3,seed)
    grain=vnoise(p*[72,63,71],seed+32)
    low=srgb(0x282f38);high=srgb(0x7d7e7b)
    tone=sst(-1.,1.,.79*mineral+.53*stains+.32*np.cos(np.floor(bed/.31)*3.9))
    c=low+(high-low)*tone[:,None]
    oxide=sst(.27,.96,stains+grit*.28)*.34
    c+=oxide[:,None]*(srgb(0x83573c)-c)
    plates=fracture((bed+.008*grit)/.088)
    vein=fracture((bed+.044*stains+.009*grit)/.29)
    quartz=sst(.071,.006,vein)*sst(-.38,.49,mineral+.5*grit)
    c+=quartz[:,None]*srgb(0x707a7a)
    cuts=sst(.137,.024,fracture(joint/.59))+.71*sst(.147,.015,fracture(bed/.31))
    tone=(1+.37*grit+.18*stains+.23*grain)*(1-.68*cuts)
    tone*=1.-.32*sst(.18,.012,plates)*sst(-.44,.28,stains)
    c*=np.clip(tone,.12,1.66)[:,None]
    # The cap follows the original sculpt. Draw a narrow occluded seam
    # just below its softer, pale blue lip.
    weight=sample(grid,(p-lo)/step)+.009*grit+.003*grain
    cover=sst(-.001,.023,weight)
    c*=1.-.29*sst(-.015,.002,weight)[:,None]
    snow=srgb(0xf4f8fc)*(1+.025*grit+.028*stains+.015*grain)[:,None]
    snow+=(srgb(0x9baec8)-snow)*sst(.054,.011,weight)[:,None]
    return c+(snow-c)*cover[:,None],np.full(len(p),.9)

def seal(o):
    # A thin chip can collapse to a single loose triangle. Drop it
    # before unwrapping so the seam graph follows the solid shell.
    o.data.validate()
    bm=bmesh.new();bm.from_mesh(o.data)
    loose=[f for f in bm.faces if all(e.is_boundary for e in f.edges)]
    if loose:
        bmesh.ops.delete(bm,geom=loose,context='FACES')
        bm.to_mesh(o.data)
    assert all(e.is_manifold for e in bm.edges),o.name
    bm.free()
    return o

def unwrap(obs):
    # Cut a crown and four continuous flanks. Keep fissures together on
    # each side rather than isolating every chip in its own patch.
    def side(f,wide):
        x,y,z=f.calc_center_median()
        if max(v.co.z-(.51 if wide else .34)*v.co.y for v in f.verts)<-.31:return -3
        x*=.52 if wide else .89
        z=(z-.11)*(.84 if wide else 1.26)
        if z>max(abs(x),abs(y)):return 3
        if abs(x)>abs(y):return 1 if x>0 else -1
        return 2 if y>0 else -2
    roots={}
    for o in obs:
        bm=bmesh.new();bm.from_mesh(o.data)
        region={f:side(f,o.name.startswith('crag')) for f in bm.faces}
        for e in bm.edges:
            e.seam=region[e.link_faces[0]]!=region[e.link_faces[1]]
        roots[o]=[f.index for f,r in region.items() if r==-3]
        bm.to_mesh(o.data);bm.free()
    active(*obs)
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='MINIMUM_STRETCH',iterations=20,no_flip=True,margin=0.)
    bpy.ops.uv.select_all(action='SELECT');bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    # Preserve the resolution of the upper faces nearest the board.
    # The underside and second level need only a fraction of that area.
    for o in obs:
        uv=o.data.uv_layers.active.data
        if o.name.endswith('_lod1'):
            for l in uv:l.uv*=.38
        for i in roots[o]:
            for j in o.data.polygons[i].loop_indices:uv[j].uv*=.27
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(margin=.002,rotate=True,shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')

def lod(h,name,target,size):
    # Seal crevices narrower than a pixel at this viewing distance. The
    # sculpt still supplies all cracks and folds in the normal bake.
    o=dup(h,name)
    active(o)
    o.data.remesh_voxel_size=size
    bpy.ops.object.voxel_remesh()
    apply(o,'SMOOTH',factor=.45,iterations=2)
    return seal(decimate(o,target))

pairs=[]; fields={}
for name,(_,_,_,targets,_) in defs.items():
    data=np.load(out('blend','hi_'+name+'.npz'))
    fields[name]=(data['snow'],data['lo'],data['step'])
    v=data['v']
    h=mesh(name+'_hi',v,data['f'])
    # Keep only the component attached to the buried base. Narrow fractures
    # can otherwise leave isolated slivers after the volume is meshed.
    active(h)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='DESELECT')
    bm=bmesh.from_edit_mesh(h.data)
    min(bm.verts,key=lambda v:v.co.x**2+v.co.y**2+(v.co.z+1.55)**2).select_set(True)
    bpy.ops.mesh.select_linked()
    bpy.ops.mesh.select_all(action='INVERT')
    bpy.ops.mesh.delete(type='VERT')
    bpy.ops.object.mode_set(mode='OBJECT')
    apply(h,'SMOOTH',factor=.33,iterations=1)
    pairs.append((h,lod(h,name,targets[0],.052 if name.startswith('crag') else .041)))
for (h,l),(_,_,_,targets,_) in zip(list(pairs),defs.values()):
    pairs.append((h,lod(h,l.name+'_lod1',targets[1],.083)))

bake_set('rocks',pairs,paint,2048,ex=.11,ao_dist=.56,ao_mix=.77,smooth_ao=24,unwrap=unwrap)
obs=[l for h,l in pairs]
vm=pbr('RockFar',rough=.9,vcol=True)
for i,(h,l) in enumerate(pairs[:len(defs)]):
    # At long range use the same material sampled per face, with no textures.
    o=lod(h,l.name+'_lod2',defs[l.name][3][2],.108)
    bpy.data.objects.remove(h)
    me=o.data; me.materials.append(vm)
    me.calc_loop_triangles()
    faces=np.array([t.vertices[:] for t in me.loop_triangles])
    poly=np.array([t.polygon_index for t in me.loop_triangles])
    bc=np.random.default_rng(0).dirichlet((1,1,1),24)
    q=np.einsum('kj,tjc->tkc',bc,coords(o)[faces])
    col=paint(i,q.reshape(-1,3))[0].reshape(len(faces),24,3).mean(1)
    cc=np.ones((len(me.loops),4))
    for f in me.polygons:
        c=col[poly==f.index].mean(0)
        cover=.44*sst(.51,.87,f.normal.z)
        for k in f.loop_indices: cc[k,:3]=.92*(c+(srgb(0xf1f6fc)-c)*cover)
    a=me.color_attributes.new('Color','FLOAT_COLOR','CORNER')
    a.data.foreach_set('color',cc.ravel())
    me.polygons.foreach_set('use_smooth',[False]*len(me.polygons))
    obs.append(o)
save('rocks')
export('rocks',obs)
