# 양기훈 「매화나무 위의 졸고 있는 새」에서 먹, 도장, 자라는 순서를 뽑음. 실행: python 071_ink-plum/tools/extract.py
import os
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

ROOT = os.path.join(os.path.dirname(__file__), '../../_assets/image/yang-gihun-plum')
im = np.asarray(Image.open(f'{ROOT}/source/1998.31_print.jpg').convert('RGB')).astype('f4') / 255
im = im[30:1286, 40:3368]  # 비단 화면만
H, W = im.shape[:2]
lin = np.where(im <= 0.04045, im / 12.92, ((im + 0.055) / 1.055) ** 2.4)
lum = lin @ np.array([0.2126, 0.7152, 0.0722], 'f4')
# 곳에 따라 다른 비단 색을 걷어 냄
small = lum[::8, ::8]
bg = nd.gaussian_filter(nd.percentile_filter(small, 82, size=45), 9)
bg = np.asarray(Image.fromarray(bg.astype('f4')).resize((W, H), Image.BICUBIC))
d = np.clip(-np.log(np.clip(lum / bg, 0.004, 4)), 0, 4)
# 붉은 도장은 따로
red = np.log((lin[..., 0] + 0.02) / (lin[..., 1] * 0.5 + lin[..., 2] * 0.5 + 0.02))
red = red - np.median(red)
u = W / 2521.2  # 2576 너비로 본 좌표
def box(x0, y0, x1, y1): return tuple(int(round(v)) for v in ((y0 * 1.32 - 30), (y1 * 1.32 - 30), (x0 * 1.32 - 40), (x1 * 1.32 - 40)))
seal = np.zeros((H, W), 'f4')
for b in [(2432, 76, 2482, 146), (422, 648, 494, 718), (410, 728, 506, 826)]:
    y0, y1, x0, x1 = box(*b)
    seal[y0:y1, x0:x1] = np.clip((nd.gaussian_filter(red[y0:y1, x0:x1], 0.7) - 0.16) / 0.42, 0, 1)
    d[y0:y1, x0:x1] = 0
soft = nd.gaussian_filter(d, 1.1)
# 비단의 가로세로 올과 얼룩은 먹 가까이에서만 남김
core = nd.binary_opening(nd.gaussian_filter(d, 2.2) > 0.2, iterations=2)
lab, n = nd.label(core)
size = nd.sum(core, lab, range(1, n + 1))
peak = nd.maximum(nd.gaussian_filter(d, 1.5), lab, range(1, n + 1))
yy, xx = np.mgrid[0:H, 0:W]
fx, fy = (xx + 40) / 1.32, (yy + 30) / 1.32
FLOWERS = [(960, 15, 1200, 160), (770, 190, 845, 262), (860, 140, 975, 290), (980, 290, 1075, 400), (1325, 645, 1560, 820), (1550, 800, 1660, 985), (1700, 885, 1860, 985)]
among = np.any([(fx > x0) & (fx < x1) & (fy > y0) & (fy < y1) for x0, y0, x1, y1 in FLOWERS], 0)
flower = nd.maximum(among, lab, range(1, n + 1))
keep = np.isin(lab, 1 + np.where((size > 70) & ((peak > 1.0) | (flower > 0) | (size > 6000)))[0])  # 비단의 옅은 얼룩은 버림
for x0, y0, x1, y1 in [(925, 430, 984, 600), (1262, 420, 1300, 520), (2080, 90, 2110, 140), (900, 950, 1010, 990)]: keep &= ~((fx > x0) & (fx < x1) & (fy > y0) & (fy < y1))
near = np.clip(1 - nd.distance_transform_edt(~keep) / 16, 0, 1)
ink = np.clip(soft - 0.07, 0, None) * near
D = np.clip(ink, 0, 3.6)
Image.fromarray((np.sqrt(D / 3.6) * 255 + 0.5).astype('u1')).convert('RGB').save(f'{ROOT}/ink.webp', quality=90, method=6)

# ---- 자라는 순서: 뿌리에서 먹을 따라간 거리 ----
q = 4
h, w = H // q, W // q
a = D[:h * q, :w * q].reshape(h, q, w, q).mean((1, 3))
Y, X = np.mgrid[0:h, 0:w]
px, py = (X * q + q / 2 + 40) / 1.32, (Y * q + q / 2 + 30) / 1.32
cost = 1 + 26 * np.exp(-a * 7)
idx = np.arange(h * w).reshape(h, w)
r, c, v = [], [], []
for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
    s0 = (slice(0, h - dy), slice(max(0, -dx), w - max(0, dx)))
    s1 = (slice(dy, h), slice(max(0, dx), w - max(0, -dx)))
    r.append(idx[s0].ravel()); c.append(idx[s1].ravel()); v.append(((cost[s0] + cost[s1]) * 0.5 * np.hypot(dx, dy)).ravel())
g = coo_matrix((np.concatenate(v), (np.concatenate(r), np.concatenate(c))), shape=(h * w, h * w)).tocsr()
def grow(x, y):
    j, i = int(np.clip((y * 1.32 - 30) / q, 1, h - 2)), int((x * 1.32 - 40) / q)
    return dijkstra(g, directed=False, indices=idx[j, i]).reshape(h, w)
def inside(*bs): return np.any([(px > x0) & (px < x1) & (py > y0) & (py < y1) for x0, y0, x1, y1 in bs], 0)
write = inside((2190, 40, 2452, 400), (400, 390, 790, 840))
bird = (((px - 1150) / 135) ** 2 + ((py - 460) / 118) ** 2 < 1) | inside((975, 440, 1060, 790))
blooms = inside(*FLOWERS)
stem2 = (px > 1770) & ~write & ~((px < 2050) & (py > 840))
leaves = (px > 1120) & (py < 520) & (px <= 1860) & ~stem2 & ~bird & ~((px < 1200) & (py < 160))
plum = ~(write | bird | stem2 | leaves)
order = np.zeros((h, w))
def place(mask, dist, t0, t1, power=1.0):
    k = mask & (a > 0.12)
    top = np.percentile(dist[k], 99.3)
    order[mask] = (t0 + (t1 - t0) * np.clip(dist / top, 0, 1.04) ** power)[mask]
trunk = grow(1050, 26)
place(plum, trunk, 0.02, 0.42)
place(bird, np.hypot(px - 1130, py - 400) + 0.35 * (py - 340), 0.27, 0.42)
place(leaves, grow(1590, 26), 0.36, 0.60)
place(stem2, grow(1782, 26), 0.42, 0.68)
# 글씨는 오른쪽 줄부터, 위에서 아래로
order[write] = np.where(px > 2330, 0.80 + (py - 60) / 330 * 0.045, np.where(px > 2100, 0.845 + (py - 60) / 330 * 0.045, np.where(px > 645, 0.89 + (py - 390) / 440 * 0.045, 0.935 + (py - 390) / 440 * 0.03)))[write]
order = nd.gaussian_filter(order, 0.8)
# 먹이 없는 자리는 가장 가까운 획의 순서를 따라, 획의 가장자리가 깨끗이 드러나게 함
near_ink = nd.distance_transform_edt(a <= 0.1, return_distances=False, return_indices=True)
order = np.where(write, order, order[tuple(near_ink)])
# 두 배로 촘촘하게
m = 2
order = nd.zoom(order, 2, order=1); fine = D[:h * q, :w * q].reshape(h * 2, m, w * 2, m).mean((1, 3))
up = lambda z: z.repeat(2, 0).repeat(2, 1)
# 옅은 꽃잎은 가지가 다 자란 뒤에 핌
pale = nd.gaussian_filter((up(blooms & plum) & (nd.gaussian_filter(fine, 1.2) < 0.72)).astype('f4'), 1.2)
order = order + pale * (0.5 + (order - 0.02) * -0.45)
# 꽃잎이 둘러싼 안쪽: 붉은 물이 드는 자리
bl = np.asarray(Image.fromarray(blooms.astype('u1') * 255).resize((W, H), Image.NEAREST)) > 0
rim = bl & (nd.gaussian_filter(D, 1.5) > 0.12)
full = nd.binary_fill_holes(nd.binary_closing(rim, iterations=9))
dark = nd.binary_dilation(nd.gaussian_filter(D, 2.5) > 0.85, iterations=3)
petal = nd.binary_opening(full & ~dark, iterations=5)
pl, pn = nd.label(petal)
petal = np.isin(pl, 1 + np.where(nd.sum(petal, pl, range(1, pn + 1)) > 520)[0])
petal = nd.gaussian_filter(petal.astype('f4'), 5)[:h * q, :w * q].reshape(h * 2, m, w * 2, m).mean((1, 3))
# 바람에 흔들리는 정도: 댓잎과 가지 끝
sway = np.where(leaves | stem2, np.clip(np.hypot(px - np.where(stem2, 1790, 1590), py - 20) / 520, 0, 1.3), 0)
sway = np.where(plum, np.clip((trunk / np.percentile(trunk[plum & (a > 0.12)], 98)) - 0.45, 0, 1) * 0.55, sway)
sway[write | bird] = 0
sway = nd.zoom(nd.gaussian_filter(sway, 14), 2, order=1)
Image.fromarray(np.dstack([np.clip(order, 0, 1) * 255, np.clip(sway / 1.3, 0, 1) * 255, np.clip(petal, 0, 1) * 255]).round().astype('u1')).save(f'{ROOT}/order.png')
Image.fromarray((seal * 255).astype('u1')).convert('RGB').resize((W // 2, H // 2), Image.LANCZOS).save(f'{ROOT}/seal.png')
print(W, H, 'D', np.percentile(D, [50, 80, 90, 95, 99]).round(2), 'seal', seal.max())
