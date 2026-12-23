"""Texture sheets: a 4x4 building sheet (each cell 3 m wide) and tileable ground textures."""
import sys,os; sys.path.insert(0,os.path.dirname(__file__))
from lib import *
fresh(1,(64,64)); N=512; V_,U_=np.mgrid[0:N,0:N]; u=(U_+.5)/N; v=(V_+.5)/N; z0=np.zeros((N,N))
P3=lambda a,b,s=0:np.stack([u*a,v*b,z0+s*7.3],-1)
C=srgb; mix=lambda a,b,m:a*(1-m[...,None])+b*m[...,None]
def nrm(h,mm=3.0/N,wrap=False,k=1.):
    r=lambda a,s,x:np.roll(a,s,x); gx=(r(h,-1,1)-r(h,1,1))/(2*mm); gy=(r(h,-1,0)-r(h,1,0))/(2*mm)
    if not wrap: gx[:,[0,-1]]=0; gy[[0,-1]]=0
    n=np.dstack([-gx*k,-gy*k,np.ones_like(h)]); return n/np.linalg.norm(n,axis=-1,keepdims=True)
def boards(n,base,seed,horiz=False,gap=.03,vary=.35):
    a,b=(v,u) if horiz else (u,v); i=np.floor(a*n); f=a*n-i; g=np.random.default_rng(seed); t=g.uniform(1-vary,1+vary*.6,n)[i.astype(int)]; hue=g.uniform(-.06,.06,n)[i.astype(int)]
    q=np.stack([a*n*3.1,b*4+i*3.7,i*1.7],-1); gr=fbm(q*np.array([3.,1.,1]),3,seed)
    c=C(base)*(t*(1+.30*gr))[...,None]; c[...,0]*=1+hue; c[...,2]*=1-hue; kn=vnoise(np.stack([a*n*1.1,b*7,i],-1),seed+3)>.86; c[kn]*=.45
    e=np.minimum(f,1-f); c*=(.25+.75*sst(0,gap*1.6,e))[...,None]; w=sst(.35,.9,gr+.2)*.10; c=mix(c,C(0xc9c2b8),w)
    return c,-.012*(1-sst(0,gap*2,e))+.0025*gr+.004*(t-1)
def stone_(seed,rows=9):
    g=np.random.default_rng(seed); hs=np.cumsum(g.uniform(.7,1.35,rows)); hs/=hs[-1]; hs=np.r_[0,hs]; r=np.clip(np.searchsorted(hs,v+.008*vnoise(P3(9,9),seed),'right')-1,0,rows-1); fy=np.minimum(v-hs[r],hs[r+1]-v)
    c=np.zeros((N,N,3)); h=np.zeros((N,N))
    for k in range(rows):
        ws=np.cumsum(g.uniform(.6,1.7,int(g.integers(5,8)))); ws=np.r_[0,ws/ws[-1]]; m=r==k; uu=u+.010*vnoise(P3(11,11,1),seed+k); j=np.clip(np.searchsorted(ws,uu,'right')-1,0,len(ws)-2); fx=np.minimum(uu-ws[j],ws[j+1]-uu); e=np.minimum(fx,fy)
        tone=g.uniform(.6,1.25,len(ws))[j]; pal=np.array([C(0x8b8074),C(0x9c8f7c),C(0x75706c),C(0xa39a8d)])[g.integers(0,4,len(ws))[j]]; x=sst(.004,.016,e); n=fbm(P3(22,22,k),3,seed)
        cc=pal*(tone*(1+.35*n))[...,None]; cc=mix(np.broadcast_to(C(0x5d564e),cc.shape)*1.,cc,x); c[m]=cc[m]; hh=.05*x*(.7+.3*tone)+.012*n; h[m]=hh[m]
    return c,h
def window(lit,door,seed):
    g=np.random.default_rng(seed); fr=C(0x5b3a24); c=np.broadcast_to(fr,(N,N,3)).copy(); c*=(1+.25*fbm(P3(40,5),2,seed))[...,None]; h=np.full((N,N),.05)
    x=np.abs(u-.5); gl=(x>.045)&(x<.43)&(v>.07)&(v<.93); bars=((np.abs(v-.36)<.011)|(np.abs(v-.65)<.011)) if not door else (np.abs(v-.30)<.012)
    glass=gl&~bars; h[glass]=0
    if door: low=gl&(v<.30); pc,_=boards(9,0x6d4529,seed); c[low]=pc[low]; h[low]=.02; glass&=~low
    if lit:
        warm=mix(np.broadcast_to(C(0xffb054),c.shape),np.broadcast_to(C(0xffe2a6),c.shape),np.exp(-((u-.42)**2+(v-.62)**2)/.05)); warm=warm*(1+.10*vnoise(P3(5,5),seed))[...,None]; room=(vnoise(P3(3,3,2),seed)>.35)&(v<.55); warm[room]*=.62
        c[glass]=warm[glass]
    else:
        sk=mix(np.broadcast_to(C(0x1c2b3b),c.shape),np.broadcast_to(C(0x7fa2c4),c.shape),sst(.25,1.05,v+.35*(u-.5)+.10*vnoise(P3(2.5,2.5),seed))); hill=v<(.42+.10*np.sin(u*9+seed)+.05*np.sin(u*23)); sk[hill]=sk[hill]*.45+C(0x27333f)*.3; c[glass]=sk[glass]
    cu=glass&(x>.27+.035*np.sin(v*7)); fold=.75+.25*np.sin(u*230); c[cu]=(C(0xf1e3cc) if lit else C(0xb9b2a6))*fold[cu][:,None]*(.95 if lit else .55)
    sn=glass&(v<(.075 if not door else .30)+.035+.022*np.sin(u*11+seed)+.05*sst(.25,.43,x)); c[sn]=C(0xeef4fb); return c,h
def plain(base,seed,amp=.08,hh=.004): n=fbm(P3(7,7),4,seed); f=vnoise(P3(90,90),seed+1); st=fbm(np.stack([u*14,v*1.2,z0],-1),2,seed+2)*sst(.2,1,v)*.06; return C(base)*(1+amp*n+.04*f-st)[...,None],hh*n+.002*f
def snowt(seed): n=fbm(P3(4,4),3,seed); return C(0xf3f7fc)*(1+.03*n)[...,None],.03*n
def carved():
    c,h=boards(14,0x7a4a2b,31,gap=.05); f=(u*7)%1-.5; y=v-.5; a=np.ones((N,N)); hole=((np.abs(f)-.13)**2+((y-.06)*2.1)**2<.115**2)|((np.abs(f)*1.0+(-(y-.06)+.0)*1.5<.21)&(y<.06)&(y>-.09)&(np.abs(f)<.24)); slot=(np.abs(np.abs(f)-.5)<.035)&(np.abs(y)<.36); dia=np.abs(f)+np.abs(y+.27)*2.2<.10; dia|=np.abs(f)+np.abs(y-.33)*2.2<.10
    a[hole|slot|dia]=0; rail=(v>.93)|(v<.06); a[rail]=1; c[rail]*=.8; return c,h,a
def shop(seed): 
    c,h=window(True,False,seed); x=np.abs(((u*2)%1)-.5); fr=(x>.46)|(v<.16)|(v>.86)|(np.abs(v-.70)<.01); warm=mix(np.broadcast_to(C(0xffa64a),c.shape),np.broadcast_to(C(0xffe7b8),c.shape),np.exp(-((((u*2)%1)-.5)**2+(v-.6)**2)/.03)); c=warm.copy(); it=sst(-.1,.5,vnoise(P3(16,7,3),seed))*(v<.46); c*=(1-.38*it)[...,None]; sh=np.abs(v-.46)<.008; c[sh]=C(0x4a2f1f); w,_=boards(12,0x4b3223,seed); c[fr]=w[fr]; h=np.where(fr,.05,0.); return c,h
def slate(seed):
    rows=11; i=np.floor(v*rows); f=v*rows-i; off=(i%2)*.5; j=np.floor(u*9+off); g=np.random.default_rng(seed); t=g.uniform(.65,1.2,(rows+1,11)); tt=t[i.astype(int),j.astype(int)%11]; fx=(u*9+off)-j; e=np.minimum(np.minimum(fx,1-fx)*1.2,f); return C(0x5c5f66)*(tt*(1+.25*fbm(P3(18,18),2,seed))*(.35+.65*sst(0,.09,e)))[...,None],.02*(1-f)*sst(0,.09,e)
def lamp(seed): c,h=plain(0x2b3038,seed,.05,.001); return c,h
def shutter(seed):
    c,h=boards(5,0xb8b2a8,seed,gap=.02,vary=.12); r=(np.abs(v-.2)<.035)|(np.abs(v-.8)<.035); c[r]*=.8; h=h+np.where(r,.02,0); hx=(u-.5)*3.2; hy=(v-.52)*6.; heart=(hx**2+(hy-np.sqrt(np.abs(hx))*.9)**2)<.16; c[heart]=.02; return c,h
cells=[boards(15,0x7d4a28,1),boards(10,0x5a3a26,2,True,.05),stone_(3),plain(0xd9cbb2,4),snowt(5),slate(6),window(True,False,7),window(False,False,8),window(True,True,9),window(False,True,10),carved(),boards(13,0xa9713f,12),plain(0xa9a7a2,13,.10),shop(14),shutter(15),lamp(16)]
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
# groomed corduroy over 3 m: 1024/3m; ridges every 6 cm run along V
r=u*50; saw=.5+.5*np.cos(2*np.pi*(r+.03*tn(6,3,1))); crumb=np.maximum(tn(64,3,2),0)**2; h=.011*saw**.8*(1-.55*np.clip(tn(5,3,3)*1.3,0,1))+.0035*crumb+.010*tn(4,3,4)
c=srgb(0xeef3fa)*(1+.05*(saw-.5)+.03*tn(8,4,5))[...,None]; savetex('snow_groomed_color',c); savetex('snow_groomed_normal',nrm(h,3/N,True)*.5+.5,True)
# wind-packed powder over 6 m: ripples and drifts
w=v*9+.9*tn(3,3,6)+.6*u*0; rip=(1-np.abs(((w)%1)*2-1)**1.6); h=.05*rip*np.clip(.5+tn(3,2,7),0,1)+.09*tn(3,4,8)+.006*tn(128,2,9)
c=srgb(0xf4f7fc)*(1+.035*tn(4,4,10))[...,None]; savetex('snow_powder_color',c); savetex('snow_powder_normal',nrm(h,6/N,True)*.5+.5,True)
# fractured cliff over 24 m, strata tilted
s=v*7+u*1.0*2+.55*tn(4,4,11); k=np.floor(s); fr=s-k; st=np.sin((k%7)*12.9)*.5+.5; j=rg(7,4,12)**9; h=1.3*st+.9*fr**2+1.6*tn(5,6,13)-1.1*j
cr=srgb(0x4f5054)*(1-st[...,None])+srgb(0x7b756e)*st[...,None]; cr=cr*(1+.45*tn(10,6,14)-.45*j)[...,None]; ir=sst(.1,.7,tn(3,4,15))[...,None]*.35; cr=cr*(1-ir)+srgb(0x866c50)*ir
n=nrm(h,24/N,True); led=sst(.25,.7,n[...,1]*1.0+.35*tn(16,4,16))[...,None]; cr=np.clip(cr,.01,1)*(1-led)+srgb(0xf1f6fc)*led; savetex('cliff_color',cr); savetex('cliff_normal',n*.5+.5,True); print('TILES')
