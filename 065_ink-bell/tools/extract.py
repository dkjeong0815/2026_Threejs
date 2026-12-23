# 인왕제색도 사진에서 종이 색을 걷어 내고 먹의 짙기만 뽑음. 실행: python 065_ink-bell/tools/extract.py
import os
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = os.path.join(os.path.dirname(__file__), '../../_assets/image/inwangjesaekdo')
im = np.asarray(Image.open(f'{ROOT}/source/Inwangjesaekdo.jpg').convert('RGB')).astype('f4') / 255
H, W = im.shape[:2]
lin = np.where(im <= 0.04045, im / 12.92, ((im + 0.055) / 1.055) ** 2.4)
lin = np.stack([nd.gaussian_filter(lin[..., k], 2.0) for k in range(3)], -1)  # 인쇄 망점 지우기
lum = lin @ np.array([0.2126, 0.7152, 0.0722], 'f4')
paper = np.percentile(lum, 93)
d = -np.log(np.clip(lum / paper, 0.004, 1))
d = d + 0.55 * (d - nd.gaussian_filter(d, 3.2))  # 흐려진 획을 되살림
toe = 0.13                                       # 종이 얼룩은 거의 지우고 옅은 안개는 남김
d = np.clip(d, 0, None)
d = d * d / (d + toe)
OW, OH = 2816, round(2816 * H / W)
def resize(a, w, h): return np.asarray(Image.fromarray(a.astype('f4')).resize((w, h), Image.LANCZOS))
D = np.clip(resize(d, OW, OH), 0, 3.6)
Image.fromarray((np.sqrt(D / 3.6) * 255 + 0.5).astype('u1')).convert('RGB').save(f'{ROOT}/ink.webp', quality=88, method=6)

# 붉은 도장
u = W / 1800
x0, y0, x1, y1 = [round(v * u) for v in (1685, 222, 1750, 325)]
c = lin[y0:y1, x0:x1]
red = np.log((c[..., 0] + 0.02) / (c[..., 1] * 0.5 + c[..., 2] * 0.5 + 0.02))
red = np.clip((red - np.percentile(red, 25)) / 0.30, 0, 1)
edge = np.minimum.outer(np.minimum(np.arange(y1 - y0), np.arange(y1 - y0)[::-1]), np.full(x1 - x0, 1e9))
edge = np.minimum(edge, np.minimum(np.arange(x1 - x0), np.arange(x1 - x0)[::-1])[None])
Image.fromarray((red * np.clip(edge / 5, 0, 1) * 255).astype('u1')).convert('RGB').save(f'{ROOT}/seal.png')
print('seal box', x0 / W, y0 / H, x1 / W, y1 / H)

# 몇 번째 종소리에 스며들지: (x, y, 옅은 먹, 짙은 먹). 1800x1045 좌표
SEEDS = [(150,900,1,3),(320,870,1,4),(500,830,2,9),(200,600,2,8),(420,600,3,8),(100,420,4,10),(140,230,5,11),(280,380,4,10),(430,370,5,12),(560,500,3,9),
 (600,330,6,13),(700,120,7,14),(860,60,7,15),(880,230,8,16),(820,400,6,15),(960,420,8,17),(950,530,5,17),(760,660,9,18),(880,740,9,18),(1000,750,10,19),
 (720,950,11,20),(900,960,12,21),(1080,960,12,22),(1300,960,13,23),(1550,960,13,24),(1400,850,14,25),(1720,850,14,24),(1650,720,15,26),(1150,720,10,20),
 (1300,620,15,27),(1480,620,16,27),(1150,520,16,26),(1350,420,20,28),(1550,430,21,29),(1720,470,22,29),(1000,130,17,29),(1150,250,23,30),(1230,80,24,31),
 (1430,120,25,32),(1400,250,24,31),(1580,230,25,32)]
OX, OY = 704, 409
rng = np.random.default_rng(3)
warp = [nd.zoom(rng.normal(size=(18, 30)), (OY / 18, OX / 30), order=3)[:OY, :OX] * 26 for _ in range(2)]
yy, xx = np.mgrid[0:OY, 0:OX]
px, py = xx / OX * 1800, yy / OY * 1045
qx, qy = px + warp[0], py + warp[1]
near = np.argmin([(qx - a) ** 2 + ((qy - b) * 1.25) ** 2 for a, b, _, _ in SEEDS], 0)
o = np.array([(a, b) for _, _, a, b in SEEDS])[near]
o[(px > 1655) & (px < 1792) & (py > 112) & (py < 334)] = 33  # 정선의 글씨와 도장은 마지막에
rgb = np.dstack([o[..., 0] * 7, o[..., 1] * 7, np.zeros_like(near)]).astype('u1')
Image.fromarray(rgb).save(f'{ROOT}/order.png')
print(OW, OH, 'paper', paper, 'D', np.percentile(D, [5, 25, 50, 75, 95, 99.9]).round(2))
Image.fromarray((np.exp(-D) ** (1 / 2.2) * 255).astype('u1')).save(os.environ.get('PREVIEW', os.devnull) if os.environ.get('PREVIEW') else f'{ROOT}/source/preview.png')
