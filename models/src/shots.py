import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from world import *
shot=sys.argv[-1]; Qk=os.environ.get('DRAFT'); s=fresh(24 if Qk else 72,(1200,675) if Qk else (1920,1080),'Neutral'); s.cycles.transparent_max_bounces=40; s.view_settings.exposure=-.12; s.cycles.max_bounces=6
fwd=lambda y:np.array([math.sin(y),0,-math.cos(y)])
def arc(x,z,yaw,R,side,n=46,L=11):
    """Path already ridden: a carve of radius R arriving at the rider."""
    P=[]; h=yaw; px,pz=x,z; st=L/n
    for i in range(n+1): P.append((px,pz)); px-=math.sin(h)*st; pz+=math.cos(h)*st; h-=side*st/R
    return P[::-1]
def carve(W,kind,x,z,yaw,turn,cam,powder):
    o=load(kind); pose(o,kind,'carve' if turn>0 else 'carveL'); W.ride(o,x,z,yaw); path=arc(x,z,yaw,13,turn,L=16)
    W.tracks(path,.05 if kind=='ski' else .13,(-.17,.17) if kind=='ski' else (0,),.07 if powder else .022)
    eye=np.array(cam); c=W.at(x,z,.9); d=c-eye; d/=np.linalg.norm(d); right=np.cross(d,[0,1,0]); right/=np.linalg.norm(right); up=np.cross(right,d); out_=-turn*np.array([math.cos(yaw),0,math.sin(yaw)]); sd=1 if out_@right>0 else -1; g=np.random.default_rng(2); K=1.45 if powder else 1.25; P=[]
    for i in range(28):                       # fresh spray at the edge, older plumes behind
        t=i/27; q=path[-1-int(t*(len(path)*.62))]; p=W.at(q[0],q[1],.05)+out_*(.18+.35*t)*g.uniform(.6,1.3); fr=min(13,int(3+t*9+g.uniform(0,1.6))); sprite('spray_fan',fr,p-fwd(yaw)*g.uniform(-.2,.3),right,up,(1.35+1.1*t)*K*g.uniform(.85,1.2),sd,.7 if t<.4 else .5); P.append(p)
        if i%2==0 and (powder or t>.35): sprite('spray_puff',min(12,int(4+t*7)),p+np.array([0,.25,0])+out_*(.3+.9*t),right,up,(1.0+1.7*t)*K,1,.4)
    flakes(P[:9],out_*2.6+np.array([0,2.5,0])-fwd(yaw)*.4,900 if powder else 700,3,.8); return o
SUN=(-64,57,32)
if shot in('ski_action','ski_game'):
    W=World('tignes'); a,b=(-25.63,3240.34),(59.04,3179.1); k=.30 if shot=='ski_action' else .0; x,z=a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k; yaw=math.atan2(b[0]-a[0],a[1]-b[1]); W.terrain(x,z,60 if Qk else 90,.5)
    if shot=='ski_game':                                       # same place and lens as the screenshot of the current game
        o=load('ski'); pose(o,'ski','rest'); W.ride(o,x,z,yaw); u=fwd(yaw); e=W.at(x,z)-u*6.15; pt=math.atan((W.ground(x+u[0]*10,z+u[2]*10)-W.ground(x-u[0]*10,z-u[2]*10))/20); e[1]=W.at(x,z)[1]+3.05-math.tan(pt)*6.15; t=W.at(x,z,3.05*.66); s.render.resolution_x,s.render.resolution_y=(1211,908); c=camera(e,t); c.data.sensor_fit='VERTICAL'; c.data.angle=math.radians(57); W.backdrop(e); W.populate(x,z,900)
        d,cr,al=0,0,0
        for sd in(-1,1):
            for i in range(9):
                q=np.array([a[0],a[1]])+np.array([b[0]-a[0],b[1]-a[1]])/104.5*(23+31*i-23)*1.; L=math.dist(a,b); tt=(23+31*i)/L; 
                if tt>1: break
                px,pz=a[0]+(b[0]-a[0])*tt+sd*15*math.cos(yaw),a[1]+(b[1]-a[1])*tt+sd*15*math.sin(yaw); p=W.at(px,pz)
                for y0,y1,cc in((-.2,2.1,0xd8321c),(1.55,1.78,0xffffff)): bpy.ops.mesh.primitive_cylinder_add(radius=.065 if cc!=0xffffff else .07,depth=y1-y0,vertices=8,location=G2B(p+np.array([0,(y0+y1)/2,0]))); bpy.context.object.data.materials.append(pbr('pole',cc,.6))
    else:
        gx,gz=W.ground(x+12,z)-W.ground(x-12,z),W.ground(x,z+12)-W.ground(x,z-12); fall=math.atan2(-gx,gz); yy=fall-1.05; f=fwd(fall); r_=fwd(yy); e=W.at(x,z)-f*3.3+r_*3.5; e[1]=W.at(x,z)[1]+1.75; carve(W,'ski',x,z,yy,1,e,False); camera(e,W.at(x,z,.80)-r_*.65,30); W.backdrop(e); W.populate(x,z,900); SUN=tuple(-np.array(f)*30+r_*62+np.array([0,44,0]))
elif shot=='board_action':
    W=World('les-arcs'); x,z=1560.,-560.; 
    # find open powder just under the tree line, falling away steadily
    g=np.random.default_rng(1); X,Z=g.uniform(-3500,3000,9000),g.uniform(-2500,1800,9000); y=W.ground(X,Z); sl=W.slope(X,Z,15); d=np.abs(y-2130)/60+np.abs(sl-.30)*9+np.maximum(0,W.ground(X,Z)*0); d[~W.clear(X,Z,14)]=99; k=int(np.argmin(d)); x,z=X[k],Z[k]; yaw=math.atan2(-(W.ground(x+15,z)-W.ground(x-15,z)),(W.ground(x,z+15)-W.ground(x,z-15))); print('SPOT',x,z,y[k],sl[k]); W.terrain(x,z,60 if Qk else 90,.5,groom=0)
    f=fwd(yaw); r_=np.array([math.cos(yaw),0,math.sin(yaw)]); yy=yaw-.55; e=W.at(x,z)+f*4.3+r_*1.2; e[1]=W.at(e[0]+W.o[0],e[2]+W.o[2],.34)[1]; carve(W,'board',x,z,yy,-1,e,True); camera(e,W.at(x,z,1.0)+r_*.55,31); W.backdrop(e); W.populate(x,z,650,avoid=lambda a,b:np.hypot(a-x,b-z)>16); SUN=tuple(r_*62+f*22+np.array([0,40,0]))
elif shot=='forest':
    W=World('les-arcs'); best=None
    for p in W.d['pistes']:                                      # the most wooded stretch of piste, looking downhill
        q=np.array(p['points'])
        for a,b in zip(q[:-1],q[1:]):
            L=math.dist(a,b)
            if L<45: continue
            ya,yb=float(W.ground(*a)),float(W.ground(*b))
            if ya<yb: a,b,ya,yb=b,a,yb,ya
            if not(1750<ya<2060) or not .12<(ya-yb)/L<.34: continue
            u=(b-a)/L; v=np.array([-u[1],u[0]]); t,o_=np.meshgrid(np.arange(5,150,12),[-50,-36,-26,26,36,50]); X,Z=(a[0]+u[0]*t+v[0]*o_).ravel(),(a[1]+u[1]*t+v[1]*o_).ravel(); gr=.49+.29*np.cos(X*.033+Z*.019)+.26*np.sin(Z*.049-X*.015)+.15*np.sin(X*.117+Z*.081); sc=np.mean(gr*W.clear(X,Z))
            if best is None or sc>best[0]: best=(sc,a,b)
    _,a,b=best; yaw=math.atan2(b[0]-a[0],a[1]-b[1]); c={0:ya}; k=0
    x,z=a; print('SPOT',x,z,c[k]); W.terrain(x,z,90,.6); u=fwd(yaw); o=load('board'); pose(o,'board','glide'); W.ride(o,x,z,yaw+.12); W.tracks(arc(x,z,yaw+.12,40,1,L=14),.12,(0,),.03)
    e=W.at(x,z)-u*6.6; e[1]=max(W.at(e[0]+W.o[0],e[2]+W.o[2],2.3)[1],W.at(x,z,1.9)[1]); camera(e,W.at(x,z,1.15)+u*4,30); W.backdrop(e); W.populate(x,z,900); SUN=(-64,48,32)
elif shot=='village':
    from build import *
    W=World('les-arcs'); H=json.load(open(os.path.join(DATA,'les-arcs-buildings.json'))); cx,cz=1226.,-908.; near_=[h for h in H if math.hypot(h[0]-cx,h[1]-cz)<230]; W.terrain(cx,cz,170,1.2); b=B(); n=0; rings=[]; t0=time.time()
    for i,h in enumerate(near_):
        x,z,w,d,an,ht=h[:6]; o=h[6] if len(h)>6 and isinstance(h[6],list) else None
        r=o[0] if o else [[x+math.cos(an)*u+math.sin(an)*v,z-math.sin(an)*u+math.cos(an)*v] for u,v in((-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2))]
        if w*d<30: continue
        rr=[(p[0]-W.o[0],p[1]-W.o[2]) for p in r]; rings.append(np.array(r)); q,top=footprint(b,rr,lambda a,c:float(W.ground(a+W.o[0],c+W.o[2])-W.o[1]),ht,i); pitched(b,q,top,seed=i); n+=1
    if os.path.exists(out('blend','village.blend')): o=use('village','arc1950')
    else: o=b.done('arc1950',material()); bpy.data.libraries.write(out('blend','village.blend'),{o},compress=True)
    W.fogged(o.data.materials[0])
    print('VILLAGE',n,'houses',tris(o),'tris',round(time.time()-t0,1),flush=True)
    C_=np.concatenate(rings); av=lambda a,c:np.min(np.hypot(a[:,None]-C_[None,:,0],c[:,None]-C_[None,:,1]),1)>11
    # stand downhill of the village and look back up at it
    gx=W.ground(cx+80,cz)-W.ground(cx-80,cz); gz=W.ground(cx,cz+80)-W.ground(cx,cz-80); dn=-np.array([gx,gz])/math.hypot(gx,gz); az=math.atan2(dn[1],dn[0])+.35; ex,ez=cx+math.cos(az)*175,cz+math.sin(az)*175; e=W.at(ex,ez,26); e[1]=max(e[1],14); camera(e,W.at(cx,cz,11),46); W.backdrop(e); W.populate(cx,cz,800,avoid=av); SUN=(math.cos(az-.9)*60,46,math.sin(az-.9)*60)
elif shot=='gondola':
    W=World('tignes'); l=next(l for l in W.d['lifts'] if l['type']=='gondola' and l.get('name')=='Tovière'); P0,P1=np.array(l['points'][0]),np.array(l['points'][-1]); L=np.linalg.norm(P1-P0); u=(P1-P0)/L; ya=math.atan2(u[0],-u[1]); tw=[.40,.40+95/L,.40+190/L,.40+285/L,.40+380/L]; c=P0+u*L*tw[1]; W.terrain(*c,110,.8); top=[W.at(*(P0+u*L*t),11.) for t in tw]; sd=np.array([-u[1],u[0]]); S3=np.array([sd[0],0,sd[1]])
    for t,p in zip(tw,top): o=use('lifts','pylon'); o.location=G2B(p-np.array([0,11,0])); o.rotation_euler.z=-ya
    cb=pbr('cable',0x1b222b,.5)
    for i in range(len(tw)-1):
        for s_ in(-1,1):
            pts=[top[i]+(top[i+1]-top[i])*q-np.array([0,4*1.1*q*(1-q),0])+S3*3*s_ for q in np.linspace(0,1,15)]
            for a,b in zip(pts[:-1],pts[1:]): d=b-a; bpy.ops.mesh.primitive_cylinder_add(radius=.035,depth=np.linalg.norm(d),vertices=6,location=G2B((a+b)/2)); bpy.context.object.rotation_euler=Vector(G2B(d)).to_track_quat('Z','Y').to_euler(); bpy.context.object.data.materials.append(cb)
            for q in((.30,) if s_<0 else (.72,)): p=pts[int(q*14)]; o=use('lifts','gondola'); o.location=G2B(p); o.rotation_euler.z=-ya
    q=top[1]+(top[2]-top[1])*.30-S3*3; e=q-np.array([u[0],0,u[1]])*13-S3*7.5+np.array([0,-2.2,0]); camera(e,q+np.array([u[0],0,u[1]])*9+np.array([0,-1.2,0])+S3*2.5,30); W.backdrop(e); W.populate(*c,900); SUN=(-64,50,20)
elif shot.startswith('s_'):
    s.view_settings.exposure=-.2; sky(0xb9cfe8,0xe3ecf7,.85); mesh('g',np.array([[-9000,0,-9000],[9000,0,-9000],[9000,0,9000],[-9000,0,9000.]]),[(0,1,2,3)],mat_=pbr('snow',0xf1f5fb,.9)); SUN=(-50,57,66)
    if shot=='s_riders':
        for i,(k,n,r) in enumerate((('ski','rest',205),('ski','rest',20),('ski','carve',185),('ski','tuck',235),('board','rest',215),('board','rest',75),('board','carve',185),('board','grab',190))): o=load(k); pose(o,k,n); setcoords(o,coords(o)@roty(math.radians(r)).T+np.array([(i%4)*2.2-3.3+(.0 if i<4 else -.35 if i<7 else .35),.45 if n=='grab' else .02,0 if i<4 else 3.3])); 
        camera((0,5.4,14.2),(.45,.75,1.2),46)
    elif shot=='s_trees':
        for n,x,z,r in(('pine',-5.6,0,0),('fir',-1.6,.4,40),('sapling',1.9,1.2,0),('pine_lod1',5.4,0,30),('pine_lod2',9.4,0,20)): o=use('trees',n); o.location=G2B((x,0,z)); o.rotation_euler.z=math.radians(r); 
        bpy.data.objects['sapling'].scale=(.55,)*3; camera((1.7,2.6,20),(1.7,3.3,0),38)
    elif shot=='s_rocks':
        for n,x,z,r in(('rock_a',-3.4,2.4,10),('rock_b',.1,2.8,-15),('rock_c',3.3,2.6,20),('crag_a',-3.6,-3,0),('crag_b',3.0,-3,-8)): o=use('rocks',n); o.location=G2B((x,-.05,z)); o.rotation_euler.z=math.radians(r)
        camera((0,4.6,13.5),(0,.45,0),46)
    elif shot=='s_hotels':
        for n,x,z,r in(('hotel',-22,-2,14),('chalet',2,9,-10),('residence',26,-4,-16)): o=use('buildings',n); o.location=G2B((x,1.2,z)); o.rotation_euler.z=math.radians(r)
        camera((3,15,76),(3,8.5,0),30)
    elif shot=='s_spray':
        bpy.data.objects['g'].hide_render=True; sky(0x24539a,0x3f78c4,.8)
        for r_,b_ in enumerate(('spray_fan','spray_puff')):
            for i in range(7): sprite(b_,i*2,np.array([i*1.9-(6.5 if r_==0 else 5.7),1.4-2.2*r_,0]),(1,0,0),(0,1,0),1.8)
        camera((0,.75,16),(0,.75,0),ortho=14.2)
sun(SUN,3.7,(1,.94,.85)); render(sys.argv[-2]+'/'+shot+'.png')
