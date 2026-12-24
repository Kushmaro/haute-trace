"""Bake the furnished interiors glimpsed through the five glazed facade bays."""
from lib import *

def room(kind,lit,N):
    shop=kind=='shop'
    height,width={'window':(1.34,1.21),'door':(2.15,1.44),'shop':(2.29,2.16)}[kind]
    eye=height/2+(.94 if kind=='window' else .04)
    s=fresh(48,(N,N))
    s.render.pixel_aspect_y=height/width
    sky(0x97aecb,0xe1e7f2,.29 if lit else .41)
    cam=camera((0,eye,2.2),(0,eye,0),lens=36*2.2/height)
    cam.data.sensor_fit='VERTICAL'
    cam.data.sensor_height=36
    rng=np.random.default_rng(42)
    furniture={}
    def box(x,y,z,w,h,d,paint,tilt=0):
        v,f=furniture.setdefault(paint,([],[]))
        i=len(v)
        for k in range(8):
            corner=[w*(.5 if k&1 else -.5),h*(.5 if k&2 else -.5),d*(.5 if k&4 else -.5)]
            v.append([x,y,z]+rotz(tilt)@corner)
        for q in [(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)]:
            f.append(tuple(i+j for j in q))
    cedar=0x926040;oak=0x6a4831;steel=0x272326
    def turned(x,z,rows,paint):
        """Ring profile for bottles, stools and cups."""
        v,f=furniture.setdefault(paint,([],[]))
        start=len(v)
        for k,(y,r) in enumerate(rows):
            for i in range(12):
                a=math.pi*i/6
                v.append([x+r*math.cos(a),y,z+r*math.sin(a)])
                if k:
                    p=start+k*12+i;q=start+k*12+(i+1)%12
                    f.append((p-12,q-12,q,p))
        f.append(tuple(range(len(v)-12,len(v))))
    def lamp(x,y,z,shade,power):
        box(x,(y+2.85)/2,z,.012,2.85-y,.012,steel)
        shadeMat=pbr('Linen',0xe8c491)
        if lit:
            bs=shadeMat.node_tree.nodes['Principled BSDF']
            bs.inputs['Emission Color'].default_value=(1,.56,.23,1)
            bs.inputs['Emission Strength'].default_value=2.1
            bulb=bpy.data.lights.new('Bulb','POINT')
            bulb.color=(1,.56,.23);bulb.energy=power;bulb.shadow_soft_size=.19
            light=bpy.data.objects.new('Pendant',bulb)
            light.location=G2B((x,y-.16,z));bpy.context.collection.objects.link(light)
        v=[];f=[]
        for i in range(21):
            a=2*math.pi*i/20
            for scale,dy in [(1.,-.12),(.72,.15)]:
                v.append([x+shade*scale*math.cos(a),y+dy,z+shade*scale*math.sin(a)])
            k=2*i
            if i:f.append((k-2,k-1,k+1,k))
        mesh('Shade',np.array(v),f,mat_=shadeMat)
    # Envelope and recessed spruce ceiling.
    box(0,1.4,-3.85,5.,3.,.12,0xdbbf95)
    for side in (-1,1):box(2.36*side,1.4,-1.9,.13,3.,4.,0x9b7758)
    box(0,-.08,-1.9,5.,.16,4.,oak)
    box(0,2.93,-1.9,5.,.14,4.,0xa07654)
    for zi in [-.44,-1.83,-3.24]:box(0,2.8,zi,4.7,.19,.16,oak)
    if shop:
        # A cafe counter and backlit shelves beyond the entrance doors.
        for y in (1.39,1.88,2.38):
            box(0,y,-3.32,4,.063,.76,oak)
            for x in np.linspace(-1.88,1.88,23):
                if rng.random()<.24:continue
                h=rng.uniform(.14,.28)
                bottle=rng.choice([0x593a29,0x26332c,0x443336])
                turned(x,-3.27,[(y+.032,.045),(y+h,.045),(y+h+.039,.019),(y+h+.10,.019)],bottle)
                turned(x,-3.27,[(y+.061,.046),(y+.117,.046)],0xcfb484)
        box(0,.52,-2.36,4.6,1.04,.78,cedar)
        for x in np.arange(-2.2,2.2,.18):box(x,.5,-1.96,.14,1.,.04,oak)
        box(0,1.07,-2.36,4.7,.084,.95,steel)
        for x in (-1.47,-.57,.58,1.51):
            turned(x,-1.56,[(0,.23),(.047,.23),(.061,.036),(.66,.036),(.69,.19)],steel)
            turned(x,-1.56,[(.69,.2),(.79,.2),(.812,.188)],0x7d4230)
        box(-.84,1.32,-2.43,.74,.43,.42,0x512826)
        for x in (-1.08,-.85,-.71):turned(x,-2.43,[(1.55,.059),(1.639,.073)],0xe4ddca)
        for x in (-1.21,.87):lamp(x,2.14,-1.97,.23,78)
    else:
        # Upholstered bench, timber coffee table, cushions and a framed print.
        box(0,.30,-2.99,2.52,.46,1.06,0x62453c)
        box(0,.72,-3.44,2.57,.82,.22,0x6a5346)
        for i in range(3):box((i-1)*.84,.56,-2.97,.815,.18,.77,0x7d6657)
        for x in (-1.25,1.25):box(x,.62,-2.99,.21,.56,1.06,0x805847)
        for x,col in ((-.79,0x9a3e26),(.89,0xe0c89d)):box(x,.9,-3.17,.48,.48,.20,col,-x*.32)
        box(.03,.46,-1.62,1.38,.095,.59,oak)
        for x in (-.49,.49):box(x,.23,-1.62,.08,.46,.51,steel)
        box(.32,.54,-1.61,.39,.05,.22,0x985e37)
        turned(-.25,-1.53,[(.51,.053),(.65,.069)],0xe4ddca)
        box(-.29,1.83,-3.71,1.64,.92,.07,oak)
        box(-.29,1.83,-3.66,1.53,.82,.055,0xd4cab4)
        for k,col in enumerate((0xac9685,0x76756e,0x414448)):
            verts=[];f=[]
            for j in range(71):
                t=j/70
                z=-3.62+.004*k
                x=-.94+1.3*t
                crest=max(.48-abs(t-.27)*1.21,.38-abs(t-.68)*1.46)
                h=1.62+crest-.15*k+.047*math.cos(13*t+k)+rng.uniform(-.02,.02)
                verts.extend([(x,1.54,z),(x,max(1.54,h),z)])
                if j:f.append((j*2-2,j*2-1,j*2+1,j*2))
            mesh('Print',np.array(verts),f,mat_=pbr('Paper',col,.84))
        lamp(.57,2.08,-1.54,.20,77)
        if lit:lamp(-1.46,2.12,-2.94,.18,43)
        # Pleats deepen below the tie and catch the light from the room.
        for side in (-1,1):
            v=[];f=[]
            for j in range(17):
                y=j/16
                edge=.195+.134*math.exp(-((y-.34)/.29)**2)+.061*(side>0)
                if kind=='door':edge=.345-.088*(side<0)+.017*math.sin(11*y)
                for i in range(62):
                    x=i/61
                    wave=math.sin(11*math.pi*x+.39*math.sin(y*4))
                    v.append([side*width*(edge+x*(.61-edge)),eye+(y-.5)*height*1.1,-.103+.042*wave])
                    a=len(v)-1
                    if i*j:f.append((a-63,a-62,a,a-1))
            mesh('Curtain',np.array(v),f,mat_=pbr('Linen',0xc7b394,.9))
    for paint,(v,f) in furniture.items():
        o=mesh('Room',np.array(v),f,smooth=False,mat_=pbr('Trim',paint,.75))
        soft=paint in (0x62453c,0x6a5346,0x7d6657,0x805847,0x9a3e26,0xe0c89d)
        apply(o,'BEVEL',width=.061 if soft else .007,segments=4 if soft else 2)
    p=out('tex','_room.png')
    render(p)
    pixels=np.empty((N,N,4),dtype='f')
    bpy.data.images.load(p).pixels.foreach_get(pixels.ravel())
    os.remove(p)
    return pixels[...,:3]
