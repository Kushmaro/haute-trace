"""Packs the Blender files for the game: geometry-only GLBs plus WebP textures, written to dist/models.
Run after any other script here. Alpha goes in its own file so colour never bleeds dark at the cut-outs."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
DST=os.path.join(ROOT,'..','dist','models'); os.makedirs(DST,exist_ok=True)
only=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []      # e.g. "-- rider" repacks just the names that start with it
want=lambda n:not only or n.startswith(tuple(only))
used={}     # which texels each unwrapped model really covers
def glb(name):
    bpy.ops.wm.open_mainfile(filepath=out('blend',name+'.blend')); obs=[o for o in bpy.data.objects if o.type in('MESH','ARMATURE')]
    for o in obs: o.hide_render=False; o.hide_set(False)
    active(*obs); p=os.path.join(DST,name+'.glb')
    bpy.ops.export_scene.gltf(filepath=p,export_format='GLB',use_selection=True,export_yup=True,export_apply=True,export_animations=False,export_image_format='NONE',export_vertex_color='ACTIVE')
    print('PACK',name,os.path.getsize(p)//1024,'KB',flush=True)
    if name.startswith('rider') or name=='rocks': used[name]=uvraster([o for o in obs if o.type=='MESH' and o.data.uv_layers],1024 if name=='rider_wear' else 2048)[0]>=0
def fill(a,m):
    """Spread colour into the unused gaps, or the grey there bleeds over dark seams once the game shrinks the texture."""
    m=m[...,None].astype(np.float32); levels=[(a*m,m)]
    while levels[-1][0].shape[0]>1: levels.append(tuple(shrink(x,2) for x in levels[-1]))
    c=levels[-1][0]/levels[-1][1]
    for s,w in levels[-2::-1]: c=c.repeat(2,0).repeat(2,1); c=np.where(w>0,s/np.maximum(w,1e-6),c)
    return c
def shrink(a,k): h,w,c=a.shape; return a.reshape(h//k,k,w//k,k,c).mean((1,3))
def write(name,a,q):
    h,w=a.shape[:2]; im=bpy.data.images.new(name,w,h,alpha=False,is_data=True); b=np.ones((h,w,4),np.float32); b[...,:3]=a; im.pixels.foreach_set(b.ravel()); p=os.path.join(DST,name+'.webp')
    im.filepath_raw=p; im.file_format='WEBP'; im.save(quality=q); print('PACK',name,w,h,os.path.getsize(p)//1024,'KB',flush=True)
def pixels(name):
    im=bpy.data.images.load(out('tex',name+'.png')); im.colorspace_settings.name='Non-Color'; w,h=im.size; a=np.empty(w*h*4,np.float32); im.pixels.foreach_get(a); a=a.reshape(h,w,4)
    return a
def tex(name,q=86,k=1,alpha=False):
    if not want(name): return
    a=pixels(name)
    for n,m in used.items():
        if name.startswith(n) and not name.endswith('_normal'): a=fill(a,m)
    if k>1: a=shrink(a,k)
    write(name,a[...,:3],q)
    if alpha: write(name+'_alpha',np.repeat(a[...,3:],3,-1),q)
for n in filter(want,('rider_ski','rider_board','rider_wear','trees','rocks','buildings','lifts','park','landmarks')): glb(n)
fresh(1,(64,64))
for n in ('rider_ski','rider_board'): tex(n+'_color',88); tex(n+'_normal',88); tex(n+'_orm',85,2); tex(n+'_tint',88)
tex('rider_wear_color',88); tex('rider_wear_normal',88)
for n in ('rocks','buildings'): tex(n+'_color',84,alpha=n=='buildings'); tex(n+'_normal',84)
tex('conifer_branches',84,alpha=True); tex('conifer_far',86,alpha=True); tex('panorama',88,alpha=True)
for n in filter(want,('snow_groomed','snow_powder')):
    # The snow shader only needs XY. Use B for the compressed snow's
    # brightness relative to the base snow colour (0xef in sRGB).
    relief=pixels(n+'_normal')[...,:3]
    relief[...,2]=np.clip(.5+6*(pixels(n+'_color')[...,1]-239/255),0,1)
    write(n+'_normal',relief,91)
tex('snow_cuts',92)
tex('snow_banks',94)
tex('cliff_normal',84)
tex('cliff_color',84)
for n in ('spray_fan','spray_puff'): tex(n,84,alpha=True)
