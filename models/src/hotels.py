import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from build import *

fresh(1,(64,64))
m=material(); obs=[]
for n,f in (('hotel',hotel),('chalet',chalet),('residence',residence)):
    for d in (0,1):
        t=time.time()
        obs.append(f(d).done(n+('_lod1' if d else ''),m))
        print(n,d,tris(obs[-1]),round(time.time()-t,1),flush=True)

# The six meshes share the game origin. Open the source on the chalet and
# switch the other variants on individually with the Outliner's eye icons.
hero=bpy.data.objects['chalet']
active(hero)
for ob in obs:ob.hide_set(ob!=hero)
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        view=area.spaces.active
        view.region_3d.view_distance=21
        view.region_3d.view_location=(0,0,3.5)
        view.shading.color_type='TEXTURE'
save('buildings')
for ob in obs:ob.hide_set(False)
export('buildings',obs)
