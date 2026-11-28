"""
Generates three seamless 512x512 textures for the control task:
  diffuse.png  - glazed bricks, random warm colours, light grout
  specular.png - grayscale mask: glossy bricks (bright), matte grout (dark)
  normal.png   - tangent-space normal map (OpenGL convention, +Y = up in the
                 image) derived from a brick height map with a Sobel filter.

Usage: python -I make_textures.py <output_dir>
"""
import sys, os
import numpy as np
from PIL import Image

N = 512
ROWS = 4                 # brick rows
BRICK_W = 256            # brick width in px (2 bricks per row)
ROW_H = N // ROWS
MORTAR = 10              # grout width in px
rng = np.random.default_rng(7)


def gauss(a, sigma):
    """Seamless (periodic) gaussian blur via FFT."""
    f = np.fft.fftfreq(a.shape[0])[:, None] ** 2 + np.fft.fftfreq(a.shape[1])[None, :] ** 2
    k = np.exp(-2 * (np.pi ** 2) * (sigma ** 2) * f)
    return np.real(np.fft.ifft2(np.fft.fft2(a) * k))


yy, xx = np.mgrid[0:N, 0:N]
row = yy // ROW_H
shift = np.where(row % 2 == 1, BRICK_W // 2, 0)
xs = (xx + shift) % N
bx = xs % BRICK_W
by = yy % ROW_H
mortar = (bx < MORTAR) | (by < MORTAR)
brick_col = xs // BRICK_W
brick_id = row * 2 + brick_col

# --- height map -----------------------------------------------------------
height = gauss((~mortar).astype(float), 3.0)
grain = gauss(rng.standard_normal((N, N)), 1.2)
height = height + 0.10 * grain / grain.std() * 0.15
height = np.clip(height, 0, None)

# --- diffuse --------------------------------------------------------------
base = np.array([[0.72, 0.28, 0.20], [0.80, 0.42, 0.22], [0.62, 0.22, 0.18],
                 [0.85, 0.55, 0.30], [0.55, 0.30, 0.25], [0.78, 0.35, 0.28],
                 [0.68, 0.40, 0.20], [0.74, 0.25, 0.22]])
col = base[brick_id % len(base)]
mottling = 1.0 + 0.18 * gauss(rng.standard_normal((N, N)), 6) / 0.02 * 0.05
diffuse = col * mottling[..., None] * (0.92 + 0.08 * grain[..., None] / grain.std())
grout = np.array([0.78, 0.76, 0.70]) * (0.9 + 0.1 * grain[..., None] / grain.std())
diffuse = np.where(mortar[..., None], grout, diffuse)
# soften the brick/grout boundary
soft = gauss(mortar.astype(float), 1.5)[..., None]
diffuse = diffuse * (1 - soft) + grout * soft
diffuse = np.clip(diffuse, 0, 1)

# --- specular mask --------------------------------------------------------
scratch = gauss(rng.standard_normal((N, N)), 2.0)
scratch = scratch / scratch.std()
spec = np.where(mortar, 0.04, 0.85 + 0.12 * np.clip(scratch, -1, 1))
spec = np.clip(gauss(spec, 1.0), 0, 1)

# --- normal map (Sobel, periodic) ------------------------------------------
def sobel(h):
    """Returns (dh/dx towards the RIGHT, dh/dy towards the TOP of the image)."""
    r = lambda dy, dx: np.roll(np.roll(h, dy, 0), dx, 1)   # r(dy,dx)[y,x] = h[y-dy, x-dx]
    gx = (r(0, -1) * 2 + r(-1, -1) + r(1, -1)) - (r(0, 1) * 2 + r(-1, 1) + r(1, 1))      # h[x+1] - h[x-1]
    gy_down = (r(-1, 0) * 2 + r(-1, -1) + r(-1, 1)) - (r(1, 0) * 2 + r(1, -1) + r(1, 1))  # h[y+1] - h[y-1]
    return gx / 8.0, -gy_down / 8.0      # image rows grow downward, so "up" is the negative

dhx, dhy_up = sobel(height)
STRENGTH = 5.0
nx, ny, nz = -dhx * STRENGTH, -dhy_up * STRENGTH, np.ones((N, N))
ln = np.sqrt(nx ** 2 + ny ** 2 + nz ** 2)
normal = np.stack([nx / ln, ny / ln, nz / ln], axis=-1) * 0.5 + 0.5

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
to8 = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
Image.fromarray(to8(diffuse), "RGB").save(os.path.join(out, "diffuse.png"))
Image.fromarray(to8(spec), "L").save(os.path.join(out, "specular.png"))
Image.fromarray(to8(normal), "RGB").save(os.path.join(out, "normal.png"))
print("written to", out)
