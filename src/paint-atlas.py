"""Bake the field map from the same Three.js terrain and trails the player walks."""
from pathlib import Path
import json
import subprocess

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[1]
SIDE = 1024
sample = """
import {heightAt, trails} from './dist/world/landscape.js';
import {MAP_EDGE as EDGE} from './dist/world/atlas.js';
const size=Number(process.argv[1]), data=new Float32Array(size*size);
for(let z=0;z<size;z++) for(let x=0;x<size;x++)
 data[z*size+x]=heightAt(((x+.5)/size-.5)*2*EDGE,((z+.5)/size-.5)*2*EDGE);
process.stdout.write(Buffer.from(data.buffer));
process.stderr.write(JSON.stringify({edge:EDGE,trails}));
"""
samples = subprocess.run(["node", "--input-type=module", "-e", sample, str(SIDE)],
                         cwd=ROOT, capture_output=True, check=True)
height = np.frombuffer(samples.stdout, dtype=np.float32).reshape((SIDE, SIDE))
geography = json.loads(samples.stderr)
edge = geography["edge"]
extent = 2 * edge
pixel = extent / SIDE
z, x = (np.indices(height.shape) + 0.5) * pixel - edge
rng = np.random.default_rng(169)


def smooth(a, b, field):
    t = np.clip((field - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blend(base, other, amount):
    return base + (other - base) * amount[..., None]


# Colours on land follow the three regions, with continuous transitions.
sea = blend(np.array([58, 112, 125]), np.array([133, 185, 178]), smooth(-8, 0, height))
meadow = np.broadcast_to([171, 184, 153], height.shape + (3,))
uplands = blend(meadow, np.array([198, 174, 133]),
                smooth(33, 70, x) * (1 - smooth(-6, 40, z)))
uplands = blend(uplands, np.array([163, 161, 178]),
                (1 - smooth(-83, -43, x)) * (1 - smooth(-77, -35, z)))
uplands = blend(uplands, np.array([214, 208, 182]), smooth(20, 62, height))
coastal = blend(np.array([218, 205, 164]), uplands, smooth(0, 3.5, height))
paint = blend(sea, coastal, smooth(-.25, .25, height))
dz, dx = np.gradient(height, pixel)
slope = np.hypot(dx, dz)
light = (-.67 * dx - .59 * dz) / np.sqrt(1 + slope * slope)
shade = 30 * light + 12 * (height - gaussian_filter(height, 4.0))
# Widths are measured in pixels so the contour strokes remain consistent on steep ground.
interval = np.where(height < 0, 1.8, 4)
contour_distance = np.abs(((height + interval / 2) % interval) - interval / 2)
ink = (1 - smooth(.30, 1.5, contour_distance / np.maximum(.008, slope * pixel))) * smooth(.065, .29, slope)
shore = 1 - smooth(.15, .62, np.abs(height))
variation = gaussian_filter(rng.normal(size=height.shape), 9) * 50
colour = paint + (shade - 16 * ink - 21 * shore + variation + rng.normal(0, 1.6, height.shape))[..., None]
image = Image.fromarray(np.uint8(np.clip(colour, 0, 255)))
draw = ImageDraw.Draw(image, "RGBA")
for trail in geography["trails"]:
    points = [((px + edge) / extent * SIDE, (pz + edge) / extent * SIDE) for px, pz in trail]
    draw.line(points, fill=(101, 84, 56, 150), width=5, joint="curve")
    draw.line(points, fill=(249, 218, 156, 235), width=3, joint="curve")
image.save(ROOT / "dist/world/field-map.webp", quality=90, method=6)
