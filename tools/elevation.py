"""Rebuild the two 20 m height grids from IGN RGE ALTI. See ELEVATION.md."""

import math
import struct
import time
from pathlib import Path
from urllib.request import urlopen

RESORTS = {"tignes": (6.9, 45.46), "les-arcs": (6.81, 45.565)}
SIZE = 901
STEP = 20
DATA = Path(__file__).resolve().parents[1] / "dist" / "data"


def source_url(lon, lat):
    # WMS bounds follow pixel edges. The outer pixel centers are at ±9000 m.
    dy = SIZE * STEP / 2 / 111320
    dx = dy / math.cos(math.radians(lat))
    return (
        "https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap"
        "&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&STYLES=normal"
        f"&CRS=IGNF:WGS84G&BBOX={lon-dx},{lat-dy},{lon+dx},{lat+dy}"
        f"&WIDTH={SIZE}&HEIGHT={SIZE}&FORMAT=image/x-bil%3Bbits%3D32"
    )


def save_grid(name, raw):
    if len(raw) != SIZE * SIZE * 4:
        raise ValueError(f"{name}: expected a {SIZE} × {SIZE} float32 raster")
    output = bytearray(SIZE * SIZE * 2)
    for i, (height,) in enumerate(struct.iter_unpack("<f", raw)):
        if not 400 < height < 4000:
            raise ValueError(f"{name}: missing or implausible height at sample {i}")
        struct.pack_into("<h", output, 2 * i, round(height))
    DATA.mkdir(exist_ok=True)
    (DATA / f"{name}-elevation.bin").write_bytes(output)


if __name__ == "__main__":
    for index, (resort, center) in enumerate(RESORTS.items()):
        if index:
            time.sleep(1)  # IGN permits one raster request per second.
        with urlopen(source_url(*center), timeout=90) as response:
            save_grid(resort, response.read())
