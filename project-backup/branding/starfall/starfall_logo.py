"""STARFALL 3D logo — Blender 4.2 / Cycles CPU.
blender -b -P starfall_logo.py -- --mode word|icon --res 4096 --samples 96 --out file.png [--blend file.blend]
Extruded Orbitron Black, boolean 'meteor cut' slicing through every letter, beveled after the cut,
brushed-gold face over gunmetal sides (anisotropic), studio HDRI + warm key + cool rims,
emissive meteor trail seen through the cut and behind the word. Transparent film."""
import bpy, sys, math, argparse
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('--mode', default='word'); ap.add_argument('--res', type=int, default=1600)
ap.add_argument('--samples', type=int, default=64); ap.add_argument('--out', default='/tmp/sf.png')
ap.add_argument('--blend', default=''); ap.add_argument('--threads', type=int, default=4)
A = ap.parse_args(argv)
FONT = '/workspace/branding/starfall/work/Orbitron-Black.ttf'
HDRI = '/workspace/motion/assets/hdri/studio_small_09_2k.hdr'
CUT_ANG = math.radians(3.6)          # meteor line: rises left -> right (falls toward the left)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def mesh_from_text(body, spacing=1.06, bevel=0.016):
    cu = bpy.data.curves.new('txt', 'FONT'); cu.body = body
    cu.font = bpy.data.fonts.load(FONT); cu.size = 1.0; cu.space_character = spacing
    cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = 0.10; cu.resolution_u = 24
    cu.bevel_depth = bevel; cu.bevel_resolution = 5; cu.offset = -bevel * 0.5
    ob = bpy.data.objects.new('word', cu); sc.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob

def cutter(name, length, gap, y0, ang):
    bpy.ops.mesh.primitive_cube_add(size=1)
    c = bpy.context.active_object; c.name = name
    c.scale = (length, gap, 2.0); c.location = (0, y0, 0); c.rotation_euler = (0, 0, ang)
    c.hide_render = True; c.display_type = 'WIRE'; return c

def finish(ob, bevel_w=None):
    """smooth everything, but hard-split the flat caps and the boolean cut walls so the big
    cap n-gons never get averaged normals (that caused the blotches)."""
    import bmesh
    me = ob.data; bm = bmesh.new(); bm.from_mesh(me); bm.normal_update()
    for f in bm.faces: f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) != 2: e.smooth = False; continue
        f1, f2 = e.link_faces
        cap1, cap2 = abs(f1.normal.z) > .999, abs(f2.normal.z) > .999
        if cap1 != cap2 or f1.normal.angle(f2.normal, 0) > math.radians(40): e.smooth = False
    bm.to_mesh(me); bm.free()

# ---------- materials ----------
def node_mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); return m, nt

def metal_mat():
    m, nt = node_mat('StarfallMetal'); N = nt.nodes; L = nt.links
    out = N.new('ShaderNodeOutputMaterial'); bs = N.new('ShaderNodeBsdfPrincipled')
    tc = N.new('ShaderNodeTexCoord'); sep_n = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Normal'], sep_n.inputs[0])
    sep_p = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sep_p.inputs[0])
    # face factor: object-space normal Z (front cap = +Z)
    face = N.new('ShaderNodeMapRange'); face.inputs['From Min'].default_value = .55; face.inputs['From Max'].default_value = .97
    L.new(sep_n.outputs['Z'], face.inputs['Value'])
    # vertical gradient on the face: bright gold top -> deep gold -> gunmetal bottom
    grad = N.new('ShaderNodeMapRange'); grad.inputs['From Min'].default_value = -.30; grad.inputs['From Max'].default_value = .30
    L.new(sep_p.outputs['Y'], grad.inputs['Value'])
    ramp = N.new('ShaderNodeValToRGB'); cr = ramp.color_ramp
    cr.elements[0].position = 0.0; cr.elements[0].color = (0.40, 0.43, 0.48, 1)      # gunmetal (bottom)
    cr.elements[1].position = 0.30; cr.elements[1].color = (0.50, 0.38, 0.20, 1)     # bronze
    e = cr.elements.new(0.47); e.color = (0.90, 0.50, 0.10, 1)                       # deep gold just under the horizon
    e = cr.elements.new(0.53); e.color = (1.0, 0.70, 0.22, 1)                        # horizon jump -> rich gold
    e = cr.elements.new(0.85); e.color = (1.0, 0.80, 0.40, 1)
    e = cr.elements.new(1.0); e.color = (1.0, 0.92, 0.70, 1)                         # pale gold top edge
    L.new(grad.outputs['Result'], ramp.inputs['Fac'])
    side = N.new('ShaderNodeRGB'); side.outputs[0].default_value = (0.26, 0.27, 0.30, 1)   # gunmetal sides
    mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    L.new(face.outputs['Result'], mix.inputs['Factor']); L.new(side.outputs[0], mix.inputs[6]); L.new(ramp.outputs['Color'], mix.inputs[7])
    L.new(mix.outputs[2], bs.inputs['Base Color'])
    bs.inputs['Metallic'].default_value = 1.0
    # brushed roughness: noise stretched along X
    mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0.6, 90, 90); L.new(tc.outputs['Object'], mp.inputs['Vector'])
    nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.0; nz.inputs['Detail'].default_value = 6
    L.new(mp.outputs[0], nz.inputs['Vector'])
    rr = N.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = .14; rr.inputs['To Max'].default_value = .22
    L.new(nz.outputs['Fac'], rr.inputs['Value'])
    rmix = N.new('ShaderNodeMix'); rmix.data_type = 'FLOAT'; rmix.inputs[2].default_value = 0.34  # sides rougher
    L.new(face.outputs['Result'], rmix.inputs['Factor']); L.new(rr.outputs['Result'], rmix.inputs[3])
    L.new(rmix.outputs[0], bs.inputs['Roughness'])
    bs.inputs['Anisotropic'].default_value = 0.75
    tg = N.new('ShaderNodeTangent'); tg.direction_type = 'RADIAL'; tg.axis = 'Y'   # radial about Y ~ tangent along X on the face
    L.new(tg.outputs[0], bs.inputs['Tangent'])
    bs.inputs['Coat Weight'].default_value = 0.15; bs.inputs['Coat Roughness'].default_value = 0.08
    L.new(bs.outputs[0], out.inputs[0]); return m

def streak_mat(core_col=(1.0, 0.82, 0.55), glow_col=(1.0, 0.45, 0.12), power=14.0, head_len=0.02):
    """UV.x = 0 at head .. 1 at tail; UV.y across. Emission with alpha mask."""
    m, nt = node_mat('Meteor'); N = nt.nodes; L = nt.links
    out = N.new('ShaderNodeOutputMaterial'); uv = N.new('ShaderNodeTexCoord'); sp = N.new('ShaderNodeSeparateXYZ')
    L.new(uv.outputs['UV'], sp.inputs[0])
    # across profile: gaussian-ish via 1 - |2y-1| ^ p
    a1 = N.new('ShaderNodeMath'); a1.operation = 'MULTIPLY_ADD'; a1.inputs[1].default_value = 2; a1.inputs[2].default_value = -1
    L.new(sp.outputs['Y'], a1.inputs[0])
    ab = N.new('ShaderNodeMath'); ab.operation = 'ABSOLUTE'; L.new(a1.outputs[0], ab.inputs[0])
    # taper: width shrinks along tail -> divide |y| by (1 - 0.85 x)
    tp = N.new('ShaderNodeMath'); tp.operation = 'MULTIPLY_ADD'; tp.inputs[1].default_value = -0.88; tp.inputs[2].default_value = 1
    L.new(sp.outputs['X'], tp.inputs[0])
    dv = N.new('ShaderNodeMath'); dv.operation = 'DIVIDE'; L.new(ab.outputs[0], dv.inputs[0]); L.new(tp.outputs[0], dv.inputs[1])
    prof = N.new('ShaderNodeMapRange'); prof.inputs['From Min'].default_value = 1; prof.inputs['From Max'].default_value = 0
    prof.interpolation_type = 'SMOOTHERSTEP'; L.new(dv.outputs[0], prof.inputs['Value'])
    core = N.new('ShaderNodeMath'); core.operation = 'POWER'; core.inputs[1].default_value = 6; L.new(prof.outputs['Result'], core.inputs[0])
    # along: bright at head, fades to tail
    al = N.new('ShaderNodeMapRange'); al.inputs['From Min'].default_value = 0; al.inputs['From Max'].default_value = 1
    al.inputs['To Min'].default_value = 1; al.inputs['To Max'].default_value = 0; al.interpolation_type = 'SMOOTHSTEP'
    L.new(sp.outputs['X'], al.inputs['Value'])
    alp = N.new('ShaderNodeMath'); alp.operation = 'POWER'; alp.inputs[1].default_value = 1.6; L.new(al.outputs['Result'], alp.inputs[0])
    head = N.new('ShaderNodeMapRange'); head.inputs['From Min'].default_value = 0.0; head.inputs['From Max'].default_value = head_len; head.interpolation_type = 'SMOOTHSTEP'
    L.new(sp.outputs['X'], head.inputs['Value'])           # soft start of head
    mask = N.new('ShaderNodeMath'); mask.operation = 'MULTIPLY'; L.new(prof.outputs['Result'], mask.inputs[0]); L.new(alp.outputs[0], mask.inputs[1])
    mask2 = N.new('ShaderNodeMath'); mask2.operation = 'MULTIPLY'; L.new(mask.outputs[0], mask2.inputs[0]); L.new(head.outputs['Result'], mask2.inputs[1])
    colmix = N.new('ShaderNodeMix'); colmix.data_type = 'RGBA'; colmix.inputs[6].default_value = (*glow_col, 1); colmix.inputs[7].default_value = (*core_col, 1)
    L.new(core.outputs[0], colmix.inputs['Factor'])
    em = N.new('ShaderNodeEmission'); L.new(colmix.outputs[2], em.inputs['Color'])
    st = N.new('ShaderNodeMath'); st.operation = 'MULTIPLY_ADD'; st.inputs[1].default_value = power; st.inputs[2].default_value = 1.0
    L.new(core.outputs[0], st.inputs[0]); L.new(st.outputs[0], em.inputs['Strength'])
    tr = N.new('ShaderNodeBsdfTransparent'); mx = N.new('ShaderNodeMixShader')
    L.new(mask2.outputs[0], mx.inputs[0]); L.new(tr.outputs[0], mx.inputs[1]); L.new(em.outputs[0], mx.inputs[2])
    L.new(mx.outputs[0], out.inputs[0])
    m.blend_method = 'BLEND'; return m

def streak(name, length, width, head_xy, ang, z, mat):
    """ribbon from head (UV x=0) going toward +ang direction for `length`"""
    import bmesh
    me = bpy.data.meshes.new(name); bm = bmesh.new(); uvl = bm.loops.layers.uv.new()
    d = Vector((math.cos(ang), math.sin(ang), 0)); n = Vector((-d.y, d.x, 0))
    h = Vector((head_xy[0], head_xy[1], z)); segs = 40
    verts = []
    for i in range(segs + 1):
        u = i / segs; p = h + d * (length * u)
        w = width
        verts.append((bm.verts.new(p - n * w / 2), bm.verts.new(p + n * w / 2), u))
    for i in range(segs):
        a0, b0, u0 = verts[i]; a1, b1, u1 = verts[i + 1]
        f = bm.faces.new((a0, a1, b1, b0))
        for lp, uvv in zip(f.loops, ((u0, 0), (u1, 0), (u1, 1), (u0, 1))): lp[uvl].uv = uvv
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); me.materials.append(mat)
    ob.visible_shadow = False; ob.visible_diffuse = False; ob.visible_glossy = True
    return ob

def head_light(pos, power, col=(1, .7, .4), r=.06):
    ld = bpy.data.lights.new('meteor_head', 'POINT'); ld.energy = power; ld.color = col; ld.shadow_soft_size = r
    lo = bpy.data.objects.new('meteor_head', ld); lo.location = pos; sc.collection.objects.link(lo)

# ---------- build ----------
metal = metal_mat()
if A.mode == 'word':
    ob = mesh_from_text('STARFALL')
    dims = ob.dimensions; print('word dims', tuple(dims))
    cut_y = -0.02
    c = cutter('cut', 30, 0.048, cut_y, CUT_ANG)
    b = ob.modifiers.new('cut', 'BOOLEAN'); b.object = c; b.operation = 'DIFFERENCE'; b.solver = 'EXACT'
    bpy.context.view_layer.objects.active = ob; bpy.ops.object.modifier_apply(modifier='cut')
    finish(ob)
    ob.data.materials.append(metal)
    W2 = dims.x / 2
    # meteor: head beyond the left of the 'S', trail rising to the right through the cut, past the word
    hx = -W2 - 0.55; hy = cut_y + math.tan(CUT_ANG) * hx
    sm = streak_mat(core_col=(1.0, 0.86, 0.62), glow_col=(1.0, 0.42, 0.08), power=5.0)
    streak('trail', W2 * 2 + 2.6, 0.16, (hx, hy), CUT_ANG, -0.06, sm)            # behind the cut, seen through it
    sm2 = streak_mat(core_col=(1.0, 0.5, 0.15), glow_col=(0.9, 0.25, 0.04), power=1.5, head_len=0.05)
    t2 = streak('trail_wide', W2 * 2 + 1.6, 0.42, (hx, hy), CUT_ANG, -0.12, sm2)  # wide soft halo behind
    for m_ in t2.data.materials: pass
    head_light((hx + 0.05, hy, 0.25), 6.0)
    frame_w, frame_h = dims.x + 2.3, 1.9
    cam_target = Vector((-.42, 0, 0))
else:   # icon: monogram S with the meteor slicing it
    ob = mesh_from_text('S', 1.0)
    dims = ob.dimensions; ob.scale = (1.0, 1.0, 1.4); bpy.ops.object.transform_apply(scale=True)
    ang = math.radians(28)
    c = cutter('cut', 10, 0.055, 0.0, ang)
    b = ob.modifiers.new('cut', 'BOOLEAN'); b.object = c; b.operation = 'DIFFERENCE'; b.solver = 'EXACT'
    bpy.context.view_layer.objects.active = ob; bpy.ops.object.modifier_apply(modifier='cut')
    finish(ob); ob.data.materials.append(metal)
    hx = -0.50; hy = math.tan(ang) * hx
    streak('trail', 1.45, 0.15, (hx, hy), ang, -0.06, streak_mat(core_col=(1.0, 0.86, 0.62), glow_col=(1.0, 0.42, 0.08), power=5.0, head_len=0.08))
    streak('trail_wide', 1.3, 0.36, (hx, hy), ang, -0.12, streak_mat(core_col=(1.0, 0.5, 0.15), glow_col=(0.9, 0.25, 0.04), power=1.5, head_len=0.18))
    head_light((hx + 0.04, hy, 0.25), 3.0)
    frame_w, frame_h = 1.22, 1.22
    cam_target = Vector((0, 0, 0))

# ---------- world / lights ----------
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; wn = w.node_tree; wn.nodes.clear()
env = wn.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(HDRI)
mp = wn.nodes.new('ShaderNodeMapping'); tc = wn.nodes.new('ShaderNodeTexCoord'); mp.inputs['Rotation'].default_value = (0, 0, math.radians(110))
wn.links.new(tc.outputs['Generated'], mp.inputs[0]); wn.links.new(mp.outputs[0], env.inputs[0])
bg = wn.nodes.new('ShaderNodeBackground'); bg.inputs['Strength'].default_value = 0.9
wo = wn.nodes.new('ShaderNodeOutputWorld'); wn.links.new(env.outputs[0], bg.inputs[0]); wn.links.new(bg.outputs[0], wo.inputs[0])

def area(name, loc, rot, size, power, col):
    ld = bpy.data.lights.new(name, 'AREA'); ld.shape = 'RECTANGLE'; ld.size, ld.size_y = size; ld.energy = power; ld.color = col
    lo = bpy.data.objects.new(name, ld); lo.location = loc; lo.rotation_euler = [math.radians(a) for a in rot]
    sc.collection.objects.link(lo); return lo
s = frame_w / 8.5
area('key', (-3 * s, 4.5, 6), (-35, -25, 0), (6 * s, 1.0), 900 * s, (1.0, .9, .78))          # warm soft key, above-left, wide strip -> long highlight
area('top_strip', (0, 1.5, 5), (-15, 0, 0), (14 * s, .25), 500 * s, (1, .95, .9))           # thin strip for a crisp bevel line on top edges
area('rim_L', (-6 * s, -1.0, -2.5), (180 + 30, -40, 0), (2, 2), 900 * s, (.55, .72, 1.0))  # cool rims from behind
area('rim_R', (6 * s, -1.0, -2.5), (180 + 30, 40, 0), (2, 2), 900 * s, (.55, .72, 1.0))
area('under', (0, -5, 1.5), (60, 0, 0), (10 * s, 1.0), 120 * s, (1.0, .55, .25))             # warm bounce from below (meteor glow)

# word lies in XY with front cap +Z -> camera looks down -Z, slightly from below
cam_d = bpy.data.cameras.new('cam'); cam_d.lens = 85; cam_d.sensor_fit = 'HORIZONTAL'
cam = bpy.data.objects.new('cam', cam_d); sc.collection.objects.link(cam); sc.camera = cam
tilt = math.radians(-4 if A.mode == 'word' else -5)
dist = (frame_w / 2) / math.tan(cam_d.angle_x / 2) if A.mode == 'word' else (frame_w / 2) / math.tan(cam_d.angle_x / 2)
cam.location = cam_target + Vector((0, dist * math.sin(tilt), dist * math.cos(tilt)))
d = (cam_target - cam.location); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

r = sc.render; r.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = A.samples
sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'; sc.cycles.use_adaptive_sampling = True
sc.cycles.max_bounces = 8; sc.cycles.glossy_bounces = 6; sc.cycles.transparent_max_bounces = 16
r.film_transparent = True; r.threads_mode = 'FIXED'; r.threads = A.threads
r.resolution_x = A.res; r.resolution_y = int(A.res * frame_h / frame_w); r.resolution_percentage = 100
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '16'
sc.view_settings.view_transform = 'Filmic'; sc.view_settings.look = 'High Contrast'; sc.view_settings.exposure = 0.45
r.filepath = A.out
if A.blend: bpy.ops.wm.save_as_mainfile(filepath=A.blend)
bpy.ops.render.render(write_still=True)
print('WROTE', A.out, r.resolution_x, r.resolution_y)
