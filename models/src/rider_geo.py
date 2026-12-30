"""Stage 1: rider body and garments as high-poly meshes in the game's rest pose."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
fresh()
J=json.load(open(os.path.join(os.path.dirname(__file__),'poses.json')))['ski']['rest']
M={k:np.array(v).reshape(4,4).T for k,v in J.items()}
T=M['torso']; pos=lambda k:M[k][:3,3]
S=['L','R']; sg={'L':-1,'R':1}
hip={s:T[:3,:3]@np.array([.109*sg[s],0,0])+T[:3,3] for s in S}
sho={s:T[:3,:3]@np.array([.218*sg[s],.437,0])+T[:3,3] for s in S}
knee={s:pos('thigh'+s) for s in S}; ank={s:pos('shin'+s) for s in S}
elb={s:pos('sleeve'+s) for s in S}; hand={s:pos('glove'+s) for s in S}
fore={s:(hand[s]-elb[s])/np.linalg.norm(hand[s]-elb[s]) for s in S}
wrist={s:hand[s]-fore[s]*.075 for s in S}
HEM=-.262      # the jacket's bottom edge at the back, in the chest frame
def jacket(p,off=0):
    q=xf(p,T)
    # A relaxed parka, straight through the waist, that flares to the hem.
    d=loft(q,[(HEM,.262,.232,.040),(-.200,.250,.220,.034),(-.125,.234,.200,.028),
              (-.080,.226,.190,.022),(-.015,.214,.176,.012),(.038,.204,.163,.004),(.10,.198,.157,.0),
              (.20,.198,.155,-.004),(.32,.203,.157,-.002),(.42,.196,.141,.004),
              (.49,.134,.112,.008),(.538,.092,.10,-.016)])
    for s in S:
        x=sg[s]
        d=smin(d,cone(q,(.05*x,.475,.01),(.205*x,.440,.005),.070,.080),.05)
        d=smin(d,cone(q,(.09*x,.30,-.055),(.11*x,.36,-.045),.075,.075),.05)   # chest
        # A soft cap runs into a roomy sleeve. Stop the cuff inside the
        # gauntlet instead of ending in a sphere that pokes out of the palm.
        cap=(sho[s]+elb[s])/2
        upper=cone(p,sho[s],cap,.086,.086)
        sleeve=smin(cone(p,cap,elb[s],.086,.081),cone(p,elb[s],wrist[s],.081,.052),.038)
        sleeve=smax(sleeve,.103+(p-hand[s])@fore[s],.012)
        d=smin(d,smin(upper,sleeve,.012),.027)
    d=smin(d,cone(q,(0,.50,0),(0,.585,-.02),.082,.080),.03)
    return d+off
def pants(p,off=0):
    q=xf(p,T)
    # Taper the gusset between the thighs instead of carrying the full
    # width of the pelvis down into a square bridge between the knees.
    d=loft(q,[(-.084,.099,.085,.017),(-.043,.152,.128,.012),(.05,.148,.118,.004)])
    d=smin(d,ell(q,(0,-.029,.050),(.153,.078,.099)),.045)
    for s in S:
        m=(hip[s]+knee[s])/2
        l=smin(cone(p,hip[s],m,.103,.115),cone(p,m,knee[s],.115,.106),.034)
        a=ank[s]+(knee[s]-ank[s])*.24
        l=smin(l,cone(p,knee[s],a,.106,.109),.03)
        l=smin(l,cone(p,a,ank[s],.109,.117),.025)
        l=smax(l,.167-p[...,1],.011)
        d=smin(d,l,.041)
    return d+off
def cloth(name,f,lo,hi,vox,pin,grow,frames=38,seed=0):
    body=sdfmesh(name+'_body',lambda p:f(p,.016),lo,hi,vox*1.3,2)
    m=body.modifiers.new('c','COLLISION'); body.collision.thickness_outer=.003; body.collision.cloth_friction=12
    ob=sdfmesh(name,f,lo,hi,vox,3)
    v=coords(ob); setcoords(ob,v+normals(ob)*(vnoise(v*17,seed)[:,None]*.004))
    g=ob.vertex_groups.new(name='pin'); w=np.clip(pin(v),0,1)
    for i in np.nonzero(w>.01)[0]: g.add([int(i)],float(w[i]),'REPLACE')
    k=ob.modifiers.new('cloth','CLOTH'); c=k.settings
    c.quality=6; c.mass=.25; c.tension_stiffness=c.compression_stiffness=28; c.shear_stiffness=8; c.bending_stiffness=.62
    c.tension_damping=c.compression_damping=12; c.air_damping=3; c.vertex_group_mass='pin'; c.pin_stiffness=1; c.shrink_min=-grow
    c.use_pressure=True; c.uniform_pressure_force=1.6
    c.effector_weights.gravity=.3
    k.collision_settings.distance_min=.003; k.collision_settings.collision_quality=3
    sc=bpy.context.scene; sc.frame_start=1; sc.frame_end=frames; k.point_cache.frame_end=frames
    t=time.time()
    for fr in range(1,frames+1): sc.frame_set(fr)
    active(ob); bpy.ops.object.modifier_apply(modifier='cloth'); body.hide_render=True
    print('CLOTH',name,len(v),round(time.time()-t,1),'s',flush=True)
    apply(ob,'SMOOTH',factor=.4,iterations=1)
    apply(ob,'SUBSURF',levels=1)
    return ob
def pinJ(v):
    q=xf(v,T); w=np.maximum(.7*sst(HEM+.035,HEM+.008,q[:,1]),sst(.47,.52,q[:,1])*(np.abs(q[:,0])<.13))
    for s in S:
        w=np.maximum(w,sst(.135,.076,np.linalg.norm(v-wrist[s],axis=1)))
        # Retain space between the taped chest seam and the compression straps.
        w=np.maximum(w,.55*sst(.18,.065,np.linalg.norm(v-sho[s],axis=1)))
    ax=np.abs(q[:,0]); y=q[:,1]
    w=np.maximum(w,.9*sst(.034,.02,np.abs(ax-.115))*(y>.06)*(y<.5)); w=np.maximum(w,.9*sst(.034,.016,np.abs(y-.035)))
    w=np.maximum(w,.6*(q[:,2]>.05)*(ax<.12)*(y>.05)*(y<.42))
    return w
def pinP(v):
    w=sst(.0,.06,xf(v,T)[:,1])
    for s in S: w=np.maximum(w,sst(.09,.05,(v-ank[s])@((knee[s]-ank[s])/np.linalg.norm(knee[s]-ank[s]))+.03)*(np.linalg.norm(v-ank[s],axis=1)<.2))
    return w
which=sys.argv[-1]
if __name__!='__main__' or which not in('jacket','pants'): pass
elif which=='jacket': cloth('jacket',jacket,(-.56,.50,-.46),(.56,1.66,.46),.0105,pinJ,.090)
else: cloth('pants',pants,(-.38,.12,-.32),(.38,1.14,.36),.0105,pinP,.098,seed=5)
if __name__=='__main__':
    ob=bpy.data.objects[which]
    np.savez(out('blend','hi_'+which+'.npz'),v=coords(ob),f=np.array([list(p.vertices) for p in ob.data.polygons]))
