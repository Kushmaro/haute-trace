"""Tileable snow in metres. Blender keeps normal and colour separately.
The game packs the two slopes with brightness, cut pressure or drift height."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from lib import fresh, savetex, srgb, sst, smax, np

N = 1024


def grain(span, seed):
    """Periodic Gaussian fields. Widths set particle size in metres.
    Rotate the filter in frequency space so oblique gusts still tile."""
    rng = np.random.default_rng(seed)
    k = N*2*np.pi/span
    x = np.fft.rfftfreq(N)*k
    y = np.fft.fftfreq(N)[:, None]*k

    def noise(width, length=None, angle=0):
        c, s = np.cos(angle), np.sin(angle)
        d = ((c*x+s*y)*width)**2 + ((c*y-s*x)*(length or width))**2
        a = rng.standard_normal((N, N), dtype='f')
        f = np.fft.irfft2(np.fft.rfft2(a)*np.exp(-.5*d))
        return ((f-f.mean())/f.std()).astype('f')

    return noise


def normal(h, span):
    scale = h.shape[0]/(2*span)
    dx, dy = [(np.roll(h, 1, axis)-np.roll(h, -1, axis))*scale for axis in (1, 0)]
    n = np.dstack((dx, dy, np.ones_like(dx)))
    return n/np.linalg.norm(n, axis=2, keepdims=True)


def snow(name, span, h, light):
    savetex('snow_'+name+'_normal', normal(h, span)*.5+.5, True)
    savetex('snow_'+name+'_color', srgb(0xe5effb)*light[..., None])


def carry(seed, steps, dx=3, dy=-1):
    """Gradually taper deposits behind a flake or wind lip.
    Each pass doubles the reach along the direction of travel."""
    step = 1
    while step < steps:
        deposit = np.roll(seed, (dy*step, dx*step), (0, 1))-step/steps
        seed = smax(seed, deposit, .092)
        step *= 2
    return seed


def groomed():
    n = grain(3, 2027)
    u = (np.arange(N, dtype='f')+.5)/N
    # Fifty teeth across the 3 m sheet leave a rounded crown between
    # troughs. The apron flexes slowly as individual teeth snag and release.
    pull = n(.068, .27)
    tooth = n(.016, .21)
    phase = 50*u+.073*pull+.039*tooth+.014*n(.008, .015)
    gap = abs((phase+.5) % 1-.5)
    rib = 1-sst(.055, .42+.073*np.tanh(tooth), gap)
    crust = sst(-.95, .96, n(.112, .184)+.51*n(.031, .060))
    worn = .55*sst(.45, 2.3, tooth+.43*pull+.49*n(.019, .042))
    comb = (.0135-.0045*crust)*(1-.92*worn)*(rib-.47)
    ice = .5*sst(1.35, 2.5, n(.045, .117, .16)+.45*n(.015, .034))*crust
    comb = comb*(1-.94*ice)-.0029*ice

    # Crumbling plates and kernels of corn snow catch between teeth.
    # Carry the loose fines along the rut until the next obstruction.
    cracks = n(.0034, .0057)
    apron = sst(-.38, .82, n(.064, .104)+.34*n(.018, .029)+.45*worn)
    plates = sst(1.62, 2.7, n(.026, .035)+.20*n(.008, .010)+.038*cracks)
    grains = .6*sst(1.05, 2.5, n(.0074, .009)+.22*cracks)
    wake = carry(plates, 32, 0, 1)-plates
    spill = (.10+.90*apron)*(.014*plates+.0074*grains+.0062*wake)
    surface = smax(comb, -.0057+spill, .0028)+.20*spill
    drag = .00063*n(.0046, .055)+.00085*n(.010, .077)
    grit = .00029*cracks+.0017*(grains-.21)
    face = surface+(drag+grit)*(1-.71*ice)-.0021*wake
    bed = .0027*n(.093, .163)+.0016*n(.031, .070)
    # The compressed glaze scatters less light than loose crystals.
    light = 1.01+13.8*face+4.4*bed-.050*ice-.011*worn
    snow('groomed', 3, face+bed, light)


def settle(h, *radii):
    # The finest material slumps sideways around each wind streak.
    # A three-texel footprint avoids stripes on oblique crests.
    for r in radii:
        for axis in (0, 1):
            h = (h+np.roll(h, r, axis)+np.roll(h, -r, axis))/3
    return h


def deflect(h, shift):
    # Deflect the wind tails across the larger contours.
    y = np.arange(N)[:, None]+shift
    k = np.floor(y).astype(int)
    x = np.arange(N)
    return h[k % N, x]*(1-(y-k))+h[(k+1) % N, x]*(y-k)


def wind(span):
    n = grain(span, 2130+span)
    angle = -.32  # Along the 3:1 wind direction used by carry().
    # Round shoulders interrupted by harder wind slab. Older lips
    # protrude through the softer layer as the wind scours the troughs.
    aspect = n(.15*span, .059*span, angle)
    slab = n(.041*span, .018*span, angle)+.24*n(.015*span, .007*span, angle)
    crust = sst(-.37, 1.37, n(.062*span, .037*span, angle)+.56*aspect)
    ridge = carry(sst(.26, 1.62, slab), 32)
    notch = sst(-.42, .34, slab)-sst(.34, 1.04, slab)
    coarse = span*(.0057*aspect+.0031*n(.063*span, .036*span, angle))
    coarse += span*(.0053+.0081*crust)*(ridge-.17*notch)

    cap = n(.015*span, .007*span, angle)+.22*n(.006*span, .003*span, angle)
    lip = carry(sst(.65, 1.78, cap), 16)
    cross = 4.3*n(.028*span, .022*span, angle)+1.4*n(.009*span, .007*span, angle)
    lift = span*(.0013+.0032*crust)*lip
    h = settle(deflect(coarse+lift, cross), 1)
    h -= h.mean()
    if span == 12:
        # Keep the 12 m sheet low frequency. B is height in the hollows.
        h = settle(h, 2)
        normal_map = normal(h, span)
        normal_map[..., 2] = (h-.054)/.32
        savetex('snow_banks', normal_map*.5+.5, True)
        return

    # Short eroded fins with grains of rime collecting at their feet.
    chips = n(.029, .013, angle)+.25*n(.008, .007)
    frost = carry(sst(.37, 1.83, chips), 4)
    detail = .006*(settle(frost, 1)-.34)+.0016*n(.027, .014, angle)+.00055*n(.0067)
    h += detail
    light = 1.012+.95*h+4.4*detail
    snow('powder', span, h, light)


def tracks():
    # A 24 m sheet. Work only in a narrow strip around each line.
    side, span = 2048, 24.
    step = span/side
    row = np.arange(side)[:, None]
    angle = (row+.5)*(2*np.pi/side)
    height = np.zeros((side, side), dtype='f')
    packing = np.zeros_like(height)
    scatter = np.random.default_rng(413)

    def variation(length):
        count = round(span/length)
        t = (row+.5)*count/side
        ramp = np.floor(t)+sst(0, 1, t % 1)
        return np.interp(ramp, np.arange(count), rng.uniform(-1, 1, count), period=count)

    for i in range(10):
        rng = np.random.default_rng(413+i)
        # A pair of traverses winds right around the tile. The other
        # riders link short and long turns, then drift across the fall line.
        a, b, c = rng.uniform(0, 2*np.pi, 3)
        traverse = 1 if i == 1 else -1 if i == 5 else 0
        freq = 2 if i in (0, 6, 9) else 1
        arc = freq*angle+a+.32*np.sin(angle+b)+.046*np.sin(3*angle+c)
        bend = np.sin(arc)
        radius = rng.uniform(1.3, 3.8)*(.39 if traverse else 1.)/freq
        line = span*i/10+.27*variation(4.)+radius*bend+.19*np.sin(2*angle+c)
        # Differentiate the periodic part before adding the traversal.
        slope = (np.roll(line, -1)-np.roll(line, 1))/(2*step)+traverse
        scale = np.hypot(1, slope)
        line += traverse*(row+.5)*step

        # Transfer pressure between edges. A braking skid spreads the
        # compressed base across a wider patch with a feathered boundary.
        turn = np.tanh(bend*6)
        brake = sst(.58, .98, np.sin(angle+c)+.13*variation(.74))
        load = sst(.07, .86, abs(np.sin(arc-.34)))
        weight = (.12+.88*load)*(.67+.33*np.cos(angle+b))*rng.uniform(.76, 1.)
        weight += .26*brake
        board = i % 4 == 2
        for sign in ([0] if board else [-1, 1]):
            force = weight*(.94+.25*sign*turn+.19*variation(.39))
            centre = line+sign*(.155+.034*np.sin(3*angle+b)+.008*variation(.55))*scale
            slide = (.138 if board else .057)*brake*(1+.12*variation(.64))
            centre += .46*turn*slide*scale
            half = (.030+.052*force if board else .024+.017*force)+slide
            # Bound the strip by the farthest thrown pieces on a skid.
            extent = int(np.ceil(np.max((half+.28)*scale)/step))+1
            col = np.floor(centre/step).astype(int)+np.arange(-extent, extent+1)
            d = ((col+.5)*step-centre)/scale
            grit = scatter.standard_normal(d.shape, dtype='f')
            chips = 3*settle(grit, 1)
            blocks = 2.14*settle(chips, 2, 3)
            edge = abs(d)-half+(.004+.005*brake)*variation(.112)+.0016*grit
            sidewall = 1+.76*turn*np.sign(d)
            lip = .024+.026*brake+.004*force
            plate = 1-sst(-lip, .016, edge)
            score = np.exp(-((edge+.011)/.017)**2)*sidewall
            pressure = .67+.047*chips+.089*blocks+.145*turn*d/half
            if board:
                # The trailing edge skips across a broad braking smear,
                # leaving a narrow scratch before the final loaded edge.
                skip = d-.36*turn*half+.011*variation(.28)
                scratch = np.exp(-(skip/.016)**2)
                scrape = sst(.062, .138, half)
                pressure += scrape*(.32*scratch-.23+.16*variation(.13))
            trench = pressure*plate+.45*score

            # Cut snow rolls up on the loaded edge. Fractured pieces
            # spread farther from the groove on a harder skid.
            rim = np.exp(-((edge-.032-.009*brake-.013*blocks)/lip)**2)
            falloff = sst(.013, .048, edge)*(1-sst(.080, .162+.078*brake, edge))
            pieces = sst(.43, 1.48, .62*chips+.61*blocks)*falloff
            bank = sidewall*(rim*(.34+1.12*sst(-1, 1.3, blocks))+(.81+.68*brake)*pieces)
            # Later tracks roll down earlier banks at intersections.
            at = row, col % side
            keep = 1-.85*np.minimum(1, plate*force)
            height[at] = height[at]*keep+force*(.014*bank-.020*trench)
            packing[at] = packing[at]*keep+force*(.90*trench-.255*bank)
    # .315 is untouched snow in the shader. Cuts go above, lips below.
    n = normal(height, span)
    n[..., 2] = np.clip(packing, -.45, 1.)*1.35-.37
    savetex('snow_cuts', n*.5+.5, True)


fresh(1, (64, 64))
groomed()
wind(6)
wind(12)
tracks()
