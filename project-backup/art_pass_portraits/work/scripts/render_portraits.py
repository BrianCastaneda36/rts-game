# Starfall sidebar portrait/icon renderer (art pass). One Blender process, renders strictly sequentially.
# Usage: nice -n 10 ~/apps/blender -b --factory-startup -t 4 --python render_portraits.py -- jobs.json
# Transparent film + shadow catcher; compositing onto the race backdrop happens in compose.py.
import bpy, sys, json, math, os
from mathutils import Vector
jobs = json.load(open(sys.argv[sys.argv.index('--')+1]))
HDRI = '/workspace/assets_cc0/kloppenheim_06_puresky_1k.hdr'
# base colours from the concept sources (wave1_defenses/*.py); the v1 .glb exports these node-tinted mats as white
FIX = {'rock': (.12, .1, .08, 'rock'), 'scales': (.05, .18, .06, 'scale'), 'chitin': (.25, .2, .08, 'rock'), 'green': (.15, .25, .07, 'rock')}
def srgb2lin(c): return c/12.92 if c <= .04045 else ((c+.055)/1.055)**2.4
def hexlin(h): h = h.lstrip('#'); return tuple(srgb2lin(int(h[i:i+2], 16)/255) for i in (0, 2, 4))

def area(s, name, color, energy, size, loc, target):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = energy; l.size = size; l.color = color
    o = bpy.data.objects.new(name, l); s.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o

def fix_materials(j):
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        nt = m.node_tree; b = nt.nodes.get('Principled BSDF')
        if not b: continue
        f = FIX.get(m.name.split('.')[0])
        if f and j.get('fixmats', True) and not b.inputs['Base Color'].links:
            col = f[:3]; b.inputs['Base Color'].default_value = (*col, 1)
            tx = nt.nodes.new('ShaderNodeTexVoronoi' if f[3] == 'scale' else 'ShaderNodeTexNoise')
            tx.inputs['Scale'].default_value = 40 if f[3] == 'scale' else 8
            bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .4
            nt.links.new(tx.outputs['Distance' if f[3] == 'scale' else 'Fac'], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
            mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'
            mix.inputs[6].default_value = (*[c*.55 for c in col], 1); mix.inputs[7].default_value = (*[min(1, c*1.6) for c in col], 1)
            nt.links.new(tx.outputs['Distance' if f[3] == 'scale' else 'Fac'], mix.inputs[0]); nt.links.new(mix.outputs[2], b.inputs['Base Color'])
        for k, v in j.get('emit_scale', {}).items():
            if m.name.split('.')[0] == k: b.inputs['Emission Strength'].default_value *= v
        for k, pv in j.get('props', {}).items():
            if m.name.split('.')[0] == k:
                for inp, val in pv.items():
                    if inp in b.inputs: b.inputs[inp].default_value = val
        for k, v in j.get('basecol', {}).items():
            if m.name.split('.')[0] == k: b.inputs['Base Color'].default_value = (*v, 1)
        for k, v in j.get('alpha', {}).items():
            if m.name.split('.')[0] == k: b.inputs['Alpha'].default_value = v; m.blend_method = 'BLEND'

def pose():
    for a in [o for o in bpy.data.objects if o.type == 'ARMATURE']:
        ad = a.animation_data or a.animation_data_create()
        idle = next((x for x in bpy.data.actions if x.name.startswith('Idle') and a.name.split('.')[0] in x.name), None) or next((x for x in bpy.data.actions if x.name.startswith('Idle')), None)
        for t in ad.nla_tracks: t.mute = True
        if idle: ad.action = idle; bpy.context.scene.frame_set(int(idle.frame_range[0] + (idle.frame_range[1]-idle.frame_range[0])*.3))

def bounds(objs):
    dg = bpy.context.evaluated_depsgraph_get(); pts = []
    for o in objs:
        e = o.evaluated_get(dg); me = e.to_mesh(); mw = e.matrix_world
        pts += [mw @ v.co for v in me.vertices]; e.to_mesh_clear()
    lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)]); return lo, hi

for j in jobs:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'
    s.cycles.samples = j.get('samples', 48); s.cycles.use_denoising = True; s.cycles.use_adaptive_sampling = True
    s.render.resolution_x = s.render.resolution_y = j['w']; s.render.film_transparent = True; s.cycles.max_bounces = 6
    s.view_settings.view_transform = 'AgX'; s.view_settings.look = j.get('look', 'AgX - Medium High Contrast'); s.view_settings.exposure = j.get('exposure', 0.0)
    w = bpy.data.worlds.new('W'); s.world = w; w.use_nodes = True; nt = w.node_tree
    env = nt.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(HDRI)
    bg = nt.nodes['Background']; bg.inputs[1].default_value = j.get('env', .25); nt.links.new(env.outputs[0], bg.inputs[0])
    bpy.ops.import_scene.gltf(filepath=j['glb'])
    for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('Icosphere')]: bpy.data.objects.remove(o)  # importer's bone-display shape
    objs = [o for o in bpy.data.objects if o.type == 'MESH' and len(o.data.polygons)]
    fix_materials(j); pose(); bpy.context.view_layer.update()
    lo, hi = bounds(objs); c = (lo+hi)/2; dim = hi-lo; size = dim.length
    # shadow catcher
    bpy.ops.mesh.primitive_plane_add(size=size*6, location=(c.x, c.y, lo.z)); g = bpy.context.object; g.is_shadow_catcher = True
    focus = c.copy(); focus.z = lo.z + dim.z*j.get('fz', .5)
    el, az = math.radians(j.get('elev', 22)), math.radians(j.get('azim', -35))
    view = Vector((math.cos(el)*math.sin(az), -math.cos(el)*math.cos(az), math.sin(el)))
    cd = bpy.data.cameras.new('C'); cd.lens = j.get('lens', 70); cam = bpy.data.objects.new('C', cd); s.collection.objects.link(cam); s.camera = cam
    # fit: project bbox corners into camera plane, tight framing
    fwd = -view; right = fwd.cross(Vector((0, 0, 1))).normalized(); up = right.cross(fwd).normalized()
    corners = [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    half = max(max(abs((p-focus).dot(right)), abs((p-focus).dot(up))) for p in corners)
    fov = 2*math.atan(18/cd.lens); dist = half/math.tan(fov/2)
    cam.rotation_euler = fwd.to_track_quat('-Z', 'Y').to_euler()
    from bpy_extras.object_utils import world_to_camera_view
    sample = [Vector(v) for v in corners]
    dg = bpy.context.evaluated_depsgraph_get()
    for o in objs:   # hull sample of real vertices (bbox corners overestimate thin/diagonal shapes)
        e = o.evaluated_get(dg); me = e.to_mesh(); mw = e.matrix_world; vs = me.vertices; st = max(1, len(vs)//4000)
        sample += [mw @ vs[i].co for i in range(0, len(vs), st)]; e.to_mesh_clear()
    sample = sample[8:]
    tgt = j.get('fit', .86)   # fraction of frame the subject's largest extent fills
    for _ in range(6):
        cam.location = focus + view*dist; bpy.context.view_layer.update()
        pr = [world_to_camera_view(s, cam, p) for p in sample]
        ex = max(max(abs(q.x-.5), abs(q.y-.5)) for q in pr)*2
        dist *= ex/tgt
    # recentre on the projected silhouette
    pr = [world_to_camera_view(s, cam, p) for p in sample]
    cx = (min(q.x for q in pr)+max(q.x for q in pr))/2-.5; cy = (min(q.y for q in pr)+max(q.y for q in pr))/2-.5 - j.get('drop', .03)
    wfr = 2*dist*math.tan(fov/2); cam.location += right*cx*wfr + up*cy*wfr
    print('[fit] dist', round(dist, 2), 'extent', round(ex, 3))
    R = size*1.6; acc = hexlin(j['accent'])
    camdir = Vector((view.x, view.y, 0)).normalized(); side = Vector((-camdir.y, camdir.x, 0))
    E = j.get('light', 1.0)*size*size
    area(s, 'key', (1, .95, .88), 60*E, size*.6, c + (camdir*.8 + side*.9)*R + Vector((0, 0, R*.9)), c)        # key: front-left, high
    area(s, 'fill', (.80, .86, 1), 14*E, size*.9, c + (camdir*.9 - side*1.0)*R + Vector((0, 0, R*.25)), c)     # fill: front-right, low
    area(s, 'rim', acc, j.get('rim', 1.0)*110*E, size*.5, c - camdir*R*1.1 - side*R*.35 + Vector((0, 0, R*.7)), c)  # rim: behind, race accent
    area(s, 'rim2', acc, j.get('rim', 1.0)*45*E, size*.4, c - camdir*R*.9 + side*R*.8 + Vector((0, 0, R*.3)), c)
    s.render.filepath = j['out']; os.makedirs(os.path.dirname(j['out']), exist_ok=True)
    bpy.ops.render.render(write_still=True); print('[render] wrote', j['out'], 'dim', [round(v, 2) for v in dim], flush=True)
