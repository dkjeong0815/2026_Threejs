# 빛을 묶음별로 나눠 굽기
#   blender -b --factory-startup --python bake.py -- 작업폴더 크기 샘플 [묶음 ...]
# 작업폴더에 묶음마다 <이름>.npy(32비트 회색)와 모형 village.bin/json을 남김. 이미 있는 묶음은 건너뜀
import array
import json
import os
import sys
import time
import bpy
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scene import setup, only, CAM, LOOK, FOV

out, size, spp, *names = sys.argv[sys.argv.index('--') + 1:]
size, spp = int(size), int(spp)
os.makedirs(out, exist_ok=True)
s, ob, p, groups, boxes, tips = setup()

# ---- 같은 조각의 점을 합치고 종이 결 좌표를 넣음 ----
key, verts, faces, meta = {}, [], [], []
for f, uv, src_isl in zip(p.f, p.uv, p.isl):
    isl = src_isl
    row = []
    for i, (u, v) in zip(f, uv):
        k = (isl, round(u, 4), round(v, 4))
        if k not in key:
            key[k] = len(verts)
            verts.append(p.v[i])
        row.append(key[k])
    faces.append(row)
keep = [i for i, r in enumerate(faces) if len(set(r)) == len(r)]
me = bpy.data.meshes.new('packed')
me.from_pydata(verts, [], [faces[i] for i in keep])
for m in ob.data.materials:
    me.materials.append(m)
me.polygons.foreach_set('material_index', [p.mat[i] for i in keep])
metric = me.uv_layers.new(name='paper')
light = me.uv_layers.new(name='light')
paper, first = [], []
for i in keep:
    for u, v in p.uv[i]:
        paper += [u, v]
        first += [u * p.dens[i], v * p.dens[i]]
metric.data.foreach_set('uv', paper)
light.data.foreach_set('uv', first)
ob.data = me
me.uv_layers.active = light
light.active_render = True

t = time.time()
bpy.context.view_layer.objects.active = ob
ob.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', scale=True, margin_method='FRACTION', margin=1.6 / 4096, shape_method='AABB')
bpy.ops.object.mode_set(mode='OBJECT')
me = ob.data
light = me.uv_layers['light']
uv = np.empty(len(me.loops) * 2, np.float32)
light.data.foreach_get('uv', uv)
uv = uv.reshape(-1, 2)
pp = np.array(paper, np.float32).reshape(-1, 2)

# ---- 모형 내보내기: 자리 3 + 조각 번호, 빛 좌표 2, 종이 결 좌표 2 (모두 16비트) ----
tris, corner, index, pos, ids, uvl, uvp = [], {}, [], [], [], [], []
co = np.array([tuple(v.co) for v in me.vertices], np.float32)
area = 0
for poly, src in zip(me.polygons, keep):
    loop = []
    for li in poly.loop_indices:
        vi = me.loops[li].vertex_index
        if vi not in corner:
            corner[vi] = len(pos)
            pos.append(co[vi]); ids.append(p.pid[src]); uvl.append(uv[li]); uvp.append(pp[li])
        loop.append(corner[vi])
    a = uv[list(poly.loop_indices)]
    area += abs(sum(a[i - 1][0] * a[i][1] - a[i][0] * a[i - 1][1] for i in range(len(a)))) / 2
    for i in range(1, len(loop) - 1):
        index += [loop[0], loop[i], loop[i + 1]]
pos = np.array(pos)
lo, hi = pos.min(0), pos.max(0)
q = np.round((pos - lo) / (hi - lo) * 65535).astype(np.uint16)
uvp = np.array(uvp)
uvp[:, 0] = np.mod(uvp[:, 0], 512)
head = np.concatenate([q, np.array(ids, np.uint16)[:, None], np.round(np.array(uvl) * 65535).clip(0, 65535).astype(np.uint16), uvp.astype(np.float16).view(np.uint16)], 1)
with open(f'{out}/village.bin', 'wb') as f:
    f.write(head.astype(np.uint16).tobytes())
    f.write(np.array(index, np.uint32).tobytes())
json.dump({'vertices': len(pos), 'indices': len(index), 'min': lo.tolist(), 'max': hi.tolist(), 'boxes': boxes, 'tips': [[round(c, 3) for c in t_] for t_ in tips], 'camera': [CAM, LOOK, FOV]}, open(f'{out}/village.json', 'w'))
print(f'펼치기 {time.time() - t:.0f}초 · 점 {len(pos)} · 채움 {area:.2f}', flush=True)

# ---- 굽기 ----
s.cycles.samples = spp
s.cycles.use_denoising = False
s.cycles.use_adaptive_sampling = False
s.cycles.max_bounces = 10
s.cycles.diffuse_bounces = 8
s.cycles.transmission_bounces = 8
s.cycles.sample_clamp_indirect = 6
s.render.bake.margin = 3
img = bpy.data.images.new('bake', size, size, float_buffer=True, alpha=False)
img.colorspace_settings.name = 'Non-Color'
for m in me.materials:
    n = m.node_tree.nodes.new('ShaderNodeTexImage')
    n.image = img
    m.node_tree.nodes.active = n
    n.select = True
buf = np.empty(size * size * 4, np.float32)
for name in names or ['sky', *groups]:
    path = f'{out}/{name}.npy'
    if os.path.exists(path):
        continue
    t = time.time()
    only(s, groups, [name], (1, 1, 1) if name == 'sky' else (0, 0, 0))
    bpy.ops.object.bake(type='COMBINED', pass_filter={'DIRECT', 'INDIRECT', 'DIFFUSE', 'TRANSMISSION', 'EMIT'}, use_clear=True, margin=3)
    img.pixels.foreach_get(buf)
    np.save(path, buf.reshape(size, size, 4)[:, :, 0].astype(np.float16))
    print(f'{name} {time.time() - t:.0f}초 · 평균 {buf[::4].mean():.3f}', flush=True)
