"""Distant alpine ranges beyond the mapped terrain, rendered as one wrap-around strip with alpha."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *

s=fresh(16,(8192,640),'None')
s.view_settings.view_transform='Standard'
s.render.film_transparent=True
nA,nR=8192,448
EYE=2450.

# Staggered massifs. Each summit has an altitude, an asymmetric pair of
# shoulders, and a spur that runs obliquely down towards the valley.
# Bearing, distance, height, left/right shoulder, spur skew (kilometres).
peaks=[
    (-175,18,3.8,4,3,-.56),(-153,17,4.2,3,7,.35),(-131,22,4.7,6,6,.58),
    (-110,17,3.5,4,5,-.33),(-95,18,4.4,6,2.8,-.52),(-68,21,4.5,7,5,.65),
    (-53,16,3.4,4,4,.63),(-33,19,4.1,3,7,-.44),(-14,18,3.8,5,4,.2),
    (-3,16,4.4,5.3,2.5,-.51),(6,17,3.9,3,5,.54),(25,20,4.5,7,6,-.64),
    (40,16,3.6,4,4,.45),(49,19,3.8,4,4,.41),(60,16,4.6,3.1,5.7,.67),
    (73,17,4.1,5.4,3,-.27),(99,20,4.3,4,6,.31),(118,16,3.6,5,4,-.78),
    (141,19,4.5,5,6,.35),(155,17,3.9,6,5,.53),(179,22,4.2,5,5,.2)]

def mountains(theta,r):
    x,z=r*np.sin(theta),-r*np.cos(theta)
    p=np.stack([x,z,np.zeros_like(x)],-1)
    warp=fbm(p/3.5,3,7)
    fault=fbm(p/3.1,3,12)
    radial=r+.63*warp
    # More distant, continuous spine seen through the lower passes.
    height=1.36+np.clip(1.-abs(radial-26)/6.,0,1)*(2.16+.86*fbm(p/6.,3,5))
    for angle,centre,summit,left,right,skew in peaks:
        a=theta-math.radians(angle)
        d=radial-centre
        side=np.sin(a)*r+d*skew+.37*fault
        cross=np.where(side<0,-side/left,side/right)
        along=np.where(d<0,-d/5.5,d/3.4)
        # Intersect the ridges of the neighbouring flanks, leaving crisper
        # aretes at altitude and wide glacial bowls near the valley floor.
        profile=(cross**1.36+along**1.36)**(1/1.36)
        h=summit-(summit-1.36)*profile
        height=np.where(np.cos(a)>0,smax(height,h,.28),height)
    # Radial gullies cut down the faces. Rotate the fine octaves to break
    # up the ridges without imprinting a regular noise lattice.
    q=p+np.stack([warp,fault,np.zeros_like(x)],-1)*.52
    ridge=np.zeros_like(x)
    for i in range(7):
        a=abs(vnoise(q*.8,41+i))
        ridge+=(.44-a)*.49**i
        q=q@rotz(.78)*2.07+3.1
    height+=ridge*(.28+.32*sst(1.7,3.9,height))
    # Keep the inside edge below the camera's lower latitude.
    height=(height+.35)*sst(11,14,r)-.35
    return np.stack([x,height-r*r/(2*6371)*.85,z],-1)*1000

# Work in strips to bound the temporary noise arrays.
v=np.empty((nA,nR,3),np.float32)
r=11*(31.5/11)**np.linspace(0,1,nR)
angles=np.arange(nA)*math.tau/nA
for i in range(0,nA,256):
    v[i:i+256]=mountains(angles[i:i+256,None],r)
V=v.reshape(-1,3)
print('Peak',V[:,1].max(),flush=True)
k=np.arange(len(V),dtype=np.int32).reshape(nA,nR)[:,:-1]
j=np.roll(k,-1,axis=0)
F=np.stack([k,j,j+1,k+1],-1).reshape(-1,4)
me=bpy.data.meshes.new('range')
me.vertices.add(len(V)); me.vertices.foreach_set('co',G2B(V).astype('f').ravel())
me.loops.add(F.size); me.loops.foreach_set('vertex_index',F.ravel())
me.polygons.add(len(F)); me.polygons.foreach_set('loop_start',np.arange(0,F.size,4,dtype='i'))
me.update(calc_edges=True)
me.polygons.foreach_set('use_smooth',np.ones(len(F),dtype=bool))
o=bpy.data.objects.new('range',me); bpy.context.collection.objects.link(o)
del k,j,F
N=normals(o)
print('Mean normal',N.mean(0),flush=True)

# Snow hangs in the gullies and on gentler ledges. Exposed walls reveal
# darker, layered rock. Forest patches only extend up to the treeline.
color=np.ones((len(V),4),np.float32)
for i in range(0,len(V),131072):
    block=slice(i,i+131072)
    p=V[block]
    y=p[:,1]
    ny=N[block,1]
    nn=fbm(p/170.,3,60)
    shelves=np.sin(p[:,1]*.047+p[:,0]*.013+nn*2.)
    exposed=sst(.80,.57,ny+.11*nn+.042*shelves+.00007*(y-2450))
    tree=sst(1980,1500,y+250*nn)*sst(.54,.84,ny)
    stone=srgb(0x536076)*(1+.4*nn+.16*shelves)[:,None]
    col=srgb(0xf4f8ff)*(1-exposed[:,None])+stone*exposed[:,None]
    color[block,:3]=col*(1-tree[:,None])+srgb(0x30475a)*tree[:,None]
at=me.color_attributes.new('Color','FLOAT_COLOR','POINT')
at.data.foreach_set('color',color.ravel())
del color,N,V,v

m=pbr('r',rough=1,vcol=True); me.materials.append(m)
t=m.node_tree; b=t.nodes['Principled BSDF']
b.inputs['Specular IOR Level'].default_value=0
cd=t.nodes.new('ShaderNodeCameraData'); mr=t.nodes.new('ShaderNodeMapRange')
mr.inputs[1].default_value=12000; mr.inputs[2].default_value=30000
mr.inputs[3].default_value=.11; mr.inputs[4].default_value=.56
em=t.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value=(*srgb(0x91b3da),1)
mx=t.nodes.new('ShaderNodeMixShader'); ou=[n for n in t.nodes if n.type=='OUTPUT_MATERIAL'][0]
t.links.new(cd.outputs[2],mr.inputs[0]); t.links.new(mr.outputs[0],mx.inputs[0])
t.links.new(b.outputs[0],mx.inputs[1]); t.links.new(em.outputs[0],mx.inputs[2]); t.links.new(mx.outputs[0],ou.inputs[0])
sky(0x6496db,0xbcd4f2,.57)
sun((-64,42,-32),4.4,(1,.91,.79))
c=camera((0,EYE,0),(0,EYE,-10)); c.data.type='PANO'; c.data.clip_end=1e5
cc=c.data if hasattr(c.data,'panorama_type') else c.data.cycles
cc.panorama_type='EQUIRECTANGULAR'; cc.latitude_min=math.radians(-12); cc.latitude_max=math.radians(16.125)
cc.longitude_min=-math.pi; cc.longitude_max=math.pi
s.cycles.use_denoising=False
s.cycles.max_bounces=1
s.render.image_settings.color_mode='RGBA'
render(out('tex','panorama.png'))
