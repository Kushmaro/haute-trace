"""Detachable lift terminal. Coordinates are relative to the midpoint of the two lanes."""
from math import sin
from lib import srgb

def station(K, detail, rounded):
    k = K()
    red, trim, steel, snow, pane, rubber, timber = map(srgb, (
        0xd84021, 0x253346, 0x97a4ad, 0xf6faff, 0x395873, 0x171d24, 0x94613c))

    # Rounded fairing, a recessed glazing band and a lip of snow over the fascia.
    def ring(y, w, d, radius):
        return [(x,y,z) for x,z in rounded(w,d,radius,5 if detail else 1)]

    base = ring(4.21,6.14,3.8,.74)
    k.face(base, rubber)
    for y,w,d,r,color in [
        (4.39,6.57,4.14,.90,trim), (4.59,6.7,4.20,.95,red),
        (4.68,6.67,4.19,.95,rubber), (6.02,6.81,4.24,1.04,pane),
        (6.20,6.84,4.26,1.05,trim), (6.30,6.80,4.22,1.04,steel),
        (6.43,6.85,4.27,1.07,snow*.86), (6.58,6.71,4.12,1.,snow),
        (6.76,6.18,3.62,.92,snow)]:
        top = ring(y,w,d,r)
        for i in range(len(base)):
            k.face([base[i-1],top[i-1],top[i],base[i]],color,int(color is pane))
        base = top
    k.face(base[::-1],snow)

    # Central operator cabin has a solid plinth extending down into sloped ground.
    k.box((0,-.8,0),(1.24,2.4,2.02),timber*.73)
    k.box((0,2.33,0),(1.24,.74,2.02),trim)
    k.box((0,3.14,0),(1.46,.11,2.2),steel)
    k.box((0,3.68,0),(.78,.56,1.64),trim)
    for s in (-1,1):
        for z in (-2.85,2.85):
            x = 5.85*s
            k.tube([(x,-3.6,z),(x,4.29,z)],.28,steel,10 if detail else 5)
            k.tube([(x,-.85,z),(x,1.55,z)],.44,red,12 if detail else 5)
            if detail:
                for y in (.37,1.34):
                    k.tube([(x,y,z),(x,y+.055,z)],.451,trim,12)
                k.tube([(x,3.04,z),(x-s*1.3,4.24,z)],.112,steel,8)
                k.box((x,4.12,z),(.39,.12,.43),trim)
        if not detail: continue
        # The name panel in lifts.js fits against the two end plates.
        k.box((0,5.36,s*4.235),(6.07,.805,.08),trim)
        k.box((0,5.36,s*4.282),(6.025,.77,.04),steel)
        for z in range(-3,4):
            k.box((s*6.75,5.35,z),(.117,.69,.038),rubber)
        for z in (-1.5,-.5,.5,1.5):
            k.face([(s*1.25,1.66,z-s*.46),(s*1.25,2.98,z-s*.46),
                    (s*1.25,2.98,z+s*.46),(s*1.25,1.66,z+s*.46)],pane,1)
        for x in (-.79,0,.79):
            k.face([(x-s*.36,1.66,s*2.03),(x+s*.36,1.66,s*2.03),
                    (x+s*.36,2.98,s*2.03),(x-s*.36,2.98,s*2.03)],pane,1)
        for i in range(10):
            y = .2+i*.14
            c = timber*(.72+.21*sin(i*38.4))
            k.box((0,y,s*2.04),(1.256,.063,.023),c)
            k.box((s*1.256,y,0),(.022,.063,2.04),c)
        k.box((0,1.56,s*2.07),(1.32,.049,.12),snow*.8)
        k.box((s*1.29,1.56,0),(.09,.049,2.02),snow*.8)
        # Exposed tyre bank, carrier rail and work lights beneath the enclosure.
        x = s*2.8
        k.box((x,4.1,0),(.38,.12,3.92),steel*.45)
        for z in range(-3,4):
            k.tube([(x-.28,3.99,z),(x+.28,3.99,z)],.29,rubber,12)
            k.tube([(x-.32,3.99,z),(x+.32,3.99,z)],.135,steel,8)
        for z in (-2.45,0,2.45):
            k.box((s*4.55,4.18,z),(.18,.05,.79),steel)
            k.box((s*4.55,4.12,z),(.128,.022,.73),srgb(0xffefd4)*2)
    return k
