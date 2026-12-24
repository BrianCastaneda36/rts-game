# Triple-A Cutscene & UI Playbook

Practical open-source techniques for this box: **CPU-only Linux, 8 Xeon cores, no GPU, no `/dev/dri`**, Blender **4.2.3 LTS** at `~/apps/blender` (`/home/box/apps/blender-4.2.3-linux-x64/blender`), plus ffmpeg, Python 3.13, and Node 24.

The current slideshow-style push-ins fail because they lack **surface micro-detail, physically based lighting, camera behavior, and a finished grade**. More samples will not fix a plastic shader or a locked-off camera. Work in this order: materials and bevels → lighting and volume → camera and animation → grade → titles/UI.

**Hard constraint:** EEVEE Next cannot deliver final frames here. The Blender manual is explicit: EEVEE “only uses the power of the GPU to render” and there is “no plan to support CPU (software) rendering.” Use **Cycles, device = CPU**, for every headless render. EEVEE remains useful only on a machine that has a GPU, as a viewport preview.

Do not write into `/workspace/cutscenes` or other bots’ folders. Keep new shots, scripts, and caches under `/workspace/motion/`.

---

## 1. Surface detail (this is the biggest visual upgrade)

A triple-A sci-fi hull reads as **manufactured**: hard panel breaks, tight bevels, PBR maps, and wear that follows edges and recesses. Procedural color on raw low-poly cubes will always look like a prototype.

### 1.1 Free CC0 PBR textures and HDRIs

Use two libraries, both **CC0** (public domain; credit is still good practice):

| Source | Best for | API (send a `User-Agent` that names this project) |
|---|---|---|
| [Poly Haven](https://polyhaven.com/our-api) | HDRIs, photoscanned textures, some models | `GET https://api.polyhaven.com/assets?type=hdris` and `GET https://api.polyhaven.com/files/{id}` |
| [ambientCG](https://docs.ambientcg.com/api/v3/assets/) | Tileable PBR materials, including sci-fi metal plates | `GET https://ambientcg.com/api/v3/assets?id={id}&include=title,downloads` then `https://ambientcg.com/get?file={id}_{res}-{fmt}.zip` |

**Verified on this box, 27 Nov 2026 (America/New_York):**

- Poly Haven HDRI `dikhololo_night` (clear night sky, good for launches and space).  
  API: `https://api.polyhaven.com/files/dikhololo_night`  
  File URL pattern: `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/{res}/{id}_{res}.hdr`  
  Downloaded **1k** to `/workspace/motion/assets/hdri/dikhololo_night_1k.hdr` — **1,745,132 bytes**, MD5 `4a760813214ec4d97da8e1739bb616a5` matches the API.  
  Also available: 2k (7.05 MB) and 4k (28.4 MB) at the same pattern. Use **2k for finals**, 1k for drafts, 4k only if the environment is sharp in a hero reflection.
- ambientCG material `MetalPlates016A` (sci-fi metal plates).  
  API: `https://ambientcg.com/api/v3/assets?id=MetalPlates016A&include=title,downloads`  
  Download URL: `https://ambientcg.com/get?file=MetalPlates016A_1K-JPG.zip` (follows a redirect; zip is **4,583,223 bytes**, matches API `size`).  
  Extracted to `/workspace/motion/assets/textures/MetalPlates016A_1K-JPG/`. Maps: `Color`, `Roughness`, `Metalness`, `NormalGL` (use this in Blender, not `NormalDX`), `Displacement`, `AmbientOcclusion`.

Poly Haven requires a **User-Agent or Referer** that names the tool. Both APIs worked from this box with:

`User-Agent: MotionDesignerBot/1.0 (RTS cinematic research; local CPU box)`

Download snippet (no extra packages):

```python
import json, urllib.request, pathlib, hashlib, zipfile

UA = {"User-Agent": "MotionDesignerBot/1.0 (RTS cinematic research)"}
ROOT = pathlib.Path("/workspace/motion/assets")

def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()

def download(url, dest: pathlib.Path, expected_md5=None, expected_size=None):
    dest.parent.mkdir(parents=True, exist_ok=True)
    data = get(url)
    dest.write_bytes(data)
    if expected_size and dest.stat().st_size != expected_size:
        raise RuntimeError(f"size mismatch for {dest}")
    if expected_md5:
        got = hashlib.md5(data).hexdigest()
        if got != expected_md5:
            raise RuntimeError(f"md5 mismatch for {dest}: {got}")
    return dest

# Poly Haven HDRI
files = json.loads(get("https://api.polyhaven.com/files/dikhololo_night"))
hdr = files["hdri"]["1k"]["hdr"]   # or "2k" / "4k"
download(hdr["url"], ROOT / "hdri" / "dikhololo_night_1k.hdr",
         expected_md5=hdr["md5"], expected_size=hdr["size"])

# ambientCG PBR zip
meta = json.loads(get(
    "https://ambientcg.com/api/v3/assets?id=MetalPlates016A&include=downloads"))
dl = next(x for x in meta["assets"][0]["downloads"] if x["attributes"] == "1K-JPG")
zpath = download(dl["url"], ROOT / "textures" / "MetalPlates016A_1K-JPG.zip",
                 expected_size=dl["size"])
with zipfile.ZipFile(zpath) as z:
    z.extractall(zpath.with_suffix(""))
```

Useful follow-ups from the same APIs (not yet downloaded): Poly Haven `aircraft_workshop_01` or `aerodynamics_workshop` for hangar/pad interiors; ambientCG search `q=sci-fi` returns `MetalPlates015A/B`, `016A`, `017A`. Prefer **1K or 2K JPG** on CPU; 8K PNG is wasted at 1080p unless the camera is inches from the hull.

### 1.2 Apply an HDRI and a PBR material (Blender 4.2 Python)

Color-space rules that actually change the look: **Color/Diffuse → sRGB**. **Roughness, Metalness, Displacement, AO, Normal → Non-Color**. Use the **OpenGL** normal map (`NormalGL`), not DirectX.

```python
import bpy, math
from pathlib import Path

HDRI = "/workspace/motion/assets/hdri/dikhololo_night_1k.hdr"
TEX  = Path("/workspace/motion/assets/textures/MetalPlates016A_1K-JPG")

def load_img(path, non_color=False):
    img = bpy.data.images.load(str(path), check_existing=True)
    img.colorspace_settings.name = "Non-Color" if non_color else "sRGB"
    return img

def setup_world_hdri(path, strength=1.0, rotation_z=0.0):
    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = load_img(path, non_color=False)
    bg  = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = strength
    out = nt.nodes.new("ShaderNodeOutputWorld")
    mapn = nt.nodes.new("ShaderNodeMapping")
    texc = nt.nodes.new("ShaderNodeTexCoord")
    mapn.inputs["Rotation"].default_value[2] = rotation_z
    nt.links.new(texc.outputs["Generated"], mapn.inputs["Vector"])
    nt.links.new(mapn.outputs["Vector"], env.inputs["Vector"])
    nt.links.new(env.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

def make_pbr_material(name, folder: Path, scale=2.0, use_displacement=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt, nodes, links = mat.node_tree, mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out  = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    texc = nodes.new("ShaderNodeTexCoord")
    mapn = nodes.new("ShaderNodeMapping")
    mapn.inputs["Scale"].default_value = (scale, scale, scale)
    links.new(texc.outputs["UV"], mapn.inputs["Vector"])

    def tex(filename, non_color, sock=None):
        n = nodes.new("ShaderNodeTexImage")
        n.image = load_img(folder / filename, non_color=non_color)
        n.interpolation = "Smart"
        links.new(mapn.outputs["Vector"], n.inputs["Vector"])
        if sock:
            links.new(n.outputs["Color"], bsdf.inputs[sock])
        return n

    col = tex("MetalPlates016A_1K-JPG_Color.jpg", False, "Base Color")
    tex("MetalPlates016A_1K-JPG_Roughness.jpg", True, "Roughness")
    tex("MetalPlates016A_1K-JPG_Metalness.jpg", True, "Metallic")
    ao  = tex("MetalPlates016A_1K-JPG_AmbientOcclusion.jpg", True)
    # multiply AO into base color (subtle; 100% AO looks dirty)
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 0.7
    links.new(col.outputs["Color"], mix.inputs["A"])
    links.new(ao.outputs["Color"],  mix.inputs["B"])
    links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])

    nrm = tex("MetalPlates016A_1K-JPG_NormalGL.jpg", True)
    nmap = nodes.new("ShaderNodeNormalMap")
    nmap.space = "TANGENT"
    nmap.inputs["Strength"].default_value = 1.0
    links.new(nrm.outputs["Color"], nmap.inputs["Color"])
    links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    if use_displacement:
        disp_tex = tex("MetalPlates016A_1K-JPG_Displacement.jpg", True)
        disp = nodes.new("ShaderNodeDisplacement")
        disp.inputs["Scale"].default_value = 0.02   # metres; keep tiny
        disp.inputs["Midlevel"].default_value = 0.5
        links.new(disp_tex.outputs["Color"], disp.inputs["Height"])
        links.new(disp.outputs["Displacement"], out.inputs["Displacement"])
        mat.cycles.displacement_method = "BOTH"     # bump + true displace
    else:
        mat.cycles.displacement_method = "BUMP"
    return mat

setup_world_hdri(HDRI, strength=0.8, rotation_z=math.radians(35))
```

Ships also need **local lights** (see §2). An HDRI alone is soft and directionless.

### 1.3 Bevels and weighted normals (hard-surface shading)

Unbeveled edges alias and look CAD-exported. The standard film/game hard-surface stack in 4.2:

1. Shade smooth, then mark sharp edges by angle (`shade_smooth_by_angle`). Blender 4.1 **removed** the old Auto Smooth mesh property.
2. **Bevel** modifier, angle-limited, 2–3 segments, small width.
3. **Weighted Normal** modifier after the bevel, **Keep Sharp** and **Face Influence** on.

```python
import math
import bpy

def hard_surface_shade(obj, angle_deg=30, bevel_width=0.012, segments=3):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.shade_smooth()
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle_deg))

    bevel = obj.modifiers.new("Bevel", "BEVEL")
    bevel.affect = "EDGES"
    bevel.limit_method = "ANGLE"
    bevel.angle_limit = math.radians(angle_deg)
    bevel.offset_type = "WIDTH"
    bevel.width = bevel_width          # metres; primary hull 0.008–0.02
    bevel.segments = segments          # 2–3 for mid shots; 1 for micro panel lines
    bevel.harden_normals = True
    bevel.face_strength_mode = "FSTR_AFFECTED"
    bevel.use_clamp_overlap = True

    wn = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    wn.mode = "FACE_AREA"              # default; good starting point
    wn.keep_sharp = True
    wn.use_face_influence = True
    wn.thresh = math.radians(30)
```

Width tips used by hard-surface artists: primary silhouette edges **8–20 mm**, panel lines **1–3 mm**, bolts/micro **0.5–1 mm**. Do not bevel every edge at one width. For panel lines, inset + slight extrude, or a second bevel limited by **edge weight**.

### 1.4 Geometry Nodes greebling (kitbash without exploding polycount)

Greebles are **instanced** detail (vents, antennae, pipe runs, panel boxes), not unique modeled bolts. In Blender 4.2 the graph is:

`Mesh → Distribute Points on Faces → Instance on Points ← Collection Info (Separate Children, Pick Instance)`

Keep a `COL_Greebles` collection of 8–20 very small meshes (a few hundred tris each). Scatter only on large hull faces (density by face area, or paint a vertex group / attribute). **Do not Realize Instances** unless you are exporting a single mesh; instancing is what keeps Cycles traversable.

```python
import bpy

def add_greeble_modifier(obj, collection, density=6.0, scale=1.0, seed=4):
    ng = bpy.data.node_groups.new("GreebleScatter", "GeometryNodeTree")
    # 4.2 interface sockets
    ng.interface.new_socket(name="Geometry", in_out="INPUT",  socket_type="NodeSocketGeometry")
    ng.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    nodes, links = ng.nodes, ng.links
    n_in  = nodes.new("NodeGroupInput")
    n_out = nodes.new("NodeGroupOutput")
    dist  = nodes.new("GeometryNodeDistributePointsOnFaces")
    dist.distribute_method = "POISSON"         # even spacing, looks manufactured
    dist.inputs["Density Max"].default_value = density
    inst  = nodes.new("GeometryNodeInstanceOnPoints")
    col   = nodes.new("GeometryNodeCollectionInfo")
    col.inputs["Collection"].default_value = collection
    # Separate Children + Reset Children are inputs on Collection Info in 4.2
    if "Separate Children" in col.inputs:
        col.inputs["Separate Children"].default_value = True
        col.inputs["Reset Children"].default_value = True
    inst.inputs["Pick Instance"].default_value = True
    rnd   = nodes.new("FunctionNodeRandomValue")
    rnd.data_type = "FLOAT_VECTOR"
    rnd.inputs["Min"].default_value = (scale * 0.7, scale * 0.7, scale * 0.7)
    rnd.inputs["Max"].default_value = (scale * 1.15, scale * 1.15, scale * 1.15)
    rnd.inputs["Seed"].default_value = seed
    links.new(n_in.outputs["Geometry"], dist.inputs["Mesh"])
    links.new(dist.outputs["Points"], inst.inputs["Points"])
    links.new(col.outputs["Instances"], inst.inputs["Instance"])
    links.new(rnd.outputs["Value"], inst.inputs["Scale"])
    # Join original hull + instances so the modifier keeps the ship
    join = nodes.new("GeometryNodeJoinGeometry")
    links.new(n_in.outputs["Geometry"], join.inputs["Geometry"])
    links.new(inst.outputs["Instances"], join.inputs["Geometry"])
    links.new(join.outputs["Geometry"], n_out.inputs["Geometry"])
    mod = obj.modifiers.new("Greebles", "NODES")
    mod.node_group = ng
    return mod
```

Art direction: cluster greebles in **hotspots** (engine bells, neck joints, docking rings), leave large armor plates relatively clean. Even scattering looks like a greeble addon demo, not a ship.

### 1.5 Displacement (hero close-ups only)

At mid/wide shot, **normal + bump is enough**. True displacement changes silhouette and catches light, but on CPU it is expensive.

- Material → Settings → Displacement: **Displacement and Bump** (`mat.cycles.displacement_method = "BOTH"`).
- Displacement scale in **metres**, typically `0.005–0.03` for hull plating.
- For close-ups, enable Cycles **Experimental** feature set, add a Subdivision Surface modifier, and turn on **Adaptive Subdivision**. Dicing rate lives at `scene.cycles.dicing_rate` (default `1.0`). Start at **2–4** for speed; `1.0` or `0.5` only on a hero still. The adaptive checkbox on the modifier appears only after `scene.cycles.feature_set = "EXPERIMENTAL"`.
- Never adaptive-displace a whole armada. Bake or use bump on background ships.

### 1.6 Procedural damage and wear (Cycles shader)

Do not paint dirt uniformly. Wear lives on **convex edges** and dirt in **occluded recesses**.

In Cycles, the stable trio is:

- **ShaderNodeBevel** (ray-traced rounded edges) as a wear mask — more reliable than Pointiness, which changes with mesh density.
- **Ambient Occlusion** for cavity/grime.
- A stretched **Noise** (or an ambientCG scratch atlas) for scrapes, multiplied by world-Z for streaks.

```python
# Add this into an existing Principled graph (nt, links, bsdf already created)
bevel = nt.nodes.new("ShaderNodeBevel")
bevel.samples = 4
bevel.inputs["Radius"].default_value = 0.02     # world metres
# Convert bevel normal vs. true normal into an edge mask
geo  = nt.nodes.new("ShaderNodeNewGeometry")
dot  = nt.nodes.new("ShaderNodeVectorMath")
dot.operation = "DOT_PRODUCT"
links.new(bevel.outputs["Normal"], dot.inputs[0])
links.new(geo.outputs["Normal"],   dot.inputs[1])
ramp = nt.nodes.new("ShaderNodeValToRGB")       # ColorRamp
links.new(dot.outputs["Value"], ramp.inputs["Fac"])
# Invert / tighten the ramp so only edges go white, then:
# - mix a lighter, less metallic, rougher "paint-break" color over Base Color
# - raise Roughness and lower Metallic on the same mask
ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
ao.inputs["Distance"].default_value = 0.15
# 1-AO → cavity dirt, multiply into base color with a low factor (0.3–0.5)
```

Layer order that reads as real metal: base PBR → edge wear (brighter bare metal, higher roughness) → cavity dirt (darker, higher roughness) → a few seeded decal scratches. Keep it subtle; over-worn hulls look like a texture showcase.

---

## 2. Lighting and look

### 2.1 EEVEE Next vs Cycles on this box

| | **Cycles CPU** (use this) | **EEVEE Next** |
|---|---|---|
| Runs headless on this box | Yes | **No** — GPU only, official limitation |
| Lighting | Path-traced, accurate GI, reflections, volume | Raster + screen-space probes; close, not equal |
| Bloom | Not built-in; use Compositor **Glare → Bloom** (same path as EEVEE 4.2) | Bloom moved to the Compositor in 4.2 |
| Displacement | True displacement + optional adaptive subdiv | Real displacement exists, but only with a GPU |
| Denoiser | OpenImageDenoise on **CPU** here (`denoising_use_gpu` is False) | N/A |
| Speed | Seconds to minutes per 1080p frame | Would be near-real-time — unavailable |

Headless command:

```bash
~/apps/blender -b /workspace/motion/shots/launch.blend -E CYCLES \
  --python /workspace/motion/render_shot.py
```

```python
import bpy
s = bpy.context.scene
s.render.engine = "CYCLES"
s.cycles.device = "CPU"
s.render.threads_mode = "AUTO"          # 8 threads on this box
# When another bot is already rendering, share the machine:
# s.render.threads_mode = "FIXED"; s.render.threads = 3
s.cycles.samples = 64                   # NOT the 4096 default
s.cycles.use_adaptive_sampling = True
s.cycles.adaptive_threshold = 0.02      # 0.01 for finals, 0.05 for drafts
s.cycles.adaptive_min_samples = 16
s.cycles.use_denoising = True
s.cycles.denoiser = "OPENIMAGEDENOISE"
s.cycles.denoising_use_gpu = False
s.cycles.max_bounces = 8
s.cycles.volume_bounces = 0             # single scatter; keep 0 unless needed
s.cycles.transparent_max_bounces = 8
s.cycles.caustics_reflective = False
s.cycles.caustics_refractive = False
s.render.use_persistent_data = True     # huge win for animation
s.render.resolution_x, s.render.resolution_y = 1920, 1080
s.render.fps = 30
s.render.image_settings.file_format = "PNG"
s.render.image_settings.color_depth = "16"
s.view_settings.view_transform = "AgX"  # 4.2 default, keep it
s.view_settings.look = "None"           # try "Punchy" on a still first
s.view_settings.exposure = 0.0
```

### 2.2 A cinematic lighting rig (HDRI is not enough)

For a launch or ship beauty pass, use a **three-point + rim + volume** setup on top of a low-strength HDRI:

- **Key:** large Area light, slightly above and 30–45° off camera, high contrast. This is the “sun” or pad flood.
- **Fill:** very large, dim (10–20% of key), opposite side, so shadows are readable, not crushed.
- **Rim / kicker:** tight, intense, opposite the key, often slightly colored (cool cyan or engine-warm orange) to separate hull from background.
- **Practicals:** engine emission, hangar practicals, landing-pad LEDs. Put real mesh lights or Emission planes where the story says lights exist.
- **World:** night HDRI at strength `0.3–1.0`, rotated so the brightest sky patch supports the key. For space, keep the world almost black and let a star dome / HDRI provide tiny highlights only.

Expose for the highlights (engine bells, metal rims). AgX holds them better than the old Filmic default; do not slam exposure to recover a flat image.

### 2.3 Volumetrics and god rays (the expensive beauty)

God rays are **a bright light through a thin volume**, not a glare slider.

- Add a **cube** slightly larger than the camera frustum (not a world-volume; world volumes light the entire path and crush CPU).
- Material: Principled Volume or Volume Scatter, density **0.01–0.05**, mid-grey color, anisotropy `0.3–0.6` for forward scatter (shafts).
- A focused **Spot** (or a Sun with a gobo) aimed through the cube toward the camera or across the ship.
- Cycles: `volume_bounces = 0`, and if needed raise `scene.cycles.volume_step_rate` (larger step = faster, slightly softer).
- One hero volume shot is enough. Do not put a dense volume on every race intro.

### 2.4 Bloom, glare, AgX grade, lens, DOF, motion blur

In Blender 4.2, bloom is a **Compositor Glare** node (`glare_type = "BLOOM"`). Fog Glow is prettier and slower; Bloom is the right default on CPU. Build this grade once and reuse it:

```python
import bpy

def setup_compositor():
    s = bpy.context.scene
    s.use_nodes = True
    nt = s.node_tree
    nt.nodes.clear()
    rl   = nt.nodes.new("CompositorNodeRLayers")
    glare = nt.nodes.new("CompositorNodeGlare")
    glare.glare_type = "BLOOM"          # 4.2: BLOOM, FOG_GLOW, STREAKS, GHOSTS, SIMPLE_STAR
    glare.quality = "HIGH" if hasattr(glare, "quality") else "MEDIUM"
    # Mix / threshold / size names are on the node in 4.2:
    if hasattr(glare, "threshold"):
        glare.threshold = 0.8           # only engines, speculars, explosions bloom
        glare.size = 8
        glare.mix = 0.0                 # 0 = add on top of the image (check visually)
    lens = nt.nodes.new("CompositorNodeLensdist")
    # slight barrel + a touch of dispersion for chromatic aberration
    if "Distort" in lens.inputs:
        lens.inputs["Distort"].default_value = -0.015
    if "Dispersion" in lens.inputs:
        lens.inputs["Dispersion"].default_value = 0.015
    # Optional: mild vignette via Ellipse Mask + Mix, and a 2–4% film grain (Noise).
    comp = nt.nodes.new("CompositorNodeComposite")
    nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
    nt.links.new(glare.outputs["Image"], lens.inputs["Image"])
    nt.links.new(lens.outputs["Image"], comp.inputs["Image"])
```

**AgX** is the display transform (`view_settings.view_transform = "AgX"`). Grade **after** AgX in the compositor, or use a Look if you have confirmed the exact look name in the UI (RNA does not always list OCIO looks in background mode). “Punchy” is the usual cinematic starting look; if the identifier is rejected, set it in the .blend UI once and leave it.

**Depth of field** is cheap compared to volume and is one of the fastest “this is a movie” cues:

```python
cam = bpy.context.scene.camera
cam.data.dof.use_dof = True
cam.data.dof.focus_object = target_empty     # always a focus object, not a raw distance
cam.data.dof.aperture_fstop = 2.8            # 2.0–2.8 close-ups; 5.6–8 full-ship
cam.data.dof.aperture_blades = 6
```

**Motion blur** (shared Cycles/EEVEE settings in 4.2):

```python
s = bpy.context.scene
s.render.use_motion_blur = True
s.render.motion_blur_shutter = 0.5          # 180°; use 0.3–0.4 for very fast ships
```

Enable motion blur on **finals only**. It adds noticeable cost and hides draft issues. For a launch, you want a longer shutter as the ship accelerates so the motion reads as weight, not a smear on the pad.

Do not stack every lens trick at once. A good recipe: AgX + mild bloom + DOF + motion blur on finals + a whisper of CA and vignette. Heavy scanlines and RGB split belong on **HUD/titles**, not on the 3D plate.

### 2.5 Particles, engine trails, explosions, free VDBs

**Engine trails (CPU-friendly):** prefer an emissive **curve/ribbon** or a small mesh cone with a gradient emission + a thin local volume, not millions of particles. Particle hair/children and mesh-object particles get expensive fast on CPU. A dozen billboard cards or a ribbon with a tiled flame/smoke texture already reads as a thruster at 1080p.

**Explosions / smoke:** do not simulate Mantaflow on this box for shot production. Import a precomputed **OpenVDB** sequence, or — cheaper — pre-render that VDB once to a **flipbook** (sprite sheet or PNG sequence) and composite as a camera-facing card.

Free CC0 volumes:

- [JangaFX EmberGen free VDBs](https://jangafx.com/software/embergen/download/free-vdb-animations) — CC0. Sizes matter: **Small Camp Fire ~59 MB**, **Simple Fire ~65 MB**, **Cloud Pack ~104 MB**. Ground/aerial explosions are **0.6–6.6 GB** and are a poor fit for this disk/CPU unless cropped to a short shot.
- [OpenVDB sample models](https://www.openvdb.org/download/) — smaller official examples for pipeline tests.

```python
# Import a VDB (single frame or first frame of a sequence)
# bpy.ops.object.volume_import(filepath="/path/to/frame_0001.vdb")
# Then set the volume object's sequence settings in the Properties editor,
# and assign a Principled Volume material (density/blackbody for fire).
```

Render VDB shots at lower density and with `volume_bounces = 0`. If a 126-frame mid-air explosion is too heavy, render it once at 540p, upscale/comp, or use a flipbook.

---

## 3. Camera and animation

Slideshow zoom is a single location key on a locked camera. Cinematic shots have a **motivated move**, a **focus pull**, and **imperfect timing**.

### 3.1 A simple crane / dolly rig

Hierarchy that is easy to animate in Python or the Graph Editor:

```
CTRL_CamRoot (empty)          ← dolly / track position
  CTRL_Crane (empty)          ← height / arm
    CTRL_Shake (empty)        ← shake only, never story move
      Camera                  ← Track To / Damped Track → CTRL_Aim
CTRL_Aim (empty)              ← what the lens is looking at
```

```python
import bpy, math

def make_camera_rig(name="LaunchCam"):
    def empty(n, loc):
        e = bpy.data.objects.new(n, None)
        e.empty_display_size = 0.4
        e.location = loc
        bpy.context.collection.objects.link(e)
        return e
    root  = empty(f"{name}_Root",  (8, -14, 1.5))
    crane = empty(f"{name}_Crane", (0, 0, 0))
    shake = empty(f"{name}_Shake", (0, 0, 0))
    aim   = empty(f"{name}_Aim",   (0, 0, 2))
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = 50                      # 35–50 wide establishing; 85–135 hero
    cam_data.dof.use_dof = True
    cam_data.dof.focus_object = aim
    cam_data.dof.aperture_fstop = 2.8
    cam = bpy.data.objects.new(name, cam_data)
    bpy.context.collection.objects.link(cam)
    crane.parent = root
    shake.parent = crane
    cam.parent = shake
    cam.location = (0, 0, 0)
    cam.rotation_euler = (math.radians(90), 0, 0)   # adjust after Track To
    tr = cam.constraints.new("DAMPED_TRACK")
    tr.target = aim
    tr.track_axis = "TRACK_NEGATIVE_Z"
    bpy.context.scene.camera = cam
    return dict(root=root, crane=crane, shake=shake, aim=aim, cam=cam)
```

Launch blocking (matches the 8s / 240-frame brief): frames 1–40 hold low on the pad (micro push only); 40–120 the ship rises with weight (slow); 120–240 it accelerates and the crane tilts up through the glow. Move **Root** and **Aim**, not the camera object.

### 3.2 F-curve easing

Default linear keys look mechanical. Use Bézier with clamped handles, then sculpt the launch so it **eases out of the pad** and **accelerates**:

```python
def ease_action(obj, interpolation="BEZIER", easing="EASE_IN_OUT"):
    ad = obj.animation_data
    if not ad or not ad.action:
        return
    for fc in ad.action.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = interpolation
            kp.easing = easing              # EASE_IN, EASE_OUT, EASE_IN_OUT, AUTO
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"
```

For a heavy liftoff, first segment `EASE_IN` (starts slow), later keys closer to linear or a steeper handle so speed accumulates. Avoid identical ease-in-out on every shot — that is how the old still-zoom felt.

### 3.3 Camera shake

Story move and shake stay on **separate empties** so you can turn shake off for drafts.

- Fast procedural option: F-Curve **Noise** modifiers on `CTRL_Shake` location/rotation, very small (0.5–2 cm, a fraction of a degree), with a second slower noise layer for rumble during engine ignition.
- Better, filmed option: **[Camera Shakify](https://extensions.blender.org/add-ons/camera-shakify/)** by Nathan Vegdahl and Ian Hubert, GPL, also at [github.com/eatthefuture/camera_shakify](https://github.com/eatthefuture/camera_shakify). It applies real handheld / impact shakes. Install from Blender Extensions when you have a GUI session; do not install mid-render on this shared box.

Shake should be **motivated** (engine light-up, camera on a pad, explosion) and almost invisible on beauty fly-bys.

### 3.4 Composition

Turn on camera **composition guides** (thirds, center). Practical rules for this game’s shots:

- Establishing: wide (35–40 mm), ship in the lower third, sky/space room above for the rise.
- Hero ship: 85 mm, slightly below eye line, rim light, leave **look room** in the direction of travel.
- Avoid dead-center except for a wonder/victory “icon” frame.
- Hold a beat before a cut. Do not start a move on frame 1 and end on the last frame — pad 8–12 frames of settle.
- One idea per shot. The 20s intro should be four clear setups (one per race), not a tour of every model.

---

## 4. Triple-A game UI and title motion (web RTS)

The 3D plate can be excellent and still feel cheap if the HUD is default Arial, 1 px lines, and no motion language. Treat UI as a designed product: typography, color system, animation rules, and a little diegetic garnish — not a debug overlay.

### 4.1 Tools (what to use where)

| Tool | License | Use on this project |
|---|---|---|
| **[Motion Canvas](https://motioncanvas.io/docs/)** | MIT, TypeScript, Node | **Prerendered titles, trailers, race-name cards.** Code-driven, versionable, runs on this box. Export a transparent PNG/ProRes sequence and composite over Cycles frames with ffmpeg. |
| **[Remotion](https://www.remotion.dev/)** | Source-available; free for individuals and companies of ≤3, paid above that | Only if the team already works in React and the org size fits the license. Heavier than Motion Canvas for simple titles. |
| **[GSAP](https://gsap.com/)** | Free under Webflow’s **No Charge** license, **not open source**. All former paid plugins are included. Do not use it in a tool that competes with Webflow’s animation builder. A game HUD is fine. | **In-game HTML/SVG HUD timelines** (menu, build queues, alerts). Best easing and timeline control in the browser. |
| **[Lottie](https://airbnb.io/lottie/) (`lottie-web`)** | MIT runtime | Looping icons, victory stamps, small vector flourishes. Keep layer counts low. |
| **[Rive](https://rive.app/runtimes)** | Editor is proprietary (free tier); **runtimes are MIT**, no runtime fee | **Interactive stateful HUD** (buttons, resource meters, ability states) via `rive-wasm` / the web low-level API. |
| Fully OSS alternatives | MIT | [Theatre.js](https://www.theatrejs.com/) for timeline direction; [Motion](https://motion.dev/) (Framer Motion) if you want an open GSAP-like option. |

Recommendation: **Motion Canvas** for baked cinematic titles (this box already has Node 24). **GSAP or Rive** for the live web HUD. Do not animate gameplay UI as video.

### 4.2 HUD references (steal principles, not assets)

- **Halo Infinite** — contextual HUD: unused meters recede; the reticle and objective stay; color is restrained. Our menu and in-match HUD should hide build/research chrome when the player is in a cinematic or at the map extremes.
- **Destiny 2** — stacked, readable ability/resource meters and a clear damage-type color language. Give each race a single accent (Blue Avian cyan, Reptilian acid green, Nordic gold, Mantis amber) and never use those colors for a conflicting state.
- **StarCraft II** — the gold standard for RTS information density: persistent minimap, production ticks, control-group portraits, hotkey-first. High contrast, large hit targets, motion reserved for **changes** (idle worker, attack move, completed research), not decoration.
- **Mass Effect** — cinematic, slightly diegetic chrome around dialogue and menus; still typographically clear. Good reference for race-select and victory/defeat screens.
- **Dead Space** (GDC 2013, diegetic UI) — health and inventory live in the world so you never look away from the character. For a browser RTS, full diegetic UI is the wrong goal. Use it **selectively**: hologram build previews, in-world ship/wonder readouts, unit selection rings — and keep economy, APMs, and army control as a crisp non-diegetic HUD.

### 4.3 Typography (free, OFL, Google Fonts)

All four are SIL Open Font License, free for a commercial game:

| Font | Role |
|---|---|
| [Orbitron](https://fonts.google.com/specimen/Orbitron) | Titles, race names, “VICTORY / DEFEAT” only. Geometric and sci-fi; **poor at small sizes and long copy**. |
| [Rajdhani](https://fonts.google.com/specimen/Rajdhani) | Compact HUD labels, resource digits, production queues. |
| [Exo 2](https://fonts.google.com/specimen/Exo+2) | Menus and any sentence-length UI; many weights and italics. |
| [Chakra Petch](https://fonts.google.com/specimen/Chakra+Petch) | Secondary headings, tech readouts, tab labels. |

Pair **one** display face (Orbitron or Chakra Petch) with **one** UI face (Rajdhani or Exo 2). Add a mono for telemetry if needed ([IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono) or [Share Tech Mono](https://fonts.google.com/specimen/Share+Tech+Mono), also OFL). Rules: tight tracking on titles, never full-screen all-caps paragraphs, minimum ~14 px for Rajdhani on desktop, numeric lining figures for credits/timers, and a 4- or 8-px baseline grid.

### 4.4 Glow, scanline, and chromatic shaders (web)

Use these on **UI and title cards**, not as a crush on the 3D scene.

CSS starting point for HTML HUD / title overlays:

```css
.hud {
  font-family: "Rajdhani", sans-serif;
  color: #d7f6ff;
  text-shadow:
    0 0 6px rgba(80, 200, 255, 0.8),
    0 0 18px rgba(80, 200, 255, 0.35);
  letter-spacing: 0.08em;
}
.title {
  font-family: "Orbitron", sans-serif;
  font-weight: 700;
  /* cheap RGB split */
  text-shadow:
    -1px 0 #ff3b5c,
     1px 0 #3cf0ff,
     0 0 24px rgba(255, 220, 120, 0.45);
}
/* overlay a 2px scanline texture or: */
.scanlines {
  pointer-events: none;
  background: repeating-linear-gradient(
    to bottom,
    transparent 0 2px,
    rgba(0, 0, 0, 0.18) 2px 3px
  );
  mix-blend-mode: multiply;
  opacity: 0.35;
}
```

For the WebGL game view, a full-screen pass (Three.js `EffectComposer` / a custom GLSL quad):

- **Glow:** bright-pass + downsample blur + additive combine (same idea as the Blender Bloom node). Key it to emissive/HUD colors only.
- **Chromatic aberration:** offset R/B channels by 0.5–1.5 px at the edges, almost none at the center.
- **Scanlines:** a 1–2 px sine or texture, 10–20% opacity, optional slow scroll. Easy to overdo; keep it for menus and cinematics, and offer a “reduce effects” toggle.

Motion language: 120–200 ms ease-out for panel opens, a 1-frame “hit” scale on resource ticks, and a hold-then-fade for alerts. Do not pulse everything.

---

## 5. CPU render-time budgets (this 8-core box)

Measured machine: 8 cores, 1 thread/core, **no GPU**, OpenImageDenoise on CPU. The box is shared — a Blender intro render and other Python jobs were already pegging the load average above 20 while this playbook was written. **Never run two Cycles jobs at once**; they each take roughly twice as long, and other bots have asked for the same courtesy.

Default new-file Cycles samples are **4096**. Never ship that. Use adaptive sampling + OIDN.

Honest **order-of-magnitude** budgets for a typical ship + HDRI + area lights scene (no heavy volume). These are planning numbers, not a timed bench (the box was already busy):

| Pass | Resolution | Samples / threshold | Features | Sec / frame (est.) | 8s shot @ 30 fps (240 frames) |
|---|---|---|---|---|---|
| Still lookdev | 1920×1080 | 64, σ=0.02, OIDN | no volume, no MB | 30–90 s | n/a |
| Anim draft | 1280×720 | 16–32, σ=0.05, OIDN | no volume, no MB, no DOF | 10–30 s | **0.7–2 h** |
| Beauty, no volume | 1920×1080 | 64–128, σ=0.01, OIDN | DOF + bloom | 45–180 s | **3–12 h** |
| + motion blur | same | same | shutter 0.5 | ~1.2–1.5× | add 20–50% |
| + god rays or VDB fire | 1920×1080 | 128–256 | local volume | 3–15 min | **12 h–days** |

Working rules:

1. **Approve the shot on a still** (3–5 key frames at full beauty) before kicking off 240 frames.
2. Draft at 50–75% resolution, 16–32 samples, no volume, no motion blur. This matches the low-sample intro already used on this box.
3. Turn on `render.use_persistent_data = True` for animations.
4. Use a **2k** HDRI in finals, 1k in drafts. Skip 8k.
5. Instance greebles; cap unique triangles in the camera view.
6. Localized volume cube, `volume_bounces = 0`, flipbooks for repeated explosions.
7. If the box is shared, `threads_mode = FIXED` at 3–4, or wait. `nice -n 15` is polite; it will not help if you still use all 8 cores.
8. Write 16-bit PNG or EXR, grade in the compositor, encode with ffmpeg once:

```bash
ffmpeg -y -framerate 30 -i /workspace/motion/renders/launch/%04d.png \
  -c:v libx264 -pix_fmt yuv420p -crf 18 -movflags +faststart \
  /workspace/motion/renders/CUT_Launch_01.mp4
```

A 20-second, 30 fps intro is 600 frames. At two minutes a frame that is **20 hours**. Plan four 5-second shots, draft them cheaply, and spend CPU on the two hero shots (launch, wonder) that actually need volume and motion blur.

---

## 6. Shot recipe (opening cinematic / spaceship launch)

1. Load Game Designer Bot’s `.glb` (or the race scripts under `/workspace/concepts/`). Apply bevel + weighted normals. Scatter a small greeble collection on hull hotspots.
2. Assign `MetalPlates016A` (or a race-tinted variant: hue-shift the Color map, keep roughness/metal). Add the bevel-shader wear + AO dirt.
3. World = `dikhololo_night` (or a hangar HDRI) at modest strength; add key / fill / rim and engine emission.
4. Build the crane rig. Animate 240 frames with eased F-curves and a focus object. Add shake only at ignition.
5. Cycles CPU, 64 adaptive samples, OIDN, AgX, compositor bloom. Render three hero stills. If they read as “real metal under night sky,” render the draft 720p pass, then the 1080p final.
6. Composite Motion Canvas titles (race name, “PLANETFALL”) over the plate in ffmpeg. Keep the 20-second timing so a future score can lock to picture.

---

## 7. Reference list

**Blender / rendering**

- [EEVEE limitations — CPU rendering](https://docs.blender.org/manual/en/latest/render/eevee/limitations/limitations.html) (statement also applies to 4.2: no CPU path, no plan to add one)
- [Blender 4.2 LTS release notes](https://www.blender.org/download/releases/4-2/) — EEVEE Next, compositor Bloom, AgX already default, shared motion-blur settings
- [4.2 Cycles notes](https://developer.blender.org/docs/release_notes/4.2/cycles/) — OIDN 2.3, blue-noise sampling, CPU renders can use GPU denoising when a GPU exists (it does not here)
- [4.2 Compositor notes](https://developer.blender.org/docs/release_notes/4.2/compositor/) — Glare Bloom mode, faster CPU compositor
- [Cycles Performance](https://docs.blender.org/manual/en/4.2/render/cycles/render_settings/performance.html) — threads, persistent data, tiles
- [Bevel modifier](https://docs.blender.org/manual/en/4.2/modeling/modifiers/generate/bevel.html)

**Assets**

- [Poly Haven API](https://polyhaven.com/our-api) and [llms.txt](https://polyhaven.com/llms.txt) — `api.polyhaven.com/files/{id}` → `dl.polyhaven.org/file/ph-assets/...`
- [ambientCG API v3](https://docs.ambientcg.com/api/v3/assets/) — `ambientcg.com/api/v3/assets` and `ambientcg.com/get?file=`
- [JangaFX free CC0 VDBs](https://jangafx.com/software/embergen/download/free-vdb-animations)
- [OpenVDB downloads](https://www.openvdb.org/download/)

**Camera**

- [Camera Shakify (Blender Extensions)](https://extensions.blender.org/add-ons/camera-shakify/) / [GitHub](https://github.com/eatthefuture/camera_shakify)
- [F-Curve properties](https://docs.blender.org/manual/en/latest/editors/graph_editor/fcurves/properties.html)

**UI / motion / type**

- [Motion Canvas docs](https://motioncanvas.io/docs/) ([MIT repo](https://github.com/motion-canvas/motion-canvas/))
- [Remotion](https://www.remotion.dev/) (check org-size license)
- [GSAP standard / no-charge license](https://gsap.com/community/standard-license/) — [Webflow announcement that GSAP is free](https://webflow.com/blog/gsap-becomes-free)
- [Rive runtimes](https://rive.app/runtimes) (MIT)
- [Lottie](https://airbnb.io/lottie/)
- Fonts: [Orbitron](https://fonts.google.com/specimen/Orbitron), [Rajdhani](https://fonts.google.com/specimen/Rajdhani), [Exo 2](https://fonts.google.com/specimen/Exo+2), [Chakra Petch](https://fonts.google.com/specimen/Chakra+Petch)
- Dead Space diegetic UI, GDC write-up: [Polygon, 2013](https://www.polygon.com/2013/3/31/4166250/dead-space-user-interface-gdc-2013/)
- Destiny 2 UI case study: [Joel Kiraly](https://www.joelkiraly.com/project/destiny2ui/)

**Verified local assets (this box)**

- `/workspace/motion/assets/hdri/dikhololo_night_1k.hdr`
- `/workspace/motion/assets/textures/MetalPlates016A_1K-JPG/` (and the `.zip` beside it)
