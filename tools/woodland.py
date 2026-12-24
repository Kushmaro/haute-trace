"""Rebuild the two woodland masks from ESA WorldCover 2021 v200. See ELEVATION.md."""

import math
import sys
from pathlib import Path

import numpy as np
from tifffile import TiffFile

from elevation import DATA, EAST, RESORTS


def cover(image, name):
    lon, lat = RESORTS[name]
    # Area raster, NW corner (6 E, 48 N), 3 degrees over 36,000 pixels.
    # Count 16 regular samples in each 20 m cell, in the local IGN projection.
    x = np.arange(-8997.5, EAST[name], 5)
    z = np.arange(-8997.5, 9000, 5)
    columns = ((lon - 6 + x / (111320 * math.cos(math.radians(lat)))) * 12000).astype(int)
    rows = ((48 - lat + z / 111320) * 12000).astype(int)
    forest = image[np.ix_(rows, columns)] == 10
    counts = forest.reshape(len(z) // 4, 4, -1, 4).sum(axis=(1, 3))
    # Four coverage levels. Store four west-to-east cells in each byte.
    levels = ((counts * 3 + 8) // 16).astype(np.uint8)
    return (levels[:, 0::4] | levels[:, 1::4] << 2 |
            levels[:, 2::4] << 4 | levels[:, 3::4] << 6)


if __name__ == "__main__":
    with TiffFile(Path(sys.argv[1])) as source:
        page = source.pages[0]
        if page.shape != (36000, 36000) or page.geotiff_tags["ModelTiepoint"][3:5] != [6., 48.]:
            raise ValueError("Expected the ESA WorldCover N45E006 Map tile")
        # Decode to a temporary memory map so the 1.3 GB tile needn't fit in RAM.
        image = page.asarray(out="memmap")
        for resort in RESORTS:
            cover(image, resort).tofile(DATA / f"{resort}-woodland.bin")
