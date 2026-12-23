# 잡티를 지운 빛을 webp로: python pack.py 작업폴더 (_assets 아래 두 폴더에 저장)
import os
import shutil
import sys
import numpy as np
from PIL import Image
src = sys.argv[1]
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '_assets')
tex, model = f'{root}/texture/paper-village', f'{root}/3d/paper-village'
os.makedirs(tex, exist_ok=True)
os.makedirs(model, exist_ok=True)
total = 0
for f in sorted(os.listdir(src)):
    if f.endswith('_8.npy'):
        path = f'{tex}/{f[:-6]}.webp'
        Image.fromarray(np.load(f'{src}/{f}')).convert('RGB').save(path, quality=88, method=4)
        total += os.path.getsize(path)
shutil.copy(f'{src}/scales.json', tex)
shutil.copy(f'{src}/village.json', model)
shutil.copy(f'{src}/village.bin', f'{model}/village.mesh')  # .bin은 다운로드 관리 프로그램(IDM)이 가로챔
print(f'빛 {total / 1e6:.1f}MB · 모형 {os.path.getsize(model + "/village.mesh") / 1e6:.1f}MB')
