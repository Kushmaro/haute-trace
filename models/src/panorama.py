"""Distant alpine ranges beyond the mapped terrain, rendered as one wrap-around strip with alpha."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
s=fresh(12,(8192,640),'None'); s.view_settings.view_transform='Standard'; s.render.film_transparent=True; nA,nR=7300,380; EYE=2450.
a=np.linspace(0,2*math.pi,nA,endpoint=False); r=11000*(31500/11000)**np.linspace(0,1,nR); A,Rr=np.meshgrid(a,r,indexing='ij'); X,Z=Rr*np.sin(A),-Rr*np.cos(A); p=np.stack([X/9000,Z/9000,0*X],-1); q=p+.19*np.stack([fbm(p*1.1,3,4),fbm(p*1.1,3,5),0*X],-1)
# Carve branching ridges into the flanks of broader peaks. Rotate each
# octave so the valley walls do not follow the axes of the noise lattice.
h=np.zeros_like(X); strength=np.ones_like(h)
for octave in range(8):
    ridge=1-np.abs(vnoise(q*1.38,11+octave))
    h+=strength*ridge*.48**octave
    strength=np.clip(.43+ridge*.68,0,1)
    q=q@rotz(.76)*2.09+3.1
h=(h-h.min())/(h.max()-h.min())
massif=fbm(p*.85,3,68)
H_=460+3650*h+740*massif+640*sst(11000,26000,Rr)
# Run the near edge below the camera's lower latitude, even at the
# highest summit. A ring starting halfway up a valley leaves sky below it.
H_-=1050*(1-sst(11000,16900,Rr))
H_=(H_+350)*sst(11000,13700,Rr)-350
H_-=(Rr**2)/(2*6.371e6)*.85; V=np.stack([X,H_,Z],-1).reshape(-1,3); i,j=np.meshgrid(np.arange(nA),np.arange(nR-1),indexing='ij'); k=lambda i,j:(i%nA)*nR+j; F=np.stack([k(i,j),k(i,j+1),k(i+1,j+1),k(i+1,j)],-1).reshape(-1,4)
# Fill the radial grid in bulk instead of constructing millions of Python faces.
me=bpy.data.meshes.new('range')
me.vertices.add(len(V)); me.vertices.foreach_set('co',G2B(V).astype('f').ravel())
me.loops.add(F.size); me.loops.foreach_set('vertex_index',F[:,::-1].astype('i').ravel())
me.polygons.add(len(F)); me.polygons.foreach_set('loop_start',np.arange(0,F.size,4,dtype='i'))
me.update(calc_edges=True)
o=bpy.data.objects.new('range',me); bpy.context.collection.objects.link(o)
N=normals(o); y=V[:,1]; ny=np.abs(N[:,1]); nn=fbm(V/520.,4,60); ro=sst(.85,.71,ny+.11*nn+.00004*(y-2450)); tr=sst(1950,1550,y+260*nn)*sst(.55,.75,ny+.1); c=srgb(0xf6f9fe)*(1-ro[:,None])+srgb(0x393e47)*(1+.5*nn)[:,None]*ro[:,None]; c=c*(1-.8*tr[:,None])+srgb(0x2b4048)*.8*tr[:,None]
at=o.data.color_attributes.new('Color','FLOAT_COLOR','POINT'); at.data.foreach_set('color',np.c_[c,np.ones(len(c))].ravel()); m=pbr('r',rough=1,vcol=True); o.data.materials.append(m); t=m.node_tree; b=t.nodes['Principled BSDF']; b.inputs['Specular IOR Level'].default_value=0
cd=t.nodes.new('ShaderNodeCameraData'); mr=t.nodes.new('ShaderNodeMapRange'); mr.inputs[1].default_value=12000; mr.inputs[2].default_value=40000; mr.inputs[3].default_value=.31; mr.inputs[4].default_value=.70; em=t.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value=(*srgb(0xa1c0e0),1); mx=t.nodes.new('ShaderNodeMixShader'); ou=[n for n in t.nodes if n.type=='OUTPUT_MATERIAL'][0]
t.links.new(cd.outputs[2],mr.inputs[0]); t.links.new(mr.outputs[0],mx.inputs[0]); t.links.new(b.outputs[0],mx.inputs[1]); t.links.new(em.outputs[0],mx.inputs[2]); t.links.new(mx.outputs[0],ou.inputs[0])
sky(0x4f86cf,0xbcd4f2,.52); sun((-64,35,32),3.7,(1,.95,.88)); c=camera((0,EYE,0),(0,EYE,-10)); c.data.type='PANO'; c.data.clip_end=1e5
cc=c.data if hasattr(c.data,'panorama_type') else c.data.cycles; cc.panorama_type='EQUIRECTANGULAR'; cc.latitude_min=math.radians(-12); cc.latitude_max=math.radians(16.125); cc.longitude_min=-math.pi; cc.longitude_max=math.pi
s.cycles.use_denoising=False
s.cycles.max_bounces=1
s.render.image_settings.color_mode='RGBA'; render(out('tex','panorama.png'))
