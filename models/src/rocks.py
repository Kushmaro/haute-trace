"""Fractured alpine gneiss with wind-loaded snow. Model units are metres, +Z faces downhill."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
import openvdb as vdb
fresh(1,(64,64))

# Seed, dip, snow depth, LOD budgets, and the exposed blocks of each outcrop.
# Each block gives centre x,z, half widths, crest height, strike angle and roof slope.
defs={
    'rock_a':(3,.34,.21,(1200,300,90),[
        (-.11,-.16,.95,.77,1.04,-.23,-.32),(.67,.0,.41,.69,.66,-.16,-.58),
        (.14,.57,.72,.43,.48,.28,-.43),(-.78,.41,.36,.36,.28,.09,.64)]),
    'rock_b':(11,-.54,.18,(1240,310,90),[
        (-.27,-.15,.59,.78,1.18,.27,.68),(.47,-.19,.47,.63,.94,.18,-.63),
        (-.73,.18,.38,.55,.72,.33,.31),(.28,.55,.68,.44,.49,-.35,.27),
        (-.44,.68,.32,.28,.27,.23,.47),(.85,.46,.25,.35,.28,.23,-.51)]),
    'rock_c':(21,.21,.23,(1100,290,90),[
        (-.08,-.14,1.09,.7,.76,-.22,-.19),(-.56,.36,.59,.5,.5,.23,.37),
        (.57,.56,.52,.33,.3,-.17,-.35),(-.74,-.21,.45,.57,.94,-.48,-.41),
        (-.16,.83,.3,.2,.17,.15,.17)]),
    'crag_a':(31,.48,.27,(2450,615,130),[
        (-.43,-.11,.82,.73,1.59,.18,-.55),(.63,-.26,.78,.62,1.14,-.27,-.48),
        (-1.39,.05,.49,.73,1.06,.12,.76),(-1.86,.19,.52,.47,.56,.26,.66),
        (1.51,-.08,.72,.68,.94,-.19,-.56),(1.72,.43,.55,.36,.33,-.28,-.38),
        (.14,.53,.78,.51,.73,-.22,-.42),(-1.07,.58,.46,.4,.43,-.19,-.57),
        (.95,.68,.33,.29,.45,.34,-.5),(-.41,.84,.38,.32,.32,-.17,-.46)]),
    'crag_b':(41,-.68,.22,(2550,650,130),[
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
    d=np.full_like(x,9.)
    for i,(cx,cz,w,r,h,angle,slope) in enumerate(blocks):
        c,s=math.cos(angle),math.sin(angle)
        u=(x-cx)*c-(z-cz)*s-y*.12*dip
        v=(x-cx)*s+(z-cz)*c
        # Shear each buttress and chisel its exposed front corners into facets.
        a=abs(u)+.14*y-w
        b=abs(v)+.16*y-r
        flank=np.maximum(np.maximum(a,b),.71*(a+b)+min(w,r)*(.32+.09*math.sin(i*2)))
        cap=y-h-u*slope+v*(.34+.24*math.sin(i*3.1+seed))
        d=np.minimum(d,np.maximum.reduce([flank,cap,.66*(flank+cap)+.13*min(w,r)]))
    bed,joint=strata(p,seed,dip)
    # Large dipping schist beds split by a steeper family of transverse joints.
    layer=bed/.31
    d+=.052*np.sin(np.floor(layer)*7.31+seed)+.057*sst(.17,.015,fracture(layer))
    seam=.52+.35*np.sin(5.1*bed+seed)+.26*np.cos(7.7*joint)
    d+=.092*seam*sst(.13,.018,fracture(joint/.59))+.028*sst(.09,0,fracture((z+.42*x-.22*y)/.47))
    return d+.037*fbm(p*5.2,3,seed+5)

def high(name):
    seed,dip,depth,_,blocks=defs[name]
    crag=name.startswith('crag')
    step=.032 if crag else .023
    lo=np.array([-2.8 if crag else -1.6,-.64,-1.45])
    hi=np.array([-lo[0],2.65 if crag else 1.94,1.58])
    xyz=[np.arange(l,h,step) for l,h in zip(lo,hi)]
    grid=np.stack(np.meshgrid(*xyz,indexing='ij'),-1).astype('f')
    p=grid.reshape(-1,3)
    rock=np.concatenate([stone(q,seed,dip,blocks) for q in np.array_split(p,12)]).reshape(grid.shape[:3])
    # Lift the field in layers to settle snow on upward faces. A widening
    # erosion cone leaves steep joints clear and rounds the windblown lip.
    cap=np.full_like(rock,2.)
    for j in range(1,round(depth/step)+1):
        t=j*step/depth
        cap[:,j:]=np.minimum(cap[:,j:],rock[:,:-j]+.02+depth*(.36*t+.42*t**4))
    cap+=.024*fbm(p*2.1,2,seed+23).reshape(rock.shape)
    for _ in range(5):
        cap[1:-1,1:-1,1:-1]=(2*cap[1:-1,1:-1,1:-1]+cap[2:,1:-1,1:-1]+cap[:-2,1:-1,1:-1]+
            cap[1:-1,2:,1:-1]+cap[1:-1,:-2,1:-1]+cap[1:-1,1:-1,2:]+cap[1:-1,1:-1,:-2])/8
    field=np.minimum(rock,cap)
    # A closed base extends into steep terrain, with no cracks open to the sky.
    field[:,:3]=np.maximum(field[:,:3],np.array([2,1,0])[None,:,None]*step-.01)
    g=vdb.FloatGrid(float(step*4))
    g.copyFromArray(np.clip(field,-4*step,4*step))
    v,f=g.convertToQuads(0.)
    v=v*step+lo
    np.savez(out('blend','hi_'+name+'.npz'),v=v,f=f,lo=lo,step=step,snow=rock-cap)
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
    grit=fbm(p*26,3,seed+7)
    stains=fbm(p*np.array([3.,1.3,3.]),3,seed+2)
    # Quartz ribbons in dark mica, interrupted by fractures and rust streaks.
    foliation=np.column_stack([p[:,0]*3,bed*33,p[:,2]*4])
    mineral=fbm(foliation,3,seed)
    c=srgb(0x454954)+(srgb(0x9a9287)-srgb(0x454954))*sst(-.7,.87,mineral+.32*stains)[:,None]
    oxide=sst(.02,.95,stains+grit*.28)*.4
    c+=oxide[:,None]*(srgb(0x96623f)-c)
    vein=fracture((bed+.014*grit)/.21)
    c+=sst(.069,.008,vein)[:,None]*srgb(0x8e887e)*sst(-.5,.4,mineral)[:,None]
    cuts=sst(.113,.012,fracture(joint/.59))+.68*sst(.147,.015,fracture(bed/.31))
    c*=np.clip((1+.38*grit+.18*stains)*(1-.65*cuts),.12,1.58)[:,None]
    weight=sample(grid,(p-lo)/step)
    cover=sst(-.008,.022,weight+.015*grit)
    snow=srgb(0xf5f8fc)*(1+.025*grit+.024*stains)[:,None]
    return c+(snow-c)*cover[:,None],np.full(len(p),.9)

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
    min(bm.verts,key=lambda v:v.co.x**2+v.co.y**2+(v.co.z+.6)**2).select_set(True)
    bpy.ops.mesh.select_linked()
    bpy.ops.mesh.select_all(action='INVERT')
    bpy.ops.mesh.delete(type='VERT')
    bpy.ops.object.mode_set(mode='OBJECT')
    apply(h,'SMOOTH',factor=.33,iterations=1)
    pairs.append((h,decimate(dup(h,name),targets[0])))
for (h,l),(_,_,_,targets,_) in zip(list(pairs),defs.values()):
    m=dup(h,l.name+'_lod1')
    apply(m,'SMOOTH',factor=.5,iterations=3)
    pairs.append((h,decimate(m,targets[1])))

bake_set('rocks',pairs,paint,2048,ex=.087,ao_dist=.6,ao_mix=.73,smooth_ao=16)
obs=[l for h,l in pairs]
vm=pbr('RockFar',rough=.9,vcol=True)
for i,(h,l) in enumerate(pairs[:len(defs)]):
    # At long range use the same material sampled per face, with no textures.
    o=decimate(dup(h,l.name+'_lod2'),defs[l.name][3][2])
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
        cover=.68*sst(.43,.81,f.normal.z)
        for k in f.loop_indices: cc[k,:3]=.92*(c+(srgb(0xf1f6fc)-c)*cover)
    a=me.color_attributes.new('Color','FLOAT_COLOR','CORNER')
    a.data.foreach_set('color',cc.ravel())
    me.polygons.foreach_set('use_smooth',[False]*len(me.polygons))
    obs.append(o)
for o in obs:
    # Stretch the skirt only after packing, preserving texels on exposed faces.
    v=coords(o)
    v[:,1]+=np.minimum(0,v[:,1]+.36)*7.8
    setcoords(o,v)
save('rocks')
export('rocks',obs)
