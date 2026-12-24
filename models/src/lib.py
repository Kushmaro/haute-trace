"""Shared helpers. Geometry is authored in game space (Y up, metres, facing -Z)
and converted on the way into Blender (x, -z, y), so glTF export lands back in game space."""
import bpy, bmesh, numpy as np, os, sys, json, math, time
from mathutils import Vector, Matrix
ROOT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..'))
def out(*p): return os.path.join(ROOT,*p)
def G2B(v): v=np.asarray(v,float); return np.stack([v[...,0],-v[...,2],v[...,1]],-1)
def B2G(v): v=np.asarray(v,float); return np.stack([v[...,0],v[...,2],-v[...,1]],-1)

def fresh(samples=64,res=(1600,1000),look='AgX - Medium High Contrast'):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'
    p=bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type='METAL'; p.get_devices()
    for d in p.devices: d.use=d.type=='METAL'
    s.cycles.device='GPU'; s.cycles.samples=samples; s.cycles.use_denoising=True
    s.render.resolution_x,s.render.resolution_y=res
    s.view_settings.view_transform='AgX' if 'AgX' in look or look=='None' else 'Khronos PBR Neutral'
    try: s.view_settings.look=look
    except TypeError: pass
    s.world=bpy.data.worlds.new('w')
    return s

# ---------- signed distance toolkit ----------
def smin(a,b,k): h=np.clip(.5+.5*(b-a)/k,0,1); return b+(a-b)*h-k*h*(1-h)
def smax(a,b,k): return -smin(-a,-b,k)
def sst(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def cone(p,a,b,ra,rb,flat=None):
    a=np.asarray(a,float); b=np.asarray(b,float); d=b-a; t=np.clip(((p-a)@d)/(d@d),0,1)
    return np.linalg.norm(p-(a+t[...,None]*d),axis=-1)-(ra+(rb-ra)*t)
def ell(p,c,r): q=(p-np.asarray(c))/np.asarray(r); n=np.linalg.norm(q,axis=-1); return (n-1)*min(r)
def rbox(p,c,h,r=.005):
    q=np.abs(p-np.asarray(c))-(np.asarray(h)-r); return np.linalg.norm(np.maximum(q,0),axis=-1)+np.minimum(q.max(-1),0)-r
def loft(p,rows,pw=2.3):
    """rows: y, rx, rz, z offset. Superelliptic cross-section interpolated along y."""
    r=np.array(rows,float); y=p[...,1]; i=lambda k:np.interp(y,r[:,0],r[:,k])
    rx,rz,z0=i(1),i(2),i(3)
    n=(np.abs(p[...,0]/rx)**pw+np.abs((p[...,2]-z0)/rz)**pw)**(1/pw)
    return np.maximum((n-1)*np.minimum(rx,rz),np.maximum(y-r[-1,0],r[0,0]-y))
def xf(p,M):  # world -> local of rigid matrix M (4x4)
    R=M[:3,:3]; return (p-M[:3,3])@R
def rotx(a): c,s=math.cos(a),math.sin(a); return np.array([[1,0,0],[0,c,-s],[0,s,c]])
def roty(a): c,s=math.cos(a),math.sin(a); return np.array([[c,0,s],[0,1,0],[-s,0,c]])
def rotz(a): c,s=math.cos(a),math.sin(a); return np.array([[c,-s,0],[s,c,0],[0,0,1]])
def mat(R,t): M=np.eye(4); M[:3,:3]=R; M[:3,3]=t; return M

def surface(f,lo,hi,vox):
    import openvdb as vdb
    ax=[np.arange(l,h+vox,vox) for l,h in zip(lo,hi)]
    P=np.stack(np.meshgrid(*ax,indexing='ij'),-1).astype(np.float64)
    d=np.empty(P.shape[:3],np.float32)
    for i in range(0,P.shape[0],24): d[i:i+24]=f(P[i:i+24])
    d=np.clip(d,-4*vox,4*vox)
    g=vdb.FloatGrid(float(4*vox)); g.copyFromArray(d)
    v,q=g.convertToQuads(0.0)
    return v*vox+np.array(lo),q
def mesh(name,v,faces,colors=None,smooth=True,mat_=None):
    """v in game space."""
    me=bpy.data.meshes.new(name); me.from_pydata(G2B(v).tolist(),[],[list(map(int,f)) for f in faces]); me.update()
    bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
    if smooth: me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    if colors is not None:
        a=me.color_attributes.new('Color','FLOAT_COLOR','POINT'); c=np.ones((len(v),4)); c[:,:3]=colors; a.data.foreach_set('color',c.ravel())
    ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob)
    if mat_: me.materials.append(mat_)
    return ob
def sdfmesh(name,f,lo,hi,vox,relax=2,mat_=None):
    v,q=surface(f,lo,hi,vox); ob=mesh(name,v,q,mat_=mat_)
    if relax: apply(ob,'SMOOTH',factor=.5,iterations=relax)
    return ob
def coords(ob):
    me=ob.data; a=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',a); return B2G(a.reshape(-1,3))
def normals(ob):
    me=ob.data; a=np.empty(len(me.vertices)*3); me.vertices.foreach_get('normal',a); return B2G(a.reshape(-1,3))
def setcoords(ob,v): ob.data.vertices.foreach_set('co',G2B(v).ravel()); ob.data.update()
def active(*obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active=obs[-1]
def apply(ob,kind,**kw):
    active(ob); m=ob.modifiers.new('m',kind)
    for k,v in kw.items(): setattr(m,k,v)
    bpy.ops.object.modifier_apply(modifier=m.name)
def dup(ob,name):
    o=ob.copy(); o.data=ob.data.copy(); o.name=name; bpy.context.collection.objects.link(o); return o
def tris(ob): return sum(len(p.vertices)-2 for p in ob.data.polygons)
def decimate(ob,target): 
    n=tris(ob)
    if n>target: apply(ob,'DECIMATE',ratio=target/n)
    return ob

# ---------- materials, lights, camera ----------
def srgb(h):
    c=np.array([(h>>16)&255,(h>>8)&255,h&255])/255; return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def pbr(name,color=0xffffff,rough=.7,metal=0.,vcol=False,**kw):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*srgb(color),1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    for k,v in kw.items(): b.inputs[k.replace('_',' ')].default_value=v
    if vcol:
        n=m.node_tree.nodes.new('ShaderNodeVertexColor'); n.layer_name='Color'; m.node_tree.links.new(n.outputs[0],b.inputs['Base Color'])
    return m
def texmat(name,albedo=None,normal=None,rough=.8,rough_tex=None,alpha=False,tint=None,strength=1.):
    m=pbr(name,rough=rough); t=m.node_tree; b=t.nodes['Principled BSDF']
    def img(path,data=False):
        n=t.nodes.new('ShaderNodeTexImage'); n.image=bpy.data.images.load(path,check_existing=True) if isinstance(path,str) else path
        if data: n.image.colorspace_settings.name='Non-Color'
        return n
    if albedo:
        n=img(albedo); o=n.outputs[0]
        if tint:
            x=t.nodes.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type='MULTIPLY'; x.inputs[0].default_value=1
            t.links.new(o,x.inputs[6]); x.inputs[7].default_value=(*srgb(tint),1); o=x.outputs[2]
        t.links.new(o,b.inputs['Base Color'])
        if alpha: t.links.new(n.outputs[1],b.inputs['Alpha'])
    if normal:
        n=img(normal,True); k=t.nodes.new('ShaderNodeNormalMap'); k.inputs[0].default_value=strength
        t.links.new(n.outputs[0],k.inputs['Color']); t.links.new(k.outputs[0],b.inputs['Normal'])
    if rough_tex: n=img(rough_tex,True); t.links.new(n.outputs[0],b.inputs['Roughness'])
    return m
def sun(direction=(-64,57,32),power=3.2,color=(1,.93,.84),angle=.6):
    """direction: towards the sun in game space; the default is the game's Tignes sun."""
    l=bpy.data.lights.new('sun','SUN'); l.energy=power; l.color=color; l.angle=math.radians(angle)
    o=bpy.data.objects.new('sun',l); bpy.context.collection.objects.link(o)
    o.rotation_euler=Vector(G2B(direction)).to_track_quat('Z','Y').to_euler(); return o
def sky(top=0x2f6fc4,horizon=0xcfe2f7,strength=.9):
    t=bpy.context.scene.world; t.use_nodes=True; n=t.node_tree; bg=n.nodes['Background'] if 'Background' in n.nodes else n.nodes.new('ShaderNodeBackground')
    g=n.nodes.new('ShaderNodeTexCoord'); s=n.nodes.new('ShaderNodeSeparateXYZ'); r=n.nodes.new('ShaderNodeValToRGB')
    r.color_ramp.elements[0].position=0; r.color_ramp.elements[0].color=(*srgb(horizon),1); r.color_ramp.elements[1].position=.55; r.color_ramp.elements[1].color=(*srgb(top),1)
    n.links.new(g.outputs['Generated'],s.inputs[0]); n.links.new(s.outputs[2],r.inputs[0]); n.links.new(r.outputs[0],bg.inputs[0]); bg.inputs[1].default_value=strength
    if not any(x.type=='OUTPUT_WORLD' for x in n.nodes):
        o=n.nodes.new('ShaderNodeOutputWorld'); n.links.new(bg.outputs[0],o.inputs[0])
def camera(eye,target,lens=50,ortho=None):
    c=bpy.data.cameras.new('cam'); c.lens=lens; c.clip_end=60000; c.clip_start=.02
    if ortho: c.type='ORTHO'; c.ortho_scale=ortho
    o=bpy.data.objects.new('cam',c); bpy.context.collection.objects.link(o)
    e,t=Vector(G2B(eye)),Vector(G2B(target)); o.location=e; o.rotation_euler=(t-e).to_track_quat('-Z','Y').to_euler()
    bpy.context.scene.camera=o; return o
def render(path):
    s=bpy.context.scene; s.render.filepath=path; t=time.time(); bpy.ops.render.render(write_still=True); print('RENDER',path,round(time.time()-t,1),'s',flush=True)
def save(name):
    # All variants share the game origin. Open the library with one complete
    # model in view. The Outliner's eye switches between meshes without
    # moving their origins or disabling them for rendering and export.
    primary={'lifts':'gondola','trees':'pine','rocks':'crag_a','rider_ski':'rider_ski','rider_board':'rider_board'}.get(name)
    if primary:
        focus=bpy.data.objects[primary]
        active(focus)
        for ob in bpy.context.scene.objects: ob.hide_set(ob!=focus)
        for area in bpy.context.screen.areas:
            if area.type=='VIEW_3D':
                view=area.spaces.active
                view.region_3d.view_distance=max(focus.dimensions)*2.
                view.region_3d.view_location=sum((Vector(c) for c in focus.bound_box),Vector())/8
                view.overlay.show_floor=False
                view.overlay.show_axis_x=view.overlay.show_axis_y=False
                view.shading.color_type='VERTEX' if name=='lifts' else 'TEXTURE'
    bpy.ops.wm.save_as_mainfile(filepath=out('blend',name+'.blend'),compress=True)
    if primary:
        for ob in bpy.context.scene.objects: ob.hide_set(False)
def export(name,obs):
    active(*obs); bpy.ops.export_scene.gltf(filepath=out('glb',name+'.glb'),export_format='GLB',use_selection=True,export_yup=True,export_apply=True,export_animations=False,
        export_image_format='AUTO',export_vertex_color='ACTIVE')
    print('GLB',name,os.path.getsize(out('glb',name+'.glb'))//1024,'KB',{o.name:tris(o) for o in obs if o.type=='MESH'},flush=True)

def uvraster(obs,R):
    """Rasterise UV triangles: per texel object id, position (game space) and coverage. Fast stand-in for POSITION bakes."""
    ids=np.full((R,R),-1,np.int16); P=np.zeros((R,R,3),np.float32)
    for k,o in enumerate(obs):
        me=o.data; me.calc_loop_triangles(); n=len(me.loop_triangles); vi=np.empty(n*3,np.int32); li=np.empty(n*3,np.int32)
        me.loop_triangles.foreach_get('vertices',vi); me.loop_triangles.foreach_get('loops',li)
        uv=np.empty(len(me.loops)*2,np.float32); me.uv_layers.active.data.foreach_get('uv',uv); uv=uv.reshape(-1,2)[li].reshape(-1,3,2)*R-.5; co=coords(o)[vi].reshape(-1,3,3)
        for a,v in zip(uv,co):
            lo_=np.maximum(np.floor(a.min(0)-1.5),0).astype(int); hi_=np.minimum(np.ceil(a.max(0)+1.5),R-1).astype(int)
            X,Y=np.meshgrid(np.arange(lo_[0],hi_[0]+1),np.arange(lo_[1],hi_[1]+1)); e1,e2=a[1]-a[0],a[2]-a[0]; D=e1[0]*e2[1]-e1[1]*e2[0]
            if abs(D)<1e-9: continue
            dx,dy=X-a[0,0],Y-a[0,1]; s=(dx*e2[1]-dy*e2[0])/D; t=(dy*e1[0]-dx*e1[1])/D; r=1-s-t
            pad=1.4*max(np.linalg.norm(e1),np.linalg.norm(e2),np.linalg.norm(e1-e2))/abs(D); lowest=np.minimum(np.minimum(s,t),r)
            sl=(slice(lo_[1],hi_[1]+1),slice(lo_[0],hi_[0]+1)); m=(lowest>=-1e-4)|((lowest>-pad)&(ids[sl]<0))
            ids[sl][m]=k; P[sl][m]=(r[...,None]*v[0]+s[...,None]*v[1]+t[...,None]*v[2])[m]
    return ids,P
# ---------- noise ----------
def vnoise(p,seed=0):
    """Smooth value noise in 3D, range about -1..1."""
    i=np.floor(p).astype(np.int64); f=p-i; f=f*f*f*(f*(f*6-15)+10)
    def h(x,y,z):
        n=(x*374761393+y*668265263+z*2147483647+seed*974634777)&0xffffffff; n=((n^(n>>13))*1274126177)&0xffffffff; return ((n^(n>>16))&0xffff)/32767.5-1
    x,y,z=i[...,0],i[...,1],i[...,2]; u,v,w=f[...,0],f[...,1],f[...,2]
    l=lambda a,b,t:a+(b-a)*t
    return l(l(l(h(x,y,z),h(x+1,y,z),u),l(h(x,y+1,z),h(x+1,y+1,z),u),v),l(l(h(x,y,z+1),h(x+1,y,z+1),u),l(h(x,y+1,z+1),h(x+1,y+1,z+1),u),v),w)
def fbm(p,o=4,seed=0): return sum(vnoise(p*2**k,seed+k)*.5**k for k in range(o))

def bake_set(name,pairs,paint,R=1024,ex=.05,ao_dist=.5,angle=66,ao_mix=.6,smooth_ao=24,margin=.004,unwrap=None):
    """pairs: [(high, low)]. Bakes folds/cracks to a normal map and AO, paints albedo by position. Returns material."""
    sc=bpy.context.scene; L=[l for _,l in pairs]; t0=time.time()
    if unwrap:unwrap(L)
    else:
        active(*L); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(angle),island_margin=0,area_weight=.3); bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=margin,rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
    ids,P=uvraster(L,R)
    mt=bpy.data.materials.new('bake'); mt.use_nodes=True; tn=mt.node_tree.nodes.new('ShaderNodeTexImage'); mt.node_tree.nodes.active=tn
    for l in L: l.data.materials.clear(); l.data.materials.append(mt)
    im={k:bpy.data.images.new(k,R,R,float_buffer=True,is_data=True) for k in('n','a')}
    b=sc.render.bake; b.margin=6; b.margin_type='EXTEND'; b.use_clear=False; hid={o:o.hide_render for o in bpy.data.objects}
    for o in bpy.data.objects: o.hide_render=True
    tn.image=im['n']; sc.cycles.samples=2
    for h,l in pairs:
        if h is None: continue
        h.hide_render=l.hide_render=False; bpy.ops.object.select_all(action='DESELECT'); h.select_set(True); l.select_set(True); bpy.context.view_layer.objects.active=l
        bpy.ops.object.bake(type='NORMAL',use_selected_to_active=True,cage_extrusion=ex,max_ray_distance=ex*2.2,normal_space='TANGENT'); h.hide_render=l.hide_render=True
    tn.image=im['a']; sc.cycles.samples=smooth_ao; sc.world.light_settings.distance=ao_dist
    for l in L:                      # one at a time: the models overlap at the origin
        l.hide_render=False; active(l); bpy.ops.object.bake(type='AO'); l.hide_render=True
    for o,h in hid.items(): o.hide_render=h
    def arr(i):
        a=np.empty((R,R,4),np.float32)
        i.pixels.foreach_get(a.ravel())
        return a
    n=arr(im['n'])[...,:3]*2-1; bad=(np.abs(n).sum(-1)<.1)|(ids<0)|(n[...,2]<.05); n[bad]=(0,0,1); ao=arr(im['a'])[...,0]
    col=np.full((R,R,3),.5,np.float32); ro=np.full((R,R),.85,np.float32)
    for i,l in enumerate(L):
        m=ids==i
        if m.any(): c,r=paint(i,P[m].astype(float)); col[m]=c; ro[m]=r
    col*=(1-ao_mix+ao_mix*np.clip(ao*1.1,0,1))[...,None]
    c=savetex(name+'_color',col,False); nn=savetex(name+'_normal',n*.5+.5,True); m=texmat(name,c,nn,rough=.88)
    for l in L: l.data.materials.clear(); l.data.materials.append(m)
    print('BAKE',name,round(time.time()-t0,1),'s',flush=True); return m
def savetex(name,a,data=False,alpha=None):
    h,w=a.shape[:2]; im=bpy.data.images.new(name,w,h,alpha=alpha is not None,is_data=data); a=np.clip(a,0,1)
    if not data: a=np.where(a<=.0031308,a*12.92,1.055*np.maximum(a,1e-6)**(1/2.4)-.055)
    b=np.ones((h,w,4),np.float32); b[...,:3]=a
    if alpha is not None: b[...,3]=alpha; im.alpha_mode='CHANNEL_PACKED'
    im.pixels.foreach_set(b.ravel()); im.filepath_raw=out('tex',name+'.png'); im.file_format='PNG'; im.save(); return out('tex',name+'.png')
