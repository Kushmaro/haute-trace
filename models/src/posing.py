"""Linear blend skinning from the game's pose() output: the same maths the game would run."""
from lib import *
PO=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'poses.json')))
def frames(kind,name):
    M={k:np.array(v).reshape(4,4).T for k,v in PO[kind][name].items()}; T=M['torso']; o={'T':T,'H':M['head'],'M':M}
    for s,g in(('L',-1),('R',1)):
        o['hip'+s]=T[:3,:3]@np.array([.109*g,0,0])+T[:3,3]; o['sho'+s]=T[:3,:3]@np.array([.218*g,.437,0])+T[:3,3]
        for a,b in(('knee','thigh'),('ank','shin'),('elb','sleeve'),('hand','glove')): o[a+s]=M[b+s][:3,3]
        o['gear'+s]=M['board'] if kind=='board' else M['ski'+s]
        o['pdir'+s]=M['pole'+s][:3,1] if kind=='ski' else None; o['pole'+s]=M['pole'+s] if kind=='ski' else None
    return o
u=lambda v:v/np.linalg.norm(v)
def minrot(a,b):
    a,b=u(a),u(b); v=np.cross(a,b); c=a@b
    if c<-.9999: return -np.eye(3)
    K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]); return np.eye(3)+K+K@K/(1+c)
def about(R,p0,p1): return mat(R,p1-R@p0)
def bones(kind,name):
    A,B=frames('ski','rest'),frames(kind,name); D={}; rot=B['T'][:3,:3]@A['T'][:3,:3].T
    D['torso']=B['T']@np.linalg.inv(A['T']); D['head']=B['H']@np.linalg.inv(A['H'])
    for s in 'LR':
        Ru=minrot(rot@(A['elb'+s]-A['sho'+s]),B['elb'+s]-B['sho'+s])@rot; D['arm'+s]=about(Ru,A['sho'+s],B['sho'+s])
        Rf=minrot(Ru@(A['hand'+s]-A['elb'+s]),B['hand'+s]-B['elb'+s])@Ru; D['fore'+s]=about(Rf,A['elb'+s],B['elb'+s])
        Rh=Rf
        if kind=='ski': Rh=minrot(Rf@u(A['pdir'+s]),u(B['pdir'+s]))@Rf
        D['hand'+s]=about(Rh,A['hand'+s],B['hand'+s])
        # legs: align the knee's bend direction so knee patches face forwards
        d0,d1=u(A['knee'+s]-A['hip'+s]),u(B['knee'+s]-B['hip'+s]); R=minrot(rot@d0,d1)@rot
        bend=lambda F:(lambda ax_,k:u(k-ax_*(k@ax_)))(u(F['hip'+s]-F['ank'+s]),F['knee'+s]-(F['hip'+s]+F['ank'+s])/2)
        b0,b1=R@bend(A),bend(B); b0,b1=u(b0-d1*(b0@d1)),u(b1-d1*(b1@d1)); an=math.atan2(np.cross(b0,b1)@d1,b0@b1)
        K=np.array([[0,-d1[2],d1[1]],[d1[2],0,-d1[0]],[-d1[1],d1[0],0]]); R=(np.eye(3)+math.sin(an)*K+(1-math.cos(an))*K@K)@R
        D['thigh'+s]=about(R,A['hip'+s],B['hip'+s]); Rs=minrot(R@(A['ank'+s]-A['knee'+s]),B['ank'+s]-B['knee'+s])@R; D['shin'+s]=about(Rs,A['knee'+s],B['knee'+s])
        if kind=='ski':
            D['gear'+s]=B['gear'+s]@np.linalg.inv(A['gear'+s]); a,b=A['pole'+s].copy(),B['pole'+s].copy()
            for m in(a,b): m[:3,1]=u(m[:3,1])
            R=minrot(a[:3,1],b[:3,1]); D['pole'+s]=about(R,A['hand'+s],B['hand'+s])
        else: D['gear'+s]=B['gear'+s]
    return D
def load(kind,lod=0):
    n='rider_'+kind+(f'_lod{lod}' if lod else '')
    with bpy.data.libraries.load(out('blend','rider_'+kind+'.blend')) as (a,b): b.objects=[n]
    ob=b.objects[0]; bpy.context.collection.objects.link(ob)
    for m in list(ob.modifiers): ob.modifiers.remove(m)
    ob.parent=None; return ob
def pose(ob,kind,name):
    D=bones(kind,name); v=coords(ob); N=len(v); w=np.zeros((N,16)); gn=[g.name for g in ob.vertex_groups]
    for i,x in enumerate(ob.data.vertices):
        for g in x.groups: w[i,g.group]=g.weight
    w/=w.sum(1,keepdims=True); vh=np.c_[v,np.ones(N)]; r=np.zeros((N,3))
    for j,n in enumerate(gn):
        if w[:,j].any(): r+=w[:,j:j+1]*(vh@D[n].T)[:,:3]
    setcoords(ob,r); return ob
