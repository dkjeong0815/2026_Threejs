# 구운 빛의 잡티를 지우고 웹용 그림으로 저장: blender -b --factory-startup --python denoise.py -- 작업폴더 저장폴더
import json
import os
import sys
import bpy
import numpy as np
src, dst = sys.argv[sys.argv.index('--') + 1:][:2]
os.makedirs(dst, exist_ok=True)
s = bpy.context.scene
s.render.engine = 'CYCLES'
s.cycles.samples = 1
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
s.collection.objects.link(bpy.data.objects.new('c', bpy.data.cameras.new('c')))
s.camera = bpy.data.objects['c']
tree = bpy.data.node_groups.new('clean', 'CompositorNodeTree')
s.compositing_node_group = tree
tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
ni, nd, no = tree.nodes.new('CompositorNodeImage'), tree.nodes.new('CompositorNodeDenoise'), tree.nodes.new('NodeGroupOutput')
tree.links.new(ni.outputs[0], nd.inputs[0])
tree.links.new(nd.outputs[0], no.inputs[0])
s.render.image_settings.file_format = 'OPEN_EXR'
s.render.image_settings.color_depth = '32'
s.render.resolution_percentage = 100
s.view_settings.view_transform = 'Raw'
scales = {}
for f in sorted(os.listdir(src)):
    if not f.endswith(".npy") or f.endswith("_8.npy"):
        continue
    name = f[:-4]
    a = np.load(f'{src}/{f}').astype(np.float32)
    n = a.shape[0]
    s.render.resolution_x = s.render.resolution_y = n
    img = bpy.data.images.new(name, n, n, float_buffer=True, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    b = np.ones((n, n, 4), np.float32)
    b[:, :, :3] = a[:, :, None]
    img.pixels.foreach_set(b.ravel())
    img.update()
    ni.image = img
    s.render.filepath = f'{src}/{name}_clean.exr'
    bpy.ops.render.render(write_still=True)
    r = bpy.data.images.load(s.render.filepath)
    r.colorspace_settings.name = 'Non-Color'
    c = np.empty(n * n * 4, np.float32)
    r.pixels.foreach_get(c)
    c = c.reshape(n, n, 4)[:, :, 0]
    k = float(np.percentile(c, 99.9)) if name in ('sky', 'sun', 'moon') else min(6.0, float(np.percentile(c, 99.9)))
    scales[name] = round(k, 4)
    np.save(f'{src}/{name}_8.npy', np.round(np.sqrt(np.clip(c[::-1] / k, 0, 1)) * 255).astype(np.uint8))
    bpy.data.images.remove(img)
    bpy.data.images.remove(r)
    os.remove(s.render.filepath)
    print(name, k, flush=True)
json.dump(scales, open(f'{dst}/scales.json', 'w'))
