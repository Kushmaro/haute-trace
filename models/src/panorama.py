"""Distant alpine ranges beyond the mapped terrain, rendered as one wrap-around strip with alpha."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
s=fresh(20,(8192,512),'None'); s.view_settings.view_transform='Standard'; s.render.film_transparent=True; nA,nR=3400,400; EYE=2450.
a=np.linspace(0,2*math.pi,nA,endpoint=False); r=15000*(46000/15000)**np.linspace(0,1,nR); A,Rr=np.meshgrid(a,r,indexing='ij'); X,Z=Rr*np.sin(A),-Rr*np.cos(A); p=np.stack([X/9000,Z/9000,0*X],-1); q=p+.22*np.stack([fbm(p*1.1,3,4),fbm(p*1.1,3,5),0*X],-1)
h=np.zeros_like(X); w=np.ones_like(X); am=1.
for o in range(9):
    f=1.55*2.03**o; n=1-np.abs(vnoise(q*f+o*3.1,o+11)); n=n*n; h+=n*am*w; w=np.clip(n*1.55*w**.6,0,1); am*=.47
h=(h-h.min())/(h.max()-h.min()); big=.62+.42*vnoise(np.stack([np.sin(A)*1.7,np.cos(A)*1.7,Rr/15000],-1),40); far=sst(15000,23000,Rr); H_=600+3000*h**1.1*(.55+.6*big)*(.50+.50*far)+350*far
mb=np.exp(-(((A-.75+np.pi)%(2*np.pi)-np.pi)*Rr/5200)**2-((Rr-33000)/5200)**2); H_+=mb*(1250+500*h)      # one dominant massif
H_-=(Rr**2)/(2*6.371e6)*.85; V=np.stack([X,H_,Z],-1).reshape(-1,3); i,j=np.meshgrid(np.arange(nA),np.arange(nR-1),indexing='ij'); k=lambda i,j:(i%nA)*nR+j; F=np.stack([k(i,j),k(i,j+1),k(i+1,j+1),k(i+1,j)],-1).reshape(-1,4)
o=mesh('range',V,F); N=normals(o); y=V[:,1]; ny=np.abs(N[:,1]); nn=fbm(V/520.,4,60); ro=sst(.84,.70,ny+.13*nn+.00003*(y-2300)); tr=sst(1950,1550,y+260*nn)*sst(.55,.75,ny+.1); c=srgb(0xf6f9fe)*(1-ro[:,None])+srgb(0x434a57)*(1+.5*nn)[:,None]*ro[:,None]; c=c*(1-.8*tr[:,None])+srgb(0x2b4048)*.8*tr[:,None]
at=o.data.color_attributes.new('Color','FLOAT_COLOR','POINT'); at.data.foreach_set('color',np.c_[c,np.ones(len(c))].ravel()); m=pbr('r',rough=1,vcol=True); o.data.materials.append(m); t=m.node_tree; b=t.nodes['Principled BSDF']; b.inputs['Specular IOR Level'].default_value=0
cd=t.nodes.new('ShaderNodeCameraData'); mr=t.nodes.new('ShaderNodeMapRange'); mr.inputs[1].default_value=12000; mr.inputs[2].default_value=52000; mr.inputs[3].default_value=.38; mr.inputs[4].default_value=.76; em=t.nodes.new('ShaderNodeEmission'); em.inputs[0].default_value=(*srgb(0xb4d0f0),1); mx=t.nodes.new('ShaderNodeMixShader'); ou=[n for n in t.nodes if n.type=='OUTPUT_MATERIAL'][0]
t.links.new(cd.outputs[2],mr.inputs[0]); t.links.new(mr.outputs[0],mx.inputs[0]); t.links.new(b.outputs[0],mx.inputs[1]); t.links.new(em.outputs[0],mx.inputs[2]); t.links.new(mx.outputs[0],ou.inputs[0])
sky(0x4f86cf,0xbcd4f2,.75); sun((-64,40,32),3.0,(1,.95,.88)); c=camera((0,EYE,0),(0,EYE,-10)); c.data.type='PANO'; c.data.clip_end=1e5
cc=c.data if hasattr(c.data,'panorama_type') else c.data.cycles; cc.panorama_type='EQUIRECTANGULAR'; cc.latitude_min=math.radians(-9); cc.latitude_max=math.radians(13.5); cc.longitude_min=-math.pi; cc.longitude_max=math.pi
s.render.image_settings.color_mode='RGBA'; render(out('tex','panorama.png'))
