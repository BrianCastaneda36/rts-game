"""Opening cinematic CUT_Intro_02 - Blender 4.2 EEVEE Next, headless.
Usage: blender -b -P intro_cinematic.py -- --shot N [--frames a-b | --still f1,f2] [--samples 32]
       [--race-intro] [--engine eevee|cycles] [--threads 4]   (race intro: 240 f, frames 1-240 -> /workspace/renders/race_intro/<Race>/)
Global timeline 30fps: shot1 1-120 Avian, shot2 121-240 Reptilian, shot3 241-360 Nordic,
shot4 361-480 Mantis, shot5 481-600 title background. Frames -> /workspace/renders/intro/f_####.png
"""
import bpy, sys, os, math, random, argparse
from mathutils import Vector, Quaternion, Euler
WAVE1 = '/workspace/concepts/wave1'
OUTDIR = '/workspace/renders/intro'
STILLS = '/workspace/motion/stills'
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('--shot', type=int, required=True)
ap.add_argument('--frames', default=None)
ap.add_argument('--still', default=None)
ap.add_argument('--samples', type=int, default=32)
ap.add_argument('--pct', type=int, default=100)
ap.add_argument('--race-intro', action='store_true',
                help='8 s (240 f) standalone race intro: two-part camera, frames 1-240 -> renders/race_intro/<Race>/')
ap.add_argument('--engine', choices=('eevee', 'cycles'), default='eevee')
ap.add_argument('--threads', type=int, default=0)
A = ap.parse_args(argv)
FPS = 30
RI = A.race_intro
N = 240 if RI else 120                # frames in this shot
RACE_DIR = {1: 'BlueAvian', 2: 'Reptilian', 3: 'Nordic', 4: 'Mantis'}
if RI:
    assert A.shot in RACE_DIR, '--race-intro needs --shot 1-4'
    S0 = 1
    OUTDIR = os.path.join('/workspace/renders/race_intro', RACE_DIR[A.shot])
    STILLS = os.path.join('/workspace/renders/race_intro/stills', RACE_DIR[A.shot])
else:
    S0 = (A.shot - 1) * 120 + 1          # first global frame of shot
S1 = S0 + N - 1
CUT = 120                             # race intro: local frame of the cut to the hero angle (4.0 s)
def T(i): return i / (N - 1)          # local frame -> 0..1 over the whole shot

# ---------------------------------------------------------------- helpers
def smooth(t): t = max(0., min(1., t)); return t * t * (3 - 2 * t)
def smoother(t): t = max(0., min(1., t)); return t ** 3 * (t * (6 * t - 15) + 10)
def ease_out(t, p=3): t = max(0., min(1., t)); return 1 - (1 - t) ** p
def live(t, k=.45):
    """mostly eased but never fully stopped at the cut: blend of linear + smootherstep"""
    return k * t + (1 - k) * smoother(t)
def lerp(a, b, t): return a + (b - a) * t
def vlerp(a, b, t): return Vector(a).lerp(Vector(b), t)

def scene_setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'BLENDER_EEVEE_NEXT'
    s.eevee.taa_render_samples = A.samples
    if A.threads:
        s.render.threads_mode = 'FIXED'; s.render.threads = A.threads
    if A.engine == 'cycles':
        s.render.engine = 'CYCLES'; c = s.cycles
        c.device = 'CPU'; c.samples = A.samples; c.use_adaptive_sampling = True; c.adaptive_threshold = .05
        c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'
        try: c.denoising_use_gpu = False
        except Exception: pass
        c.max_bounces = 4; c.volume_bounces = 0; c.caustics_reflective = c.caustics_refractive = False
        c.volume_step_rate = 4.0
        s.render.use_persistent_data = True
    s.render.resolution_x, s.render.resolution_y = 1920, 1080
    s.render.resolution_percentage = A.pct
    s.render.fps = FPS
    s.frame_start, s.frame_end = S0, S1
    s.view_settings.view_transform = 'AgX'
    try: s.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGB'
    s.render.image_settings.compression = 15
    s.render.use_motion_blur = True
    s.render.motion_blur_shutter = 0.5
    ee = s.eevee
    for k, v in (('use_shadows', True), ('shadow_ray_count', 1), ('shadow_step_count', 6),
                 ('use_raytracing', False), ('volumetric_tile_size', '16'),
                 ('volumetric_samples', 32), ('use_volumetric_shadows', True),
                 ('motion_blur_steps', 1), ('use_gtao', True), ('gtao_distance', 1.0)):
        try: setattr(ee, k, v)
        except Exception as e: print('skip eevee', k, e)
    return s

def compositor(s, glare_thr=1.0, glare_mix=-0.55, size=8, dispersion=0.012):
    s.use_nodes = True
    nt = s.node_tree; nt.nodes.clear()
    rl = nt.nodes.new('CompositorNodeRLayers')
    g = nt.nodes.new('CompositorNodeGlare'); g.glare_type = 'FOG_GLOW'; g.quality = 'MEDIUM'
    g.threshold = glare_thr; g.mix = glare_mix; g.size = size
    ld = nt.nodes.new('CompositorNodeLensdist'); ld.inputs['Dispersion'].default_value = dispersion
    ld.inputs['Distortion'].default_value = 0.0
    out = nt.nodes.new('CompositorNodeComposite')
    nt.links.new(rl.outputs['Image'], g.inputs['Image'])
    nt.links.new(g.outputs['Image'], ld.inputs['Image'])
    nt.links.new(ld.outputs['Image'], out.inputs['Image'])

def link(o, coll=None):
    (coll or bpy.context.scene.collection).objects.link(o); return o

def empty(name, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None); e.location = loc; return link(e)

def parent_keep(child, par):
    bpy.context.view_layer.update()
    mw = child.matrix_world.copy(); child.parent = par
    child.matrix_parent_inverse = par.matrix_world.inverted(); child.matrix_world = mw

def build_model(fname):
    """Re-run Game Designer Bot's builder script so procedural materials survive
    (the .glb drops the noise/voronoi shading). Their lights/camera/render are stubbed."""
    if WAVE1 not in sys.path: sys.path.insert(0, WAVE1)
    import common
    common.reset = lambda: bpy.context.scene
    common.world = lambda *a, **k: None
    common.light = lambda *a, **k: None
    common.cam = lambda *a, **k: None
    common.finish = lambda *a, **k: None
    before = set(bpy.data.objects)
    path = os.path.join(WAVE1, fname)
    exec(compile(open(path).read(), path, 'exec'), {'__file__': path, '__name__': 'model'})
    return [o for o in bpy.data.objects if o not in before]

def center(o):
    bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return sum(bb, Vector()) / 8

def light(kind, name, loc, energy, col, size=1.0, rot=None, target=None, spot=None):
    d = bpy.data.lights.new(name, kind); d.energy = energy; d.color = col
    if kind == 'AREA': d.size = size
    if kind in ('POINT', 'SPOT'): d.shadow_soft_size = size
    if kind == 'SUN': d.angle = size
    if kind == 'SPOT' and spot: d.spot_size = spot; d.spot_blend = .6
    o = link(bpy.data.objects.new(name, d)); o.location = loc
    if target is not None:
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    elif rot: o.rotation_euler = rot
    return o

def emis_mat(name, col, strength, alpha_grad=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission')
    em.inputs[0].default_value = (*col, 1); em.inputs[1].default_value = strength
    if alpha_grad is None:
        nt.links.new(em.outputs[0], out.inputs[0]); return m
    # alpha gradient along local axis (generated coords), for engine plumes
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    pw = nt.nodes.new('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = alpha_grad
    nt.links.new(sep.outputs['Z'], pw.inputs[0])
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(pw.outputs[0], mx.inputs[0]); nt.links.new(tr.outputs[0], mx.inputs[1])
    nt.links.new(em.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs[0])
    try: m.surface_render_method = 'BLENDED'
    except Exception: m.blend_method = 'BLEND'
    return m

def space_world(neb1, neb2, neb_strength=1.0, star_strength=6.0, seed=0.0, amb=0.0, rot=(0, 0, 0)):
    w = bpy.data.worlds.new('Space'); bpy.context.scene.world = w; w.use_nodes = True
    nt = w.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
    out = N('ShaderNodeOutputWorld'); bg = N('ShaderNodeBackground'); L(bg.outputs[0], out.inputs[0])
    tc = N('ShaderNodeTexCoord'); mp = N('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = rot
    mp.inputs['Location'].default_value = (seed, seed * .7, 0)
    L(tc.outputs['Generated'], mp.inputs[0]); vec = mp.outputs[0]
    def starlayer(scale, keep, size, gain):
        v = N('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = scale
        v.inputs['Randomness'].default_value = 1.0; L(vec, v.inputs['Vector'])
        mr = N('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = 0; mr.inputs['From Max'].default_value = size
        mr.inputs['To Min'].default_value = 1; mr.inputs['To Max'].default_value = 0
        L(v.outputs['Distance'], mr.inputs['Value'])
        p = N('ShaderNodeMath'); p.operation = 'POWER'; p.inputs[1].default_value = 3
        L(mr.outputs[0], p.inputs[0])
        sc = N('ShaderNodeSeparateColor'); L(v.outputs['Color'], sc.inputs[0])
        gt = N('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = keep
        L(sc.outputs[0], gt.inputs[0])
        m1 = N('ShaderNodeMath'); m1.operation = 'MULTIPLY'; L(p.outputs[0], m1.inputs[0]); L(gt.outputs[0], m1.inputs[1])
        m2 = N('ShaderNodeMath'); m2.operation = 'MULTIPLY'; L(m1.outputs[0], m2.inputs[0]); L(sc.outputs[1], m2.inputs[1])
        m3 = N('ShaderNodeMath'); m3.operation = 'MULTIPLY'; m3.inputs[1].default_value = gain; L(m2.outputs[0], m3.inputs[0])
        return m3.outputs[0]
    s1 = starlayer(420, .55, .09, star_strength); s2 = starlayer(90, .93, .035, star_strength * 4)
    sa = N('ShaderNodeMath'); sa.operation = 'ADD'; L(s1, sa.inputs[0]); L(s2, sa.inputs[1])
    # nebula
    n1 = N('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 1.4; n1.inputs['Detail'].default_value = 12
    n1.inputs['Roughness'].default_value = .62; n1.inputs['Distortion'].default_value = .5; L(vec, n1.inputs['Vector'])
    r1 = N('ShaderNodeValToRGB'); e = r1.color_ramp.elements
    e[0].position = .42; e[0].color = (0, 0, 0, 1); e[1].position = .78; e[1].color = (*neb2, 1)
    mid = e.new(.6); mid.color = (*neb1, 1)
    L(n1.outputs['Fac'], r1.inputs[0])
    n2 = N('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = .55; n2.inputs['Detail'].default_value = 3
    L(vec, n2.inputs['Vector'])
    r2 = N('ShaderNodeMapRange'); r2.inputs['From Min'].default_value = .45; r2.inputs['From Max'].default_value = .7
    L(n2.outputs['Fac'], r2.inputs['Value'])
    nm = N('ShaderNodeMix'); nm.data_type = 'RGBA'; nm.blend_type = 'MULTIPLY'; nm.inputs['Factor'].default_value = 1
    L(r1.outputs[0], nm.inputs[6]); L(r2.outputs[0], nm.inputs[7])
    ns = N('ShaderNodeVectorMath'); ns.operation = 'SCALE'; ns.inputs['Scale'].default_value = neb_strength
    L(nm.outputs[2], ns.inputs[0])
    add = N('ShaderNodeVectorMath'); add.operation = 'ADD'; L(ns.outputs[0], add.inputs[0]); L(sa.outputs[0], add.inputs[1])
    am = N('ShaderNodeVectorMath'); am.operation = 'ADD'; am.inputs[1].default_value = (amb, amb, amb * 1.3)
    L(add.outputs[0], am.inputs[0])
    L(am.outputs[0], bg.inputs['Color']); bg.inputs['Strength'].default_value = 1.0
    return w

def flat_world(col, strength=1.0, fog=None):
    w = bpy.data.worlds.new('W'); bpy.context.scene.world = w; w.use_nodes = True
    nt = w.node_tree; bg = nt.nodes['Background']
    bg.inputs[0].default_value = (*col, 1); bg.inputs[1].default_value = strength
    if fog:
        pv = nt.nodes.new('ShaderNodeVolumePrincipled')
        pv.inputs['Color'].default_value = (*fog[0], 1); pv.inputs['Density'].default_value = fog[1]
        pv.inputs['Anisotropy'].default_value = fog[2] if len(fog) > 2 else .3
        nt.links.new(pv.outputs[0], nt.nodes['World Output'].inputs['Volume'])
    return w

def planet(name, loc, radius, c1, c2, atmo, atmo_str=4.0, rough=.85, scale=3.0, rim_pow=8):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, segments=128, ring_count=64, location=loc)
    o = bpy.context.object; o.name = name
    for p in o.data.polygons: p.use_smooth = True
    m = bpy.data.materials.new(name + '_m'); m.use_nodes = True; nt = m.node_tree; N = nt.nodes.new; L = nt.links.new
    b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rough
    tc = N('ShaderNodeTexCoord'); nz = N('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = scale
    nz.inputs['Detail'].default_value = 12; nz.inputs['Distortion'].default_value = 1.2
    L(tc.outputs['Object'], nz.inputs['Vector'])
    r = N('ShaderNodeValToRGB'); r.color_ramp.elements[0].color = (*c1, 1); r.color_ramp.elements[1].color = (*c2, 1)
    r.color_ramp.elements[0].position = .35; r.color_ramp.elements[1].position = .7
    L(nz.outputs['Fac'], r.inputs[0]); L(r.outputs[0], b.inputs['Base Color'])
    # rim-only atmosphere: (1-|N.I|)^5
    geo = N('ShaderNodeNewGeometry'); dp = N('ShaderNodeVectorMath'); dp.operation = 'DOT_PRODUCT'
    L(geo.outputs['Normal'], dp.inputs[0]); L(geo.outputs['Incoming'], dp.inputs[1])
    ab = N('ShaderNodeMath'); ab.operation = 'ABSOLUTE'; L(dp.outputs['Value'], ab.inputs[0])
    inv = N('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1; L(ab.outputs[0], inv.inputs[1])
    pw = N('ShaderNodeMath'); pw.operation = 'POWER'; pw.inputs[1].default_value = rim_pow
    L(inv.outputs[0], pw.inputs[0])
    em = N('ShaderNodeEmission'); em.inputs[0].default_value = (*atmo, 1)
    mu = N('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = atmo_str
    L(pw.outputs[0], mu.inputs[0]); L(mu.outputs[0], em.inputs['Strength'])
    ad = N('ShaderNodeAddShader'); L(b.outputs[0], ad.inputs[0]); L(em.outputs[0], ad.inputs[1])
    L(ad.outputs[0], nt.nodes['Material Output'].inputs[0])
    o.data.materials.append(m); return o

def motes(n, ctr, half, col, strength, drift, radius=(.01, .03), seed=1, jitter=.3):
    """n tiny emissive particles in a box, drifting linearly over the shot (bokeh in DOF)."""
    rnd = random.Random(seed); m = emis_mat('mote%d' % seed, col, strength)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1); base = bpy.context.object
    base.data.materials.append(m); me = base.data; bpy.data.objects.remove(base)
    objs = []
    for i in range(n):
        o = link(bpy.data.objects.new('mote', me)); r = rnd.uniform(*radius); o.scale = (r, r, r)
        p = Vector(ctr) + Vector([rnd.uniform(-h, h) for h in half])
        d = Vector(drift) * rnd.uniform(.6, 1.4) + Vector([rnd.uniform(-jitter, jitter) for _ in range(3)])
        o.location = p; o.keyframe_insert('location', frame=S0)
        o.location = p + d; o.keyframe_insert('location', frame=S1)
        for fc in o.animation_data.action.fcurves:
            for k in fc.keyframe_points: k.interpolation = 'LINEAR'
        objs.append(o)
    return objs

class Cam:
    def __init__(self, lens=35, fstop=2.8):
        cd = bpy.data.cameras.new('Cam'); cd.lens = lens; cd.sensor_width = 36; cd.clip_start = .05; cd.clip_end = 5000
        cd.dof.use_dof = True; cd.dof.aperture_fstop = fstop; cd.dof.aperture_blades = 7
        self.o = link(bpy.data.objects.new('Cam', cd)); self.o.rotation_mode = 'QUATERNION'
        self.focus = empty('Focus'); cd.dof.focus_object = self.focus
        bpy.context.scene.camera = self.o; self.prev = None
    def key(self, f, loc, target, roll=0.0, lens=None, focus=None, fstop=None):
        loc = Vector(loc); target = Vector(target)
        q = (target - loc).to_track_quat('-Z', 'Y') @ Quaternion((0, 0, 1), roll)
        if self.prev is not None and self.prev.dot(q) < 0: q.negate()
        self.prev = q.copy()
        self.o.location = loc; self.o.rotation_quaternion = q
        self.o.keyframe_insert('location', frame=f); self.o.keyframe_insert('rotation_quaternion', frame=f)
        self.focus.location = Vector(focus) if focus is not None else target
        self.focus.keyframe_insert('location', frame=f)
        if lens: self.o.data.lens = lens; self.o.data.keyframe_insert('lens', frame=f)
        if fstop: self.o.data.dof.aperture_fstop = fstop; self.o.data.dof.keyframe_insert('aperture_fstop', frame=f)

def shake(f, amp, seed=0):
    """low-frequency handheld/float noise (sum of sines), returns Vector"""
    t = f / FPS
    return Vector((amp * (math.sin(t * 1.7 + seed) * .6 + math.sin(t * 4.3 + seed * 2) * .4),
                   amp * (math.sin(t * 1.3 + seed * 3) * .6 + math.sin(t * 3.7 + seed) * .4),
                   amp * (math.sin(t * 2.1 + seed * 5) * .6 + math.sin(t * 5.1 + seed * 4) * .4)))

def fr(i):   # local 0..N-1 -> global frame
    return S0 + i

def set_emission(matname, strength):
    m = bpy.data.materials.get(matname)
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Emission Strength'].default_value = strength
    return b

# ---------------------------------------------------------------- race intro cameras (--race-intro)
# Two-part camera over 240 f: 0-119 establishing move (the intro shot's own move), hard cut at 4.0 s,
# 120-239 a closer hero angle with a slow push-in. Same lights / world / grade as the intro shot.
def hard_cut(cam):
    """Make the 4.0 s cut a true cut under motion blur: hold the last establishing key (CONSTANT) and
    add a half-frame key with the hero value, so neither side's shutter samples smear across the cut."""
    f0, f1 = fr(CUT - 1), fr(CUT)
    for idb in (cam.o, cam.o.data, cam.focus):
        if idb is None or not idb.animation_data or not idb.animation_data.action: continue
        for fc in idb.animation_data.action.fcurves:
            for kp in fc.keyframe_points:
                if abs(kp.co.x - f0) < 1e-3: kp.interpolation = 'CONSTANT'
            fc.keyframe_points.insert(f1 - .5, fc.evaluate(f1), options={'FAST'})
            fc.update()
            for kp in fc.keyframe_points:
                if abs(kp.co.x - f0) < 1e-3: kp.interpolation = 'CONSTANT'

def ri_done(_, cam): hard_cut(cam)

def ri_cam1(cam):     # Blue Avian
    def ship(t): return Vector((lerp(-1.2, 1.2, t), lerp(-.4, .4, t), 2 + .12 * math.sin(t * 5)))
    for i in range(N):
        sp = ship(T(i))
        if i < CUT:
            u = i / (CUT - 1); e = live(u, .35)
            ang = math.radians(lerp(-125, -55, e)); rad = lerp(12.0, 9.2, e); h = lerp(3.6, 1.2, e)
            loc = Vector((rad * math.cos(ang), rad * math.sin(ang), 2 + h)) + shake(fr(i), .05, 1)
            cam.key(fr(i), loc, sp * .8 + Vector((0, 0, .1)), roll=math.radians(lerp(-4, 2, e)),
                    lens=lerp(38, 44, e), focus=sp)
        else:   # hero: low, under the ring, looking up past the core glow; slow push + drift
            u = (i - CUT) / (N - 1 - CUT); e = live(u, .5)
            ang = math.radians(lerp(-114, -100, e)); rad = lerp(9.6, 8.0, e); h = lerp(-2.7, -2.1, e)
            loc = sp + Vector((rad * math.cos(ang), rad * math.sin(ang), h)) + shake(fr(i), .03, 7)
            cam.key(fr(i), loc, sp + Vector((0, 0, lerp(-.9, -.45, e))), roll=math.radians(lerp(5, 2, e)),
                    lens=lerp(36, 39, e), focus=sp + Vector((0, -1.2, 0)), fstop=2.8)

def ri_cam2(cam):     # Reptilian
    for i in range(N):
        if i < CUT:
            u = i / (CUT - 1); e = live(u, .3)
            loc = vlerp((1.6, -9.0, .35), (3.2, -7.2, 5.6), e) + shake(fr(i), .03, 2)
            tgt = vlerp((.3, 0, 1.9), (0, 0, .9), e)
            cam.key(fr(i), loc, tgt, roll=math.radians(lerp(3, -1, e)), lens=lerp(22, 28, e), focus=Vector((0, -2.0, 1.0)))
        else:   # hero: ground-level push toward the waking slit eyes
            u = (i - CUT) / (N - 1 - CUT); e = live(u, .5)
            loc = vlerp((-1.4, -8.2, .5), (-.9, -6.8, .75), e) + shake(fr(i), .02, 8)
            tgt = vlerp((0, -2.4, .8), (0, -2.6, .85), e)
            cam.key(fr(i), loc, tgt, roll=math.radians(lerp(-2, 0, e)), lens=lerp(30, 34, e),
                    focus=Vector((0, -2.9, 1.0)), fstop=2.0)

def ri_cam3(cam, hx):  # Nordic
    camloc = Vector((10, -8.5, -.6)); aim = None
    def hp(t): return Vector((hx(t), lerp(8, -1.5, smooth(t * 1.2)), lerp(3.5, .3, smooth(t * 1.3))))
    for i in range(-30, N):
        t = i / 119; tt = max(0., t)
        p = hp(tt) + Vector((1.5, 0, .3))
        aim = p.copy() if aim is None else aim.lerp(p, .22)
        if i < 0: continue
        if i < CUT:   # the intro's fly-by, unchanged
            d = (p - camloc).length
            sh = shake(fr(i), .02 + .12 * math.exp(-((d - 8) / 6) ** 2), 3)
            cam.key(fr(i), camloc + sh + Vector((lerp(0, -1.5, t), 0, 0)), aim, roll=math.radians(lerp(-2, 6, smooth(t))),
                    lens=lerp(45, 30, smooth(t * 1.4)), focus=p)
        else:         # hero tracking shot: camera flies alongside, slightly slower, ship slides up into a 3/4 hero
            u = (i - CUT) / (N - 1 - CUT); e = live(u, .55)
            h = hp(t) + Vector((0, 0, .3))
            off = vlerp((9.5, -8.0, -1.4), (3.2, -6.4, -.5), e)
            cam.key(fr(i), h + off + shake(fr(i), .04, 9), h + Vector((lerp(1.5, .2, e), 0, .25)),
                    roll=math.radians(lerp(-5, -2, e)), lens=lerp(30, 34, e), focus=h, fstop=4.0)

def ri_cam4(cam):     # Mantis
    for i in range(N):
        if i < CUT:
            u = i / (CUT - 1); e = live(u, .4)
            loc = vlerp((1.8, -13.0, .45), (1.3, -8.6, 1.5), e) + shake(fr(i), .025, 4)
            tgt = vlerp((0, -.3, 3.9), (0, -.4, 4.9), e)
            cam.key(fr(i), loc, tgt, roll=math.radians(lerp(-3, 0, e)), lens=lerp(28, 32, e), focus=Vector((0, -.4, 5.0)))
        else:   # hero: close, slightly low, on the head as it turns to camera
            u = (i - CUT) / (N - 1 - CUT); e = live(u, .5)
            loc = vlerp((-1.5, -5.6, 3.5), (-.9, -4.3, 4.0), e) + shake(fr(i), .015, 10)
            tgt = vlerp((0, -.4, 4.55), (0, -.5, 4.7), e)
            cam.key(fr(i), loc, tgt, roll=math.radians(lerp(2, 0, e)), lens=lerp(42, 48, e),
                    focus=Vector((0, -.7, 4.75)), fstop=2.0)

# ---------------------------------------------------------------- shots
def shot1():   # Blue Avian orb-ship, slow orbit dolly in starfield/nebula
    s = scene_setup()
    objs = build_model('01_avian_orbship.py')
    for o in list(objs):
        if o.name.startswith('Plane'): bpy.data.objects.remove(o); objs.remove(o)
    ship = empty('Ship', (0, 0, 2)); ring = empty('Ring', (0, 0, 2)); parent_keep(ring, ship)
    for o in objs:
        if o.name.startswith(('Cone', 'Torus')) and o.name not in ('Torus.002', 'Torus.003'): parent_keep(o, ring)
        else: parent_keep(o, ship)
    set_emission('ring', 40); set_emission('core', 30)
    # ship drift + gentle bank, ring spin
    for i in list(range(0, N, 4)) + [N - 1]:
        t = T(i); f = fr(i)
        ship.location = Vector((lerp(-1.2, 1.2, t), lerp(-.4, .4, t), 2 + .12 * math.sin(t * 5)))
        ship.rotation_euler = (math.radians(6 * math.sin(t * 2.2)), math.radians(lerp(-4, 5, t)), math.radians(lerp(0, 25, t)))
        ship.keyframe_insert('location', frame=f); ship.keyframe_insert('rotation_euler', frame=f)
    ring.rotation_euler = (0, 0, 0); ring.keyframe_insert('rotation_euler', frame=S0)
    ring.rotation_euler = (0, 0, math.radians(-75 * N / 120)); ring.keyframe_insert('rotation_euler', frame=S1)
    for fc in ring.animation_data.action.fcurves:
        for k in fc.keyframe_points: k.interpolation = 'LINEAR'
    space_world((.10, .05, .45), (.9, .55, .2), neb_strength=.9, star_strength=5, seed=3.1, amb=.002, rot=(0.4, 0.2, 1.0))
    planet('Planet', (-60, 160, -45), 70, (.01, .012, .05), (.05, .06, .18), (.3, .45, 1.0), 2.5, scale=2.5)
    # fleet: linked copies far behind for scale
    coll = bpy.data.collections.new('AvianShip'); s.collection.children.link(coll)
    for o in [ship] + list(ship.children_recursive):
        for c in o.users_collection: c.objects.unlink(o)
        coll.objects.link(o)
    for (loc, sc, rz) in [((-18, 40, 5), .9, .4), ((22, 60, -3), .9, 1.2), ((-40, 90, 12), 1, 2.0), ((8, 120, 18), 1, .8)]:
        inst = bpy.data.objects.new('Escort', None); inst.instance_type = 'COLLECTION'; inst.instance_collection = coll
        inst.scale = (sc,) * 3; inst.rotation_euler = (0, 0, rz); link(inst)
        inst.location = loc; inst.keyframe_insert('location', frame=S0)
        inst.location = Vector(loc) + Vector((3, 1.5, 0)); inst.keyframe_insert('location', frame=S1)
    # lighting: gold sun rim from behind-right, indigo fill, warm under-glow
    light('SUN', 'Sun', (30, 60, 30), 4.5, (1, .78, .45), size=.02, target=(0, 0, 0))
    light('AREA', 'Fill', (-9, -6, 3), 900, (.45, .5, 1), size=8, target=(0, 0, 2))
    light('POINT', 'Core', (0, 0, -.3), 400, (1, .8, .45), size=.5)
    k = light('AREA', 'Kick', (8, 6, 7), 1500, (1, .85, .6), size=4, target=(0, 0, 2))
    motes(160, (0, 0, 2), (9, 9, 5), (1, .75, .35), 14, (.8, .3, .25), (.006, .02), seed=11)
    compositor(s, glare_thr=.9, glare_mix=-.5, size=8)
    s.view_settings.exposure = -.2
    cam = Cam(40, 2.0)
    if RI: return ri_done(ri_cam1(cam), cam)
    for i in range(120):
        t = i / 119; e = live(t, .35)
        ang = math.radians(lerp(-125, -55, e)); rad = lerp(12.0, 9.2, e)
        h = lerp(3.6, 1.2, e)
        loc = Vector((rad * math.cos(ang), rad * math.sin(ang), 2 + h)) + shake(fr(i), .05, 1)
        tgt = Vector((lerp(-1.2, 1.2, t) * .8, 0, 2.1))
        cam.key(fr(i), loc, tgt, roll=math.radians(lerp(-4, 2, e)), lens=lerp(38, 44, e), focus=Vector((lerp(-1.2, 1.2, t), 0, 2)))

def shot2():   # Reptilian cavern hive, low crane up, emissive slit eyes
    s = scene_setup()
    objs = build_model('02_reptilian_hive.py')
    # clear boulders that bury the hive front / block the crane path
    for o in list(objs):
        if o.name.startswith('Icosphere'):
            c = center(o)
            if (c.xy.length < 4.6 and c.y < 2.5) or (abs(c.x) < 2.6 and c.y < -2): bpy.data.objects.remove(o)
    eye_b = set_emission('eye', 5)
    eye_m = bpy.data.materials['eye']
    # eyes awaken: dim -> flare, with flicker
    for i in range(0, N, 2):
        t = i / 119 if not RI else (i / FPS - .4) / 4.6 * .5 + .05   # RI: awaken 0.4 s -> 5.0 s
        v = lerp(3, 90, smooth((t - .05) / .5)) * (1 + .12 * math.sin(i * 1.9) * math.sin(i * .7))
        eye_b.inputs['Emission Strength'].default_value = v
        eye_b.inputs['Emission Strength'].keyframe_insert('default_value', frame=fr(i))
    flat_world((.004, .01, .005), 1.0, fog=((.45, .7, .45), .010, .45))
    # light: shaft from cavern ceiling crack (god rays), green rim, orange hive glow
    light('SPOT', 'Shaft', (-2.5, 3.5, 8.3), 30000, (.75, 1, .7), size=.3, target=(0, -.5, 0), spot=math.radians(28))
    light('AREA', 'Rim', (-4, 7, 5), 2500, (.3, .9, .45), size=6, target=(0, 0, 1.5))
    gl = light('POINT', 'HiveGlow', (0, -3.2, 1.0), 300, (1, .5, .1), size=1.5)
    for i in range(0, N, 2):
        tt = i / 119 if not RI else (i / FPS - .4) / 4.6 * .5 + .05
        gl.data.energy = lerp(60, 900, smooth((tt - .05) / .5)) * (1 + .15 * math.sin(i * 2.3))
        gl.data.keyframe_insert('energy', frame=fr(i))
    light('AREA', 'Key', (6, -6, 4), 700, (.6, .9, .6), size=5, target=(0, 0, 1.2))
    motes(220, (0, -2, 3), (7, 6, 3), (.7, 1, .35), 10, (.0, .2, 1.4), (.008, .025), seed=22, jitter=.25)
    compositor(s, glare_thr=.8, glare_mix=-.45, size=8)
    s.view_settings.exposure = -.5
    cam = Cam(24, 2.2)
    if RI: return ri_done(ri_cam2(cam), cam)
    for i in range(120):
        t = i / 119; e = live(t, .3)
        loc = vlerp((1.6, -9.0, .35), (3.2, -7.2, 5.6), e) + shake(fr(i), .03, 2)
        tgt = vlerp((.3, 0, 1.9), (0, 0, .9), e)
        cam.key(fr(i), loc, tgt, roll=math.radians(lerp(3, -1, e)), lens=lerp(22, 28, e), focus=Vector((0, -2.0, 1.0)))

def shot3():   # Nordic longship fly-by with motion blur
    s = scene_setup()
    s.eevee.motion_blur_steps = 1; s.render.motion_blur_shutter = .8
    objs = build_model('03_nordic_longship.py')
    ship = empty('Ship', (0, 0, .3))
    for o in objs: parent_keep(o, ship)
    set_emission('rune', 60)
    plume = emis_mat('plume', (.25, .6, 1), 25, alpha_grad=1.6)
    for y in (-.5, .5):   # engine plumes trailing -X
        bpy.ops.mesh.primitive_cone_add(radius1=.02, radius2=.2, depth=4, location=(-6.45, y, .2), rotation=(0, math.pi / 2, 0))
        p = bpy.context.object; p.data.materials.append(plume); parent_keep(p, ship)
        pl = light('POINT', 'Eng', (-4.6, y, .2), 600, (.3, .6, 1), size=.3); parent_keep(pl, ship)
    coll = bpy.data.collections.new('Longship')   # not linked to scene: instanced only
    for o in [ship] + list(ship.children_recursive):
        for c in o.users_collection: c.objects.unlink(o)
        coll.objects.link(o)
    hero = bpy.data.objects.new('Hero', None); hero.instance_type = 'COLLECTION'; hero.instance_collection = coll; link(hero)
    # hero path: constant-ish velocity with slight boost, banking as it passes
    def hx(t):
        if t > 1: return 45 + 96 * (t - 1)          # past the original shot: hold cruise velocity (dx/dt at t=1)
        return lerp(-70, 45, t) + 6 * math.sin(t * math.pi)
    for i in range(0, N, 2):
        t = i / 119
        bank = lerp(-4, 22, smooth((t - .3) / .5))
        if t > 1: bank = lerp(22, 9, smoother((t - 1.05) / .6))   # RI: level out for the hero tracking shot
        hero.location = (hx(t), lerp(8, -1.5, smooth(t * 1.2)), lerp(3.5, .3, smooth(t * 1.3)))
        hero.rotation_euler = (math.radians(bank), 0, math.radians(lerp(-6, 4, t) if t <= 1 else 4))
        hero.keyframe_insert('location', frame=fr(i)); hero.keyframe_insert('rotation_euler', frame=fr(i))
    escorts = []
    for (dy, dz, lag, sc) in [(14, 4, 14, 1.0), (24, -3, 22, 1.0), (40, 8, 30, 1.0)]:
        e = bpy.data.objects.new('Esc', None); e.instance_type = 'COLLECTION'; e.instance_collection = coll; link(e)
        for i in range(0, N, 4):
            t = i / 119
            e.location = (hx(t) - lag, 8 + dy, 3.5 + dz); e.keyframe_insert('location', frame=fr(i))
    space_world((.03, .09, .3), (.3, .5, .8), neb_strength=.35, star_strength=5, seed=7.7, amb=.002, rot=(1.2, .3, 2.2))
    planet('Planet', (60, 140, -70), 90, (.04, .05, .08), (.15, .17, .22), (.4, .6, 1), 3, scale=2)
    light('SUN', 'Sun', (-30, -20, 40), 3.5, (.9, .95, 1), size=.02, target=(0, 0, 0))
    light('AREA', 'Rim', (10, 30, 10), 8000, (.4, .7, 1), size=20, target=(0, 0, 0))
    compositor(s, glare_thr=.9, glare_mix=-.5, size=8)
    s.view_settings.exposure = 0.0
    cam = Cam(32, 2.8)
    if RI: return ri_done(ri_cam3(cam, hx), cam)
    # fixed operator position, panning to follow with a lagged aim (damped), shake peaks at pass
    camloc = Vector((10, -8.5, -.6)); aim = None
    for i in range(-30, 120):
        t = i / 119; tt = max(0., t)
        hp = Vector((hx(tt), lerp(8, -1.5, smooth(tt * 1.2)), lerp(3.5, .3, smooth(tt * 1.3)))) + Vector((1.5, 0, .3))
        aim = hp.copy() if aim is None else aim.lerp(hp, .22)
        if i < 0: continue
        d = (hp - camloc).length
        sh = shake(fr(i), .02 + .12 * math.exp(-((d - 8) / 6) ** 2), 3)
        cam.key(fr(i), camloc + sh + Vector((lerp(0, -1.5, t), 0, 0)), aim, roll=math.radians(lerp(-2, 6, smooth(t))),
                lens=lerp(45, 30, smooth(t * 1.4)), focus=hp)

def shot4():   # Mantis hive queen, low-angle slow push-in
    s = scene_setup()
    objs = build_model('04_mantis_queen.py')
    head = empty('HeadPivot', (0, -.2, 4.6)); arms = empty('ArmPivot', (0, -.2, 4.2))
    abd = None
    for o in objs:
        if o.name.startswith('Plane'): continue
        c = center(o)
        if c.z > 4.45 and c.y > -1.15: parent_keep(o, head)
        elif c.y < -.9 or (3.3 < c.z < 4.45 and abs(c.x) > .3): parent_keep(o, arms)
        if abs(c.x) < .1 and abs(c.y - 1.6) < .3 and abs(c.z - 1.4) < .3: abd = o
    # head: tilted & turned away, slowly turns to camera; arms rise
    for i in list(range(0, N, 3)) + [N - 1]:
        t = T(i); e = smoother((t - .15) / .7)
        head.rotation_euler = (math.radians(lerp(14, -6, e)), math.radians(lerp(-10, 3, e)), math.radians(lerp(28, -2, e)))
        arms.rotation_euler = (math.radians(lerp(2, -9, smoother((t - .45) / .45))), 0, 0)
        head.keyframe_insert('rotation_euler', frame=fr(i)); arms.keyframe_insert('rotation_euler', frame=fr(i))
        if abd:
            b = 1 + .025 * math.sin(t * 2 * math.pi * 1.5 * N / 120)
            abd.scale = (.7 * b, 1.8, .6 * b); abd.keyframe_insert('scale', frame=fr(i))
    # hive chamber: organic pillars + ribs behind
    rnd = random.Random(4)
    ch = bpy.data.materials['chitin']; gr = bpy.data.materials['green']
    for k in range(14):
        a = math.radians(lerp(20, 160, k / 13)) ; r = rnd.uniform(9, 13)
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=rnd.uniform(.5, 1.1), depth=rnd.uniform(12, 18),
                                            location=(r * math.cos(a), r * math.sin(a) + 2, 5))
        p = bpy.context.object; p.rotation_euler = (rnd.uniform(-.15, .15), rnd.uniform(-.15, .15), 0)
        p.data.materials.append(ch if k % 2 else gr)
        for pg in p.data.polygons: pg.use_smooth = True
    for k in range(5):
        bpy.ops.mesh.primitive_torus_add(major_radius=7 + k * .2, minor_radius=.35, location=(0, 4 + k * 3, 0),
                                         rotation=(math.pi / 2, 0, 0))
        tr = bpy.context.object; tr.data.materials.append(ch); tr.scale = (1, 1.4, 1)
    eye_glint = emis_mat('glint', (.6, 1, .3), 6)
    flat_world((.01, .012, .004), 1.0, fog=((.6, .75, .4), .009, .5))
    light('AREA', 'Key', (-4, -6, 1.2), 2200, (1, .72, .4), size=3, target=(0, -.3, 4))
    light('SPOT', 'Rim', (2.5, 7, 11), 45000, (.55, 1, .4), size=.5, target=(0, 0, 3.5), spot=math.radians(35))
    light('SPOT', 'Top', (-1, 1, 14), 15000, (.8, .9, .6), size=.5, target=(0, 0, 0), spot=math.radians(30))
    light('POINT', 'EyeLight', (0, -3.5, 5.6), 120, (.6, 1, .4), size=.4)
    motes(180, (0, -1, 3.5), (6, 5, 4), (.9, .8, .4), 8, (.3, 0, .5), (.008, .022), seed=44, jitter=.2)
    compositor(s, glare_thr=.9, glare_mix=-.6, size=7)
    s.view_settings.exposure = -.6
    cam = Cam(30, 2.0)
    if RI: return ri_done(ri_cam4(cam), cam)
    for i in range(120):
        t = i / 119; e = live(t, .4)
        loc = vlerp((1.8, -13.0, .45), (1.3, -8.6, 1.5), e) + shake(fr(i), .025, 4)
        tgt = vlerp((0, -.3, 3.9), (0, -.4, 4.9), e)
        cam.key(fr(i), loc, tgt, roll=math.radians(lerp(-3, 0, e)), lens=lerp(28, 32, e), focus=Vector((0, -.4, 5.0)))

def shot5():   # title background: sunrise over a planet limb, fleet heading in
    s = scene_setup()
    av = build_model('01_avian_orbship.py')
    for o in list(av):
        if o.name.startswith('Plane'): bpy.data.objects.remove(o); av.remove(o)
    set_emission('ring', 40); set_emission('core', 30)
    ca = bpy.data.collections.new('Av')   # instanced only
    for o in av:
        for c in o.users_collection: c.objects.unlink(o)
        ca.objects.link(o)
    space_world((.12, .06, .4), (.95, .6, .25), neb_strength=.6, star_strength=5, seed=1.3, amb=.0015, rot=(.2, .9, .4))
    pl = planet('Planet', (0, 60, -118), 120, (.005, .007, .02), (.02, .03, .07), (.4, .6, 1.0), 6, scale=4, rim_pow=40)
    # sun: tiny hot sphere rising behind the limb
    bpy.ops.mesh.primitive_uv_sphere_add(radius=3, location=(-8, 220, -30)); sun = bpy.context.object
    sun.data.materials.append(emis_mat('sunm', (1, .85, .6), 400))
    sl = light('SUN', 'Sun', (0, 0, 0), 0, (1, .82, .55), size=.02)
    for i, (z, en) in [(0, (-30, 0)), (55, (6, 2.5)), (119, (16, 3))]:
        sun.location.z = z; sun.keyframe_insert('location', frame=fr(i))
        sl.data.energy = en; sl.data.keyframe_insert('energy', frame=fr(i))
    sl.rotation_euler = (Vector((0, 0, 0)) - Vector((-8, 220, 0))).to_track_quat('-Z', 'Y').to_euler()
    # fleet of orb-ships gliding toward the planet (silhouettes / rim-lit)
    for (x, y, z, sc, d) in [(-6, 30, 1, 1.0, 10), (5, 42, 3, .9, 12), (-14, 55, 6, .8, 9), (12, 65, -1, .8, 11), (0, 80, 8, .7, 10)]:
        e = bpy.data.objects.new('F', None); e.instance_type = 'COLLECTION'; e.instance_collection = ca; link(e)
        e.scale = (sc,) * 3
        e.location = (x, y, z); e.keyframe_insert('location', frame=S0)
        e.location = (x * .8, y + d, z - 2); e.keyframe_insert('location', frame=S1)
        for fc in e.animation_data.action.fcurves:
            for k in fc.keyframe_points: k.interpolation = 'LINEAR'
    light('AREA', 'Fill', (0, 10, 12), 600, (.35, .4, 1), size=10, target=(0, 45, 3))
    compositor(s, glare_thr=1.0, glare_mix=-.35, size=9)
    s.view_settings.exposure = -.3
    cam = Cam(28, 4.0)
    for i in range(120):
        t = i / 119; e = live(t, .5)
        loc = vlerp((0, -12, 4.5), (0, -6, 2.5), e) + shake(fr(i), .03, 5)
        tgt = vlerp((0, 60, -2), (0, 60, 4), e)
        cam.key(fr(i), loc, tgt, roll=math.radians(lerp(-3, 0, e)), lens=28, focus=Vector((0, 40, 2)))

# ---------------------------------------------------------------- main
import time
{1: shot1, 2: shot2, 3: shot3, 4: shot4, 5: shot5}[A.shot]()
s = bpy.context.scene
os.makedirs(OUTDIR, exist_ok=True); os.makedirs(STILLS, exist_ok=True)
T = time.time()
if A.still:
    for f in [int(x) for x in A.still.split(',')]:
        s.frame_set(f); s.render.filepath = os.path.join(STILLS, 'test_f%04d.png' % f)
        t = time.time(); bpy.ops.render.render(write_still=True); print('STILL', f, round(time.time() - t, 1), 's')
else:
    if A.frames:
        a, b = [int(x) for x in A.frames.split('-')]; s.frame_start, s.frame_end = a, b
    s.render.use_overwrite = False   # resume: skip frames already on disk
    s.render.filepath = os.path.join(OUTDIR, 'f_####')
    bpy.ops.render.render(animation=True)
print('TOTAL', round(time.time() - T, 1), 's')
