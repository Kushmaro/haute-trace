"""Resample two Copernicus GLO-30 cells to one shared horizon. See ELEVATION.md."""

from io import BytesIO
from pathlib import Path
from urllib.request import urlopen

import numpy as np
import tifffile


def cell(east):
    name = f"Copernicus_DSM_COG_10_N45_00_E{east:03}_00_DEM"
    with urlopen(f"https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif",
                 timeout=120) as response:
        return tifffile.imread(BytesIO(response.read()))


def grid(west, east):
    # The first point in each 1 arcsecond GLO-30 tile is at its NW corner.
    # Sample the centre and four shoulders of each 100 m cell. Favour the
    # higher samples slightly to keep knife-edge summits on the skyline.
    dem = np.hstack((west, east))
    if dem.shape != (3600, 7200):
        raise ValueError(f"Unexpected GLO-30 dimensions {dem.shape}")
    span = np.arange(-512, 513) * 100
    dx = 3600 / (111320 * np.cos(np.radians(45.51)))
    dy = 3600 / 111320
    cols = (6.91 - 6) * 3600 + span * dx
    rows = (46 - 45.51) * 3600 + span * dy

    def sample(x, z):
        i = np.rint(cols + x * dx).astype(int)
        j = np.rint(rows + z * dy).astype(int)
        return dem[np.ix_(j, i)]

    samples = np.stack([sample(0, 0), sample(-29, -29), sample(29, -29),
                        sample(-29, 29), sample(29, 29)])
    heights = .62 * samples.mean(axis=0) + .38 * samples.max(axis=0)
    if not (100 < heights.min() < 1000 and 4700 < heights.max() < 4900):
        raise ValueError("Missing or implausible Alpine heights")
    return heights.round().astype("<u2")


if __name__ == "__main__":
    data = Path(__file__).resolve().parents[1] / "dist" / "data"
    grid(cell(6), cell(7)).tofile(data / "alps.bin")
