"""Rebuild the two 20 m height grids from IGN RGE ALTI. See ELEVATION.md."""

import math
import struct
import time
from pathlib import Path
from urllib.request import urlopen

RESORTS = {"tignes": (6.9, 45.46), "les-arcs": (6.81, 45.565)}
EAST = {"tignes": 15000, "les-arcs": 9000}
SIZE = 901
STEP = 20
DATA = Path(__file__).resolve().parents[1] / "dist" / "data"


def columns(name):
    return (9000 + EAST[name]) // STEP + 1


def source_url(name):
    # Keep both projections anchored at the original northwest sample.
    lon, lat = RESORTS[name]
    dy = SIZE * STEP / 2 / 111320
    dx = dy / math.cos(math.radians(lat))
    east = (EAST[name] + STEP / 2) / 111320 / math.cos(math.radians(lat))
    return (
        "https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap"
        "&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&STYLES=normal"
        f"&CRS=IGNF:WGS84G&BBOX={lon-dx},{lat-dy},{lon+east},{lat+dy}"
        f"&WIDTH={columns(name)}&HEIGHT={SIZE}&FORMAT=image/x-bil%3Bbits%3D32"
    )


def save_grid(name, raw):
    width = columns(name)
    if len(raw) != width * SIZE * 4:
        raise ValueError(f"{name}: expected a {width} × {SIZE} float32 raster")
    output = bytearray(width * SIZE * 2)
    for i in reversed(range(width * SIZE)):
        height = struct.unpack_from("<f", raw, 4 * i)[0]
        # The IGN tile ends in the far northeast, beyond all runs. Extend
        # its last surveyed row northwards over this corner of the backdrop.
        if height == -99999 and name == "tignes" and i // width < 75 and i % width >= 963:
            height = struct.unpack_from("<h", output, 2 * (i + width))[0]
        if not 400 < height < 4000:
            raise ValueError(f"{name}: missing or implausible height at sample {i}")
        struct.pack_into("<h", output, 2 * i, round(height))
    DATA.mkdir(exist_ok=True)
    (DATA / f"{name}-elevation.bin").write_bytes(output)


if __name__ == "__main__":
    for index, resort in enumerate(RESORTS):
        if index:
            time.sleep(1)  # IGN permits one raster request per second.
        with urlopen(source_url(resort), timeout=90) as response:
            save_grid(resort, response.read())
