"""Stage 2: hard parts. Each entry: name -> (sdf in game space, bounds, voxel, low-poly target)."""
from rider_geo import *
H=M['head']; ax=lambda q:np.abs(q[...,0])
def w2(M_,f): return lambda p:f(xf(p,M_))
def bnd(M_,lo,hi):
    c=np.array([[x,y,z] for x in(lo[0],hi[0]) for y in(lo[1],hi[1]) for z in(lo[2],hi[2])])@M_[:3,:3].T+M_[:3,3]; return c.min(0),c.max(0)
P={}
def add(n,Mx,f,lo,hi,vox,low,**k): P[n]=dict(f=w2(Mx,f),b=bnd(Mx,lo,hi),vox=vox,low=low,M=Mx,**k)
# --- head
def shell(q,o=0):
    return smin(ell(q,(0,.024,.004),(.124+o,.128+o,.149+o)),
                ell(q,(0,-.007,.043),(.110+o,.097+o,.109+o)),.030)
def helmet(q):
    x,y,z=ax(q),q[...,1],q[...,2]
    d=shell(q)
    # Low-profile in-mould shell. The rear kicks gently out over the dial.
    d=smin(d,np.maximum(shell(q,.003),np.maximum(x-.024,-.016-y)),.005)
    d=smin(d,np.maximum(shell(q,.009),np.maximum(np.abs(y+.041-.27*(z-.1))-.010,.11-z)),.005)
    d=smin(d,np.maximum(shell(q,.011),np.maximum(np.abs(y-.066)-.004,z+.076)),.008)
    lower=-.038-.044*sst(-.06,.02,z)-y
    d=smax(d,lower,.012)
    face=np.maximum(np.maximum(z+.035,y-.060),x-.110)
    d=smax(d,-face,.010)
    d=smax(d,-(shell(q,-.016)),.006)
    a=np.stack([x,y,z],-1)
    for p0,p1,r in (((.034,.139,-.043),(.044,.144,.012),.008),
                    ((.044,.14,.044),(.049,.116,.084),.009),
                    ((.086,.111,-.032),(.088,.114,.018),.007),
                    ((.037,.091,.121),(.078,.059,.117),.007)):
        d=smax(d,-cone(a,p0,p1,r*1.5,r*1.15),.004)
    # Recessed EPS foam under the vent holes and a distinct padded ear piece.
    liner=np.maximum(np.maximum(shell(q,-.008),lower-.004),-face)
    ear=ell(a,(.105,-.052,.011),(.021,.050,.056))
    return np.minimum.reduce([d,liner,ear])
add('helmet',H,helmet,(-.15,-.13,-.17),(.15,.18,.18),.0025,2650)
def face(q):
    x,y,z=ax(q),q[...,1],q[...,2]; a=np.stack([x,y,z],-1)
    d=smin(ell(q,(0,.012,.008),(.078,.104,.099)),ell(q,(0,-.044,-.024),(.060,.066,.072)),.030)
    d=smin(d,ell(q,(0,-.092,-.066),(.024,.018,.022)),.024)                         # chin
    d=smin(d,ell(a,(.038,-.026,-.066),(.024,.020,.020)),.018)                      # cheekbones
    d=smax(d,-ell(a,(.031,.006,-.101),(.018,.012,.014)),.012)                      # eye sockets
    d=smin(d,ell(a,(.024,.023,-.088),(.026,.007,.010)),.010)                       # brow
    d=smin(d,cone(q,(0,.010,-.095),(0,-.028,-.114),.0075,.0105),.010)              # nose
    d=smin(d,ell(a,(.0095,-.032,-.104),(.0075,.0065,.009)),.005)
    d=smin(d,ell(q,(0,-.056,-.0915),(.021,.0052,.009)),.004)                       # lips
    d=smin(d,ell(q,(0,-.066,-.0890),(.018,.0060,.009)),.004)
    d=smax(d,-cone(q,(-.020,-.0608,-.100),(.020,-.0608,-.100),.0022,.0022),.003)
    ear=np.maximum(ell(a,(.080,-.012,.012),(.010,.031,.021)),-ell(a,(.092,-.010,.008),(.010,.020,.012)))
    d=smin(d,ear,.006)
    return smin(d,cone(q,(0,-.085,.012),(0,-.215,.034),.052,.058),.026)
add('face',H,face,(-.11,-.23,-.14),(.11,.13,.12),.0026,2100)
def goggle(q,grow,front):
    x,y,z=ax(q),q[...,1],q[...,2]
    e=ell(q,(0,.004,-.024),(.124+front,.206+front,.123+front))
    h=.050+grow-.019*sst(.032,.0,x)*(y<0)
    band=np.hypot(np.maximum(np.abs(y-.006)-h+.026,0),np.maximum(x-.108-grow+.026,0))-.026
    return smax(smax(e,band,.004),z+.046,.005)
add('frame',H,lambda q:goggle(q,.006,.0),(-.13,-.08,-.17),(.13,.09,-.03),.0026,800)
add('lens',H,lambda q:goggle(q,-.004,.0045),(-.13,-.08,-.17),(.13,.09,-.03),.0026,700)
def band(q):
    p=np.stack([ax(q),q[...,1]-.006-.10*q[...,2],q[...,2]],-1)
    strap=np.maximum.reduce([shell(q,.009),-shell(q,.001),np.abs(p[...,1])-.022,-.078-q[...,2]])
    keeper=rbox(p,(0,-.004,.162),(.013,.034,.009),.005)
    slider=rbox(p,(.083,0,.122),(.018,.026,.008),.004)
    catch=ell(p,(0,-.066,.143),(.026,.023,.013))
    return np.minimum.reduce([strap,keeper,slider,catch])
add('gstrap',H,band,(-.15,-.09,-.12),(.15,.08,.184),.0026,980)
def hood(q):
    # Soft rolled storm hood. The rim drops into a U between the shoulder straps.
    x,y,z=ax(q),q[...,1],q[...,2]
    d=np.hypot(x,(z-.025)*.90)
    t=y-hoodLid(q)
    r=.123+.047*sst(-.11,.13,z)+.007*np.sin(72*t+13*x+1.5*vnoise(q*17,4))
    cloth=np.maximum(np.abs(d-r)-.022,np.maximum(t,-t-.116))
    welt=np.hypot(d-r-.002,t)-.014
    return smin(welt,cloth,.012)+.0027*vnoise(q*33,6)
def hoodLid(q):
    x,y,z=ax(q),q[...,1],q[...,2]
    return .589-.163*sst(-.069,.216,z)+.006*np.sin(44*x+23*z)
add('hood',T,hood,(-.22,.27,-.19),(.22,.64,.27),.004,1650)
def buff(q):
    d=loft(q,[(-.159,.062,.060,.015),(-.137,.073,.073,.012),(-.111,.080,.086,.005),
              (-.073,.086,.104,-.010),(-.049,.086,.106,-.014),(-.033,.079,.102,-.019)])
    return d+.0029*np.sin(q[...,1]*182+2*vnoise(q*17,3))+.0015*vnoise(q*40,4)
add('buff',H,buff,(-.12,-.22,-.15),(.12,.0,.14),.0045,800)
# --- pack
def pack(q):
    x,y,z=ax(q),q[...,1],q[...,2]
    # Curved back panel, gusseted shovel pocket and padded lumbar wings.
    b=loft(q,[(.010,.084,.039,.201),(.021,.124,.066,.201),(.039,.144,.080,.202),
              (.15,.145,.081,.195),(.31,.144,.085,.187),(.382,.132,.076,.180),
              (.425,.112,.061,.172),(.442,.062,.032,.167)],3.1)
    pocket=loft(q,[(.033,.079,.014,.268),(.070,.119,.031,.265),(.193,.129,.034,.262),
                   (.298,.116,.030,.253),(.331,.099,.022,.249),(.35,.057,.014,.248)],3.4)
    wing=ell(np.stack([x,y,z],-1),(.121,.048,.118),(.075,.040,.093))
    d=smin(smin(b,pocket,.007),wing,.021)
    return d+.0030*vnoise(q*np.array([20,42,19]),8)+.0017*vnoise(q*54,13)
add('pack',T,pack,(-.21,-.02,.016),(.21,.47,.34),.004,2350)
def webbing(q):
    x,y,z=ax(q),q[...,1],q[...,2]
    # Two ski-carry straps wrap around both sides, crossing a ladder-lock buckle.
    h=strapLine(q)
    wrap=np.maximum(np.abs(pack(q)-.003)-.006,np.maximum(h-.014,np.maximum(.079-x,.157-z)))
    buckle=rbox(np.stack([x,h,z+.09*(y-.10)],-1),(.095,0,.298),(.019,.019,.012),.005)
    loop=np.maximum(np.abs(np.hypot(x*.67,y-.421)-.041)-.006,np.abs(z-.186)-.013)
    # Raised lash tabs and a pair of knotted zip pulls, proud of the pack.
    tabs=rbox(np.stack([x,y,z+.065*(y-.104)],-1),(.086,.18,.299),(.010,.102,.008),.004)
    pull=cone(q,(.059,.234,.294),(.048,.184,.307),.005,.006)
    pull=np.minimum(pull,cone(q,(-.123,.337,.178),(-.151,.288,.185),.005,.008))
    # Shock cord threaded over the side gussets, tied off at the buckles.
    a=np.stack([x,y,z],-1)
    cord=np.minimum(cone(a,(.095,.110,.295),(.139,.192,.235),.004,.0035),
                    cone(a,(.139,.192,.235),(.095,.270,.282),.0035,.004))
    return np.minimum.reduce([wrap,buckle,loop,tabs,pull,cord])
def strapLine(q):
    x,y,z=ax(q),q[...,1],q[...,2]
    return np.minimum(np.abs(y-.088-.25*(z-.25)),np.abs(y-.299+.31*(z-.25)))
add('webbing',T,webbing,(-.19,.038,.12),(.19,.49,.34),.0033,1800)
def straps(q):
    p=q@T[:3,:3].T+T[:3,3]; x,y,z=ax(q),q[...,1],q[...,2]; j=jacket(p)
    a=np.maximum(np.maximum(j-.020,-(j+.004)),np.maximum(np.abs(x-.115)-.020,np.maximum(.045-y,z-.14)))
    b=np.maximum(np.maximum(j-.020,-(j+.004)),np.maximum(np.abs(y-.035)-.016,z-.16))
    c=np.maximum(np.maximum(j-.030,-(j+.004)),np.maximum(np.abs(y-.32)-.008,np.maximum(x-.115,z)))
    buckle=rbox(q,(0,.035,-.171),(.036,.020,.013),.006)
    lock=rbox(q,(0,.32,-.181),(.026,.013,.010),.004)
    loop=np.maximum(np.maximum(j-.026,-j),np.maximum(np.abs(x-.115)-.022,np.maximum(np.abs(y-.250)-.025,z+.054)))
    return np.minimum.reduce([a,b,c,buckle,lock,loop])
add('straps',T,straps,(-.27,-.02,-.24),(.27,.56,.2),.0044,1710)
# --- gloves and ski pole grips
def handframe(s):
    a=M['pole'+s][:3,1]; a=a/np.linalg.norm(a); k=fore[s]-a*(fore[s]@a); k/=np.linalg.norm(k); n=np.cross(a,k)
    if n[0]*sg[s]<0: n=-n
    return mat(np.stack([n,a,k],1),hand[s])
HF={s:handframe(s) for s in S}
for s in S:
    w=-fore[s]@HF[s][:3,:3]
    def glove(q,axis=w,board=which=='board'):
        # A board mitt has one articulated finger for buckles and a
        # shared insulated pouch. Ski fingers close around the pole.
        d=smin(ell(q,(.012,0,-.010),(.030,.050,.048)),ell(q,(.018,0,.020),(.023,.045,.032)),.018)
        for i in range(4):
            y=-.036+.024*i; r=.0158-.0015*abs(i-1.8)
            tip=.077-.008*abs(i-1.7) if board else .054
            f=smin(cone(q,(.024,y,.032),(.001,y,tip),r+.002,r),cone(q,(.001,y,tip),(-.033,y,tip-.021),r,r),.005)
            if not board: f=smin(f,cone(q,(-.033,y,.033),(-.028,y,.004),r,r-.001),.006)
            d=smin(d,f,.020 if board and i<3 else .002)
        pad=rbox(q,(.036,0,.001),(.008,.035,.021),.006)
        d=smin(d,pad,.004)
        if board:
            index=cone(q,(.021,.038,.033),(.008,.039,.061),.017,.014)
            d=smin(d,index,.006)
        # Keep the board thumb clear of the index even after voxel
        # smoothing, so it can oppose the fingers as they hook the edge.
        tip=(-.046,.064,.026) if board else (-.043,.044,.036)
        thumb=smin(cone(q,(.002,.036,-.018),(-.030,.056,.005),.019,.017),
                   cone(q,(-.030,.056,.005),tip,.017,.014),.008)
        d=smin(d,thumb,.008 if board else .010)
        # Cinched wrist strap and flared, rolled cuff around the sleeve.
        a=np.stack([q[...,0],q@axis,q[...,1]*axis[2]-q[...,2]*axis[1]],-1)
        c=loft(a,[(.021,.031,.046,0),(.055,.041,.045,0),(.085,.041,.044,0),
                  (.102,.049,.051,0),(.122,.061,.061,0),(.151,.068,.068,0),(.159,.066,.066,0)])
        buckle=rbox(a,(.041,.081,0),(.008,.015,.022),.005)
        cuff=np.hypot(np.hypot(a[...,0],a[...,2])-.066,a[...,1]-.152)-.0055
        d=smin(d,c,.011)
        return np.minimum.reduce([d,buckle,cuff])+.0012*vnoise(q*75,2)
    lo,hi=np.minimum(w*.16,-.075)-.065,np.maximum(w*.16,.075)+.065
    add('glove'+s,HF[s],glove,lo,hi,.0026,1760)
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
    a=np.stack([ax(q),y,q[...,2]],-1)
    d=rbox(q,(0,.050,-.004),(.055,.016,.164),.014)
    low=smin(cone(q,(0,.092,-.092),(0,.105,.050),.052,.057),ell(q,(0,.086,-.120),(.054,.040,.048)),.028)
    d=smin(d,low,.008)
    cuff=cone(q,(0,.125,.042),(0,.291,.009),.063,.070)
    d=smin(d,smax(cuff,y-.292,.010),.026)
    tongue=cone(q,(0,.122,-.093),(0,.241,-.031),.038,.045)
    d=smin(d,tongue,.007)
    for i in range(5):
        h=.133+.022*i; z=-.126+.011*i
        d=smin(d,cone(a,(0,h,z),(.042,h-.014,z+.017),.004,.005),.002)
    return d+.0009*vnoise(q*65,6)
def strapbind(q,side):
    x,y,z=ax(q),q[...,1],q[...,2]
    # The EVA footbed lands on the topsheet at 19 mm, not in mid air.
    a=np.stack([x,y,z],-1)
    d=rbox(q,(0,.029,-.001),(.060,.011,.141),.009)
    d=np.minimum(d,rbox(a,(.063,.055,.007),(.007,.032,.114),.006))
    cup=np.maximum(np.abs(np.hypot(x,z-.048)-.074)-.009,np.maximum(.013-(z-.048),np.abs(y-.094)-.044))
    d=smin(d,cup,.009)
    # Curved highback follows the outer boot and broadens at the calf.
    heel=z-.056+.21*(y-.1)
    upper=np.stack([x,y,heel],-1)
    hb=np.maximum(np.abs(np.hypot(x,heel)-.087)-.007,np.maximum(.016-heel,np.abs(y-.171)-.116+.052*(x/.088)**3))
    vent=rbox(upper,(.039,.212,.064),(.016,.040,.045),.014)
    d=np.minimum(d,smax(hb,-vent,.005))
    d=np.minimum(d,rbox(upper,(0,.176,.092),(.020,.036,.011),.006))
    d=np.minimum(d,rbox(upper,(0,.202,.101),(.016,.006,.008),.004))
    d=np.minimum(d,ell(a,(.071,.112,.075),(.007,.016,.016)))
    b=softboot(q)
    st=lambda c,w,f:np.maximum(np.maximum(b-.012,-(b+.002)),np.maximum(np.abs((y-c[0])*f[0]+(z-c[1])*f[1])-w,.045-y))
    d=np.minimum(d,np.maximum(st((.119,-.03),.024,(.80,.60)),z-.038))
    d=np.minimum(d,np.maximum(st((.090,-.112),.019,(.45,.89)),y-.154))
    outer=np.stack([q[...,0]*side,y,z],-1)
    for yy,zz in((.119,.007),(.075,-.096)):
        d=np.minimum(d,rbox(a,(.068,yy,zz),(.009,.013,.024),.005))
        lever=cone(outer,(.075,yy,zz-.015),(.084,yy+.012,zz+.016),.006,.007)
        lock=rbox(outer,(.083,yy+.008,zz+.002),(.006,.010,.017),.004)
        d=np.minimum(d,smin(lever,lock,.003))
    return d
BM=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'poses.json')))['board']['rest']; BM={k:np.array(v).reshape(4,4).T for k,v in BM.items()}
for s in S:
    # Boot joints already inherit the board's yaw at runtime.
    mount=np.linalg.inv(BM['board'])@BM['boot'+s]
    add('sboot'+s,mount,softboot,(-.10,.02,-.19),(.10,.33,.19),.0035,1730,board=1)
    add('sbind'+s,mount,lambda q,side=sg[s]:strapbind(q,side),(-.10,.0,-.19),(.10,.33,.19),.0034,1910,board=1)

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
