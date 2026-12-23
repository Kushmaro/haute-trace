"""Powder flipbooks: advect flakes through swirling air, splat into a volume, light it from above. 4x4 frames each."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
fresh(1,(64,64)); G=112; Q=256
def curl(p,t,s=1.):
    e=.05; f=lambda q,k:vnoise(q*3.1*s+np.array([0,-t*.6,k*9.]),k)+.5*vnoise(q*7.3*s+np.array([0,-t,k*5.]),k+3)
    d=lambda k,a:(f(p+np.eye(3)[a]*e,k)-f(p-np.eye(3)[a]*e,k))/(2*e)
    return np.stack([d(2,1)-d(1,2),d(0,2)-d(2,0),d(1,0)-d(0,1)],-1)
def shade(p,w,fine):
    i=np.clip(((p+1)/2*G),0,G-1).astype(int); D=np.bincount(i[:,0]*G*G+i[:,1]*G+i[:,2],w,G**3).reshape(G,G,G).astype(np.float32)
    for ax_ in range(3): D=(np.roll(D,1,ax_)+2*D+np.roll(D,-1,ax_))/4
    D*=G**3/8e5/6; light=np.exp(-np.cumsum(D[:,::-1],1)[:,::-1]*.11-np.cumsum(D,0)*.05); a=1-np.exp(-D*.16); T=np.cumprod(1-a+1e-6,2); T=np.dstack([np.ones((G,G,1)),T[...,:-1]]); A=(a*T).sum(2); L=(a*T*light).sum(2)/np.maximum(A,1e-4)
    up=lambda M:np.array([np.interp(np.linspace(0,G-1,Q),range(G),c) for c in np.array([np.interp(np.linspace(0,G-1,Q),range(G),r) for r in M]).T]).T
    A,L=up(A).T,up(L).T; j=np.clip((fine+1)/2*Q,1,Q-2); K=np.zeros((Q,Q)); x,y=j[:,0].astype(int),j[:,1].astype(int); np.add.at(K,(y,x),1.); K=np.clip(K*.8+.3*(np.roll(K,1,0)+np.roll(K,1,1)+np.roll(K,-1,0)+np.roll(K,-1,1)),0,1)
    c=srgb(0x8fb0dc)*(1-np.clip(L*1.25,0,1)[...,None])+srgb(0xffffff)*np.clip(L*1.25,0,1)[...,None]; al=np.clip(A,0,1); c=c*(1-K[...,None])+srgb(0xffffff)*K[...,None]; al=np.maximum(al,K*.95); v,u=np.mgrid[0:Q,0:Q]/(Q-1)*2-1; ed=np.minimum(sst(1,.86,np.abs(u)),sst(1,.86,np.abs(v))); return c,al*ed
def book(name,init,vel,g,drag,sw,n=90000,nf=2600,dt=.030):
    r=np.random.default_rng(3); m=n+nf; age0=r.uniform(-.0,.0,m); p=init(r,m); v=vel(r,m,p); C_=np.zeros((Q*4,Q*4,3)); A=np.zeros((Q*4,Q*4))
    for f in range(16):
        c,a=shade(p[:n],np.ones(n)*(1-f/16)**1.1*1.0,p[n:][r.random(nf)<(1-f/17)]); y,x=3-f//4,f%4; C_[y*Q:(y+1)*Q,x*Q:(x+1)*Q]=c; A[y*Q:(y+1)*Q,x*Q:(x+1)*Q]=a*min(1,(16-f)/5)
        for _ in range(2):
            s=sw*(.35+f/16); u=curl(p[:n],f*.12)*s; v[:n]+=(u-v[:n])*(1-math.exp(-drag*dt)); v[n:]*=math.exp(-drag*.25*dt); v[:n,1]-=g*.25*dt; v[n:,1]-=g*dt; p=p+v*dt
    savetex(name,C_,False,A); print('BOOK',name,flush=True)
if sys.argv[-1]=='puff': book('spray_puff',lambda r,m:r.normal(size=(m,3))*.13+np.array([0,-.35,0]),lambda r,m,p:p*5.0*r.uniform(.3,1.4,(m,1))+np.array([0,1.3,0])+r.normal(size=(m,3))*.35,2.2,3.0,.42)
else:
    def vel(r,m,p): a=r.beta(1.6,2.6,m)*1.35+.10; s=r.uniform(.5,3.9,m)*(.65+.5*r.random(m)); return np.stack([np.cos(a)*s,np.sin(a)*s,r.normal(size=m)*.35],-1)
    book('spray_fan',lambda r,m:np.stack([-.86+.10*r.random(m),-.84+.05*r.random(m),r.normal(size=m)*.10],-1)+0,vel,4.6,1.5,.36)
