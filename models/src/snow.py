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


def noise(nx, ny):
    """Wrap both axes, including the derivatives at the edges."""
    def axis(n):
        pos = uv*n
        i = pos.astype(np.int32)
        f = pos-i
        return i, (i+1) % n, f*f*(3-2*f)
    a, b, x = axis(nx)
    c, d, y = axis(ny)
    grid = rng.uniform(-1, 1, (ny, nx))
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
fin = (.5+.5*np.cos(2*np.pi*phase))**.61
flute = (fin-.5)*(1-.68*wear)
h = .012*flute+.003*chips-.0013*pits+.004*noise(31, 8)+.002*noise(64, 50)
snow('groomed', 3, h, 1+.17*flute-.074*pits+.061*chips+.036*noise(34, 17))

# Wind slab over six metres. Round backs, a steeper lee edge, then small,
# broken sastrugi. The two frequencies are skewed relative to one another.
flow = 3*u+8*v+.63*noise(3, 5)+.185*noise(6, 12)+.035*noise(23, 35)
lip = (.5+.5*np.sin(2*np.pi*flow))**2*sst(-.55, .4, noise(5, 6))
drift = noise(3, 5)+.32*noise(6, 12)+.085*noise(13, 30)
crust = sst(-.4,.15,noise(7, 17)+.36*noise(29, 68))
flakes = noise(117, 204)+.54*noise(283, 290)
h = .115*drift+.034*lip+.012*crust+.005*noise(41, 104)+.0025*flakes
snow('powder', 6, h, 1+.062*drift+.076*lip+.054*(crust-.5)+.046*flakes)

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
    bend = np.sin(angle+a+.29*np.sin(angle+b))
    line = i*metres/10+rng.uniform(1.3, 3.8)*bend+.24*np.sin(2*angle+c)
    strength = (.58+.40*np.sin(2*angle+b)) * rng.uniform(.68, 1.)
    drift = np.sqrt(1+(np.gradient(line[:, 0])*side/metres)**2)[:, None]
    board = i % 4 == 2
    for sign in ([0] if board else [-1, 1]):
        centre = line+sign*(.155+.034*np.sin(3*angle+b))*drift
        col = np.floor(centre*side/metres).astype(int)+np.arange(-44, 45)
        d = ((col+.5)*metres/side-centre)/drift
        d += rng.normal(0, .0028, d.shape)
        half = (.065 if board else .035)+(.092 if board else .022)*strength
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
