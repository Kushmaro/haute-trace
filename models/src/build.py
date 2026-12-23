"""Modular alpine architecture. One texture sheet, one material; every panel is one 3 m bay."""
from lib import *
PL,BEAM,STONE,PLAS,SNOW,SLATE,WLIT,WDARK,DLIT,DDARK,CARVE,LIGHTW,CONC,SHOP,SHUT,METAL=range(16)
class B:
    def __init__(s): s.v=[];s.f=[];s.uv=[];s.c=[];s.sm=[]
    def poly(s,P,uv,tile,col=(1,1,1),smooth=False):
        k=len(s.v); s.v+= [tuple(p) for p in P]; s.f.append(tuple(range(k,k+len(P)))); cx,cy=(tile%4)/4,(tile//4)/4; e=.0012
        s.uv+=[(cx+e+(.25-2*e)*min(max(a,0),1),cy+e+(.25-2*e)*min(max(b,0),1)) for a,b in uv]; s.c+=[col]*len(P); s.sm.append(smooth)
    def rect(s,o,U,V,tile,col=(1,1,1),scale=3.,fit=False):
        """Rectangle o + aU + bV facing U x V; split into 3 m tiles unless fitted."""
        o,U,V=map(lambda x:np.array(x,float),(o,U,V)); lu,lv=np.linalg.norm(U),np.linalg.norm(V)
        if lu<1e-6 or lv<1e-6: return
        if fit: s.poly([o,o+U,o+U+V,o+V],[(0,0),(1,0),(1,1),(0,1)],tile,col); return
        nu,nv=max(1,math.ceil(lu/scale-.02)),max(1,math.ceil(lv/scale-.02)); a=lu/scale/nu; b=lv/scale/nv
        for i in range(nu):
            for j in range(nv):
                p=o+U*i/nu+V*j/nv; du=(i*.37+j*.21)%max(1-a,1e-6) if a<.99 else 0; s.poly([p,p+U/nu,p+U/nu+V/nv,p+V/nv],[(du,0),(du+a,0),(du+a,b),(du,b)],tile,col)
    def box(s,c,h,tile,col=(1,1,1),R=np.eye(3),skip=''):
        c=np.array(c,float); X,Y,Z=(R@np.diag(h)).T
        for n,(o,U,V) in dict(front=(c-X-Y+Z,2*X,2*Y),back=(c+X-Y-Z,-2*X,2*Y),right=(c+X-Y+Z,-2*Z,2*Y),left=(c-X-Y-Z,2*Z,2*Y),top=(c-X+Y+Z,2*X,-2*Z),bottom=(c-X-Y-Z,2*X,2*Z)).items():
            if n not in skip.split(): s.rect(o,U,V,tile,col)
    def slab(s,rows,tile=SNOW,col=(1,1,1)):
        k=len(s.v); n=len(rows[0]); cx,cy=(tile%4)/4,(tile//4)/4
        for i,r in enumerate(rows):
            for j,p in enumerate(r): s.v.append(tuple(p)); s.uv.append((cx+.01+.23*((i*.13)%1),cy+.01+.23*((j*.11)%1))); s.c.append(col)
        for i in range(len(rows)-1):
            for j in range(n-1): s.f.append((k+i*n+j,k+i*n+j+1,k+(i+1)*n+j+1,k+(i+1)*n+j)); s.sm.append(True)
    def done(s,name,mat_):
        v=np.array(s.v); me=bpy.data.meshes.new(name); me.from_pydata(G2B(v).tolist(),[],s.f); me.update(); me.polygons.foreach_set('use_smooth',s.sm)
        uv=me.uv_layers.new(name='UV'); vi=np.empty(len(me.loops),np.int32); me.loops.foreach_get('vertex_index',vi); uv.data.foreach_set('uv',np.array(s.uv)[vi].ravel())
        c=np.c_[np.array(s.c),np.ones(len(v))][vi]
        from mathutils.bvhtree import BVHTree                     # ambient shade per corner, stored in vertex colour
        bv=BVHTree.FromPolygons(G2B(v).tolist(),s.f); g=np.random.default_rng(1); D=g.normal(size=(14,3)); D/=np.linalg.norm(D,axis=1,keepdims=True); l=0
        for p in me.polygons:
            ce=p.center; n=p.normal
            for i in p.loop_indices:
                q=me.vertices[vi[i]].co.lerp(ce,.12)+n*.03; h=0; w=0
                for d in D:
                    d=Vector(d); k=d.dot(n)
                    if k<0: d=-d; k=-k
                    w+=k; r=bv.ray_cast(q,d,3.2)
                    if r[0] is not None: h+=k*(1-r[3]/3.2)
                c[i,:3]*=1-.62*h/w
        a=me.color_attributes.new('Color','FLOAT_COLOR','CORNER'); a.data.foreach_set('color',c.ravel()); me.materials.append(mat_)
        ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob); return ob
def material():
    m=texmat('Buildings',out('tex','buildings_color.png'),out('tex','buildings_normal.png'),rough=.85,alpha=True); t=m.node_tree; b=t.nodes['Principled BSDF']; x=b.inputs['Base Color'].links[0].from_node
    vc=t.nodes.new('ShaderNodeVertexColor'); vc.layer_name='Color'; k=t.nodes.new('ShaderNodeMix'); k.data_type='RGBA'; k.blend_type='MULTIPLY'; k.inputs[0].default_value=1; t.links.new(x.outputs[0],k.inputs[6]); t.links.new(vc.outputs[0],k.inputs[7]); t.links.new(k.outputs[2],b.inputs['Base Color'])
    g=t.nodes.new('ShaderNodeMath'); g.operation='GREATER_THAN'; g.inputs[1].default_value=.5; t.links.new(x.outputs[1],g.inputs[0]); t.links.new(g.outputs[0],b.inputs['Alpha']); return m
DARK=(.55,.5,.48)
class Wall:
    """A façade along a..b (ground plan, outward normal on the right-hand side when walking a->b)."""
    def __init__(s,b,a,e,detail=0): s.b=b; s.a=np.array(a,float); e=np.array(e,float); s.L=np.linalg.norm(e-s.a); s.u=(e-s.a)/s.L; s.n=np.array([-s.u[1],s.u[0]]); s.d=detail
    def p(s,x,y,o=0): q=s.a+s.u*x+s.n*o; return np.array([q[0],y,q[1]])
    def R(s): return np.stack([[s.u[0],0,s.u[1]],[0,1,0],[s.n[0],0,s.n[1]]],1).astype(float)
    def rect(s,x0,x1,y0,y1,o,t,col=(1,1,1),fit=False): s.b.rect(s.p(x0,y0,o),s.p(x1,y0,o)-s.p(x0,y0,o),(0,y1-y0,0),t,col,fit=fit)
    def bar(s,x0,x1,y0,y1,o0,o1,t,col=(1,1,1),skip='back'): s.b.box(s.p((x0+x1)/2,(y0+y1)/2,(o0+o1)/2),((x1-x0)/2,(y1-y0)/2,(o1-o0)/2),t,col,s.R(),skip)
    def opening(s,x,y,w,h,t,shut=None,o=0):
        s.rect(x-w/2,x+w/2,y,y+h,o+.02,t,fit=True)
        if s.d: return
        for a,b_ in((x-w/2-.09,x-w/2),(x+w/2,x+w/2+.09)): s.bar(a,b_,y-.05,y+h+.09,o,o+.10,BEAM)
        s.bar(x-w/2-.09,x+w/2+.09,y+h,y+h+.12,o,o+.13,BEAM)
        if t in(WLIT,WDARK): s.bar(x-w/2-.14,x+w/2+.14,y-.10,y,o,o+.20,BEAM); s.bar(x-w/2-.12,x+w/2+.12,y,y+.07,o+.03,o+.19,SNOW,skip='back bottom')
        if shut:
            for sg in(-1,1): s.bar(x+sg*(w/2+.09)-(0 if sg>0 else w*.46),x+sg*(w/2+.09)+(w*.46 if sg>0 else 0),y,y+h,o+.02,o+.07,SHUT,shut)
    def balcony(s,x0,x1,y,dep=1.35,posts=True,o=0):
        s.bar(x0,x1,y-.18,y,o,o+dep,PL,DARK); 
        s.rect(x0,x1,y+.02,y+1.0,o+dep-.03,CARVE) if False else [s.rect(x0+(x1-x0)*i/k,x0+(x1-x0)*(i+1)/k,y+.04,y+.98,o+dep-.04,CARVE,fit=True) for k in[max(1,round((x1-x0)/2.4))] for i in range(k)]
        if not s.d:
            for i in range(k_:=max(1,round((x1-x0)/2.4))): a=s.p(x0+(x1-x0)*(i+1)/k_,y+.04,o+dep-.05); b_=s.p(x0+(x1-x0)*i/k_,y+.04,o+dep-.05); s.b.rect(a,b_-a,(0,.94,0),CARVE,DARK,fit=True)
        for xx in(x0,x1):
            a,b_=s.p(xx,y+.04,o+dep-.04),s.p(xx,y+.04,o); s.b.rect(a,b_-a,(0,.94,0),CARVE,fit=True); s.b.rect(b_,a-b_,(0,.94,0),CARVE,fit=True)
        s.bar(x0-.03,x1+.03,y+.98,y+1.06,o+dep-.10,o+dep+.03,BEAM,skip=''); s.bar(x0-.03,x1+.03,y+1.06,y+1.06+.13,o+dep-.12,o+dep+.05,SNOW,skip='bottom')
        if posts and not s.d:
            for i in range(max(2,round((x1-x0)/3)+1)): xx=x0+(x1-x0)*i/(max(2,round((x1-x0)/3)+1)-1); s.bar(max(x0,xx-.07),min(x1,xx+.07),y-.42,y-.18,o,o+dep*.8,BEAM)
def roof(b,x0,x1,z0,z1,eave,pitch,over=.9,snow=.55,axis='x',M=np.eye(3),T=(0,0,0),seed=0,detail=0,end=(1,1)):
    """Gable roof, ridge along x (or z), with rafters, fascia and a thick rounded snow blanket."""
    w=(z1-z0)/2+over; zc=(z0+z1)/2; a0,a1=x0-over*end[0],x1+over*end[1]; tp=math.tan(pitch); rg=eave+(z1-z0)/2*tp; Q=np.array([[1,0,0],[0,1,0],[0,0,1.]]) if axis=='x' else np.array([[0,0,1],[0,1,0],[-1,0,0.]])
    W=lambda x,y,z:M@(Q@np.array([x,y,z]))+np.array(T); th=.22
    for sg in(-1,1):
        e=[W(a0,rg-w*tp,zc+sg*w),W(a1,rg-w*tp,zc+sg*w),W(a1,rg,zc),W(a0,rg,zc)]; up=np.array([0,th,0])
        q=[p for p in e]; q=q if sg>0 else [q[1],q[0],q[3],q[2]]
        b.rect(q[0]+up,q[1]-q[0],q[3]-q[0],SLATE); b.rect(q[1],q[0]-q[1],q[2]-q[1],LIGHTW,(.75,.66,.6))
        b.rect(q[0],q[1]-q[0],up*1.0,BEAM)
        for A,C_ in((e[0],e[3]),(e[1],e[2])):                               # barge boards
            for fl in(0,1): P=[A-up*.6,C_-up*.6,C_+up,A+up]; P=P if fl else P[::-1]; b.poly(P,[(0,.0),(1,0),(1,.12),(0,.12)],BEAM,(1.15,1.1,1.05))
        if not detail:
            n=int((a1-a0)/1.1)
            for i in range(n+1):
                x=a0+.12+(a1-a0-.24)*i/n; c0,c1=W(x,rg-w*tp-.09,zc+sg*(w-.05)),W(x,rg-(w-over)*tp-.09,zc+sg*(w-over)); d=c1-c0; L=np.linalg.norm(d); d/=L; s_=np.cross([0,1,0],d); s_/=np.linalg.norm(s_); b.box((c0+c1)/2,(.05,.08,L/2),BEAM,R=np.stack([s_,np.cross(d,s_),d],1),skip='top')
        nx,nz=(max(6,int((a1-a0)/.8)),8) if detail==0 else (max(2,int((a1-a0)/4)),3); rows=[]
        for i in range(nx+1):
            r=[]; t=i/nx; x=a0-.10+(a1-a0+.2)*t; ed=min(1,min(t,1-t)*nx/1.0*.75+.0); ed=math.sqrt(max(1-(1-min(ed,1))**2,0))
            for j in range(nz+1):
                u=j/nz; z=u*(w+.12); f=math.sqrt(max(1-max((u-.80)/.20,0)**2,0)); nn=float(vnoise(np.array([x*.45+seed,z*.6*sg,seed*1.3]))); h=snow*(1+.28*nn)*(.12+.88*f)*(.15+.85*ed)*(1 if u>.03 else .97)
                sag=.10*max(u-.85,0)/.15*(1+.8*float(vnoise(np.array([x*1.3,seed,4.])))); r.append(W(x,rg-z*tp+th+h-sag*2*(u==1),zc+sg*(z+sag)))
            zb=W(x,rg-(w+.04)*tp+th*.6,zc+sg*(w+.03)); r.append(zb); rows.append(r[::-1] if sg<0 else r)
        b.slab([[p for p in r] for r in (rows if axis!='q' else rows)])
        for rr,fl in((rows[0],0),(rows[-1],1)):
            base=[W((a0-.1) if rr is rows[0] else a1+.1,rg-min(j/nz,1)*(w+.12)*tp+th*.3,zc+sg*min(j/nz,1)*(w+.12)) for j in range(nz+2)]; base=base[::-1] if sg<0 else base; b.slab([base,rr] if fl^0 else [rr,base])
        if not detail:
            g=np.random.default_rng(int(abs(seed)*10)+5+sg)
            for i in range(int((a1-a0)*1.5)):
                x=g.uniform(a0,a1); L=g.uniform(.10,.42); c=W(x,rg-(w+.03)*tp+th*.55,zc+sg*(w+.03)); k=[c+np.array([.035*math.cos(q),0,.035*math.sin(q)]) for q in(0,2.1,4.2)]; tip=c-np.array([0,L,0])
                for m in range(3): b.poly([k[m],tip,k[(m+1)%3]][::-1],[(.2,.2),(.3,.5),(.4,.2)],SNOW,(.78,.90,1.0),True)
    return rg
def gable(b,x0,x1,z,y0,pitch,tile,face=1,col=(1,1,1),M=np.eye(3),T=(0,0,0)):
    """Triangular wall, boarded in 1.5 m strips so the boards keep their scale."""
    h=(x1-x0)/2*math.tan(pitch); n=max(2,2*math.ceil((x1-x0)/6)); xs=np.linspace(x0,x1,n+1); H=lambda x:h*(1-abs(x-(x0+x1)/2)/((x1-x0)/2))
    for a,c in zip(xs[:-1],xs[1:]):
        P=[(a,y0,z),(c,y0,z),(c,y0+H(c),z),(a,y0+H(a),z)]; k=(c-a)/3; U=[(0,0),(k,0),(k,min(H(c)/3.2,1)),(0,min(H(a)/3.2,1))]
        if H(a)<1e-6: P.pop(3);U.pop(3)
        elif H(c)<1e-6: P.pop(2);U.pop(2)
        P=[M@np.array(p)+np.array(T) for p in P]; b.poly(P if face>0 else P[::-1],U if face>0 else U[::-1],tile,col)
def chimney(b,x,y,z,h=2.2,w=.55):
    b.box((x,y,z),(w,h/2+.6,w),STONE,skip='bottom'); t=y+h/2+.6; b.box((x,t+.06,z),(w+.12,.07,w+.12),CONC); b.box((x,t+.30,z),(w*.7,.18,w*.7),METAL,skip='bottom top'); b.box((x,t+.52,z),(w+.10,.05,w+.10),SLATE)
    n=6; r=[[(x+(w+.12)*k*math.cos(a),t+.57+.26*math.sqrt(max(0,1-k**3)),z+(w+.12)*k*math.sin(a)) for a in np.linspace(math.pi*2,0,9)] for k in(0.02,.5,.8,1)]; b.slab(r)
RED,GREEN,BLUE_=(.62,.10,.07),(.13,.30,.20),(.20,.33,.50)
def chalet(d=0):
    b=B(); W_,D_=4.8,3.6; y1,y2,ev=1.35,4.2,4.25; pit=math.atan(.52); g=np.random.default_rng(2)
    for (a,e) in(((-W_,D_),(W_,D_)),((W_,D_),(W_,-D_)),((W_,-D_),(-W_,-D_)),((-W_,-D_),(-W_,D_))):
        w=Wall(b,a,e,d); L=w.L; w.rect(0,L,-3.2,y1,0,STONE); w.rect(0,L,y1,y2+.05,0,PL); w.bar(-.06,L+.06,y1-.08,y1+.12,0,.12,BEAM); 
        if not d:
            for x in(0,L): w.bar(x-.12,x+.12,y1,y2,-.1,.12,BEAM,skip='')
        n=4 if L>8 else 3; front=a[1]>0 and e[1]>0
        for i in range(n):
            x=L*(i+.5)/n; lit=(i+(a[0]>0))%2==0
            if front: w.opening(x,1.75 if i in(0,3) else 1.62,1.15 if i in(0,3) else 1.3,1.35 if i in(0,3) else 2.15,(WLIT if lit else WDARK) if i in(0,3) else (DLIT if i==1 else DDARK),RED if i in(0,3) else None)
            else: w.opening(x,2.05,1.05,1.25,WLIT if lit else WDARK,RED)
        if front:
            w.balcony(-.25,L+.25,1.5,1.35); w.opening(2.2,-1.75,1.25,2.35,DLIT); w.opening(6.6,-1.05,1.3,1.1,WLIT)
            if not d:
                for i in range(6):                                          # firewood under the balcony
                    for j in range(11): b.box(w.p(7.65+j*.17,-1.55+i*.17,.28),(.075,.075,.26),LIGHTW,(1,.85,.7) if (i+j)%3 else (.7,.55,.42),w.R(),'back')
    for f in(1,-1):
        gable(b,-W_,W_,f*D_,y2,pit,PL,f)
        w=Wall(b,(-W_*f,D_*f),(W_*f,D_*f),d); w.opening(W_,4.75,1.15,1.15,WLIT if f>0 else WDARK,None)
        if f>0: w.balcony(W_-1.6,W_+1.6,4.5,.9)
    roof(b,-D_,D_,-W_,W_,y2,pit,1.05,.52,axis='z',seed=3,detail=d); chimney(b,-2.3,6.6,-1.4,2.0,.42); return b
def hotel(d=0):
    """Savoyard hotel: stone arcade, timber upper floors, twin projecting gables. 24 x 14 m plan."""
    b=B(); X,Z=12.,6.2; F=3.; top=14.2; pit=math.radians(33); g=np.random.default_rng(5); wt=lambda:(WLIT if g.random()<.42 else WDARK)
    def body(x0,x1,z,zb,floors,shops):
        for (a,e,k) in(((x0,z),(x1,z),'f'),((x1,z),(x1,zb),'s'),((x1,zb),(x0,zb),'b'),((x0,zb),(x0,z),'s')):
            w=Wall(b,a,e,d); L=w.L; w.rect(0,L,-3.6,3.2,0,STONE); w.rect(0,L,3.2,9.2,0,PLAS); w.rect(0,L,9.2,floors,0,PL); w.bar(-.08,L+.08,3.05,3.3,0,.16,BEAM); w.bar(-.06,L+.06,9.1,9.3,0,.14,BEAM); n=max(1,round(L/2.9)) if L>2 else 0
            if not d and L>2:
                for x in(0,L): w.bar(x-.16,x+.16,-1.2,9.1,-.1,.07,STONE,(1.1,1.08,1.05),skip='')
            for fl in range(int((floors-3.2)//F)+0):
                y=3.2+fl*F
                for i in range(n):
                    x=L*(i+.5)/n
                    if k=='f': w.opening(x,y+.12,1.45,2.15,DLIT if g.random()<.4 else DDARK)
                    else: w.opening(x,y+.95,1.15,1.3,wt(),(RED if fl<2 else GREEN) if L>6 else None)
                if k=='f': w.balcony(.15,L-.15,y,1.25,o=0)
            for i in range(n):
                x=L*(i+.5)/n
                if k=='f' and shops: w.opening(x,-.0,2.3,2.6,SHOP)
                elif L>2: w.opening(x,.9,1.2,1.4,wt())
    body(-X,X,Z,-Z,top,True)
    xs=((-10.6,-4.2),(4.2,10.6))
    for i,(p,q) in enumerate(xs): body(p,q,Z+2.3,Z-.2,top+.0,True)
    rg=roof(b,-X,X,-Z,Z,top,pit,1.1,.62,seed=9,detail=d)
    for f in(1,-1): gable(b,-Z,Z,0,top,pit,PL,1,M=np.array([[0,0,f],[0,1,0],[-f,0,0.]]),T=(f*X,0,0)); w=Wall(b,(X*f,Z*f),(X*f,-Z*f),d); w.opening(Z,top+.9,1.3,1.5,wt()); 
    for (p,q) in xs:
        m=(p+q)/2; h=(q-p)/2; roof(b,-(Z+2.3),-1.0,p,q,top-.02,math.radians(40),.95,.55,axis='z',seed=p,detail=d,end=(1,0)) if False else roof(b,-1.,Z+2.3,-q,-p,top,math.radians(38),.95,.55,axis='z',seed=p+20,detail=d,end=(0,1),M=np.diag([-1.,1.,1.])@np.diag([1.,1,1])) if False else roofz(b,p,q,0.5,Z+2.3,top,math.radians(38),d,p+20)
        gable(b,p,q,Z+2.3,top,math.radians(38),PL,1); w=Wall(b,(p,Z+2.3),(q,Z+2.3),d); w.opening(h,top+.15,1.5,1.8,DLIT); w.balcony(h-1.5,h+1.5,top+.05,.95)
    w=Wall(b,(-4.2,Z),(4.2,Z),d)                                           # entrance canopy and sign
    w.bar(.5,7.9,2.75,2.95,0,2.9,PL,DARK); w.bar(.4,8.0,2.95,3.38,.02,3.0,SNOW,skip='back bottom')
    for x in(.8,7.6): w.bar(x-.14,x+.14,-1.2,2.75,2.5,2.78,BEAM,skip='')
    w.bar(2.0,6.4,5.55,6.35,1.27,1.38,METAL,(.6,.6,.7),skip='')
    lettering(b,w,4.2,5.72,'HOTEL') if not d else None
    for x in(-7.5,0.,7.6): chimney(b,x,rg+.35,-1.6 if x else -2.2,2.2,.6)
    for x in(-2.4,2.4): dormer(b,x,top+1.0,Z-2.2,d)
    return b
def lettering(b,w,x,y,text,size=.62):
    F={'H':[(0,0,.16,1),(.5,0,.66,1),(.16,.42,.5,.58)],'O':[(0,0,.16,1),(.5,0,.66,1),(.16,0,.5,.16),(.16,.84,.5,1)],'T':[(.25,0,.41,1),(0,.84,.66,1)],'E':[(0,0,.16,1),(.16,0,.62,.16),(.16,.42,.54,.58),(.16,.84,.62,1)],'L':[(0,0,.16,1),(.16,0,.62,.16)]}
    adv=.90*size; x0=x-adv*len(text)/2+.1*size
    for i,ch in enumerate(text):
        for a,c,e,f in F[ch]: w.bar(x0+i*adv+a*size,x0+i*adv+e*size,y+c*size*.75,y+f*size*.75,1.38,1.43,PLAS,(1.25,1.15,1.0))
def roofz(b,p,q,z0,z1,eave,pit,d,seed): return roof(b,z0,z1,-q,-p,eave,pit,.95,.55,axis='x',M=np.array([[0,0,-1],[0,1,0],[1,0,0.]]),seed=seed,detail=d,end=(0,1))
def dormer(b,x,y,z,d):
    gable(b,x-1.1,x+1.1,z+2.0,y+1.5,math.radians(38),PL,1); w=Wall(b,(x-1.1,z+2.),(x+1.1,z+2.),d); w.rect(0,2.2,y-.6,y+1.5,0,PL); w.opening(1.1,y+.15,1.2,1.25,WLIT)
    for a,e in(((x+1.1,z+2.),(x+1.1,z-1.4)),((x-1.1,z-1.4),(x-1.1,z+2.))): Wall(b,a,e,d).rect(0,3.4,y-.6,y+1.5,0,PL)
    roofz(b,x-1.1,x+1.1,z-1.6,z+2.,y+1.5,math.radians(38),max(d,0),x)
def residence(d=0):
    """1960s Tignes slab block: concrete frame, timber loggias, stepped snowy roofline. 24 x 14 m."""
    b=B(); X,Z=12.,6.2; g=np.random.default_rng(8)
    for (x0,x1,H) in((-12,-4,14.2),(-4,4,17.2),(4,12,14.2)):
        for (a,e,k) in(((x0,Z),(x1,Z),'f'),((x1,Z),(x1,-Z),'s'),((x1,-Z),(x0,-Z),'b'),((x0,-Z),(x0,Z),'s')):
            w=Wall(b,a,e,d); w.rect(0,w.L,-6,2.2,0,CONC,(.8,.8,.8)); w.rect(0,w.L,2.2,H,0,CONC if k!='b' else PLAS)
            if k=='s':
                for y in np.arange(2.8,H-2,3):
                    for x in(3.1,6.2,9.3): w.opening(x,y+.6,1.2,1.35,WLIT if g.random()<.3 else WDARK)
                continue
            for y in np.arange(2.2,H-2,3):
                for i in range(3): x=w.L*(i+.5)/3; w.opening(x,y+.1,2.2,2.2,DLIT if g.random()<.35 else DDARK)
                w.bar(.0,w.L,y-.2,y,0,1.5,CONC,skip='back')
                for i in range(3):
                    a_,c_=w.L*i/3,w.L*(i+1)/3; w.bar(a_+.12,c_-.12,y,y+.92,1.38,1.48,LIGHTW if (i+int(y))%2 else PL,skip=''); w.bar(a_+.1,c_-.1,y+.92,y+1.05,1.33,1.52,SNOW,skip='bottom')
            for i in range(4): x=w.L*i/3; w.bar(max(x-.13,0),min(x+.13,w.L),-1.2,H,0,1.55,CONC,(.92,.92,.92))
            if k=='f' and not d:
                for i in range(3): w.opening(w.L*(i+.5)/3,-.6,2.2,2.4,SHOP)
        roofcap(b,[(x0-.25,Z+1.75),(x1+.25,Z+1.75),(x1+.25,-Z-1.75),(x0-.25,-Z-1.75)],H,.62,d,x0)
        b.box(((x0+x1)/2,H+1.2,-1),(1.4,1.2,1.2),CONC,skip='bottom'); roofcap(b,[((x0+x1)/2-1.6,.4),((x0+x1)/2+1.6,.4),((x0+x1)/2+1.6,-2.4),((x0+x1)/2-1.6,-2.4)],H+2.4,.4,d,x0+3)
    return b
def roofcap(b,ring,y,snow,d=0,seed=0):
    """Timber fascia and a domed snow cap on any convex outline."""
    r=np.array(ring,float); c=r.mean(0); n=len(r); P=[]
    for i in range(n):
        m=1 if d else max(1,int(np.linalg.norm(r[(i+1)%n]-r[i])/1.2)); P+=[r[i]+(r[(i+1)%n]-r[i])*k/m for k in range(m)]
    P=np.array(P); P=np.vstack([P,P[:1]])
    for i in range(n): a,e=r[i],r[(i+1)%n]; w=Wall(b,a,e,d); w.rect(0,w.L,y-.35,y+.05,0,BEAM); 
    b.poly([(p[0],y-.35,p[1]) for p in r[::-1]],[(0,0),(1,0),(1,1),(0,1)][:n] if n==4 else [(.5+.5*math.cos(i),.5+.5*math.sin(i)) for i in range(n)],PL,DARK)
    rows=[]; sz=np.abs(P-c).max()
    for k,h in((1.0,-.02),(1+.10/sz,.35),(1+.02/sz,.78),(1-.45/sz,1.0),(.55,1.12),(.02,1.18)): rows.append([(c[0]+(p[0]-c[0])*k,y+snow*h*(1+(.22*float(vnoise(np.array([p[0]*.5,p[1]*.5,seed*1.]))) if h>0 else 0)),c[1]+(p[1]-c[1])*k) for p in P])
    b.slab(rows[::-1])
def footprint(b,ring,ground,height,seed=0,detail=0):
    """The façade kit on a mapped outline: this is what footprintGeometry() would become in the game."""
    r=np.array(ring,float); 
    if np.allclose(r[0],r[-1]): r=r[:-1]
    A=.5*np.sum(r[:,0]*np.roll(r[:,1],-1)-np.roll(r[:,0],-1)*r[:,1]); r=r[::-1] if A>0 else r     # Wall() faces outwards for this winding
    g=np.random.default_rng(seed); gy=[ground(*p) for p in r]; base=min(gy)-2; c=r.mean(0); top=max(ground(*c)+height,max(gy)+3.4); n=len(r); body=[(1,1,1),(1.05,.98,.88),(.92,.86,.80)][seed%3]; sh=[RED,GREEN,BLUE_][seed%3]
    lv=[top-.3-3*k for k in range(1,1+math.ceil((top-base)/3))]                      # floor levels, counted down from the eaves
    for i in range(n):
        a,e=r[i],r[(i+1)%n]; w=Wall(b,a,e,detail); L=w.L
        if L<.3: continue
        lowest=min(gy[i],gy[(i+1)%n]); hi_=max(gy[i],gy[(i+1)%n]); st=min([l for l in lv if l>=hi_-.9] or [lv[0]])+3 if len(lv)>1 else lowest+1.2; st=min(st,top-3); mid=st+3*max(1,round((top-st)/3*.45)) if top-st>5.5 else st
        w.rect(0,L,base,st,0,STONE)
        if mid>st: w.rect(0,L,st,mid,0,PLAS,body)
        w.rect(0,L,mid,top,0,PL)
        if L<2.2: continue
        w.bar(0,L,st-.1,st+.12,0,.14,BEAM); w.bar(0,L,mid-.1,mid+.1,0,.12,BEAM); k=max(1,int(L/2.9)); bal=L>6
        for y in lv:
            up=0
            for j in range(k):
                x=L*(j+.5)/k; q=w.p(x,0,.5); gl=ground(q[0],q[2]); lit=g.random()<.36
                if y<gl-.75: continue
                if y<st-1:
                    if y<gl+2.2 and j%2: w.opening(x,max(y,gl)+.15,2.0,2.2,SHOP)
                    else: w.opening(x,y+.95,1.2,1.35,WLIT if lit else WDARK)
                elif bal: w.opening(x,y+.1,1.4,2.15,DLIT if lit else DDARK); up+=1
                else: w.opening(x,y+.9,1.15,1.35,WLIT if lit else WDARK,sh)
            if bal and up==k and y>hi_+1.5: w.balcony(.3,L-.3,y,1.1)
    return r,top
def pitched(b,r,top,snow=.55,rise=3.4,inset=4.2,over=.8,seed=0,d=0):
    """Hipped roof on any outline: offset each edge inwards and lift it, then cap it with snow."""
    n=len(r); keep=[i for i in range(n) if np.linalg.norm(r[i]-r[i-1])>.8]; r=r[keep]; n=len(r)
    def off(t):
        q=[]
        for i in range(n):
            u0=r[i]-r[i-1]; u1=r[(i+1)%n]-r[i]; u0/=np.linalg.norm(u0); u1/=np.linalg.norm(u1); n0,n1=np.array([-u0[1],u0[0]]),np.array([-u1[1],u1[0]]); m=n0+n1; k=m@m; m=n0 if k<.35 else m*2/k; q.append(r[i]+m*t)
        return np.array(q)
    import mathutils.geometry as mg
    area=lambda q:.5*np.sum(q[:,0]*np.roll(q[:,1],-1)-np.roll(q[:,0],-1)*q[:,1])
    a0=area(r); ins=inset
    def ok(q):
        for i in range(n):
            if (q[(i+1)%n]-q[i])@(r[(i+1)%n]-r[i])<=0: return False
            for j in range(i+2,n):
                if (j+1)%n!=i and mg.intersect_line_line_2d(Vector(q[i]),Vector(q[(i+1)%n]),Vector(q[j]),Vector(q[(j+1)%n])): return False
        return True
    while ins>.4 and not ok(off(-ins)): ins*=.8
    rise=rise*ins/inset; O=off(over); I=off(-ins); prof=[(O,top-over*rise/ins*.6-.25,BEAM),(O,top-over*rise/ins*.6+.02,BEAM)]
    ring3=lambda q,y:[(p[0],y,p[1]) for p in q]+[(q[0][0],y,q[0][1])]
    for i in range(n): w=Wall(b,O[i],O[(i+1)%n],d); w.rect(0,w.L,prof[0][1],prof[1][1],0,BEAM)
    a,c=ring3(O,prof[0][1]),ring3(r,prof[0][1]+.1)
    for i in range(n): b.poly([a[i],c[i],c[i+1],a[i+1]],[(0,0),(0,.4),(1,.4),(1,0)],PL,DARK)
    ye=prof[1][1]; levels=[(off(over+.04),ye-.12),(off(over+.12),ye+snow*.5),(off(over-.02),ye+snow*.85),(off(over-.45),ye+snow+.25),(off(-ins*.55),ye+snow+(rise*.62)+.35),(off(-ins),ye+snow*.9+rise+.3)]
    fine=[]
    for q,y in levels:
        row=[]
        for i in range(n):
            m=1 if d else max(1,int(np.linalg.norm(r[(i+1)%n]-r[i])/1.6))
            for k in range(m): p=q[i]+(q[(i+1)%n]-q[i])*k/m; row.append((p[0],y+.14*float(vnoise(np.array([p[0]*.4,p[1]*.4,seed*1.]))),p[1]))
        row.append(row[0]); fine.append(row)
    b.slab(fine[::-1]); cap=[(p[0],p[2]) for p in fine[-1][:-1]]; tr=mg.tessellate_polygon([[Vector((x,y,0)) for x,y in cap]]); yy=levels[-1][1]
    for t in tr:
        P=[(cap[i][0],fine[-1][i][1],cap[i][1]) for i in t]; nrm_=np.cross(np.subtract(P[1],P[0]),np.subtract(P[2],P[0])); b.poly(P if nrm_[1]>0 else P[::-1],[(.2,.2),(.6,.2),(.4,.6)],SNOW,smooth=True)
    return yy
