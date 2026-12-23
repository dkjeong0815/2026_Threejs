# Blender 장면 준비: 모형, 종이 재질, 등불 묶음, 카메라
import math
import os
import sys
import bpy
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import village

CAM, LOOK, FOV = (0.6, -20.5, 5.0), (0.35, 1.0, 2.75), 25


def paper_material(name, through):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes
    n.clear()
    out = n.new('ShaderNodeOutputMaterial')
    d = n.new('ShaderNodeBsdfDiffuse')
    d.inputs[0].default_value = (0.86, 0.86, 0.86, 1)
    if through:
        t = n.new('ShaderNodeBsdfTranslucent')
        t.inputs[0].default_value = (0.86, 0.86, 0.86, 1)
        mix = n.new('ShaderNodeMixShader')
        mix.inputs[0].default_value = through
        m.node_tree.links.new(d.outputs[0], mix.inputs[1])
        m.node_tree.links.new(t.outputs[0], mix.inputs[2])
        m.node_tree.links.new(mix.outputs[0], out.inputs[0])
    else:
        m.node_tree.links.new(d.outputs[0], out.inputs[0])
    return m


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'OPTIX'
    s.cycles.device = 'GPU'
    p, lights, boxes, tips = village.build()
    me = bpy.data.meshes.new('village')
    me.from_pydata(p.v, [], p.f)
    me.materials.append(paper_material('card', 0))
    me.materials.append(paper_material('thin', 0.3))
    me.polygons.foreach_set('material_index', p.mat)
    ob = bpy.data.objects.new('village', me)
    s.collection.objects.link(ob)
    print('면', len(p.f), '점', len(p.v))
    # 빛 묶음마다 켜고 끌 수 있게 모아 둠
    groups = {}
    def sun(name, rot, angle, power):
        l = bpy.data.lights.new(name, 'SUN')
        l.angle = angle
        l.energy = power
        o = bpy.data.objects.new(name, l)
        o.rotation_euler = rot
        s.collection.objects.link(o)
        groups[name] = [o]
    sun('sun', (math.radians(60), 0, math.radians(-58)), 0.045, 3.2)
    sun('moon', (math.radians(48), 0, math.radians(142)), 0.07, 2.4)
    for name, ls in lights.items():
        groups[name] = []
        for pos, k in ls:
            l = bpy.data.lights.new(name, 'POINT')
            l.energy = {'tree': 9, 'church': 26}.get(name, 24) * k
            l.shadow_soft_size = 0.05
            o = bpy.data.objects.new(name, l)
            o.location = pos
            s.collection.objects.link(o)
            groups[name].append(o)
    w = bpy.data.worlds.new('sky')
    s.world = w
    w.use_nodes = True
    return s, ob, p, groups, boxes, tips


def only(scene, groups, names, sky):
    for k, os_ in groups.items():
        for o in os_:
            o.hide_render = k not in names
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (*sky, 1)
