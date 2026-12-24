"""Bake two 4 x 4 snow flipbooks. Simulate, voxelise, then light the spray from above."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import *

fresh(1, (64,64))
G=208             # voxel grid
Q=256             # frame resolution
N=327680
fine=360
dt=.023

def wind_grid(t):
    # Curl of a moving, multi-scale vector potential. Splitting the coarse
    # rolls near the crest gives the powder a frayed leading edge.
    xyz=np.mgrid[-1:1:39j,-1:1:39j,-1:1:39j].transpose(1,2,3,0)
    def field(k):
        q=xyz+[.16*t,-.41*t,k*11]
        return vnoise(q*1.9,k)+.55*vnoise(q*4.6,k+3)+.27*vnoise(q*10,k+6)+.14*vnoise(q*16,k+9)
    x,y,z=(np.gradient(field(k)) for k in range(3))
    return np.stack((z[1]-y[2], x[2]-z[0], y[0]-x[1]),-1).astype(np.float32)

def velocity(field,p):
    d=np.clip((p+1)*19,0,37.999)
    i=d.astype(np.int32)
    k=i[:,0]*39*39+i[:,1]*39+i[:,2]
    dx,dy,dz=np.moveaxis(d-i,1,0)[:,:,None]
    f=field.reshape(-1,3)
    def corner(z):
        a,b=k+z,k+z+39
        return (f[a]*(1-dy)+f[b]*dy)*(1-dx)+(f[a+39*39]*(1-dy)+f[b+39*39]*dy)*dx
    return corner(0)*(1-dz)+corner(1)*dz

def light(p,amount,crystals):
    vox=((p+1)*(.5*G)).astype(np.int32)
    i=vox[(vox.min(1)>=0)&(vox.max(1)<G)]
    d=np.bincount(i[:,0]*G*G+i[:,1]*G+i[:,2],minlength=G**3).reshape(G,G,G).astype(np.float32)
    d*=amount*G*G/(N*4)
    for axis in (0,1,2):
        d=(np.roll(d,1,axis)+2*d+np.roll(d,-1,axis))*.25

    # Integrate incident and eye-path transmission separately. Backlit
    # curls are bright against the dense, sky-lit body of the sheet.
    vertical=np.cumsum(d[:,::-1],1)[:,::-1]
    direct=np.exp(-.85*vertical-.42*np.cumsum(d,0))
    transmission=np.exp(-np.cumsum(d,2))
    alpha=1-transmission[:,:,-1]
    exposed=(direct*(np.exp(d)-1)*transmission).sum(2)/np.maximum(alpha,1e-5)
    def upscale(a):
        u=np.linspace(0,G-1,Q)
        rows=lambda m:np.array([np.interp(u,range(G),r) for r in m])
        return rows(rows(a).T)
    alpha,exposed=upscale(alpha),upscale(exposed)
    c=srgb(0x35527b)+(srgb(0xffffff)-srgb(0x35527b))*np.clip(exposed*1.05,0,1)[...,None]

    # Large clumps are separate ballistic particles in the game. Keep
    # just the fine, coherent sparks breaking away from the simulated veil.
    glint=np.zeros((Q,Q))
    x,y=np.clip((crystals[:,:2]+1)*Q/2,1,Q-2).astype(int).T
    np.add.at(glint,(y,x),.36)
    glint=np.minimum(1,glint+.23*(np.roll(glint,-1,0)+np.roll(glint,1,1)))
    c+=(1-c)*glint[...,None]
    v,u=np.mgrid[0:Q,0:Q]/(Q-1)*2-1
    edge=sst(.985,.81,np.maximum(abs(u),abs(v)))
    return c,np.maximum(alpha,glint)*edge

def book(fan):
    r=np.random.default_rng(42)
    family=32
    m=N//family+fine
    if fan:
        # Splintering edge. A few faster streamers cross the main fan.
        p=r.normal(size=(m,3))*[.029,.017,.067]+[-.81,-.83,0]
        angle=np.linspace(.13,1.31,26)+r.normal(size=26)*.033
        group=r.integers(len(angle),size=m)
        a=angle[group]+r.normal(size=m)*.043
        # Momentum is predominantly lateral. The denser low sheet
        # carries furthest, high splinters lose speed as they break up.
        jets=4.1*np.cos(angle)**.71+r.uniform(-.57,.48,len(angle))
        speed=jets[group]*r.uniform(.57,1.13,m)+r.normal(size=m)*.19
        v=np.stack([np.cos(a)*speed,np.sin(a)*speed,r.normal(size=m)*.41],-1)
        gravity,drag,power=2.62,1.46,4.07
    else:
        knots=r.normal(size=(28,3))*[.129,.097,.083]
        p=knots[r.integers(len(knots),size=m)]+r.normal(size=(m,3))*.026
        v=p*r.uniform(4.4,6.81,(m,1))+r.normal(size=(m,3))*.19+[0,1.24,0]
        p[:,1]-=.34
        gravity,drag,power=1.75,2.77,4.46
    # Bunched snow splits into many small clusters. The members of a
    # cluster share a launch vector, then drift apart as they settle.
    def shatter(q,spread):
        family_cloud=q[:-fine].repeat(family,axis=0)
        family_cloud+=r.normal(size=family_cloud.shape)*spread
        return np.vstack((family_cloud,q[-fine:]))
    p=shatter(p,.006 if fan else .009)
    v=shatter(v,.029 if fan else .036)
    C=np.empty((Q*4,Q*4,3))
    A=np.empty((Q*4,Q*4))
    for f in range(16):
        t=f/16
        c,a=light(p[:N],(.45 if fan else .54)*(1-t)**.67,p[N:][r.random(fine)>t])
        y,x=3-f//4,f%4
        C[y*Q:(y+1)*Q,x*Q:(x+1)*Q]=c
        A[y*Q:(y+1)*Q,x*Q:(x+1)*Q]=a*sst(1,.75,t)
        vel=wind_grid(t)
        for _ in range(2):
            u=velocity(vel,p[:N])*power*(1.18+t)
            v[:N]+=(u-v[:N])*(1-math.exp(-drag*dt))
            v[N:]*=math.exp(-drag*.46*dt)
            v[:N,1]-=gravity*dt
            v[N:,1]-=gravity*1.7*dt
            p+=v*dt
    name='spray_fan' if fan else 'spray_puff'
    savetex(name,C,False,A)
    print('BOOK',name,flush=True)

book(sys.argv[-1]=='fan')
