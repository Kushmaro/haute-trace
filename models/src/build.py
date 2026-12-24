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
        # Project onto the two broadest axes. A regular UV field prevents
        # stretched streaks in the snow where its edge rolls under the cornice.
        points=np.asarray(rows).reshape(-1,3)
        size=np.ptp(points,axis=0)
        axes=np.argsort(size)[-2:]
        coords=(points[:,axes]-points[:,axes].min(axis=0))/np.maximum(size[axes],.08)
        for p,(u,v) in zip(points,coords):
            s.v.append(tuple(p)); s.uv.append((cx+.01+.23*u,cy+.01+.23*v)); s.c.append(col)
        for i in range(len(rows)-1):
            for j in range(n-1): s.f.append((k+i*n+j,k+i*n+j+1,k+(i+1)*n+j+1,k+(i+1)*n+j)); s.sm.append(True)
    def done(s,name,mat_):
        v=np.array(s.v); me=bpy.data.meshes.new(name); me.from_pydata(G2B(v).tolist(),[],s.f); me.update(); me.polygons.foreach_set('use_smooth',s.sm)
        uv=me.uv_layers.new(name='UV'); vi=np.empty(len(me.loops),np.int32); me.loops.foreach_get('vertex_index',vi); uv.data.foreach_set('uv',np.array(s.uv)[vi].ravel())
        c=np.c_[np.array(s.c),np.ones(len(v))][vi]
        from mathutils.bvhtree import BVHTree                     # ambient shade per corner, stored in vertex colour
        bv=BVHTree.FromPolygons(G2B(v).tolist(),s.f); g=np.random.default_rng(1); D=g.normal(size=(14,3)); D/=np.linalg.norm(D,axis=1,keepdims=True)
        shade=np.empty(len(vi))
        for p in me.polygons:
            ce=p.center; n=p.normal
            for i in p.loop_indices:
                q=me.vertices[vi[i]].co.lerp(ce,.12)+n*.03; h=0; w=0
                for d in D:
                    d=Vector(d); k=d.dot(n)
                    if k<0: d=-d; k=-k
                    w+=k; r=bv.ray_cast(q,d,3.2)
                    if r[0] is not None: h+=k*(1-r[3]/3.2)
                shade[i]=1-.62*h/w
        # Only the snow blankets share vertices. Reconcile adjacent faces'
        # ambient occlusion so long drifts have no dark angular seams.
        c[:,:3]*=(np.bincount(vi,shade)/np.bincount(vi))[vi,None]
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
        # Keep the underside of the overhanging snow wrapped around the
        # edge, so neither the slate nor a hole can show through the crest.
        nx=max(3,round((a1-a0)/3.2)) if detail else max(4,int((a1-a0)/.84))
        profile=[(0,.98),(w-.35,1),(w+.136,.43),(w-.022,-.18)] if detail else [
            (0,.97),(.21,1),(.34*w,1),(.66*w,1),(w-.39,.99),(w-.04,.82),
            (w+.115,.54),(w+.136,.18),(w-.022,-.18)]
        rows=[]
        for i,x in enumerate(np.linspace(a0-.095,a1+.095,nx+1)):
            edge=min(1,.53+min(i,nx-i)*.46)
            row=[]
            for z,load in profile:
                drift=float(vnoise(np.array([x*.49,sg*z*.56,seed*1.3])))
                sag=max(0,z-w+.3)*.14*math.sin(1.82*x+seed) if load>0 else 0
                height=rg-min(z,w)*tp+th+load*snow*edge*(1+.21*drift)
                row.append(W(x,height-sag,zc+sg*z))
            rows.append(row if sg>0 else row[::-1])
        b.slab(rows)
        for x,row,left in [(a0+.009,rows[0],True),(a1-.009,rows[-1],False)]:
            base=[W(x,rg-z*tp+th*.70,zc+sg*z) for z in np.linspace(0,w,len(row))]
            if sg<0:base.reverse()
            b.slab([base,row] if left else [row,base])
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
    """Projecting slate and flue beneath a rounded snow cap."""
    b.box((x,y,z),(w,h/2+.6,w),STONE,skip='bottom')
    t=y+h/2+.6
    b.box((x,t+.06,z),(w+.12,.07,w+.12),CONC)
    b.box((x,t+.30,z),(w*.7,.18,w*.7),METAL,skip='bottom top')
    b.box((x,t+.52,z),(w+.10,.05,w+.10),SLATE)
    radius=w+.126
    edge=np.linspace(0,math.pi*2,9)
    corners=np.stack([np.cos(edge),np.sin(edge)],axis=1)
    corners/=np.abs(corners).max(axis=1,keepdims=True)
    rows=[[(x+radius*k*u,t+.56+.22*math.sqrt(max(0,1-k**3)),z+radius*k*v)
           for u,v in corners] for k in (.52,.84,1)]
    b.slab(rows)
    b.poly(rows[0][:-1][::-1],[(.5+.25*math.cos(a),.5+.25*math.sin(a)) for a in edge[:-1]],SNOW)

RED,GREEN,BLUE_=(.62,.10,.07),(.13,.30,.20),(.20,.33,.50)

def brace(b,a,c,width,tile=BEAM,col=(1,1,1)):
    """Inclined timber between the centres of two joints."""
    d=c-a
    length=np.linalg.norm(d)
    d=d/length
    side=np.cross(d,[0,1,0] if abs(d[1])<.9 else [1,0,0])
    side/=np.linalg.norm(side)
    b.box((a+c)/2,(width,width,length/2),tile,col,np.stack([side,np.cross(d,side),d],1),'front back')

class Facade(Wall):
    """Bays in the rectangular chalet, hotel and apartment meshes."""
    def bay(s,x,y,width,height,tile,shutters=None,tint=(1,1,1)):
        a,b=x-width/2,x+width/2
        top=y+height
        # Mirror selected interiors without changing frame direction or the
        # glass mask. Ground-floor cafes and lit rooms read as separate bays.
        reverse=(int(x*7+y*5+s.a[0]*2+s.a[1])%3)==1
        left,right=(1,0) if reverse else (0,1)
        s.b.poly([s.p(a,y,.033),s.p(b,y,.033),s.p(b,top,.033),s.p(a,top,.033)],
                 [(left,0),(right,0),(right,1),(left,1)],tile,tint)
        if shutters:
            for side,start in [(-1,a-.078),(1,b+.078)]:
                end=start+side*min(.52,width*.41)
                left,right=sorted([start,end])
                s.rect(left,right,y,top,.073,SHUT,shutters,fit=True)
                if not s.d:
                    p=s.p(end,y,.073 if side==1 else 0)
                    q=s.p(end,y,0 if side==1 else .073)
                    s.b.rect(p,q-p,(0,height,0),BEAM)
        if s.d:return
        # The setback between pane and outer trim creates a moving shadow.
        for left,right in ((a-.078,a),(b,b+.078)):
            s.bar(left,right,y-.028,top+.018,0,.136,BEAM,skip='top bottom back')
        s.bar(a-.113,b+.113,top,top+.102,0,.162,BEAM)
        if tile in (WLIT,WDARK):
            s.bar(a-.114,b+.114,y-.094,y,.006,.207,BEAM,skip='back top')
            s.bar(a-.104,b+.104,y,y+.059,.042,.20,SNOW,skip='back bottom')

    def deck(s,a,b,y,depth=1.27):
        """Cantilevered balcony on brackets with projecting handrail caps."""
        n=max(1,round((b-a)/2.37))
        if s.d:
            s.rect(a,b,y-.182,y,depth,BEAM,DARK)
            s.b.rect(s.p(a,y,depth),s.p(b,y,depth)-s.p(a,y,depth),s.p(a,y,0)-s.p(a,y,depth),BEAM,DARK)
        else:s.bar(a,b,y-.182,y,0,depth,BEAM,DARK)
        for i in range(n):
            l=a+(b-a)*i/n;r=a+(b-a)*(i+1)/n
            s.rect(l,r,y+.031,y+.953,depth-.048,CARVE,fit=True)
            if not s.d:
                p=s.p(r,y+.031,depth-.06)
                s.b.rect(p,s.p(l,y+.031,depth-.06)-p,(0,.922,0),CARVE,DARK,fit=True)
        for x in (a,b):
            p=s.p(x,y+.031,depth-.05)
            q=s.p(x,y+.031,.01)
            s.b.rect(p,q-p,(0,.922,0),CARVE,fit=True)
            s.b.rect(q,p-q,(0,.922,0),CARVE,fit=True)
        if s.d:
            s.rect(a-.032,b+.032,y+.935,y+1.031,depth+.046,BEAM)
            s.rect(a-.032,b+.032,y+1.031,y+1.143,depth+.06,SNOW)
            return
        s.bar(a-.032,b+.032,y+.935,y+1.031,depth-.132,depth+.046,BEAM,skip='')
        for i in range(n+1):
            x=a+.056+(b-a-.112)*i/n
            s.bar(x-.05,x+.05,y,y+.96,depth-.14,depth+.016,BEAM,skip='top bottom')
            x=max(.139,min(s.L-.139,x))
            s.bar(x-.072,x+.072,y-.345,y-.181,0,depth-.023,BEAM,skip='top back')
            brace(s.b,s.p(x,y-.88,.03),s.p(x,y-.34,depth*.72),.068)
        rows=[]
        for x in np.linspace(a-.044,b+.044,2*n+2):
            h=y+1.16+.021*math.sin(5.1*x+y)
            rows.append([s.p(x,y+1.032,depth-.13),s.p(x,h,depth-.09),
                         s.p(x,h-.014,depth+.034),s.p(x,y+1.036,depth+.067)])
        s.b.slab(rows)


    def steps(s,a,b,depth,top=.063):
        """Stone treads emerge below the threshold on the downhill side."""
        count=max(1,round(depth/.27))
        if s.d:
            s.bar(a,b,-2.62,top-.074,0,depth,STONE,skip='back bottom')
            return
        for i in range(count):
            y=top-.18*i
            near,far=depth*i/count,depth*(i+1)/count
            s.bar(a,b,-2.62,y,near,far,STONE,skip='back bottom top')
            corner=s.p(a,y,far)
            s.b.rect(corner,s.p(b,y,far)-corner,s.p(a,y,near)-corner,CONC,(.84,.878,.945))

    def terrace(s):
        """Short lateral stairs keep the shop entrance under the upper balcony."""
        middle=s.L/2
        a,b=middle-1.355,middle+1.355
        s.bar(a,b,-2.62,.054,0,.983,STONE,skip='back bottom')
        for x in (a,b):
            p=s.p(x,0,.983)[[0,2]]
            q=s.p(x,0,.01)[[0,2]]
            side=Facade(s.b,q if x==a else p,p if x==a else q,s.d)
            side.steps(0,side.L,a-.249,-.126)
        if s.d:return
        s.bar(a,b,.918,.983,.869,.944,METAL)
        s.bar(a,b,.983,1.046,.863,.951,SNOW,skip='bottom')
        for x in (a+.051,b-.051):
            s.bar(x-.035,x+.035,.023,.936,.868,.942,METAL,skip='top bottom')
            sign=-1 if x<middle else 1
            end=x+sign*(a-.245)
            brace(s.b,s.p(x,.962,.905),s.p(end,-.63,.905),.036,METAL)
            s.bar(end-.036,end+.036,-1.633,-.61,.87,.94,METAL,skip='bottom')

def lantern(w,x,top):
    """Amber porch light beneath a pitched metal hood."""
    w.bar(x-.035,x+.035,top-.054,top,0,.32,METAL)
    lower=[w.p(x+dx,top-.40,.27+dz) for dx,dz in ((-.09,.09),(.09,.09),(.09,-.09),(-.09,-.09))]
    upper=[w.p(x+dx,top-.14,.27+dz) for dx,dz in ((-.114,.114),(.114,.114),(.114,-.114),(-.114,-.114))]
    peak=w.p(x,top-.014,.27)
    for i in range(4):
        w.b.poly([lower[i-1],lower[i],upper[i],upper[i-1]],[(.684,.711),(.749,.711),(.749,.798),(.684,.798)],WLIT,(1,.84,.72))
        w.b.poly([upper[i-1],upper[i],peak],[(.2,.2),(.3,.2),(.25,.36)],METAL)
    w.bar(x-.10,x+.10,top-.45,top-.396,.17,.37,METAL,skip='top')

def woodpile(w,x0):
    # Cut ends face out under the balcony. The top row catches the sun.
    rng=np.random.default_rng(7)
    for j in range(4):
        y=.057+.132*j
        for i in range(7-j):
            x=x0+(i+.5*j)*.156
            z=.53+rng.uniform(-.041,.041)
            ring=[(.079*math.cos(a),.079*math.sin(a)) for a in np.linspace(0,2*math.pi,7)[:-1]]
            face=[w.p(x+dx,y+dy,z) for dx,dy in ring]
            w.b.poly(face,[(.51+dx,.51+dy) for dx,dy in ring],LIGHTW,(1.2,1.05,.82))
            for k,p in enumerate(face):
                if i in (0,6-j) or (j==3 and k<3):
                    w.b.rect(p,w.p(x,y,.04)-w.p(x,y,z),face[(k+1)%6]-p,BEAM)
        w.rect(x0+j*.078,x0+(6-j*.5)*.156,y-.067,y+.067,.454,BEAM,DARK)

def skis(w,center):
    """A pair propped under the awning. The turned-up shovels lean out."""
    for side in (-1,1):
        x=center+.073*side
        def p(y,across=0,tip=0):return w.p(x+y*.101+across,y,.46-.235*y+tip)
        profile=[(-.11,.059,.011),(.87,.047,0),(1.51,.062,0),(1.59,.065,.037),(1.662,.046,.083)]
        for (a,l,h),(b,r,k) in zip(profile,profile[1:]):
            w.b.poly([p(a,-l,h),p(a,l,h),p(b,r,k),p(b,-r,k)],[(.1,.1),(.2,.1),(.2,.5),(.1,.5)],PLAS,(.83,.11,.056) if a>0 else (.09,.28,.48))
        for y in (.63,.93):
            w.b.box(p(y,tip=.037),(.048,.071,.043),METAL,skip='back')
def woodpile(w,x0):
    # Cut ends face out under the projecting balcony.
    rng=np.random.default_rng(7)
    for j in range(4):
        for i in range(8-j):
            x=x0+(i+.5*j)*.147
            y=.04+.128*j
            z=.54+rng.uniform(-.043,.044)
            ring=[(.071*math.cos(a),.071*math.sin(a)) for a in np.linspace(0,2*math.pi,7)[:-1]]
            face=[w.p(x+dx,y+dy,z) for dx,dy in ring]
            w.b.poly(face,[(.51+dx,.51+dy) for dx,dy in ring],LIGHTW,(1.2,1.05,.82))
            for k,p in enumerate(face):
                q=face[(k+1)%6]
                if (q-p)[1]<0 or j==3:
                    w.b.rect(p,w.p(x,y,.04)-w.p(x,y,z),q-p,BEAM)

def chalet(d=0):
    """A two-storey Savoyard chalet, with loft, timber gables and woodshed."""
    b=B(); width=4.8; depth=3.6
    floor=2.29;eave=4.75;pitch=math.atan(.418)
    for side in (-1,1):
        w=Facade(b,(-side*width,side*depth),(side*width,side*depth),d)
        flank=Facade(b,(side*width,side*depth),(side*width,-side*depth),d)
        for bay in (w,flank):
            L=bay.L
            bay.rect(0,L,-3.6,floor,0,STONE)
            bay.rect(0,L,floor,eave,0,PL)
            if d:bay.rect(0,L,floor-.146,floor+.015,.06,BEAM)
            else:bay.bar(-.1,L+.1,floor-.146,floor+.015,0,.147,BEAM)
            if not d:
                for x in (.035,L-.035):bay.bar(x-.097,x+.097,floor,eave,-.067,.106,BEAM,skip='top bottom')
        for i,tile in enumerate((WDARK,WLIT,WDARK)):
            x=flank.L*(i+.5)/3
            flank.bay(x,floor+.60,1.05,1.24,tile,RED)
            if i!=1:flank.bay(x,.77,1.12,1.16,WDARK if side<0 else tile)
        if not d:
            # Eavestrough and downpipe jog back under the rafters.
            y=eave-.418*1.04
            flank.bar(-1.04,flank.L+1.04,y-.104,y+.021,1.02,1.18,METAL,skip='top')
            x=.10
            brace(b,flank.p(x,y-.07,1.09),flank.p(x,y-.47,.19),.064,METAL)
            flank.bar(x-.058,x+.058,-.32,y-.436,.13,.25,METAL,skip='bottom')
        front=side>0
        for i,tile in enumerate((WLIT,DLIT,DDARK,WDARK)):
            x=w.L*(i+.5)/4
            if i in (0,3) or not front:
                w.bay(x,floor+.58,1.05,1.25,WLIT if i==(3 if front else 0) else WDARK,RED)
            else:w.bay(x,floor+.078,1.48,2.0,tile)
        if front:
            w.deck(-.06,w.L+.06,floor,1.31)
            w.bay(1.37,.64,1.37,1.26,WDARK)
            w.bay(3.96,.034,1.47,2.016,DLIT)
            w.bay(6.41,.71,1.48,1.17,WLIT)
            w.bar(.13,w.L-.13,-3.04,-.024,0,.584,STONE,skip='back bottom')
            front_step=Facade(b,w.p(0,0,.584)[[0,2]],w.p(w.L,0,.584)[[0,2]],d)
            front_step.steps(2.943,4.954,.747,-.198)
            if not d:
                woodpile(w,7.88)
                lantern(w,5.184,1.956)
                skis(w,2.61)
                for x in (.16,9.43):w.bar(x-.105,x+.105,-3.03,floor-.18,.80,1.01,BEAM,skip='bottom top')
        else:
            for x in (1.4,4.8,8.2):w.bay(x,.71,1.28,1.2,WDARK)
        gable(b,-width,width,side*depth,eave,pitch,PL,side)
        w.bay(width,eave+.23,1.27,1.04,WLIT if front else WDARK)
        if not d:
            w.bar(0,w.L,eave-.07,eave+.112,0,.17,BEAM)
            for x in (width-1.6,width+1.6):
                w.bar(x-.076,x+.076,eave,eave+1.35,0,.144,BEAM,skip='back top bottom')
                brace(b,w.p(x,eave+.85,.08),w.p(x,eave+1.26,.84),.073)
    roof(b,-depth,depth,-width,width,eave,pitch,1.04,.49,axis='z',seed=3,detail=d)
    # A dormer cut into the east pitch. Its apron intersects the main
    # snow blanket and the rear of the little ridge tucks under the crest.
    east=Facade(b,(4.28,1.48),(4.28,-.89),d)
    east.rect(0,east.L,4.96,6.42,0,PL)
    east.bay(east.L/2,5.75,1.34,.565,WDARK)
    gable(b,-east.L/2,east.L/2,0,6.42,math.atan(.338),PL,M=np.array([[0,0,1],[0,1,0],[-1,0,0]]),T=(4.28,0,.295))
    for z,side in ((1.48,1),(-.89,-1)):
        edge=Wall(b,((2.12 if side>0 else 4.28),z),((4.28 if side>0 else 2.12),z))
        edge.rect(0,edge.L,4.96,6.42,0,PL)
    roof(b,.04,4.28,-.89,1.48,6.42,math.atan(.338),.34,.23,seed=8,detail=d,end=(0,1))
    chimney(b,-2.14,6.42,-1.37,1.86,.39)
    return b


def arcade(w,first):
    """Three stone arches carry the entry terrace, with a lantern on each inner pier."""
    ledge=2.49
    w.steps(.184,w.L-.184,2.288)
    gap=(w.L-.49)/3
    spring=2.04
    for i in range(4):
        x=.245+gap*i
        w.bar(x-.16,x+.16,-1.62,spring,ledge-.42,ledge,STONE,skip='bottom top')
        if not w.d:
            w.bar(x-.193,x+.193,-1.62,.39,ledge-.45,ledge+.034,STONE,skip='bottom')
            w.bar(x-.193,x+.193,spring-.109,spring+.037,ledge-.45,ledge+.034,CONC)
    for i in range(3):
        x=.245+gap*(i+.5)
        radius=gap*.5-.16
        angles=np.linspace(-math.pi/2,math.pi/2,7 if w.d else 12)
        for k,(a,c) in enumerate(zip(angles,angles[1:])):
            def arch(angle,trim,depth):
                return w.p(x+(radius+trim)*math.sin(angle),spring+(.585+trim)*math.cos(angle),depth)
            left,right=arch(a,0,ledge),arch(c,0,ledge)
            above=[w.p(x+gap*.5*math.sin(t),first-.147,ledge) for t in (a,c)]
            w.b.poly([left,right,above[1],above[0]],[(.1,.1),(.28,.1),(.28,.42),(.1,.42)],STONE)
            if w.d:continue
            # Individual dressed stones and the underside of the arch.
            points=[arch(a,0,ledge+.014),arch(c,0,ledge+.014),arch(c,.155,ledge+.014),arch(a,.155,ledge+.014)]
            colour=(.84,.77,.71) if k%2 else (.68,.61,.52)
            w.b.poly(points,[(.25,.25),(.42,.25),(.42,.32),(.25,.32)],CONC,colour)
            back=arch(a,0,ledge-.42)
            w.b.rect(back,right-left,left-back,STONE)
    # Back the gaps between spandrels above each pier.
    for i in range(4):
        x=.245+i*gap
        w.rect(x-.16,x+.16,spring,first-.15,ledge-.013,STONE)
    crest(w,first,ledge+.185)
    if w.d:return
    front=Facade(w.b,w.p(0,0,ledge)[[0,2]],w.p(w.L,0,ledge)[[0,2]])
    for i in (1,2):lantern(front,.245+gap*i,1.92)

def hotel(d=0):
    """Stone arcade and guest balconies under two projecting timber gables."""
    b=B()
    half,inner=11.66,3.8
    back,front,wing=-6.06,5.12,6.54
    first,storey=3.18,2.83
    eave=first+4*storey
    g=np.random.default_rng(59)
    def lights(door=False):
        lit=g.random()<.30
        if door:return DLIT if lit else DDARK
        return WLIT if lit else WDARK
    # Draw only the perimeter. Joined wings have no duplicate internal walls.
    def body(a,end,kind,n=0):
        w=Facade(b,a,end,d)
        L=w.L
        upper=first+2*storey
        w.rect(0,L,-4.95,first,0,STONE)
        w.rect(0,L,first,upper,0,PLAS,(1,.94,.83))
        w.rect(0,L,upper,eave,0,PL)
        for y in (first,upper):
            if d:w.rect(0,L,y-.132,y+.051,.076,BEAM)
            else:w.bar(0,L,y-.132,y+.051,0,.146,BEAM)
        if not n:return w
        if not d:
            for x in (.094,L-.094):
                w.bar(x-.14,x+.14,first,upper,-.045,.084,STONE,skip='back top bottom')
                w.bar(x-.09,x+.09,upper,eave,-.053,.127,BEAM,skip='back top bottom')
        bay=L/n
        for i in range(n):
            x=(i+.5)*bay
            if kind=='entry':w.bay(x,.079,1.66,2.24,DLIT if i==1 else DDARK)
            elif kind=='wing' and i==1:w.bay(x,.147,2.18,2.36,SHOP)
            else:w.bay(x,.83,1.37,1.51,lights())
        for j in range(4):
            y=first+storey*j
            if kind=='wing':decks=[(0,3)]
            elif kind=='entry' and j in (0,2):decks=[(0,3)]
            elif kind=='back' and j in (1,2):decks=[(1,3),(5,7)]
            else:decks=[]
            for i in range(n):
                x=(i+.5)*bay
                if any(start<=i<stop for start,stop in decks):
                    w.bay(x,y+.10,1.47,2.107,lights(True))
                else:
                    shut=GREEN if j<2 else (.268,.094,.069)
                    if kind=='back' and i in (0,3,4,7):shut=None
                    w.bay(x,y+.86,1.21,1.34,lights(),shut)
            for start,stop in decks:
                depth=2.53 if kind=='entry' and not j else 1.26
                w.deck(start*bay+.132,stop*bay-.132,y,depth)
        if kind=='entry':arcade(w,first)
        if kind=='wing':w.terrace()
        return w

    body((-inner,front),(inner,front),'entry',3)
    body((half,back),(-half,back),'back',8)
    peak=math.atan(.513)
    ridge=roof(b,-half,half,back,front,eave,peak,1.10,.58,seed=12,detail=d)
    for side in (-1,1):
        x=side*half
        p,q=sorted([side*inner,x])
        wingpitch=math.atan(.544)
        wall=body((p,wing),(q,wing),'wing',3)
        face=body((x,wing if side>0 else back),(x,back if side>0 else wing),'side',4)
        body((side*inner,front if side>0 else wing),(side*inner,wing if side>0 else front),'return')
        gable(b,p,q,wing,eave,wingpitch,PL)
        # Cut the projecting ridges into the main roof along the valley.
        # Without this cut a ledge would run through the attic side windows.
        start=len(b.v)
        roofz(b,p,q,-.51,wing,eave,wingpitch,d,p+20)
        for k in range(start,len(b.v)):
            u,y,z=b.v[k]
            seam=front+max(p-u,u-q)*math.tan(wingpitch)/math.tan(peak)-.383
            b.v[k]=(u,y,seam+(z+.51)*(wing+.967-seam)/(wing+.967+.51))
        wall.bay((q-p)/2,eave+.189,1.41,1.17,lights())
        span=(front-back)/2
        rotation=np.array([[0,0,side],[0,1,0],[-side,0,0]])
        gable(b,-span,span,0,eave,peak,PL,M=rotation,T=(x,0,(back+front)/2))
        middle=span+(wing-front if side>0 else 0)
        for sign in (-1,1):face.bay(middle+sign*1.065,eave+.284,1.084,1.43,lights())
        if not d:
            wall.bar(0,wall.L,eave-.144,eave+.094,0,.17,BEAM)
            for t in (1.55,wall.L-1.55):
                wall.bar(t-.087,t+.087,eave,eave+.915,0,.137,BEAM,skip='back bottom')
                brace(b,wall.p(t,eave+.32,.105),wall.p(t,eave+.77,.802),.080)
        chimney(b,side*7.61,ridge-.22,-2.14,1.996,.478)
    dormer(b,eave,front,d)
    return b

def crest(w,y,depth):
    """Three burnished peaks on a chamfered metal plaque."""
    mid=w.L/2
    border=[(-1.46,.262),(-1.33,.139),(1.33,.139),(1.46,.262),
            (1.46,.883),(1.33,1.001),(-1.33,1.001),(-1.46,.883)]
    def face(points,offset,tile,tint):
        w.b.poly([w.p(mid+x,y+h,depth+offset) for x,h in points],
                 [(.5+x*.319,h*.78) for x,h in points],tile,tint)
    face(border,.00,METAL,(.45,.54,.57))
    for k,(x,h) in enumerate(border):
        a,b=border[k-1]
        if not w.d:
            # The edge of the plaque projects just beyond the carved timber.
            left=w.p(mid+a,y+b,depth-.069)
            right=w.p(mid+x,y+h,depth-.069)
            w.b.rect(left,right-left,w.p(mid+a,y+b,depth)-left,METAL)
        face([(a,b),(x,h),(.975*x,h*.91+.051),(.975*a,b*.91+.051)],.012,PLAS,(.82,.52,.225))
    for a,x,b,h in [(-1.20,-.652,-.08,.657),(.034,.73,1.17,.73),(-.807,.041,.72,.90)]:
        peak=(x,h)
        foot=(x-.19,.304)
        z=.036 if h>.8 else .023
        face([(a,.304),foot,peak],z,PLAS,(1,.82,.473))
        face([foot,(b,.304),peak],z,PLAS,(.65,.364,.103))

def roofz(b,p,q,z0,z1,eave,pit,d,seed,over=.967,snow=.507):
    return roof(b,z0,z1,-q,-p,eave,pit,over,snow,M=np.array([[0,0,-1],[0,1,0],[1,0,0.]]),seed=seed,detail=d,end=(0,1))

def dormer(b,eave,front,d):
    pitch=math.atan(.484)
    y=eave+2.145
    z=front-.13
    w=Facade(b,(-1.68,z),(1.68,z),d)
    w.rect(0,w.L,eave,y,0,PL)
    for x in (.946,2.414):w.bay(x,eave+.97,.986,1.038,WDARK)
    gable(b,-1.68,1.68,z,y,pitch,PL)
    for x in (-1.68,1.68):
        a,end=(0,z) if x<0 else (z,0)
        Wall(b,(x,a),(x,end),d).rect(0,z,eave,y,0,PL)
    roofz(b,-1.68,1.68,-.58,z,y,pitch,d,5,.408,.366)

def loggia(w,y,depth,glass):
    """The terrace boards cant outwards below a continuous snowy rail."""
    left,right=.124,w.L-.124
    span=(right-left)/3
    steel=(.45,.53,.58)
    if w.d:
        w.rect(0,w.L,y-.19,y,depth,CONC)
    else:
        w.bar(0,w.L,y-.19,y,0,depth,CONC,skip='back left right')
    for i in range(3):
        a,b=left+i*span,left+(i+1)*span
        lo,hi=y+.094,y+.894
        face=[w.p(a,lo,depth-.35),w.p(b,lo,depth-.35),w.p(b,hi,depth-.062),w.p(a,hi,depth-.062)]
        if glass:
            # One uninterrupted blue-tinted section between the muntins.
            w.b.poly(face,[(.16,.27),(.414,.27),(.414,.56),(.16,.56)],WDARK,(.74,.94,1))
        else:
            w.b.poly(face,[(0,0),(.88,0),(.88,.28),(0,.28)],LIGHTW,(.90,.82,.778))
        if w.d:continue
        w.b.poly(face[::-1],[(0,0),(1,0),(1,.31),(0,.31)],PL,DARK)
        for t in ((.5,1) if glass else (1,)):
            x=a+(b-a)*t
            brace(w.b,w.p(x,y+.018,depth-.35),w.p(x,y+.965,depth-.025),.036,METAL)
    if w.d:
        w.rect(left,right,y+.893,y+.995,depth,METAL,steel)
        w.rect(left,right,y+.995,y+1.106,depth+.019,SNOW)
    else:
        w.bar(left,right,y+.87,y+.991,depth-.131,depth+.027,METAL,steel,skip='left right')
        rows=[]
        for x in np.linspace(left,right,9):
            level=y+1.106+.022*math.sin(1.82*x+4*y)
            rows.append([w.p(x,y+.991,depth-.120),w.p(x,level,depth-.081),
                         w.p(x,level+.012,depth+.026),w.p(x,y+.986,depth+.049)])
        w.b.slab(rows)

def residence(d=0):
    """Stepped apartment lodge with larch loggias and an exposed concrete frame."""
    b=B()
    g=np.random.default_rng(38)
    first,storey=2.924,2.822
    front,back=5.946,-5.868
    wing=first+4*storey
    concrete=(.827,.865,.896)
    wood=(.83,.77,.71)
    def light(door=False):
        lit=g.random()<.258
        return (DLIT if lit else DDARK) if door else (WLIT if lit else WDARK)

    for x0,x1,count in [(-12,-4,4),(-4,4,5),(4,12,4)]:
        height=first+count*storey
        center=count==5
        for sign in (-1,1):
            terrace=sign>0 or center
            z=front if sign>0 else back
            w=Facade(b,(x0 if sign>0 else x1,z),(x1 if sign>0 else x0,z),d)
            w.rect(0,w.L,-5.7,first,0,STONE)
            w.rect(0,w.L,first,height,0,PL if terrace else CONC,wood if terrace else concrete)
            bay=w.L/3
            depth=1.55 if center else 1.389
            for i in range(3):
                x=(i+.5)*bay
                if sign>0:
                    tile=(DDARK,DLIT,DDARK)[i] if center else (WDARK,SHOP,WDARK)[i]
                    if tile==WDARK:w.bay(x,.724,1.70,1.584,tile)
                    else:w.bay(x,.067,2.08,2.37,tile)
                else:w.bay(x,.886,1.338,1.284,WDARK)
            for level in range(count):
                y=first+level*storey
                for i in range(3):
                    x=(i+.5)*bay
                    if terrace:w.bay(x,y+.075,2.102,2.26,light(True))
                    else:w.bay(x,y+.769,1.65,1.398,light())
                if terrace:loggia(w,y,depth,center)
                elif not d:w.bar(0,w.L,y-.11,y+.014,0,.136,BEAM)
            if terrace:
                for x in (.064,w.L-.064):
                    w.bar(x-.064,x+.064,-1.7,height-.089,0,depth+.021,CONC,concrete,skip='back top bottom')
                # The timber fins screen neighbouring terraces.
                for x in (bay,w.L-bay):
                    if d:w.rect(x-.069,x+.069,first,height-.089,.51,BEAM)
                    else:w.bar(x-.061,x+.061,first,height-.089,0,.82,PL,skip='back top bottom')
            if sign>0 and not center:w.terrace()
            if center and sign>0:
                w.steps(.175,w.L-.175,1.584)
                roofcap(b,x0+.125,x1-.125,front+.916,front+2.546,first-.04,.284,d,3)
                if not d:
                    for side in (-1,1):
                        x=w.L/2+side*2.88
                        w.bar(x-.082,x+.082,-1.64,1.52,2.03,2.19,METAL,skip='top bottom')
                        for slope in (-1,1):brace(b,w.p(x,1.39,2.11),w.p(x+.587*slope,first-.39,2.11),.072,METAL)
                        lantern(w,w.L/2+side*1.372,2.242)
            if not terrace and not d:
                for x in (.249,bay,2*bay,w.L-.249):
                    brace(b,w.p(x,height-1.071,.058),w.p(x,height-.38,1.24),.106)
        roofcap(b,x0-.237,x1+.237,-7.568,7.757,height,.639,d,x0)

    # End walls and the stairwell rising above the two lower roofs.
    middle=wing+storey
    for side in (-1,1):
        a,end=(front,back) if side>0 else (back,front)
        w=Facade(b,(side*12,a),(side*12,end),d)
        w.rect(0,w.L,-5.7,first,0,STONE)
        w.rect(0,w.L,first,wing,0,CONC,concrete)
        w.bar(4.198,7.616,-1.32,wing-.25,0,.117,PL,wood)
        strip=Facade(b,w.p(4.198,0,.117)[[0,2]],w.p(7.616,0,.117)[[0,2]],d)
        for i in range(4):
            y=first+i*storey
            strip.bay(strip.L/2,y+.051,1.542,1.534,light())
            for x in (2.18,w.L-2.18):w.bay(x,y+.778,1.83,1.489,light())
        for x in (2.18,w.L-2.18):w.bay(x,.948,1.39,1.18,WDARK)
        if not d:
            for x in (4.208,7.606):w.bar(x-.067,x+.067,-1.36,wing-.34,.11,.21,METAL)
        attic=Facade(b,(side*4,a),(side*4,end),d)
        attic.rect(0,attic.L,wing,middle,0,PL)
        for x in (2.31,5.91,9.52):attic.bay(x,wing+1.013,1.387,1.038,WDARK)

    # A low stair enclosure and a pair of flues on the sheltered roof.
    b.box((-.25,middle+1.06,-1.28),(2.02,1.091,1.61),PL,skip='bottom top')
    roofcap(b,-2.54,2.04,-3.16,.627,middle+2.227,.483,d,9)
    if not d:
        for i in range(5):b.box((.10,middle+1.021+.153*i,.382),(.97,.053,.138),METAL,skip='back')
    for x in (-8.85,-7.829):chimney(b,x,wing+.54,-3.794,1.04,.299)
    return b

def roofcap(b,x0,x1,z0,z1,y,snow,d,seed):
    """Continuous snow on a rectangular terrace roof with a rolled edge."""
    b.box(((x0+x1)/2,y-.15,(z0+z1)/2),((x1-x0)/2,.20,(z1-z0)/2),BEAM,skip='top bottom')
    b.rect((x0,y-.35,z0),(x1-x0,0,0),(0,0,z1-z0),PL,DARK,fit=True)
    def axis(a,end):
        span=end-a
        lip=min(.104,span*.061)
        edge=[(.015,-.03),(-lip,.61)] if d else [(.015,-.03),(-lip,.39),(-lip*.57,.817)]
        count=1 if d else max(1,round(span/1.49))
        return ([(a+x,h) for x,h in edge]+
                [(v,1.089) for v in np.linspace(a+.385,end-.385,count+1)]+
                [(end-x,h) for x,h in edge[::-1]])
    rows=[]
    for x,hx in axis(x0,x1):
        row=[]
        for z,hz in axis(z0,z1):
            drift=float(vnoise(np.array([x*.46,z*.43,seed*1.])))
            row.append((x,y+snow*min(hx,hz)*(1+.173*drift),z))
        rows.append(row)
    b.slab(rows)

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
