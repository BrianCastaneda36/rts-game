"""STARFALL 3D logo — Blender 4.2 / Cycles CPU.
blender -b -P starfall_logo.py -- --mode word|icon --res 4096 --samples 96 --out file.png [--blend file.blend]
Extruded Orbitron Black, boolean 'meteor cut' slicing through every letter, beveled after the cut,
brushed-gold face over gunmetal sides (anisotropic), studio HDRI + warm key + cool rims,
emissive meteor trail seen through the cut and behind the word. Transparent film."""
import bpy, sys, math, argparse, os
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('--mode', default='word'); ap.add_argument('--res', type=int, default=1600)
ap.add_argument('--samples', type=int, default=64); ap.add_argument('--out', default='/tmp/sf.png')
ap.add_argument('--blend', default=''); ap.add_argument('--threads', type=int, default=4)
ap.add_argument('--view', default='AgX'); ap.add_argument('--look', default='Punchy'); ap.add_argument('--exposure', type=float, default=0.0)
ap.add_argument('--hdri_strength', type=float, default=0.9)
ap.add_argument('--size', default='large', help='icon optical size: large | mid | small (simplified, bolder)')
ap.add_argument('--gold_metal', type=float, default=1.0); ap.add_argument('--halo_pow', type=float, default=1.0); ap.add_argument('--halo_gain', type=float, default=1.0); ap.add_argument('--keyscale', type=float, default=1.0); ap.add_argument('--gold_lo', default='1.0,0.60,0.13'); ap.add_argument('--gold_hi', default='1.0,0.76,0.28'); ap.add_argument('--gold_top', default='1.0,0.92,0.72'); ap.add_argument('--gold_gain', type=float, default=1.0); ap.add_argument('--card', type=float, default=0.0); ap.add_argument('--gm_metal', type=float, default=0.78)
ap.add_argument('--under', type=float, default=0.0, help='warm bounce strength (v1 = 120*s, orange)')
A = ap.parse_args(argv)
FONT = '/workspace/branding/starfall/work/Orbitron-Black.ttf'
HDRI = '/workspace/motion/assets/hdri/studio_small_09_2k.hdr'
CUT_ANG = math.radians(3.6)          # meteor line: rises left -> right (falls toward the left)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def mesh_from_text(body, spacing=1.06, bevel=0.016, embolden=0.0):
    cu = bpy.data.curves.new('txt', 'FONT'); cu.body = body
    cu.font = bpy.data.fonts.load(FONT); cu.size = 1.0; cu.space_character = spacing
    cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = 0.10; cu.resolution_u = 24
    cu.bevel_depth = bevel; cu.bevel_resolution = 5; cu.offset = -bevel * 0.5 + embolden
    ob = bpy.data.objects.new('word', cu); sc.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob

def bold_S(W=0.72, H=0.80, bar=0.205, gap=0.095, stub=0.22, r=0.27, r2=0.05, bevel=0.026):
    """Hand-built blocky 'S' for tiny sizes (optical-size drawing): rectangle minus two offset slots, so the counters
    are wide open and survive down to 32 px. Rounded outer corners, same extrude/bevel recipe as the font mesh."""
    import math as m
    x0, x1, y0, y1 = -W / 2, W / 2, -H / 2, H / 2
    # outline (counter-clockwise), notch1 open to the LEFT (lower), notch2 open to the RIGHT (upper)
    yb1, yb2 = y0 + bar, y0 + bar + gap                   # lower slot y-range
    yt1, yt2 = y1 - bar - gap, y1 - bar                   # upper slot y-range
    P = []
    def arc(cx, cy, a0, a1, rr, n=10):
        for i in range(n + 1):
            a = m.radians(a0 + (a1 - a0) * i / n); P.append((cx + rr * m.cos(a), cy + rr * m.sin(a)))
    arc(x0 + r2, y0 + r2, 180, 270, r2)      # bottom-left (small)
    arc(x1 - r, y0 + r, 270, 360, r)         # bottom-right (big)
    P.append((x1, yt1)); P.append((x0 + stub, yt1)); P.append((x0 + stub, yt2)); P.append((x1, yt2))   # upper slot, open right
    arc(x1 - r2, y1 - r2, 0, 90, r2)         # top-right (small)
    arc(x0 + r, y1 - r, 90, 180, r)          # top-left (big)
    P.append((x0, yb2)); P.append((x1 - stub, yb2)); P.append((x1 - stub, yb1)); P.append((x0, yb1))   # lower slot, open left
    # NOTE: order above is a closed loop; right edge: bottom-right arc -> (x1, yt1) goes up the right side
    cu = bpy.data.curves.new('bs', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    cu.extrude = float(os.environ.get('SF_EXTRUDE', 0.10)); cu.bevel_depth = bevel; cu.bevel_resolution = 5; cu.offset = -bevel * 0.5
    sp = cu.splines.new('POLY'); sp.points.add(len(P) - 1)
    for p, (x, y) in zip(sp.points, P): p.co = (x, y, 0, 1)
    sp.use_cyclic_u = True
    ob = bpy.data.objects.new('S', cu); sc.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5)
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

GOLD_GAIN = 1.0
GOLD_METAL = 1.0
GOLD_TOP = (1.0, 0.92, 0.72, 1)
GM_METAL = 0.78  # overridden by --gm_metal below
GOLD_LO = (1.0, 0.60, 0.13, 1); GOLD_HI = (1.0, 0.76, 0.28, 1)
GM_BOTTOM = (0.035, 0.044, 0.07, 1); GM_MID = (0.085, 0.108, 0.16, 1); GM_UPPER = (0.20, 0.245, 0.34, 1)
SIDE_COL = (0.22, 0.26, 0.34, 1); ROUGH = (0.14, 0.22); ANISO = 0.75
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
    # v2: gold above a crisp horizon, COOL polished gunmetal below. No bronze/brown stop anywhere: the
    # transition goes gold -> champagne -> white-steel -> blue steel -> dark gunmetal, all within ~7 % of the height,
    # so linear interpolation never passes through a muddy orange-grey. Values are linear-light base colours
    # (Khronos/Substance metal reflectance guidance: polished metals 0.5-1.0 linear; the darker gunmetal values are
    # the *reflectance of a dark blued steel*, which is why it also needs smooth, low roughness to sparkle).
    cr.elements[0].position = 0.0;  cr.elements[0].color = GM_BOTTOM                      # deep gunmetal (bottom edge)
    cr.elements[1].position = 1.0;  cr.elements[1].color = GOLD_TOP                          # pale gold top edge
    for pos, col in ((0.26, GM_MID), (0.38, GM_UPPER), (0.428, (0.62, 0.68, 0.78, 1)), (0.446, (0.90, 0.90, 0.88, 1)),
                     (0.464, (1.0, 0.86, 0.58, 1)), (0.49, GOLD_LO), (0.80, GOLD_HI)):
        e = cr.elements.new(pos); e.color = col
    L.new(grad.outputs['Result'], ramp.inputs['Fac'])
    side = N.new('ShaderNodeRGB'); side.outputs[0].default_value = SIDE_COL   # cool gunmetal sides
    mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    gg = N.new('ShaderNodeMapRange'); gg.inputs['From Min'].default_value = 0.42; gg.inputs['From Max'].default_value = 0.50
    gg.inputs['To Min'].default_value = 1.0; gg.inputs['To Max'].default_value = GOLD_GAIN; L.new(grad.outputs['Result'], gg.inputs['Value'])
    gsc = N.new('ShaderNodeVectorMath'); gsc.operation = 'SCALE'; L.new(ramp.outputs['Color'], gsc.inputs[0]); L.new(gg.outputs['Result'], gsc.inputs['Scale'])
    L.new(face.outputs['Result'], mix.inputs['Factor']); L.new(side.outputs[0], mix.inputs[6]); L.new(gsc.outputs[0], mix.inputs[7])
    L.new(mix.outputs[2], bs.inputs['Base Color'])
    # gunmetal region is a *blued, polished steel* with a little diffuse body (metallic < 1): it catches the key and
    # HDRI so it shows form and a blue-grey sheen instead of reflecting the dark studio as pure black
    mt = N.new('ShaderNodeMapRange'); mt.inputs['From Min'].default_value = 0.36; mt.inputs['From Max'].default_value = 0.46
    mt.inputs['To Min'].default_value = GM_METAL; mt.inputs['To Max'].default_value = GOLD_METAL
    L.new(grad.outputs['Result'], mt.inputs['Value']); L.new(mt.outputs['Result'], bs.inputs['Metallic'])
    # brushed roughness: noise stretched along X
    mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0.6, 90, 90); L.new(tc.outputs['Object'], mp.inputs['Vector'])
    nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3.0; nz.inputs['Detail'].default_value = 6
    L.new(mp.outputs[0], nz.inputs['Vector'])
    rr = N.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = ROUGH[0]; rr.inputs['To Max'].default_value = ROUGH[1]
    L.new(nz.outputs['Fac'], rr.inputs['Value'])
    rmix = N.new('ShaderNodeMix'); rmix.data_type = 'FLOAT'; rmix.inputs[2].default_value = 0.34  # sides rougher
    L.new(face.outputs['Result'], rmix.inputs['Factor']); L.new(rr.outputs['Result'], rmix.inputs[3])
    L.new(rmix.outputs[0], bs.inputs['Roughness'])
    bs.inputs['Anisotropic'].default_value = ANISO
    tg = N.new('ShaderNodeTangent'); tg.direction_type = 'RADIAL'; tg.axis = 'Y'   # radial about Y ~ tangent along X on the face
    L.new(tg.outputs[0], bs.inputs['Tangent'])
    bs.inputs['Coat Weight'].default_value = 0.15; bs.inputs['Coat Roughness'].default_value = 0.08
    L.new(bs.outputs[0], out.inputs[0]); return m

def streak_mat(core_col=(1.0, 0.82, 0.55), glow_col=(1.0, 0.45, 0.12), power=14.0, head_len=0.02, prof_pow=1.0):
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
    # v2: prof_pow > 1 turns the smootherstep plateau (a flat band with a visible edge) into a peaked, gaussian-like
    # cross-section, so the wide halo falls off smoothly instead of reading as a flat orange stripe
    pp = N.new('ShaderNodeMath'); pp.operation = 'POWER'; pp.inputs[1].default_value = prof_pow; L.new(prof.outputs['Result'], pp.inputs[0])
    mask = N.new('ShaderNodeMath'); mask.operation = 'MULTIPLY'; L.new(pp.outputs[0], mask.inputs[0]); L.new(alp.outputs[0], mask.inputs[1])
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
GOLD_LO = tuple(float(x) for x in A.gold_lo.split(',')) + (1,); GOLD_HI = tuple(float(x) for x in A.gold_hi.split(',')) + (1,); GOLD_TOP = tuple(float(x) for x in A.gold_top.split(',')) + (1,); GOLD_METAL = A.gold_metal; GM_METAL = A.gm_metal; GOLD_GAIN = A.gold_gain
metal = metal_mat() if A.mode == 'word' else None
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
    sm2 = streak_mat(core_col=(1.0, 0.5, 0.15), glow_col=(0.9, 0.25, 0.04), power=1.5 * A.halo_gain, head_len=0.05, prof_pow=A.halo_pow)
    t2 = streak('trail_wide', W2 * 2 + 1.6, 0.42, (hx, hy), CUT_ANG, -0.12, sm2)  # wide soft halo behind
    for m_ in t2.data.materials: pass
    head_light((hx + 0.05, hy, 0.25), 6.0)
    frame_w, frame_h = dims.x + 2.3, 1.9
    cam_target = Vector((-.42, 0, 0))
else:   # icon: monogram S with the meteor slicing it. Optical sizes (hand-tuned small variants):
    #   large = the 1024/512 master; mid = 192 px; small = 32 px (bolder S, fatter slash, no fine detail)
    SZ = {'large': dict(emb=0.000, bevel=0.016, cut=0.055, frame=1.22, tw=(0.15, 0.36), tl=(1.45, 1.3), light=3.0),
          'mid':   dict(emb=0.018, bevel=0.022, cut=0.085, frame=1.12, tw=(0.20, 0.46), tl=(1.45, 1.3), light=3.0),
          'small': dict(emb=0.0, bevel=0.026, cut=0.075, frame=1.2, tw=(0.26, 0.56), tl=(1.42, 1.25), light=3.5)}[A.size]
    for k in ('emb', 'bevel', 'cut', 'frame'):
        if os.environ.get('SF_' + k.upper()): SZ[k] = float(os.environ['SF_' + k.upper()])
    ob = bold_S(bevel=SZ['bevel']) if A.size == 'small' else mesh_from_text('S', 1.0, bevel=SZ['bevel'], embolden=SZ['emb'])
    dims = ob.dimensions; ob.scale = (1.0, 1.0, 1.4); bpy.ops.object.transform_apply(scale=True)
    ang = math.radians(float(os.environ.get('SF_ANG', 28)))
    c = cutter('cut', 10, SZ['cut'], 0.0, ang)
    b = ob.modifiers.new('cut', 'BOOLEAN'); b.object = c; b.operation = 'DIFFERENCE'; b.solver = 'EXACT'
    bpy.context.view_layer.objects.active = ob; bpy.ops.object.modifier_apply(modifier='cut')
    finish(ob)
    if A.size == 'small': ROUGH = (0.15, 0.15); ANISO = 0.0       # no brushing noise: it only aliases at 32 px
    ob.data.materials.append(metal_mat())
    hx = -0.50; hy = math.tan(ang) * hx
    streak('trail', SZ['tl'][0], SZ['tw'][0], (hx, hy), ang, -0.06, streak_mat(core_col=(1.0, 0.86, 0.62), glow_col=(1.0, 0.42, 0.08), power=5.0, head_len=0.08))
    streak('trail_wide', SZ['tl'][1], SZ['tw'][1], (hx, hy), ang, -0.12, streak_mat(core_col=(1.0, 0.5, 0.15), glow_col=(0.9, 0.25, 0.04), power=1.5 * A.halo_gain, head_len=0.18, prof_pow=A.halo_pow))
    head_light((hx + 0.04, hy, 0.25), SZ['light'])
    frame_w, frame_h = SZ['frame'], SZ['frame']
    cam_target = Vector((0, 0, 0))

# ---------- world / lights ----------
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; wn = w.node_tree; wn.nodes.clear()
env = wn.nodes.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(HDRI)
mp = wn.nodes.new('ShaderNodeMapping'); tc = wn.nodes.new('ShaderNodeTexCoord'); mp.inputs['Rotation'].default_value = (0, 0, math.radians(110))
wn.links.new(tc.outputs['Generated'], mp.inputs[0]); wn.links.new(mp.outputs[0], env.inputs[0])
bg = wn.nodes.new('ShaderNodeBackground'); bg.inputs['Strength'].default_value = A.hdri_strength
wo = wn.nodes.new('ShaderNodeOutputWorld'); wn.links.new(env.outputs[0], bg.inputs[0]); wn.links.new(bg.outputs[0], wo.inputs[0])

def area(name, loc, rot, size, power, col):
    ld = bpy.data.lights.new(name, 'AREA'); ld.shape = 'RECTANGLE'; ld.size, ld.size_y = size; ld.energy = power; ld.color = col
    lo = bpy.data.objects.new(name, ld); lo.location = loc; lo.rotation_euler = [math.radians(a) for a in rot]
    sc.collection.objects.link(lo); return lo
s = frame_w / 8.5
area('key', (-3 * s, 4.5, 6), (-35, -25, 0), (6 * s, 1.0), 900 * s * A.keyscale, (1.0, .9, .78))          # warm soft key, above-left, wide strip -> long highlight
area('top_strip', (0, 1.5, 5), (-15, 0, 0), (14 * s, .25), 500 * s * A.keyscale, (1, .95, .9))           # thin strip for a crisp bevel line on top edges
area('rim_L', (-6 * s, -1.0, -2.5), (180 + 30, -40, 0), (2, 2), 900 * s, (.55, .72, 1.0))  # cool rims from behind
area('rim_R', (6 * s, -1.0, -2.5), (180 + 30, 40, 0), (2, 2), 900 * s, (.55, .72, 1.0))
# v2: large soft cool card behind the camera so polished surfaces have something to reflect
area('card', (0.0, -1.0, 6.0), (-8, 0, 0), (16 * s, 5 * s), A.card * s * s * 60, (0.78, 0.86, 1.0))
if A.under > 0: area('under', (0, -5, 1.5), (60, 0, 0), (10 * s, 1.0), A.under * s, (0.70, 0.82, 1.0))   # v2: COOL fill from below (v1 was a warm orange bounce that tinted the gunmetal brown)

# word lies in XY with front cap +Z -> camera looks down -Z, slightly from below
cam_d = bpy.data.cameras.new('cam'); cam_d.lens = 85; cam_d.sensor_fit = 'HORIZONTAL'
cam = bpy.data.objects.new('cam', cam_d); sc.collection.objects.link(cam); sc.camera = cam
tilt = math.radians(-4 if A.mode == 'word' else float(os.environ.get('SF_TILT', -5)))
dist = (frame_w / 2) / math.tan(cam_d.angle_x / 2) if A.mode == 'word' else (frame_w / 2) / math.tan(cam_d.angle_x / 2)
cam.location = cam_target + Vector((0, dist * math.sin(tilt), dist * math.cos(tilt)))
d = (cam_target - cam.location); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

r = sc.render; r.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = A.samples
sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'; sc.cycles.use_adaptive_sampling = True
sc.cycles.max_bounces = 8; sc.cycles.glossy_bounces = 6; sc.cycles.transparent_max_bounces = 16
r.film_transparent = True; r.threads_mode = 'FIXED'; r.threads = A.threads
r.resolution_x = A.res; r.resolution_y = int(A.res * frame_h / frame_w); r.resolution_percentage = 100
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '16'
sc.view_settings.view_transform = A.view
for cand in (A.look, A.view + ' - ' + A.look, 'None'):
    try: sc.view_settings.look = cand; break
    except TypeError: pass
sc.view_settings.exposure = A.exposure
print('COLOR', sc.view_settings.view_transform, sc.view_settings.look, sc.view_settings.exposure)
r.filepath = A.out
if A.blend: bpy.ops.wm.save_as_mainfile(filepath=A.blend)
bpy.ops.render.render(write_still=True)
print('WROTE', A.out, r.resolution_x, r.resolution_y)
