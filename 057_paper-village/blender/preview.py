# blender -b --python preview.py -- 저장폴더 [day|night|close ...]
import math
import sys
import os
import bpy
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scene import setup, only, CAM, LOOK, FOV
args = sys.argv[sys.argv.index('--') + 1:]
s, ob, p, groups, boxes, tips = setup()
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
s.collection.objects.link(cam)
s.camera = cam
cam.data.sensor_fit = 'VERTICAL'
s.render.resolution_x, s.render.resolution_y = 1600, 900
s.cycles.samples = 96
s.cycles.use_denoising = True
s.view_settings.view_transform = 'AgX'
warm = [k for k in groups if k not in ('sun', 'moon')]
def shot(name, pos, look, fov):
    cam.location = pos
    cam.rotation_euler = (Vector(look) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.angle = math.radians(fov)
    s.render.filepath = f'{args[0]}/pv_{name}.png'
    bpy.ops.render.render(write_still=True)
for a in args[1:]:
    if a == 'day':
        only(s, groups, ['sun'], (0.55, 0.62, 0.72)); shot('day', CAM, LOOK, FOV)
    if a == 'close':
        only(s, groups, ['sun'], (0.55, 0.62, 0.72)); shot('close', (0.6, -9.5, 3.0), (1.3, 0.6, 1.9), 28)
    if a == 'night':
        for k in warm:
            for o in groups[k]:
                o.data.color = (1, 0.52, 0.2)
        groups['moon'][0].data.color = (0.5, 0.68, 1); groups['moon'][0].data.energy = 0.25
        only(s, groups, ['moon'] + warm, (0.012, 0.02, 0.045)); shot('night', CAM, LOOK, FOV); shot('nclose', (-1.2, -9.5, 2.6), (-0.6, 0, 1.9), 28)
