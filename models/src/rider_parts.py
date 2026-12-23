"""Stage 2: hard parts. Each entry: name -> (sdf in game space, bounds, voxel, low-poly target)."""
from rider_geo import *
H=M['head']; ax=lambda q:np.abs(q[...,0])
def w2(M_,f): return lambda p:f(xf(p,M_))
def bnd(M_,lo,hi):
    c=np.array([[x,y,z] for x in(lo[0],hi[0]) for y in(lo[1],hi[1]) for z in(lo[2],hi[2])])@M_[:3,:3].T+M_[:3,3]; return c.min(0),c.max(0)
P={}
def add(n,Mx,f,lo,hi,vox,low,**k): P[n]=dict(f=w2(Mx,f),b=bnd(Mx,lo,hi),vox=vox,low=low,M=Mx,**k)
# --- head
def shell(q,o=0): return smin(ell(q,(0,.022,.008),(.127+o,.134+o,.150+o)),ell(q,(0,-.01,.05),(.112+o,.10+o,.112+o)),.03)
def helmet(q):
    x,y,z=ax(q),q[...,1],q[...,2]
    d=shell(q)
    d=smin(d,np.maximum(shell(q,.003),np.maximum(x-.034,-.03-y)),.006)                  # raised spine
    d=smin(d,ell(np.stack([x,y,z],-1),(.108,-.052,.012),(.024,.052,.060)),.014)          # ear pads
    d=smin(d,np.maximum(shell(q,.007),np.maximum(np.abs(y-.066)-.004,z+.075)),.010)      # visor lip
    lower=-.040-.055*sst(-.06,.02,z)-y
    d=smax(d,lower,.012)
    face=np.maximum(np.maximum(z+.035,y-.060),x-.112)
    d=smax(d,-face,.010)
    d=smax(d,-(shell(q,-.016)),.006)
    a=np.stack([x,y,z],-1)
    for p0,p1,r in(((.048,.140,-.045),(.056,.150,.015),.0085),((.050,.150,.045),(.054,.125,.095),.0085),((.092,.105,-.03),(.098,.110,.03),.007),
                    ((.040,.085,.134),(.071,.061,.126),.007),((.042,.059,.145),(.077,.037,.13),.006)):
        d=smax(d,-cone(a,p0,p1,r*1.5,r*1.2),.005)
    return d
add('helmet',H,helmet,(-.15,-.13,-.17),(.15,.18,.18),.0030,2200)
add('face',H,lambda q:smin(ell(q,(0,-.01,-.005),(.080,.112,.100)),ell(q,(0,-.03,-.095),(.018,.022,.02)),.02),(-.10,-.14,-.13),(.10,.12,.11),.006,260)
def goggle(q,grow,front):
    x,y,z=ax(q),q[...,1],q[...,2]
    e=ell(q,(0,.004,-.028),(.112+front,.17+front,.112+front))
    h=.046+grow-.016*sst(.03,.0,x)*(y<0)          # nose notch
    band=np.sqrt(np.maximum(np.abs(y-.008)-h+.028,0)**2+np.maximum(x-.094-grow+.028,0)**2)-.028
    return smax(smax(e,band,.006),z+.052,.006)
add('frame',H,lambda q:goggle(q,.006,.0),(-.13,-.08,-.17),(.13,.09,-.03),.0026,800)
add('lens',H,lambda q:goggle(q,-.004,.0045),(-.13,-.08,-.17),(.13,.09,-.03),.0026,700)
def band(q):
    p=np.stack([ax(q),q[...,1]-.004-.12*q[...,2],q[...,2]],-1)
    strap=np.maximum.reduce([shell(q,.0085),-shell(q,.001),np.abs(p[...,1])-.019,-.075-q[...,2]])
    clip=rbox(p,(0,0,.170),(.014,.032,.009),.006)
    return np.minimum(strap,clip)
add('gstrap',H,band,(-.15,-.06,-.12),(.15,.08,.19),.0032,720)
def hood(q):
    # Soft rolled storm hood. The rim drops into a U between the shoulder straps.
    x,y,z=ax(q),q[...,1],q[...,2]
    d=np.hypot(x,(z-.018)*.86)
    top=.571-.139*sst(-.07,.197,z)+.005*np.sin(52*x+22*z)
    t=y-top
    r=.101+.061*sst(-.10,.10,z)+.006*np.sin(68*t+15*x+1.6*vnoise(q*22,4))
    cloth=np.maximum(np.abs(d-r)-.021,np.maximum(t,-t-.11))
    welt=np.hypot(d-r-.003,t)-.017
    return smin(welt,cloth,.014)+.0035*vnoise(q*33,6)
add('hood',T,hood,(-.22,.29,-.19),(.22,.64,.27),.005,1250)
def buff(q):
    d=smin(ell(q,(0,-.080,-.022),(.080,.058,.098)),cone(q,(0,-.08,.01),(0,-.19,.03),.075,.080),.04)
    return d+.0022*np.sin(q[...,1]*210+3*vnoise(q*22,3))+.002*vnoise(q*40,4)
add('buff',H,buff,(-.12,-.22,-.15),(.12,.0,.14),.0045,800)
# --- pack
def pack(q):
    x,y,z=ax(q),q[...,1],q[...,2]
    # Curved back panel, gusseted shovel pocket and padded lumbar wings.
    b=loft(q,[(.008,.076,.045,.211),(.028,.122,.082,.211),(.064,.139,.092,.208),
              (.18,.139,.089,.200),(.33,.151,.093,.198),(.398,.126,.075,.193),
              (.435,.075,.049,.186),(.441,.055,.034,.183)],3.3)
    pocket=loft(q,[(.042,.073,.018,.28),(.078,.104,.033,.28),(.221,.117,.037,.271),
                   (.284,.114,.032,.267),(.337,.084,.028,.266),(.35,.063,.021,.264)],3.2)
    wing=ell(np.stack([x,y,z],-1),(.116,.055,.131),(.065,.042,.093))
    d=smin(smin(b,pocket,.01),wing,.022)
    return d+.0035*vnoise(q*np.array([24,46,19]),8)+.002*vnoise(q*54,13)
add('pack',T,pack,(-.21,-.02,.016),(.21,.47,.34),.004,2350)
def webbing(q):
    x,y,z=ax(q),q[...,1],q[...,2]
    # Two ski-carry straps wrap around both sides, crossing a ladder-lock buckle.
    a=np.stack([x,y,z],-1)
    h=np.minimum(np.abs(y-.098-.23*(z-.25)),np.abs(y-.303+.25*(z-.25)))
    wrap=np.maximum(np.abs(pack(q)-.003)-.006,np.maximum(h-.012,np.maximum(.073-x,.164-z)))
    buckle=rbox(np.stack([x,h,z+.09*(y-.1)],-1),(.092,0,.317),(.020,.017,.009),.005)
    loop=np.maximum(np.abs(np.hypot(x*.67,y-.426)-.035)-.006,np.abs(z-.18)-.014)
    return np.minimum.reduce([wrap,buckle,loop])
add('webbing',T,webbing,(-.19,.04,.14),(.19,.49,.35),.0038,1200)
def straps(q):
    p=q@T[:3,:3].T+T[:3,3]; x,y,z=ax(q),q[...,1],q[...,2]; j=jacket(p)
    a=np.maximum(np.maximum(j-.020,-(j+.004)),np.maximum(np.abs(x-.115)-.020,np.maximum(.045-y,z-.14)))
    b=np.maximum(np.maximum(j-.020,-(j+.004)),np.maximum(np.abs(y-.035)-.016,z-.16))
    c=np.maximum(np.maximum(j-.030,-(j+.004)),np.maximum(np.abs(y-.32)-.008,np.maximum(x-.115,z)))
    return np.minimum(np.minimum(a,b),c)
add('straps',T,straps,(-.27,-.02,-.24),(.27,.56,.2),.0050,1500)
# --- gloves: fists closed around the pole axis
def handframe(s):
    a=M['pole'+s][:3,1]; a=a/np.linalg.norm(a); k=fore[s]-a*(fore[s]@a); k/=np.linalg.norm(k); n=np.cross(a,k)
    if n[0]*sg[s]<0: n=-n
    return mat(np.stack([n,a,k],1),hand[s])
HF={s:handframe(s) for s in S}
for s in S:
    w=np.append(wrist[s]-fore[s]*.085,1)@np.linalg.inv(HF[s]).T; wr=np.append(wrist[s]+fore[s]*.012,1)@np.linalg.inv(HF[s]).T
    def glove(q,w=w[:3],wr=wr[:3]):
        d=smin(ell(q,(.012,0,-.008),(.026,.047,.048)),ell(q,(.020,0,.022),(.021,.044,.026)),.02)
        for i in range(4):
            y=-.036+.024*i; r=.0142-.0012*abs(i-1.8)
            f=np.minimum(cone(q,(.022,y,.036),(-.004,y,.054),r+.001,r),cone(q,(-.004,y,.054),(-.031,y,.030),r,r))
            f=np.minimum(f,cone(q,(-.031,y,.030),(-.026,y,.004),r,r-.001)); d=smin(d,f,.004)
        d=smin(d,np.minimum(cone(q,(.0,.040,-.022),(-.024,.050,.008),.017,.015),cone(q,(-.024,.050,.008),(-.030,.040,.036),.015,.013)),.008)
        c=cone(q,wr,w,.044,.063); d=smin(d,c,.012)
        return d+.0014*vnoise(q*75,2)
    lo,hi=np.minimum(w[:3],-.075)-.065,np.maximum(w[:3],.075)+.065
    add('glove'+s,HF[s],glove,lo,hi,.0036,1300)
# --- ski boots and bindings, in gear space
def skiboot(q):
    x,y,z=ax(q),q[...,1],q[...,2]
    a=np.stack([x,y,z],-1)
    d=rbox(q,(0,.046,-.004),(.046,.013,.158),.010)
    low=smin(cone(q*np.array([1,1.0,1]),(0,.086,-.098),(0,.098,.050),.045,.053),ell(q,(0,.082,-.118),(.046,.036,.042)),.03)
    d=smin(d,low,.012)
    cuff=cone(q,(0,.120,.050),(0,.315,.004),.059,.068)
    d=smin(d,smax(cuff,y-.315,.008),.012)
    d=smin(d,rbox(q@rotx(-.22),(0,.20,.130),(.022,.090,.010),.007),.010)
    for yy,zz,r in((.098,-.090,.10),(.118,-.040,.0),(.185,-.052,-.15),(.250,-.060,-.15)):
        d=np.minimum(d,rbox(q,(0,yy,zz),(.052 if yy<.15 else .064,.0065,.030),.004)) ; d=np.minimum(d,rbox(a,(.055 if yy<.15 else .066,yy,zz+.02),(.006,.010,.024),.003))
    return d
def binding(q):
    a=np.stack([ax(q),q[...,1],q[...,2]],-1)
    d=rbox(q,(0,.034,0),(.040,.006,.255),.004)
    d=np.minimum(d,smin(rbox(q,(0,.053,-.205),(.034,.020,.036),.012),cone(a,(.030,.050,-.180),(.040,.052,-.150),.011,.008),.010))
    d=np.minimum(d,smin(rbox(q,(0,.070,.183),(.032,.035,.035),.012),rbox(q,(0,.098,.223),(.028,.009,.040),.007),.009))
    d=np.minimum(d,cone(a,(.045,.083,.101),(.048,.038,.158),.005,.006))
    return d
for s in S:
    if 1:
        add('boot'+s,M['ski'+s],skiboot,(-.09,.02,-.18),(.09,.33,.18),.0040,1500)
        add('bind'+s,M['ski'+s],binding,(-.06,.02,-.27),(.06,.13,.28),.0040,700)
# --- soft snowboard boots and strap bindings, in boot space
def softboot(q):
    y=q[...,1]
    d=rbox(q,(0,.050,-.004),(.052,.016,.162),.014)
    low=smin(cone(q,(0,.092,-.092),(0,.105,.050),.050,.057),ell(q,(0,.086,-.120),(.052,.040,.048)),.03)
    d=smin(d,low,.012); cuff=cone(q,(0,.125,.048),(0,.310,.020),.064,.071)
    d=smin(d,smax(cuff,y-.31,.010),.03)
    for i in range(7):
        t=i/6; yy=.135+.15*t; zz=-.072+.018*t-.03*(1-t)**2
        d=smin(d,cone(np.stack([ax(q),y,q[...,2]],-1),(0,yy,zz-.006),(.030,yy+.008,zz+.010),.0042,.0042),.002)
    return d+.0012*vnoise(q*60,6)
def strapbind(q):
    x,y,z=ax(q),q[...,1],q[...,2]
    d=rbox(q,(0,.037,.0),(.060,.007,.140),.006)
    d=np.minimum(d,rbox(np.stack([x,y,z],-1),(.064,.060,.035),(.005,.028,.085),.004))
    # Curved highback follows the outer boot and broadens at the calf.
    heel=z-.057+.095*(y-.1)
    hb=np.maximum(np.abs(np.hypot(x,heel)-.088)-.007,np.maximum(.012-heel,np.abs(y-.171)-.116+.035*(x/.09)**3))
    vent=rbox(np.stack([x,y,heel],-1),(.038,.215,.067),(.012,.036,.047),.012)
    d=np.minimum(d,smax(hb,-vent,.004))
    d=np.minimum(d,rbox(np.stack([x,y,heel],-1),(0,.183,.092),(.020,.038,.008),.006))
    b=softboot(q)
    st=lambda c,w,f:np.maximum(np.maximum(b-.012,-(b+.002)),np.maximum(np.abs((y-c[0])*f[0]+(z-c[1])*f[1])-w,.045-y))
    d=np.minimum(d,np.maximum(st((.165,-.03),.022,(.80,.60)),z-.045)); d=np.minimum(d,np.maximum(st((.095,-.105),.016,(.45,.89)),y-.17))
    for yy,zz in((.115,.012),(.075,-.095)): d=np.minimum(d,rbox(np.stack([x,y,z],-1),(.071,yy,zz),(.008,.012,.020),.004))
    return d
BM=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'poses.json')))['board']['rest']; BM={k:np.array(v).reshape(4,4).T for k,v in BM.items()}
for s in S:
    # Boot joints already inherit the board's yaw at runtime.
    mount=np.linalg.inv(BM['board'])@BM['boot'+s]
    add('sboot'+s,mount,softboot,(-.10,.02,-.19),(.10,.33,.19),.0040,1500,board=1)
    add('sbind'+s,mount,strapbind,(-.10,.02,-.19),(.10,.33,.19),.0040,1300,board=1)

# --- lofted skis, board and poles (clean quads, no voxels)
def deck(board):
    L0,L1=(-.89,.80) if board else (-1.0,.885)
    st=np.concatenate([np.linspace(0,.10,9)**1.0,np.linspace(.13,.87,16),np.linspace(.90,1,9)])
    V=[];F=[]
    for t in st:
        z=L0+(L1-L0)*t
        if board:
            e=min(t,1-t)/.115; end=math.sqrt(max(1-(1-min(e,1))**2,0)); w=(.146-.020*math.cos((t-.5)*math.pi*1.25))*max(end,.03)
            y=.085*max(0,(.13-t)/.13)**1.7+.075*max(0,(t-.87)/.13)**1.7; th=.010
        else:
            tip=min(t/.10,1); tail=min((1-t)/.03,1); w=(.041+.026*abs(1-t/.52)**1.9*(t<.52)+.017*abs((t-.52)/.48)**1.8*(t>=.52))*max(math.sqrt(1-(1-tip)**2),.05)*(.72+.28*math.sqrt(1-(1-tail)**2))
            y=.105*max(0,(.15-t)/.15)**1.8+.028*max(0,(t-.95)/.05)**1.6; th=.006+.018*math.sin(math.pi*min(max((t-.03)/.94,0),1))**.6
        b=y+.006; sec=[(-w,b),(-w,b+.003),(-w*.985,b+th*.6+.002),(-w*.80,b+th+.003),(0,b+th+.004),(w*.80,b+th+.003),(w*.985,b+th*.6+.002),(w,b+.003),(w,b)]
        V+= [(x,yy,z) for x,yy in sec]
    n=9
    for i in range(len(st)-1):
        for k in range(n): F.append((i*n+k,i*n+(k+1)%n,(i+1)*n+(k+1)%n,(i+1)*n+k))
    F.append(tuple(range(n))); F.append(tuple(range((len(st)-1)*n,len(st)*n)))
    return np.array(V),F
def pole():
    rows=[(0,.003),(.012,.006),(.05,.007),(.055,.042),(.062,.044),(.070,.040),(.076,.010),(.60,.0085),(1.10,.0095),(1.15,.0095),(1.155,.016),(1.20,.0145),(1.235,.0165),(1.265,.0150),(1.300,.0170),(1.325,.0195),(1.34,.0150),(1.345,.004)]
    n=10; V=[(r*math.cos(a*2*math.pi/n),y/1.24,r*math.sin(a*2*math.pi/n)) for y,r in rows for a in range(n)]
    F=[(i*n+k,i*n+(k+1)%n,(i+1)*n+(k+1)%n,(i+1)*n+k) for i in range(len(rows)-1) for k in range(n)]+[tuple(range(n)),tuple(range((len(rows)-1)*n,len(rows)*n))]
    return np.array(V),F
