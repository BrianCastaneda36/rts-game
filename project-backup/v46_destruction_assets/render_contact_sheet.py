import bpy
import os
import math
from mathutils import Vector

OUT_DIR = "/workspace/v46_destruction_assets"
OUT_PNG = os.path.join(OUT_DIR, "destruction_contact_sheet.png")

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# Render settings: Cycles CPU with OpenImageDenoise for clean headless rendering
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 32
scene.cycles.use_denoising = True
scene.cycles.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
scene.cycles.max_bounces = 4
scene.cycles.diffuse_bounces = 2
scene.cycles.glossy_bounces = 2
scene.render.resolution_x = 1920
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Punchy'

# Dark studio world backdrop
world = bpy.data.worlds.new("StudioWorld")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
bg.inputs["Color"].default_value = (0.018, 0.022, 0.030, 1.0)
bg.inputs["Strength"].default_value = 0.65

# Subtle dark studio floor plane
bpy.ops.mesh.primitive_plane_add(size=120, location=(0, 0, -0.02))
floor = bpy.context.active_object
floor_mat = bpy.data.materials.new("StudioFloor")
floor_mat.use_nodes = True
bsdf = floor_mat.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Base Color"].default_value = (0.035, 0.042, 0.056, 1.0)
bsdf.inputs["Metallic"].default_value = 0.15
bsdf.inputs["Roughness"].default_value = 0.68
floor.data.materials.append(floor_mat)

# Pedestal disc helper
ped_mat = bpy.data.materials.new("PedestalMat")
ped_mat.use_nodes = True
pbsdf = ped_mat.node_tree.nodes.get("Principled BSDF")
pbsdf.inputs["Base Color"].default_value = (0.06, 0.075, 0.10, 1.0)
pbsdf.inputs["Metallic"].default_value = 0.45
pbsdf.inputs["Roughness"].default_value = 0.42

def add_pedestal(x, y, radius=3.5):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=radius, depth=0.14, location=(x, y, -0.07))
    p = bpy.context.active_object
    p.data.materials.append(ped_mat)

def import_glb_objects(filename):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_DIR, filename))
    after = set(bpy.data.objects)
    return [o for o in (after - before) if o.type == 'MESH']

# Layout:
# Row 1 (back, Y = +5.2): 4 Exploded Chunk Clusters at X = -12.5, -4.5, +4.2, +12.5
# Row 2 (front, Y = -4.2): 4 Ruin Foundations at X = -12.5, -4.5, +4.2, +12.5
# Right Hero Bay (X = +20.0, Y = +0.5): C4 Charge Prop scaled 7.5x on a spotlight pedestal (angled to show clamps & c4_led)

buildings = [
    ("power_plant", -12.8, 3.6),
    ("barracks",     -4.6, 3.5),
    ("refinery",      4.2, 4.3),
    ("vault",        12.4, 3.2),
]

for key, bx, ped_r in buildings:
    # Exploded chunks in back row
    add_pedestal(bx, 4.8, ped_r)
    chunks = import_glb_objects(f"{key}_chunks.glb")
    # Compute cluster center in Blender space
    center = sum((c.location.copy() for c in chunks), Vector((0, 0, 0))) / max(len(chunks), 1)
    for c in chunks:
        # Explode outward radially from cluster center so Voronoi fracture faces & charred interiors are super visible
        offset = c.location - center
        exploded = center + offset * 1.48 + Vector((0.0, 0.0, 0.45 + max(0.0, offset.z) * 0.28))
        c.location = Vector((bx + exploded.x, 4.8 + exploded.y, exploded.z))

    # Ruin foundation in front row
    add_pedestal(bx, -4.2, ped_r)
    ruins = import_glb_objects(f"{key}_ruin.glb")
    for r in ruins:
        r.location = Vector((bx, -4.2, 0.0))

# Hero C4 Charge Prop on the right bay (X = 20.5, Y = 0.2), scaled 9x so detail & LED are crisp
add_pedestal(20.2, 0.2, 3.2)
c4_objs = import_glb_objects("c4_charge.glb")
# Create parent empty so we can scale + tilt cleanly together
empty = bpy.data.objects.new("c4_showcase_root", None)
bpy.context.collection.objects.link(empty)
empty.location = (20.2, 0.2, 0.55)
empty.scale = (9.5, 9.5, 9.5)
empty.rotation_euler = (math.radians(28), math.radians(-14), math.radians(-28))
for o in c4_objs:
    o.parent = empty

# 3-Point Studio Lighting + Rim Light
def add_area_light(name, loc, rot_deg, energy, size, color=(1.0, 1.0, 1.0)):
    ldata = bpy.data.lights.new(name=name, type='AREA')
    ldata.energy = energy
    ldata.size = size
    ldata.color = color
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    lobj.location = loc
    lobj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    bpy.context.collection.objects.link(lobj)

# Key light (warm-neutral front-left)
add_area_light("KeyLight", (-14.0, -24.0, 22.0), (48, 0, -22), energy=9500, size=14.0, color=(1.0, 0.96, 0.90))
# Fill light (cool cyan-blue right)
add_area_light("FillLight", (24.0, -20.0, 16.0), (54, 0, 38), energy=4200, size=16.0, color=(0.72, 0.86, 1.0))
# Rim light (crisp backlight separating dark charred edges from dark studio bg)
add_area_light("RimLight", (3.0, 22.0, 18.0), (-50, 0, 180), energy=8500, size=24.0, color=(0.82, 0.90, 1.0))
# Dedicated C4 spotlight accent
add_area_light("C4Accent", (22.0, -7.0, 8.0), (45, 0, 15), energy=900, size=3.0, color=(1.0, 0.95, 0.92))

# Camera framing the entire showcase cleanly
cam_data = bpy.data.cameras.new("StudioCam")
cam_data.lens = 34.0
cam_obj = bpy.data.objects.new("StudioCam", cam_data)
bpy.context.collection.objects.link(cam_obj)
cam_obj.location = (3.8, -40.5, 25.0)
target = Vector((3.8, 0.6, 1.2))
direction = target - cam_obj.location
cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
scene.camera = cam_obj

scene.render.filepath = OUT_PNG
bpy.ops.render.render(write_still=True)
print("[RENDERED]", OUT_PNG)
