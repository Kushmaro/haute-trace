"""Texture sheets: a 4x4 building sheet (each cell 3 m wide) and tileable ground textures."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
from glazing import room
fresh(1,(64,64)); N=512; V_,U_=np.mgrid[0:N,0:N]; u=(U_+.5)/N; v=(V_+.5)/N; z0=np.zeros((N,N))
P3=lambda a,b,s=0:np.stack([u*a,v*b,z0+s*7.3],-1)
C=srgb; mix=lambda a,b,m:a*(1-m[...,None])+b*m[...,None]
def nrm(h,mm=3.0/N,wrap=False,k=1.):
    r=lambda a,s,x:np.roll(a,s,x); gx=(r(h,-1,1)-r(h,1,1))/(2*mm); gy=(r(h,-1,0)-r(h,1,0))/(2*mm)
    if not wrap: gx[:,[0,-1]]=0; gy[[0,-1]]=0
    n=np.dstack([-gx*k,-gy*k,np.ones_like(h)]); return n/np.linalg.norm(n,axis=-1,keepdims=True)
def boards(n,base,seed,horiz=False,gap=.024,vary=.33):
    """Split larch, with grain curving around the knots in each board."""
    a,b=(v,u) if horiz else (u,v)
    i=np.floor(a*n).astype(int); x=a*n-i
    rng=np.random.default_rng(seed)
    tone=rng.uniform(1-vary,1+vary*.6,n)[i]
    age=rng.uniform(0,.34,n)[i]
    # Three locations down a plank, with different ring axes and sizes.
    j=np.floor(3*b).astype(int)
    dx=x-rng.uniform(.17,.83,(n,3))[i,j]
    dy=(3*b-j-rng.uniform(.18,.82,(n,3))[i,j])*n/3
    r=np.hypot(dx,.62*dy)/rng.uniform(.65,1.1,(n,3))[i,j]
    grain=x+.24*np.sign(dx)*np.exp(-9*r*r)+.062*vnoise(P3(3 if horiz else n, n if horiz else 3),seed+11)
    q=np.stack([grain*6.2,b*4.5+i*2.7,i*1.7],-1)
    streak=fbm(q,3,seed)
    ring=np.sin(92*grain+6*streak+7*b)
    knot=sst(.14,.059,r)
    edge=sst(.002,gap*1.65,np.minimum(x,1-x))
    c=C(base)*(tone*(1+.18*streak+.088*ring-.47*knot))[...,None]
    c=mix(c,C(0xb9ac9c),age*(.57+.14*streak))
    pin=np.hypot((x-.221)*3/n,np.abs(b-.5)*3-1.29)
    nail=sst(.009,.004,pin)
    c*=(.20+.80*edge-.37*nail)[...,None]
    h=.005*(tone-1)-.008*(1-edge)+.00092*streak-.0018*knot
    return c,h

def stone_(seed,rows=15):
    """Hand-laid schist, random courses, battered corners and lime mortar."""
    g=np.random.default_rng(seed)
    def spacing(n,shape=()):
        d=np.cumsum(g.uniform(.5,1.55,(*shape,n)),axis=-1)
        return d/d[...,-1:]
    # The long joints meander gently. Short joints are tilted further
    # and break out where the mason cut the corner off a slab.
    grit=fbm(P3(74,86),3,seed)
    band=fbm(P3(13,42),3,seed+7)
    levels=np.r_[0,spacing(rows)]
    y=v+.0058*vnoise(P3(8,7),seed)+.0018*grit
    i=np.clip(np.searchsorted(levels,y)-1,0,rows-1)
    yy=y-levels[i]
    dy=np.minimum(yy,levels[i+1]-y)
    x=u+.007*band+.0014*grit+yy*g.uniform(-.31,.27,rows)[i]
    cols=7
    widths=np.c_[np.zeros(rows),spacing(cols,(rows,))]
    j=np.clip((x[...,None]>=widths[i]).sum(-1)-1,0,cols-1)
    dx=np.minimum(x-widths[i,j],widths[i,j+1]-x)
    stone=lambda a,b:g.uniform(a,b,(rows,cols))[i,j]
    split=(widths[i,j+1]-widths[i,j]>.14)&(stone(0,1)<.47)
    splitX=np.abs(x-widths[i,j]-stone(.37,.65)*(widths[i,j+1]-widths[i,j]))
    dx=np.where(split,np.minimum(dx,splitX),dx)
    edge=np.minimum(np.minimum(dx,dy),.71*(dx+dy)-stone(.002,.011))
    depth=sst(-.0008,.0048,edge)
    seam=sst(.001,.009,edge)
    palette=np.array([C(t) for t in (0x9d9586,0x847b6f,0x726f6d,0x8c8173,0x9a927f,0x857867)])
    shade=palette[g.integers(len(palette),size=(rows,cols))[i,j]]
    tone=stone(.63,1.20)
    feldspar=sst(.54,1.,band+.57*grit)
    bed=np.sin(562*yy+2*band+3*grit)
    c=shade*(tone*(1+.16*band+.14*grit+.073*bed))[...,None]
    c=mix(c,C(0xc4bda9),.28*feldspar)
    c=mix(C(0x655f56)*(1+.18*grit)[...,None],c,depth)
    c*=(.71+.29*seam)[...,None]
    h=.011*depth+.004*seam+.014*(tone-1)+.0032*band+.0011*grit
    return c,h

def glazing(kind,lit,seed):
    """Weathered frames and warm interiors behind the glazing mask."""
    behind=room(kind,lit,N)
    door=kind=='door'; cafe=kind=='shop'
    x=np.abs(u-.5)
    frame,grain=boards(7,0x68462f,seed,gap=.008,vary=.13)
    # Continuous glazing bead around the perimeter of each individual pane.
    bottom=.21 if door else .079
    edge=np.minimum.reduce([.434-x,x-.026,v-bottom,.945-v])
    if not door:
        line=.76 if cafe else .672
        edge=np.minimum(edge,np.abs(v-line)-.009)
    if cafe:frame*=.42
    reveal=sst(-.012,.003,edge)
    trim=sst(.018,.004,np.abs(edge+.015))
    c=frame*(1+.31*trim-.42*reveal)[...,None]
    h=.036+grain+.008*trim-.041*reveal
    # Reserve alpha .72 for actual panes. The game adds the exterior
    # reflection here, leaving hardware, sills and muntins matte.
    glass=edge>0
    sky=sst(.23,.94,v+.17*(u-.5)+.046*vnoise(P3(6,5),seed))
    ridge=.46+.08*np.sin(u*7.4+seed)+.064*vnoise(P3(24,7),seed+1)
    day=mix(C(0x263344),C(0x8db0d1),sky)
    day*=1-.43*sst(.017,-.008,v-ridge)[...,None]
    # Moisture gathers in a soft rim above the sill.
    frost=sst(.028,.004,edge)*sst(.34,.06,v)
    day*=1+.044*fbm(P3(55,7),2,seed)[...,None]
    shade=.42+.58*sst(0,.046,edge)
    clear=behind*(.87 if lit else .27)+day*(.071 if lit else .60)+frost[...,None]*.086
    c[glass]=clear[glass]*shade[glass,None]
    if door:
        planks,cut=boards(9,0x593824,seed+7,vary=.15)
        knee=(x<.423)&(x>.035)&(v>.042)&(v<bottom-.024)
        c[knee]=planks[knee];h[knee]=.018+cut[knee]
    if cafe or door:
        steel=((x<.046)&(x>.036)&(v>.355)&(v<.55))|((x<.049)&(x>.015)&(np.abs(np.abs(v-.452)-.095)<.007))
        c[steel]=C(0xd0b184)
        h[steel]=.055
        glass&=~steel
    else:
        frost=.083+.014*vnoise(P3(13,10),seed+2)+.034*sst(.29,.44,x)
        caught=(v<frost)&(v>.056)&(x<.452)
        c[caught]=C(0xd3dfeb)
        h[caught]=.049
        glass&=~caught
    return c,h,np.where(glass,.72,1.)

def plain(base,seed,amp=.08,hh=.004):
    body=fbm(P3(8,7),3,seed)
    grains=fbm(P3(85,101),2,seed+1)
    drip=fbm(P3(37,3),3,seed+3)
    c=C(base)*(1+amp*body+.035*grains-.068*drip*sst(.2,1,v))[...,None]
    h=hh*body+.0007*grains
    if seed==13:
        # Impressions of cast concrete formwork and recessed tie holes.
        x=(u*2)%1; y=v
        joint=sst(.005,.001,np.minimum.reduce([x,1-x,y,1-y]))
        rim=np.hypot((np.abs(x-.5)-.38)*.5,np.abs(y-.5)-.424)
        tie=sst(.011,.005,rim)
        c*=(1-.31*joint-.64*tie)[...,None]
        h-=.005*joint+.008*tie
    return c,h

def snowt(seed):
    snow=fbm(P3(4,4),4,seed)
    ice=fbm(P3(21,27),2,seed+1)
    return C(0xf1f6fc)*(1+.02*snow+.014*ice)[...,None],.017*snow+.0018*ice

def carved():
    # A line of sawn balusters, with warm bevels visible around each cut.
    c,h=boards(9,0x78513a,31,vary=.25)
    f=np.abs((u*9)%1-.5)
    y=v-.5
    width=.411-.056*np.cos(6*math.pi*y)-.088*sst(.15,.26,np.abs(y))
    profile=width-f
    diamond=f+2.5*np.abs(y-.005)-.127
    cut=np.maximum(np.minimum(profile,diamond),np.abs(y)-.38)
    edge=sst(0,.044,cut)
    c*=(.58+.42*edge)[...,None]
    h+=.008*edge
    rails=np.minimum(v,1-v)<.081
    c[rails]*=.64
    pin=((f-.18)**2+(2.6*(np.abs(y)-.44))**2)<.028**2
    c[pin]=C(0x332e27)
    return c,h,(cut>0).astype(float)

def shutter(seed):
    c,h=boards(5,0xc0bbb3,seed,gap=.027,vary=.14)
    # Dark iron strap hinges over pale slats, tinted per building.
    y=np.abs(np.abs(v-.5)-.31)
    strap=(y<.014)&(u<.91)
    strap|=((u-.90)**2+(y*2.5)**2<.041**2)|((u<.069)&(y<.046))
    c[strap]=C(0x443b32)
    h[strap]+=.007
    studs=(np.minimum(np.abs(u-.16),np.abs(u-.78))**2+(y*2.5)**2<.017**2)
    c[studs]=C(0xb2a687)
    h[studs]+=.004
    diamond=np.abs(u-.5)+np.abs(v-.66)*2.5
    c[diamond<.135]=C(0x221f1c)
    h[diamond<.135]-=.019
    return c,h

def slate(seed):
    rows=11; i=np.floor(v*rows); f=v*rows-i; off=(i%2)*.5; j=np.floor(u*9+off); g=np.random.default_rng(seed); t=g.uniform(.65,1.2,(rows+1,11)); tt=t[i.astype(int),j.astype(int)%11]; fx=(u*9+off)-j; e=np.minimum(np.minimum(fx,1-fx)*1.2,f); return C(0x5c5f66)*(tt*(1+.25*fbm(P3(18,18),2,seed))*(.35+.65*sst(0,.09,e)))[...,None],.02*(1-f)*sst(0,.09,e)
def lamp(seed): c,h=plain(0x2b3038,seed,.05,.001); return c,h
# Each row matches the panel IDs in build.py and dist/facade.js.
cells=[
    boards(15,0x80563b,1), boards(10,0x553727,2,True,.05), stone_(3), plain(0xd3c7b1,4),
    snowt(5), slate(6), glazing('window',True,7), glazing('window',False,8),
    glazing('door',True,9), glazing('door',False,10), carved(), boards(13,0x996c49,12),
    plain(0xa9a7a2,13,.10), glazing('shop',True,14), shutter(15), lamp(16)
]
A=np.zeros((N*4,N*4,3));Nm=np.zeros((N*4,N*4,3));Al=np.ones((N*4,N*4))
for i,t in enumerate(cells):
    y,x=(i//4)*N,(i%4)*N; A[y:y+N,x:x+N]=t[0]; Nm[y:y+N,x:x+N]=nrm(t[1])
    if len(t)>2: Al[y:y+N,x:x+N]=t[2]
savetex('buildings_color',A,False,Al); savetex('buildings_normal',Nm*.5+.5,True)
# ---- tileable ground, 1024 px
N=1024; V_,U_=np.mgrid[0:N,0:N]; u=(U_+.5)/N; v=(V_+.5)/N
def tn(k,o,seed):   # periodic fractal noise
    r=np.zeros((N,N)); g=np.random.default_rng(seed)
    for q in range(o):
        f=k*2**q; t=g.uniform(-1,1,(f,f)); x,y=u*f,v*f; i,j=np.floor(x).astype(int),np.floor(y).astype(int); a,b=x-i,y-j; a=a*a*(3-2*a); b=b*b*(3-2*b); w=lambda i,j:t[j%f,i%f]; r+=.5**q*((w(i,j)*(1-a)+w(i+1,j)*a)*(1-b)+(w(i,j+1)*(1-a)+w(i+1,j+1)*a)*b)
    return r
rg=lambda k,o,s:1-np.abs(tn(k,o,s))
# fractured cliff over 24 m, strata tilted
s=v*7+u*1.0*2+.55*tn(4,4,11); k=np.floor(s); fr=s-k; st=np.sin((k%7)*12.9)*.5+.5; j=rg(7,4,12)**9; h=1.3*st+.9*fr**2+1.6*tn(5,6,13)-1.1*j
cr=srgb(0x4f5054)*(1-st[...,None])+srgb(0x7b756e)*st[...,None]; cr=cr*(1+.45*tn(10,6,14)-.45*j)[...,None]; ir=sst(.1,.7,tn(3,4,15))[...,None]*.35; cr=cr*(1-ir)+srgb(0x866c50)*ir
n=nrm(h,24/N,True); led=sst(.25,.7,n[...,1]*1.0+.35*tn(16,4,16))[...,None]; cr=np.clip(cr,.01,1)*(1-led)+srgb(0xf1f6fc)*led; savetex('cliff_color',cr); savetex('cliff_normal',n*.5+.5,True); print('TILES')
