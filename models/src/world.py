"""Real game terrain in Blender: DEM, piste-aligned textures, fog, sky, populated trees and rocks."""
from posing import *
DATA=os.path.join(ROOT,'..','dist','data')
class World:
    def __init__(s,id):
        s.id=id; s.h=np.fromfile(os.path.join(DATA,id+'-elevation.bin'),'<i2').astype(float).reshape(901,901); s.d=json.load(open(os.path.join(DATA,id+'.json')))
        sg=[]
        for p in s.d['pistes']:
            w=dict(novice=19,easy=17,intermediate=15,freeride=6).get(p['level'],12); al=0
            for a,b in zip(p['points'][:-1],p['points'][1:]):
                L=math.hypot(b[0]-a[0],b[1]-a[1]); 
                if L: sg.append((*a,b[0]-a[0],b[1]-a[1],w,al)); al+=L
        s.seg=np.array(sg); s.lift=np.array([(*a,b[0]-a[0],b[1]-a[1]) for l in s.d['lifts'] if not l.get('underground') for a,b in zip(l['points'][:-1],l['points'][1:])])
    def ground(s,x,z):
        """Smooth (B-spline) sampling of the 20 m grid."""
        u=np.clip(np.asarray(x,float)/20+450,1,898.99); v=np.clip(np.asarray(z,float)/20+450,1,898.99); i=np.floor(u).astype(int); j=np.floor(v).astype(int); a,b=u-i,v-j
        w=lambda t:((1-t)**3/6,(3*t**3-6*t*t+4)/6,(-3*t**3+3*t*t+3*t+1)/6,t**3/6); A,B_=w(a),w(b); r=0
        for m in range(4):
            for n in range(4): r=r+A[m]*B_[n]*s.h[j+n-1,i+m-1]
        return r
    def near(s,x,z,segs=None):
        """distance - width, cross offset, along, width for the closest piste."""
        x,z=np.ravel(x),np.ravel(z); best=np.full(len(x),1e9); sec=np.full(len(x),1e9); an=np.zeros(len(x)); cr=np.zeros(len(x)); al=np.zeros(len(x)); c=np.array([x.mean(),z.mean()]); R=max(np.ptp(x),np.ptp(z))*.75+60
        for a,b,dx,dz,w,l in s.seg:
            if abs(a+dx/2-c[0])>R+abs(dx) or abs(b+dz/2-c[1])>R+abs(dz): continue
            L=math.hypot(dx,dz); t=np.clip(((x-a)*dx+(z-b)*dz)/L**2,0,1); d=np.hypot(x-a-t*dx,z-b-t*dz)-w; th=math.atan2(dx,-dz); m=d<best; df=np.abs(np.arctan2(np.sin(an-th),np.cos(an-th)))>.06; sec=np.where(m&df,best,np.where(~m&(np.abs(np.arctan2(np.sin(an-th),np.cos(an-th)))>.06),np.minimum(sec,d),sec)); an[m]=th; best[m]=d[m]; cr[m]=((x-a)*-dz+(z-b)*dx)[m]/L; al[m]=(l+t*L)[m]
        s.joint=sst(.1,3.2,sec-best); return best,cr,al
    def slope(s,x,z,e=6): return np.hypot(s.ground(x+e,z)-s.ground(x-e,z),s.ground(x,z+e)-s.ground(x,z-e))/(2*e)
    def material(s,fog=0xbad7f6,cl=26):
        m=pbr('terrain',rough=.85); t=m.node_tree; N=t.nodes; K=t.links.new; b=N['Principled BSDF']; b.inputs['Specular IOR Level'].default_value=.25
        uvn=N.new('ShaderNodeAttribute'); uvn.attribute_name='piste'; geo=N.new('ShaderNodeNewGeometry'); at=N.new('ShaderNodeAttribute'); at.attribute_name='mask'; sp=N.new('ShaderNodeSeparateColor'); K(at.outputs[0],sp.inputs[0])
        def img(n,data,vec,sc,box=False):
            i=N.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(out('tex',n+'.png'),check_existing=True); q=N.new('ShaderNodeVectorMath'); q.operation='SCALE'; q.inputs[3].default_value=1/sc; K(vec,q.inputs[0]); K(q.outputs[0],i.inputs[0])
            if data: i.image.colorspace_settings.name='Non-Color'
            if box: i.projection='BOX'; i.projection_blend=.3
            return i.outputs[0]
        def mix(a,c,f):
            x=N.new('ShaderNodeMix'); x.data_type='RGBA'; K(f,x.inputs[0]); K(a,x.inputs[6]); K(c,x.inputs[7]); return x.outputs[2]
        P=geo.outputs['Position']; g=sp.outputs[0]; r=sp.outputs[1]
        col=mix(mix(img('snow_powder_color',0,P,6),img('snow_groomed_color',0,uvn.outputs[1],3),g),img('cliff_color',0,P,cl,True),r); nr=mix(mix(img('snow_powder_normal',1,P,6),img('snow_groomed_normal',1,uvn.outputs[1],3),g),img('cliff_normal',1,P,cl,True),r)
        K(col,b.inputs['Base Color']); nm=N.new('ShaderNodeNormalMap'); nm.inputs[0].default_value=.9; nm.uv_map='UV'; K(nr,nm.inputs[1]); K(nm.outputs[0],b.inputs['Normal']); s.fogged(m,fog); return m
    def fogged(s,m,fog=0xbad7f6,k=.000105):
        t=m.node_tree; N=t.nodes; K=t.links.new; o=[n for n in N if n.type=='OUTPUT_MATERIAL'][0]; src=o.inputs[0].links[0].from_socket; cd=N.new('ShaderNodeCameraData'); a=N.new('ShaderNodeMath'); a.operation='MULTIPLY'; a.inputs[1].default_value=k; p=N.new('ShaderNodeMath'); p.operation='POWER'; p.inputs[1].default_value=2; n=N.new('ShaderNodeMath'); n.operation='MULTIPLY'; n.inputs[1].default_value=-1; e=N.new('ShaderNodeMath'); e.operation='EXPONENT'; f=N.new('ShaderNodeMath'); f.operation='SUBTRACT'; f.inputs[0].default_value=1
        K(cd.outputs[2],a.inputs[0]); K(a.outputs[0],p.inputs[0]); K(p.outputs[0],n.inputs[0]); K(n.outputs[0],e.inputs[0]); K(e.outputs[0],f.inputs[1]); em=N.new('ShaderNodeEmission'); em.inputs[0].default_value=(*srgb(fog),1); em.inputs[1].default_value=.9; x=N.new('ShaderNodeMixShader'); K(f.outputs[0],x.inputs[0]); K(src,x.inputs[1]); K(em.outputs[0],x.inputs[2]); K(x.outputs[0],o.inputs[0])
    def terrain(s,cx,cz,near=130,fine=.8,mid=1400,groom=1.):
        s.o=np.array([cx,s.ground(cx,cz),cz]); 
        for R,st,hole in((near,fine,0),(mid,10,near),(8900,50,mid)):
            m=s.material(cl={0:26}.get(hole,150 if R<8000 else 900)); n=int(2*R/st)+1; ax_=np.linspace(-R,R,n); X,Z=np.meshgrid(ax_+(cx if R<8000 else 0),ax_+(cz if R<8000 else 0),indexing='ij'); Y=s.ground(X,Z); Y=Y-(0.0 if hole==0 else .35 if R<8000 else 3)
            i,j=np.meshgrid(np.arange(n-1),np.arange(n-1),indexing='ij'); xc,zc=X[:-1,:-1]+st/2,Z[:-1,:-1]+st/2; keep=(np.maximum(abs(xc-cx),abs(zc-cz))>hole-st*1.5) if hole else np.ones_like(xc,bool); k=lambda a,b:a*n+b; F=np.stack([k(i,j),k(i,j+1),k(i+1,j+1),k(i+1,j)],-1)[keep]
            V=np.stack([X-s.o[0],Y-s.o[1],Z-s.o[2]],-1).reshape(-1,3); me=bpy.data.meshes.new('t'); me.from_pydata(G2B(V).tolist(),[],F.tolist()); me.polygons.foreach_set('use_smooth',[True]*len(F))
            sl=s.slope(X,Z,6 if R<8000 else 25).ravel(); ny=1/np.sqrt(1+sl**2); nq=60 if R<8000 else 420; nn=fbm(np.stack([X/nq,Z/nq,0*X],-1),3,3).ravel(); rock=sst(.84,.74,ny+.12*nn) if R<8000 else sst(.89,.79,ny+.12*nn)
            if R<=mid: d,cr,al=s.near(X,Z); g=sst(1.5,-1.5,d)*groom*(.12+.88*s.joint); rock*=sst(2,9,d)
            else: g=cr=al=np.zeros(X.size)
            c=me.color_attributes.new('mask','FLOAT_COLOR','POINT'); c.data.foreach_set('color',np.c_[g,rock,0*g,1+0*g].ravel()); a=me.attributes.new('piste','FLOAT_VECTOR','POINT'); a.data.foreach_set('vector',np.c_[cr,al,0*al].ravel())
            uv=me.uv_layers.new(name='UV'); vi=np.empty(len(me.loops),np.int32); me.loops.foreach_get('vertex_index',vi); uv.data.foreach_set('uv',(np.c_[np.where(g>.5,cr,V[:,0]),np.where(g>.5,al,-V[:,2])]/6)[vi].ravel()); me.materials.append(m); o=bpy.data.objects.new('t',me); bpy.context.collection.objects.link(o)
    def at(s,x,z,up=0): return np.array([x-s.o[0],s.ground(x,z)-s.o[1]+up,z-s.o[2]])
    def ride(s,ob,x,z,yaw,lift=.05):
        fx,fz=math.sin(yaw),-math.cos(yaw); g=s.ground; pi=math.atan((g(x+fx*3,z+fz*3)-g(x-fx*3,z-fz*3))/6); ro=math.atan((g(x-fz*3,z+fx*3)-g(x+fz*3,z-fx*3))/6*math.cos(pi)); R=roty(-yaw)@rotx(pi)@rotz(ro); setcoords(ob,coords(ob)@R.T+s.at(x,z,lift)); return R
    def backdrop(s,eye,pano=1.):
        sky(0x3f7fd0,0xc4dcf6,1.0); R=42000; n=128; la=np.radians(np.linspace(-12,16.125,12)); lo=np.linspace(-math.pi,math.pi,n+1); V=[(eye[0]+R*math.sin(o),eye[1]+R*math.tan(l)-700,eye[2]-R*math.cos(o)) for l in la for o in lo]; F=[(i*(n+1)+j,i*(n+1)+j+1,(i+1)*(n+1)+j+1,(i+1)*(n+1)+j) for i in range(11) for j in range(n)]
        m=bpy.data.materials.new('pano'); m.use_nodes=True; t=m.node_tree; t.nodes.clear(); i=t.nodes.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(out('tex','panorama.png')); e=t.nodes.new('ShaderNodeEmission'); e.inputs[1].default_value=pano; tr=t.nodes.new('ShaderNodeBsdfTransparent'); x=t.nodes.new('ShaderNodeMixShader'); o=t.nodes.new('ShaderNodeOutputMaterial'); K=t.links.new; K(i.outputs[0],e.inputs[0]); K(i.outputs[1],x.inputs[0]); K(tr.outputs[0],x.inputs[1]); K(e.outputs[0],x.inputs[2]); K(x.outputs[0],o.inputs[0])
        ob=mesh('pano',np.array(V),F,mat_=m); uv=ob.data.uv_layers.new(name='UV'); 
        for l in ob.data.loops: k=l.vertex_index; uv.data[l.index].uv=((k%(n+1))/n,(k//(n+1))/11)
        ob.visible_shadow=False; ob.visible_diffuse=False; ob.visible_glossy=False
    def clear(s,x,z,extra=5): 
        d,_,_=s.near(x,z); q=np.full(len(x),1e9)
        for a,b,dx,dz in s.lift:
            L2=dx*dx+dz*dz
            if L2: t=np.clip(((x-a)*dx+(z-b)*dz)/L2,0,1); q=np.minimum(q,np.hypot(x-a-t*dx,z-b-t*dz))
        return (d>extra)&(q>11)
    def populate(s,cx,cz,R,seed=1,forest=None,avoid=None,rocks=True,fov=None):
        """The game's own placement rules (grove noise, tree line, slope), with a different random seed."""
        g=np.random.default_rng(seed); forest=s.id=='les-arcs' if forest is None else forest; n=int(R/12); I,J=np.meshgrid(np.arange(-n,n),np.arange(-n,n)); x=(cx+I*12+g.uniform(2,10,I.shape)).ravel(); z=(cz+J*12+g.uniform(2,10,I.shape)).ravel(); y=s.ground(x,z); D=np.hypot(x-cx,z-cz)
        gr=.49+.29*np.cos(x*.033+z*.019)+.26*np.sin(z*.049-x*.015)+.15*np.sin(x*.117+z*.081); below=y<(2270 if forest else 2170)+gr*114-g.random(len(x))*181; sl=s.slope(x,z); ok=s.clear(x,z)
        if avoid is not None: ok&=avoid(x,z)
        tr=below&(g.random(len(x))<gr*(1.12 if forest else .84))&(sl<1.04)&ok; o={}
        with bpy.data.libraries.load(out('blend','trees.blend')) as (a,b): b.objects=['pine','fir','pine_lod1','fir_lod1','pine_lod2','fir_lod2']
        for q in b.objects: o[q.name]=q.data
        with bpy.data.libraries.load(out('blend','rocks.blend')) as (a,b): b.objects=[k+l for k in('rock_a','rock_b','rock_c','crag_a','crag_b') for l in('','_lod1','_lod2')]
        for q in b.objects: o[q.name]=q.data
        for q in {m for d in o.values() for m in d.materials}: s.fogged(q)
        cnt=dict(trees=0,rocks=0)
        def put(n,x,z,sc,ro,dy=0): ob=bpy.data.objects.new(n,o[n]); ob.location=G2B(s.at(x,z,dy)); ob.scale=(sc,)*3; ob.rotation_euler.z=ro; bpy.context.collection.objects.link(ob)
        for i in np.nonzero(tr)[0]:
            for q in range(2 if gr[i]>.58 else 1):
                k='pine' if g.random()<.54 and q==0 else 'fir'; a=g.uniform(0,6.28); xx,zz=(x[i]+4.4*math.cos(a)*q,z[i]+4.4*math.sin(a)*q)
                if q and (not s.clear(np.array([xx]),np.array([zz]))[0] or (avoid is not None and not avoid(np.array([xx]),np.array([zz]))[0])): continue
                l='' if D[i]<110 else '_lod1' if D[i]<330 else '_lod2'; put(k+l,xx,zz,(.72+g.random()*.94)*(.8 if q else 1),a,-.05); cnt['trees']+=1
        if rocks:
            ex=.7*np.minimum(sl,1.08)+.34*np.sin(.056*y+.035*x)+.22*np.cos(.029*z-.023*x)-(below*.43); rk=(~tr)&ok&(ex>.61)
            for i in np.nonzero(rk)[0]:
                an=math.atan2(-(s.ground(x[i]+6,z[i])-s.ground(x[i]-6,z[i])),-(s.ground(x[i],z[i]+6)-s.ground(x[i],z[i]-6))); l='' if D[i]<110 else '_lod1' if D[i]<330 else '_lod2'
                if ex[i]>.75 and sl[i]>.39: put(g.choice(['crag_a','crag_b'])+l,x[i],z[i],2+3.6*(ex[i]-.75)+g.random()*1.9,an+.6*(g.random()-.5))
                else: put(g.choice(['rock_a','rock_b','rock_c'])+l,x[i],z[i],.53+g.random()*1.7,an+g.random()-.5)
                cnt['rocks']+=1
        print('POP',cnt,flush=True)
    def tracks(s,pts,half,off=(0,),deep=.045,shade=.80):
        """Carved ribbon: raised berms either side of a pressed groove, laid on the snow like the game's track quads."""
        pts=np.array(pts,float); d=np.gradient(pts,axis=0); d/=np.linalg.norm(d,axis=1,keepdims=True); nx=np.c_[-d[:,1],d[:,0]]; pr=[(-2.5,-.4,1),(-1.75,.5,1.0),(-1.2,1.0,1.0),(-.85,.25,.84),(0,.13,.80),(.85,.25,.84),(1.2,1.15,1.0),(1.8,.55,1.0),(2.6,-.4,1)]; m=pbr('track',rough=.85,vcol=True); t=m.node_tree; b=t.nodes['Principled BSDF']; vc=[n for n in t.nodes if n.type=='VERTEX_COLOR'][0]; t.links.new(vc.outputs[1],b.inputs['Alpha'])
        ge=t.nodes.new('ShaderNodeNewGeometry'); sc=t.nodes.new('ShaderNodeVectorMath'); sc.operation='SCALE'; sc.inputs[3].default_value=.55; im=t.nodes.new('ShaderNodeTexImage'); im.image=bpy.data.images.load(out('tex','snow_powder_normal.png'),check_existing=True); im.image.colorspace_settings.name='Non-Color'; bp=t.nodes.new('ShaderNodeBump'); bp.inputs['Distance'].default_value=.02; t.links.new(ge.outputs['Position'],sc.inputs[0]); t.links.new(sc.outputs[0],im.inputs[0]); t.links.new(im.outputs[0],bp.inputs['Height']); t.links.new(bp.outputs[0],b.inputs['Normal'])
        for o in off:
            V=[];C_=[]
            for i,(p,n) in enumerate(zip(pts,nx)):
                for u,h,c in pr: q=p+n*(o+u*half); V.append(s.at(q[0],q[1],deep*h*(1+.35*float(vnoise(np.array([q[0]*3,q[1]*3,1.]))))+.004)); C_.append(srgb(0xf2f6fc)*np.array([c**2.2,c**1.6,c**1.0]))
            k=len(pr); ob=mesh('trk',np.array(V),[(i*k+j,i*k+j+1,(i+1)*k+j+1,(i+1)*k+j) for i in range(len(pts)-1) for j in range(k-1)],np.array(C_),mat_=m); al=np.tile([0,.75,1,1,1,1,1,.75,0],len(pts)).astype(float); al[:k*3]*=np.repeat([0,.4,.8],k); ob.data.color_attributes['Color'].data.foreach_set('color',np.c_[np.array(C_),al].ravel())
CARDS={}
def sprite(book,frame,P,right,up,size,side=1,alpha=1.,bright=1.12):
    """One flipbook sprite, camera facing and unlit, exactly as a game particle."""
    key=(book,round(alpha,1))
    if key not in CARDS:
        m=bpy.data.materials.new(book); m.use_nodes=True; t=m.node_tree; t.nodes.clear(); i=t.nodes.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(out('tex',book+'.png'),check_existing=True); e=t.nodes.new('ShaderNodeEmission'); e.inputs[1].default_value=bright; tr=t.nodes.new('ShaderNodeBsdfTransparent'); x=t.nodes.new('ShaderNodeMixShader'); o=t.nodes.new('ShaderNodeOutputMaterial'); a=t.nodes.new('ShaderNodeMath'); a.operation='MULTIPLY'; a.inputs[1].default_value=round(alpha,1); K=t.links.new; g=t.nodes.new('ShaderNodeMix'); g.data_type='RGBA'; g.blend_type='MULTIPLY'; g.inputs[0].default_value=1; g.inputs[7].default_value=(.80,.88,1.0,1); K(i.outputs[0],g.inputs[6]); K(g.outputs[2],e.inputs[0]); K(i.outputs[1],a.inputs[0]); K(a.outputs[0],x.inputs[0]); K(tr.outputs[0],x.inputs[1]); K(e.outputs[0],x.inputs[2]); K(x.outputs[0],o.inputs[0]); CARDS[key]=m
    P,right,up=map(np.asarray,(P,right*side,up)); fan=book=='spray_fan'; a0,b0=((-.07,-.08) if fan else (-.5,-.32)); V=[P+(right*(a0+u)+up*(b0+v))*size for u,v in((0,0),(1,0),(1,1),(0,1))]; o=mesh('spr',np.array(V),[(0,1,2,3)],mat_=CARDS[key]); uv=o.data.uv_layers.new(name='UV'); e=.004
    for l in o.data.loops: u,v=((0,0),(1,0),(1,1),(0,1))[l.vertex_index]; uv.data[l.index].uv=((frame%4+e+u*(1-2*e))/4,(3-frame//4+e+v*(1-2*e))/4)
    o.visible_shadow=False; o.visible_diffuse=False
def flakes(P,V,n,seed=0,spread=.5):
    """Crisp clumps thrown by the edge."""
    g=np.random.default_rng(seed); t=g.uniform(.02,.55,n); vel=np.asarray(V)*g.uniform(.4,1.3,(n,1))+g.normal(size=(n,3))*spread; p=np.asarray(P)[g.integers(0,len(P),n)]+vel*t[:,None]-np.array([0,4.9,0])*(t**2)[:,None]; r=g.uniform(.0025,.008,n)*(1+(g.random(n)>.95)*1.2); T_=np.array([(1,1,1),(-1,-1,1),(-1,1,-1),(1,-1,-1.)]); VV=(p[:,None]+T_[None]*r[:,None,None]*g.uniform(.6,1.2,(n,4,1))).reshape(-1,3); F=[(4*i+a,4*i+b,4*i+c) for i in range(n) for a,b,c in((0,1,2),(0,3,1),(0,2,3),(1,3,2))]; mesh('flk',VV,F,mat_=pbr('flk',0xffffff,.8))
def use(f,n):
    with bpy.data.libraries.load(out('blend',f+'.blend')) as (a,b): b.objects=[n]
    o=b.objects[0]; bpy.context.collection.objects.link(o); return o
