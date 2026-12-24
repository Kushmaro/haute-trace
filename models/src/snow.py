"""Periodic snow relief in metres. Blender keeps normal and colour separately.
The 24 m wear sheet stores two tangent slopes and the depth of each cut."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from lib import fresh, savetex, srgb, sst, np

fresh(1, (64, 64))
rng = np.random.default_rng(2027)
N = 1024
uv = (np.arange(N, dtype='f')+.5)/N
u, v = uv[None, :], uv[:, None]


def noise(nx, ny, source=rng):
    """Wrap both axes, including the derivatives at the edges."""
    def axis(n):
        pos = uv*n
        i = pos.astype(np.int32)
        f = pos-i
        return i, (i+1) % n, f*f*(3-2*f)
    a, b, x = axis(nx)
    c, d, y = axis(ny)
    grid = source.uniform(-1, 1, (ny, nx))
    rows = grid[:, a]*(1-x) + grid[:, b]*x
    return rows[c]*(1-y[:, None]) + rows[d]*y[:, None]


def normal(h, span):
    scale = h.shape[0]/(2*span)
    dx, dy = [(np.roll(h, 1, axis)-np.roll(h, -1, axis))*scale for axis in (1, 0)]
    n = np.dstack((dx, dy, np.ones_like(dx)))
    return n/np.linalg.norm(n, axis=2, keepdims=True)


def snow(name, span, h, light):
    savetex('snow_'+name+'_normal', normal(h, span)*.5+.5, True)
    savetex('snow_'+name+'_color', srgb(0xe5effb)*light[..., None])


# The finisher presses 50 flutes across three metres. Gaps in the comb,
# crushed corn snow and clumps break up its otherwise very regular profile.
pits = np.maximum(0, noise(196, 206))**2
chips = np.maximum(0, noise(72, 81)+.32*noise(160, 144)-.16)**1.6
wear = sst(-.65, .63, noise(8, 4)+.43*noise(34, 24)+.19*noise(94, 72))
phase = u*50+.038*noise(12, 3)+.014*noise(100, 50)
# A worn tooth leaves a broad, shallow trench. Snowballs dragged by the
# apron partially fill it, breaking the perfect rows in the normal map.
detail = np.random.default_rng(413)
tooth = noise(50, 2, detail)
crush = sst(.34, .72, tooth+.21*noise(26, 13, detail))
pellets = sst(.18, .83, noise(148, 106, detail)+.39*noise(316, 305, detail))
cluster = sst(-.04, .52, noise(14, 8, detail)+.25*noise(50, 18, detail))
fin = (.5+.5*np.cos(2*np.pi*(phase+.074*tooth)))**.68
flute = (fin-.5)*(1-.78*wear)*(1-.76*crush)*(1-.39*cluster)
crumbs = pellets*(.31+.69*cluster)
h = .010*flute+.003*chips-.0013*pits+.004*noise(31, 8)+.002*noise(64, 50)
h += .0031*crumbs-.0021*crush+.0016*noise(146, 22, detail)
snow('groomed', 3, h, 1+.121*flute-.074*pits+.061*chips+.085*crumbs-.035*crush+.033*noise(34, 17))

# Wind slab over six metres. Round backs, a steeper lee edge, then small,
# broken sastrugi. The two frequencies are skewed relative to one another.
flow = 3*u+8*v+.63*noise(3, 5)+.185*noise(6, 12)+.035*noise(23, 35)
lip = (.5+.5*np.sin(2*np.pi*flow))**2*sst(-.55, .4, noise(5, 6))
drift = noise(3, 5)+.32*noise(6, 12)+.085*noise(13, 30)
crust = sst(-.4,.15,noise(7, 17)+.36*noise(29, 68))
flakes = noise(117, 204)+.54*noise(283, 290)
# Fluted tails behind crust fragments, along the prevailing wind. The
# secondary ridges gather on the lee side of the main drift.
curl = 5*u+20*v+.84*noise(4, 8, detail)+.22*noise(9, 18, detail)
scales = sst(.38, .92, .5+.5*np.sin(2*np.pi*curl))*sst(.03, .67, noise(8, 21, detail))
h = .122*drift+.051*lip+.016*crust+.005*noise(41, 104)+.0025*flakes+.014*scales
snow('powder', 6, h, 1+.078*drift+.102*lip+.061*(crust-.5)+.043*flakes+.052*scales)

# Recessed, pressure-dependent ski and snowboard cuts, with a bank of
# thrown snow on the outside edge of each arc. Only rasterize a narrow
# band along each turn. The sinusoidal courses join across the sheet.
side, metres = 2048, 24.
row = np.arange(side)[:, None]
angle = (row+.5)*(2*np.pi/side)
height = np.zeros((side, side), dtype='f')
packing = np.zeros_like(height)
for i in range(10):
    a, b, c = rng.uniform(0, 2*np.pi, 3)
    # Mix long traverses, short turns and swept stops. Pressure builds
    # through the apex and falls away as the rider changes edges.
    freq = 2 if i in (0, 6, 9) else 1
    arc = freq*angle+a+.32*np.sin(angle+b)+.08*np.sin(3*angle+c)
    bend = np.sin(arc)
    width = (.34 if i in (1, 5) else 1.) / freq
    line = i*metres/10+rng.uniform(1.3, 3.8)*width*bend+.19*np.sin(2*angle+c)
    scrape = sst(.64, .96, np.sin(angle+c))
    load = sst(.07, .86, abs(np.sin(arc-.34)))
    strength = (.10+.86*load) * (.63+.37*np.cos(angle+b)) * rng.uniform(.68, 1.)
    strength += .26*scrape
    drift = np.sqrt(1+(np.gradient(line[:, 0])*side/metres)**2)[:, None]
    board = i % 4 == 2
    for sign in ([0] if board else [-1, 1]):
        centre = line+sign*(.155+.034*np.sin(3*angle+b))*drift
        col = np.floor(centre*side/metres).astype(int)+np.arange(-44, 45)
        d = ((col+.5)*metres/side-centre)/drift
        d += rng.normal(0, .0028, d.shape)
        half = (.041 if board else .027)+(.075 if board else .016)*strength
        half += (.127 if board else .067)*scrape
        outside = np.tanh(bend*8)
        cut = 1-sst(half*.56, half+.022, abs(d))
        bank = np.exp(-((abs(d)-half-.023)/.024)**2)*(1+outside*np.sign(d)*.7)
        crumbs = rng.uniform(.45, 1.65, d.shape)
        height[row, col % side] += strength*(.009*bank*crumbs-.016*cut)
        packing[row, col % side] += strength*(.76*cut-.22*bank*crumbs)
n = normal(height, metres)
n[..., 2] = np.clip(packing, -.45, 1.)*1.35-.37
savetex('snow_cuts', n*.5+.5, True)

# Wind loads one side of each drift. The rounded crown rolls over a shorter,
# steeper lee face. Store slopes in RG and relative height in B for the hollows.
flow = 2*u+5*v+.46*noise(3, 4)+.13*noise(6, 8)
phase = 2*np.pi*flow
crest = (.5+.5*np.sin(phase-.54*np.cos(phase)))**2
bank = crest*sst(-.52, .48, noise(5, 6))
height = .23*bank+.16*noise(4, 7)+.062*noise(7, 13)+.016*noise(15, 27)
n = normal(height, 12)
n[..., 2] = (height-.06)/.32
savetex('snow_banks', n*.5+.5, True)
