"""Bake terrain irradiance, sky visibility and exposed stone. See ELEVATION.md."""

import math
import time
from pathlib import Path
from urllib.request import urlopen

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

from elevation import DATA, EAST, RESORTS


def survey(name):
    lon, lat = RESORTS[name]
    span = EAST[name] + 9000
    scale = 111320 * math.cos(math.radians(lat))
    parts = []
    for half in range(2):
        x = lon + (-9000 + half * span / 2) / scale
        bounds = f"{x},{lat-9000/111320},{x+span/2/scale},{lat+9000/111320}"
        url = ("https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap"
               "&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&STYLES=normal"
               f"&CRS=IGNF:WGS84G&BBOX={bounds}&WIDTH={span//10}&HEIGHT=3600"
               "&FORMAT=image/x-bil%3Bbits%3D32")
        with urlopen(url, timeout=120) as response:
            parts.append(np.frombuffer(response.read(), "<f").reshape(3600, span // 10))
        time.sleep(1)
    height = np.hstack(parts)
    # As in elevation.py, extend the survey beyond its last row in the NE.
    for j in reversed(range(len(height)-1)):
        missing = height[j] == -99999
        height[j, missing] = height[j+1, missing]
    if not (400 < height.min() and height.max() < 4000):
        raise ValueError(f"{name}: incomplete IGN elevation coverage")
    return height


def cosine_sky(height, spacing, dx, dz, up):
    # Integrate the cosine-weighted visible sky above the terrain horizon in
    # each compass direction. The horizon never dips below the local tangent.
    rays = 48
    rows, cols = height.shape
    sky = np.zeros_like(height)
    for a in range(rays):
        angle = math.tau * a / rays
        u, v = math.cos(angle), math.sin(angle)
        tilt = u * dx + v * dz
        horizon = np.maximum(tilt, 0)
        steps = {(round(s * u), round(s * v))
                 for s in np.geomspace(1, 6200 / spacing, 48)}
        for i, j in steps:
            inside = np.s_[max(-j, 0):min(rows-j, rows), max(-i, 0):min(cols-i, cols)]
            toward = np.s_[max(j, 0):min(rows+j, rows), max(i, 0):min(cols+i, cols)]
            slope = (height[toward] - height[inside]) / (spacing * math.hypot(i, j))
            np.maximum(horizon[inside], slope, out=horizon[inside])
        # Integral of dot(normal, ray) * cos(elevation) from the horizon
        # angle to the zenith. A horizontal field without obstructions is 1.
        c2 = 1 / (1 + horizon * horizon)
        sky += (c2 - tilt * (math.pi / 2 - np.arctan(horizon) - horizon * c2))
    return sky * up / rays


def sunlight(height, spacing, sun, dx, dz, up):
    # Propagate a ray from each ridge along the same bearing as reliefShadows.
    x, y, z = sun
    k = min(abs(x), abs(z))
    i, j = round(-x / k), round(-z / k)
    field = height.copy()
    if abs(i) > abs(j):
        field = field.T
        i, j = j, i
    assert j > 0 and abs(i) == 1
    a, b = (np.s_[1:], np.s_[:-1]) if i == 1 else (np.s_[:-1], np.s_[1:])
    for r in range(j, len(field)):
        field[r, a] = np.maximum(field[r, a], field[r-j, b] - spacing * y / k)
    if abs(x) > abs(z):
        field = field.T
    cosine = np.maximum(0, (y - x * dx - z * dz) / math.hypot(*sun)) * up
    return cosine * np.exp(-.32 * (field - height))


def relief(height, sun, spacing=5):
    # A thin, settled snow cover damps the noise between survey samples.
    settled = gaussian_filter(height, .72)
    dz, dx = np.gradient(settled, spacing)
    up = 1 / np.sqrt(1 + dx * dx + dz * dz)
    irradiance = sunlight(settled, spacing, sun, dx, dz, up)
    sky = cosine_sky(settled, spacing, dx, dz, up)
    # Wind strips convex ridges. Sheltered gullies retain deeper snow.
    lip = (settled - gaussian_filter(settled, 4)) / (4 * spacing)
    steep = np.clip((.91 - up + .29 * lip) / .31, 0, 1)
    return np.stack((sky, irradiance, steep), axis=-1)


def bake(name, height):
    sun = (22, 8.6, -88) if name == 'les-arcs' else (-64, 34, -32)
    pixels = np.rint(relief(height, sun).clip(0, 1) * 255).astype('uint8')
    # The 10 m texture contains the average energy of the four 5 m samples.
    image = Image.fromarray(pixels).reduce(2)
    image.save(DATA / f"{name}-relief.webp", quality=92, method=6)


if __name__ == "__main__":
    for resort in RESORTS:
        bake(resort, survey(resort))
