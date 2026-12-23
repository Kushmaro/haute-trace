"""Project IGN BD TOPO shorelines onto the resort grids. See LAKES.md."""

import json
import math
import struct
import sys
from pathlib import Path
from statistics import median

from elevation import DATA, RESORTS, SIZE, STEP, columns


def lake_height(points, grid):
    # Pair crossings of each DEM row to sample inside even a concave shoreline.
    samples = []
    north = math.ceil(min(z for x, z in points) / STEP)
    south = math.ceil(max(z for x, z in points) / STEP)
    for row in range(north, south):
        z = row * STEP
        crossings = sorted(
            x0 + (z - z0) * (x1 - x0) / (z1 - z0)
            for (x0, z0), (x1, z1) in zip(points, points[1:])
            if (z0 > z) != (z1 > z)
        )
        base = (row + SIZE // 2) * (len(grid) // SIZE) + SIZE // 2
        for left, right in zip(crossings[::2], crossings[1::2]):
            samples.extend(grid[base + math.ceil(left / STEP):base + math.ceil(right / STEP)])
    return median(samples)


def lakes(resort, source):
    lon, lat = RESORTS[resort]
    scale = 111320 * math.cos(math.radians(lat))
    grid = struct.unpack(f"<{columns(resort) * SIZE}h", (DATA / f"{resort}-elevation.bin").read_bytes())
    data = json.loads(source.read_text())
    if data["numberMatched"] != len(data["features"]):
        raise ValueError(f"{resort} water extract was truncated")
    result = []
    for feature in data["features"]:
        p = feature["properties"]
        name = p["cpx_toponyme_de_plan_d_eau"]
        if not name or p["persistance"] != "Permanent" or p["nature"] not in ("Lac", "Retenue-barrage"):
            continue
        for ring, *_ in feature["geometry"]["coordinates"]:
            points = [[round((x - lon) * scale, 1), round((lat - y) * 111320, 1)] for x, y, *_ in ring]
            if any(max(abs(x), abs(z)) > 8900 for x, z in points):
                continue
            area = abs(sum(x * b - z * a for (x, z), (a, b) in zip(points, points[1:]))) / 2
            if area >= 3000:
                lake = {"name": name, "height": lake_height(points, grid), "points": points[:-1]}
                result.append((area, lake))
    return [lake for _, lake in sorted(result, reverse=True, key=lambda pair: pair[0])]


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    output = {key: lakes(key, folder / f"haute-lakes-{key}.json") for key in RESORTS}
    (DATA / "lakes.json").write_text(json.dumps(output, ensure_ascii=False, separators=(",", ":")) + "\n")
