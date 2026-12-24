import bpy
import bmesh
import math
import os
import json
import random
from mathutils import Vector, Matrix

OUT_DIR = "/workspace/v46_destruction_assets"
os.makedirs(OUT_DIR, exist_ok=True)

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def make_pbr_mat(name, base_color, metallic=0.2, roughness=0.55, emission=None, emission_strength=0.0):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat

def get_materials():
    return {
        "armor_light":  make_pbr_mat("SF_ArmorLight",  (0.36, 0.40, 0.45), metallic=0.55, roughness=0.42),
        "armor_dark":   make_pbr_mat("SF_ArmorDark",   (0.14, 0.16, 0.19), metallic=0.65, roughness=0.48),
        "concrete":     make_pbr_mat("SF_Concrete",    (0.32, 0.31, 0.29), metallic=0.05, roughness=0.82),
        "concrete_dk":  make_pbr_mat("SF_ConcreteDk",  (0.18, 0.18, 0.17), metallic=0.08, roughness=0.86),
        "steel":        make_pbr_mat("SF_Steel",       (0.46, 0.49, 0.53), metallic=0.82, roughness=0.34),
        "roof":         make_pbr_mat("SF_Roof",        (0.22, 0.25, 0.29), metallic=0.48, roughness=0.52),
        "copper":       make_pbr_mat("SF_Copper",      (0.72, 0.42, 0.20), metallic=0.88, roughness=0.32),
        "gold":         make_pbr_mat("SF_Gold",        (0.78, 0.60, 0.18), metallic=0.85, roughness=0.30),
        "hazard":       make_pbr_mat("SF_Hazard",      (0.84, 0.64, 0.10), metallic=0.25, roughness=0.45),
        "glow_cyan":    make_pbr_mat("SF_GlowCyan",    (0.12, 0.78, 0.96), metallic=0.10, roughness=0.20, emission=(0.15, 0.88, 1.0), emission_strength=3.2),
        "glow_amber":   make_pbr_mat("SF_GlowAmber",   (0.98, 0.55, 0.12), metallic=0.10, roughness=0.22, emission=(1.0, 0.52, 0.08), emission_strength=2.8),
        "glow_ember":   make_pbr_mat("SF_GlowEmber",   (0.95, 0.28, 0.05), metallic=0.05, roughness=0.40, emission=(1.0, 0.26, 0.03), emission_strength=3.5),
        "glow_plasma":  make_pbr_mat("SF_GlowPlasma",  (0.10, 0.72, 0.95), metallic=0.05, roughness=0.30, emission=(0.12, 0.80, 1.0), emission_strength=3.4),
        "inner_char":   make_pbr_mat("SF_InnerChar",   (0.06, 0.055, 0.055), metallic=0.18, roughness=0.92),
        "c4_body":      make_pbr_mat("SF_C4Body",      (0.15, 0.17, 0.19), metallic=0.72, roughness=0.38),
        "c4_brick":     make_pbr_mat("SF_C4Brick",     (0.30, 0.31, 0.25), metallic=0.05, roughness=0.78),
        "c4_clamp":     make_pbr_mat("SF_C4Clamp",     (0.45, 0.48, 0.52), metallic=0.88, roughness=0.28),
        "c4_wire":      make_pbr_mat("SF_C4Wire",      (0.75, 0.55, 0.12), metallic=0.40, roughness=0.45),
        "c4_led":       make_pbr_mat("SF_C4LED",       (1.0, 0.12, 0.06), metallic=0.05, roughness=0.15, emission=(1.0, 0.10, 0.04), emission_strength=6.0),
    }

def add_box(name, size, loc, mat, rot=(0, 0, 0), bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect='EDGES')
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj

def add_cyl(name, r_bottom, r_top, depth, loc, mat, segs=14, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r_bottom, radius2=r_top, depth=depth)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj

def add_pitched_roof(name, width_x, depth_y, height_z, loc, mat, top_ratio=0.45):
    bm = bmesh.new()
    hx, hy = width_x * 0.5, depth_y * 0.5
    tx, ty = hx * top_ratio, hy * 0.85
    v0 = bm.verts.new((-hx, -hy, 0))
    v1 = bm.verts.new(( hx, -hy, 0))
    v2 = bm.verts.new(( hx,  hy, 0))
    v3 = bm.verts.new((-hx,  hy, 0))
    v4 = bm.verts.new((-tx, -ty, height_z))
    v5 = bm.verts.new(( tx, -ty, height_z))
    v6 = bm.verts.new(( tx,  ty, height_z))
    v7 = bm.verts.new((-tx,  ty, height_z))
    bm.faces.new((v3, v2, v1, v0))
    bm.faces.new((v4, v5, v6, v7))
    bm.faces.new((v0, v1, v5, v4))
    bm.faces.new((v1, v2, v6, v5))
    bm.faces.new((v2, v3, v7, v6))
    bm.faces.new((v3, v0, v4, v7))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj

def union_objects(objs, name):
    """Exact boolean union of solid primitives into one clean watertight mesh, preserving materials."""
    base = objs[0]
    bpy.context.view_layer.objects.active = base
    for other in objs[1:]:
        # Ensure all materials from other exist on base
        for m in other.data.materials:
            if m.name not in [bm.name for bm in base.data.materials]:
                base.data.materials.append(m)
        mod = base.modifiers.new(name="BoolUnion", type='BOOLEAN')
        mod.operation = 'UNION'
        mod.solver = 'EXACT'
        mod.object = other
        bpy.ops.object.select_all(action='DESELECT')
        base.select_set(True)
        bpy.context.view_layer.objects.active = base
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(other, do_unlink=True)
    # Apply transforms so geometry is in world space (Blender Z-up)
    bpy.ops.object.select_all(action='DESELECT')
    base.select_set(True)
    bpy.context.view_layer.objects.active = base
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    base.name = name
    # Clean up tiny degenerate geometry & recalc normals
    bm = bmesh.new()
    bm.from_mesh(base.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(base.data)
    bm.free()
    base.data.update()
    return base

def compute_mesh_volume_and_com(bm):
    """Signed tetrahedral volume & exact volume-weighted center of mass."""
    bm_tri = bm.copy()
    bmesh.ops.triangulate(bm_tri, faces=bm_tri.faces)
    total_vol = 0.0
    com_accum = Vector((0.0, 0.0, 0.0))
    for f in bm_tri.faces:
        if len(f.verts) != 3:
            continue
        v0, v1, v2 = f.verts[0].co, f.verts[1].co, f.verts[2].co
        vol6 = v0.dot(v1.cross(v2))
        total_vol += vol6
        com_accum += (v0 + v1 + v2) * vol6
    bm_tri.free()
    vol = abs(total_vol) / 6.0
    if abs(total_vol) > 1e-7:
        com = com_accum / (4.0 * total_vol)
    else:
        # Fallback to vertex centroid
        com = sum((v.co for v in bm.verts), Vector((0, 0, 0))) / max(len(bm.verts), 1)
    return vol, com

def voronoi_fracture(base_obj, inner_mat, target_chunks=15, seed=42):
    """
    Exact 3D Voronoi cell fracture via sequential half-space plane bisection with auto-fill caps.
    Every cut face receives inner_mat; original exterior faces preserve their materials.
    Returns list of chunk objects (origin at exact CoM, location = CoM in Blender world coords)
    and per-chunk metadata.
    """
    rng = random.Random(seed)
    # Add inner_mat to base_obj material slots
    inner_idx = len(base_obj.data.materials)
    base_obj.data.materials.append(inner_mat)

    # Bounding box of base_obj
    verts_co = [v.co for v in base_obj.data.vertices]
    min_co = Vector((min(v.x for v in verts_co), min(v.y for v in verts_co), min(v.z for v in verts_co)))
    max_co = Vector((max(v.x for v in verts_co), max(v.y for v in verts_co), max(v.z for v in verts_co)))
    span = max_co - min_co

    # Generate stratified + jittered Voronoi seeds inside the building volume
    # Using a 3D grid (e.g. 3x3x2 = 18 or 4x2x2 = 16) then picking target_chunks well-spread seeds
    seeds = []
    nx, ny, nz = 3, 3, 2
    grid_pts = []
    for ix in range(nx):
        for iy in range(ny):
            for iz in range(nz):
                fx = (ix + 0.18 + rng.uniform(0.0, 0.64)) / nx
                fy = (iy + 0.18 + rng.uniform(0.0, 0.64)) / ny
                fz = (iz + 0.15 + rng.uniform(0.0, 0.70)) / nz
                p = Vector((min_co.x + fx * span.x, min_co.y + fy * span.y, min_co.z + fz * span.z))
                grid_pts.append(p)
    rng.shuffle(grid_pts)
    seeds = grid_pts[:target_chunks]

    raw_chunks = []
    for i, pi in enumerate(seeds):
        bm = bmesh.new()
        bm.from_mesh(base_obj.data)
        bm.faces.ensure_lookup_table()
        bm.verts.ensure_lookup_table()

        valid = True
        for j, pj in enumerate(seeds):
            if i == j:
                continue
            mid = (pi + pj) * 0.5
            normal = (pj - pi).normalized()
            geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
            if not geom:
                valid = False
                break
            existing_faces = set(bm.faces)
            res = bmesh.ops.bisect_plane(
                bm,
                geom=geom,
                dist=1e-5,
                plane_co=mid,
                plane_no=normal,
                use_snap_center=False,
                clear_outer=True,
                clear_inner=False,
            )
            # Cap the open cut loop with fill
            cut_edges = [e for e in res.get("geom_cut", []) if isinstance(e, bmesh.types.BMEdge) and e.is_valid]
            if cut_edges:
                fill_res = bmesh.ops.edgeloop_fill(bm, edges=cut_edges)
                for f in fill_res.get("faces", []):
                    if f.is_valid:
                        f.material_index = inner_idx
                # Also catch any remaining boundary edges on the cut plane using triangle_fill
                boundary_cut = [e for e in cut_edges if e.is_valid and e.is_boundary]
                if boundary_cut:
                    tfill = bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=True, edges=boundary_cut, normal=normal)
                    for g in tfill.get("geom", []):
                        if isinstance(g, bmesh.types.BMFace) and g.is_valid:
                            g.material_index = inner_idx
            # Any new face not in existing_faces that lies on the cut plane gets inner_idx
            for f in bm.faces:
                if f not in existing_faces and f.is_valid:
                    if abs((f.calc_center_median() - mid).dot(normal)) < 5e-3:
                        f.material_index = inner_idx

            if len(bm.verts) < 4 or len(bm.faces) < 4:
                valid = False
                break

        if not valid:
            bm.free()
            continue

        # Cleanup & ensure watertight manifold
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=5e-4)
        # Fill any tiny residual boundary holes
        open_edges = [e for e in bm.edges if e.is_boundary]
        if open_edges:
            hres = bmesh.ops.holes_fill(bm, edges=open_edges, sides=0)
            for f in hres.get("faces", []):
                if f.is_valid:
                    f.material_index = inner_idx
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        # Triangulate ngons for clean GLB export and Rapier convexHull
        bmesh.ops.triangulate(bm, faces=bm.faces)

        vol, com = compute_mesh_volume_and_com(bm)
        if vol < 0.04 or len(bm.verts) < 4:
            bm.free()
            continue

        # Shift all vertices so local origin (0,0,0) == exact Center of Mass
        for v in bm.verts:
            v.co -= com

        # Compute local AABB half-extents in Blender space
        xs = [v.co.x for v in bm.verts]
        ys = [v.co.y for v in bm.verts]
        zs = [v.co.z for v in bm.verts]
        hx = (max(xs) - min(xs)) * 0.5
        hy = (max(ys) - min(ys)) * 0.5
        hz = (max(zs) - min(zs)) * 0.5

        raw_chunks.append({
            "bm": bm,
            "vol": vol,
            "com_blender": com,
            "half_blender": Vector((hx, hy, hz)),
        })

    # Normalize mass weights so they sum to 1.0
    total_vol = sum(c["vol"] for c in raw_chunks)
    chunk_objs = []
    chunk_meta = []

    for idx, c in enumerate(raw_chunks):
        cname = f"chunk_{idx:02d}"
        mesh = bpy.data.meshes.new(cname)
        c["bm"].to_mesh(mesh)
        c["bm"].free()
        # Copy materials from base_obj
        for m in base_obj.data.materials:
            mesh.materials.append(m)
        obj = bpy.data.objects.new(cname, mesh)
        obj.location = c["com_blender"]
        bpy.context.collection.objects.link(obj)
        chunk_objs.append(obj)

        # Convert Blender Z-up -> glTF / Three.js Y-up: (X, Y, Z) -> (X, Z, -Y)
        cb = c["com_blender"]
        hb = c["half_blender"]
        chunk_meta.append({
            "name": cname,
            "com_offset": [round(cb.x, 4), round(cb.z, 4), round(-cb.y, 4)],
            "half_extents": [round(hb.x, 4), round(hb.z, 4), round(hb.y, 4)],
            "mass_weight": round(c["vol"] / total_vol, 4),
        })

    # Remove original intact base object
    bpy.data.objects.remove(base_obj, do_unlink=True)
    return chunk_objs, chunk_meta


# ============================================================================
# BUILDING ARCHITECTURAL GENERATORS (Blender Z-up, base at Z=0, matching models.js)
# Note: Three.js (x, y_up, z) -> Blender (x, -z, y_up)
# ============================================================================

def build_power_plant(M):
    """Power Plant: 5.0 x 5.0 footprint, reactor hall left + twin cooling towers right + plasma core."""
    parts = [
        # Heavy foundation plinth (base at z=0)
        add_box("pp_pad", (4.8, 4.8, 0.36), (0.0, 0.0, 0.18), M["armor_dark"], bevel=0.05),
        # Reactor hall (left)
        add_box("pp_hall", (2.4, 4.1, 1.85), (-1.05, 0.0, 1.28), M["armor_light"], bevel=0.06),
        add_box("pp_trim", (2.52, 4.22, 0.26), (-1.05, 0.0, 2.28), M["armor_dark"], bevel=0.03),
        add_box("pp_roof", (2.25, 3.85, 0.22), (-1.05, 0.0, 2.50), M["roof"], bevel=0.03),
        # Glowing plasma core strip along reactor hall front & roof
        add_box("pp_core_f", (1.8, 0.22, 0.45), (-1.05, -2.02, 1.45), M["glow_cyan"]),
        add_box("pp_core_top", (1.1, 1.2, 0.55), (-1.35, 0.9, 2.82), M["glow_cyan"]),
        # Twin cooling towers (right)
        add_cyl("pp_twr1", 0.92, 0.64, 2.85, (1.20, -1.15, 1.75), M["armor_light"], segs=14),
        add_cyl("pp_twr2", 0.92, 0.64, 2.85, (1.20,  1.15, 1.75), M["armor_light"], segs=14),
        # Cooling tower collar rings
        add_cyl("pp_rng1", 0.96, 0.96, 0.24, (1.20, -1.15, 1.10), M["armor_dark"], segs=14),
        add_cyl("pp_rng2", 0.96, 0.96, 0.24, (1.20,  1.15, 1.10), M["armor_dark"], segs=14),
        # Reactor conduits & capacitor block
        add_box("pp_pipe1", (0.95, 0.36, 0.36), (0.25, -1.15, 1.15), M["steel"]),
        add_box("pp_pipe2", (0.95, 0.36, 0.36), (0.25,  1.15, 1.15), M["steel"]),
        add_box("pp_cap", (0.85, 0.85, 0.72), (-1.45, -1.15, 2.95), M["copper"], bevel=0.04),
    ]
    return union_objects(parts, "power_plant_base")

def build_barracks(M):
    """Barracks: 5.0 x 5.0 footprint, reinforced concrete bunker hall, pitched armored roof, visor doorway."""
    parts = [
        add_box("bk_pad", (4.8, 4.8, 0.36), (0.0, 0.0, 0.18), M["concrete_dk"], bevel=0.05),
        # Main concrete bunker body
        add_box("bk_body", (3.85, 3.45, 1.65), (0.0, 0.25, 1.18), M["concrete"], bevel=0.05),
        add_box("bk_band", (3.96, 3.56, 0.24), (0.0, 0.25, 2.04), M["armor_dark"], bevel=0.03),
        # Pitched armored roof
        add_pitched_roof("bk_roof", 3.80, 3.50, 1.15, (0.0, 0.25, 2.15), M["roof"], top_ratio=0.52),
        # Front armored entryway & visor
        add_box("bk_door", (1.05, 0.35, 1.25), (0.0, -1.55, 0.98), M["armor_dark"]),
        add_box("bk_visor", (1.45, 0.55, 0.18), (0.0, -1.68, 1.68), M["steel"], bevel=0.02),
        # Tactical glowing slit windows
        add_box("bk_winL", (0.78, 0.18, 0.36), (-1.22, -1.48, 1.25), M["glow_amber"]),
        add_box("bk_winR", (0.78, 0.18, 0.36), ( 1.22, -1.48, 1.25), M["glow_amber"]),
        # Reinforced corner buttresses
        add_box("bk_but1", (0.55, 0.55, 1.55), (-1.85, -1.35, 1.12), M["concrete_dk"]),
        add_box("bk_but2", (0.55, 0.55, 1.55), ( 1.85, -1.35, 1.12), M["concrete_dk"]),
        # Rooftop exhaust stack & comm block
        add_cyl("bk_stack", 0.24, 0.22, 0.95, (1.05, 0.95, 3.35), M["steel"], segs=10),
        add_box("bk_comm", (0.65, 0.65, 0.55), (-1.10, 0.95, 3.15), M["armor_dark"]),
    ]
    return union_objects(parts, "barracks_base")

def build_refinery(M):
    """Refinery: 6.5 x 6.0 footprint, smelting hall, twin ore silos, tall smokestack, ore bay."""
    parts = [
        add_box("rf_pad", (6.3, 5.8, 0.38), (0.0, 0.0, 0.19), M["armor_dark"], bevel=0.05),
        # Smelting hall (back-left)
        add_box("rf_hall", (3.55, 3.05, 2.35), (-1.15, 1.10, 1.55), M["armor_light"], bevel=0.05),
        add_box("rf_band", (3.68, 3.18, 0.30), (-1.15, 1.10, 2.82), M["armor_dark"], bevel=0.03),
        add_pitched_roof("rf_roof", 3.55, 3.05, 0.95, (-1.15, 1.10, 2.95), M["roof"], top_ratio=0.42),
        # Glowing furnace window strip
        add_box("rf_win", (2.55, 0.20, 0.45), (-1.15, -0.44, 1.85), M["glow_amber"]),
        # Twin ore silos (right)
        add_cyl("rf_silo1", 0.92, 0.92, 3.25, (1.85,  1.45, 1.98), M["steel"], segs=14),
        add_cyl("rf_cap1",  0.92, 0.48, 0.55, (1.85,  1.45, 3.85), M["steel"], segs=14),
        add_cyl("rf_silo2", 0.74, 0.74, 2.85, (1.85, -0.35, 1.78), M["steel"], segs=14),
        add_cyl("rf_cap2",  0.74, 0.38, 0.45, (1.85, -0.35, 3.40), M["steel"], segs=14),
        # Connecting ore conduit
        add_box("rf_pipe", (1.65, 0.42, 0.42), (0.55, 0.70, 2.25), M["armor_dark"]),
        # Front ore hopper & hazard gantry
        add_box("rf_bay",  (2.55, 1.85, 0.48), (1.25, -1.75, 0.60), M["gold"], bevel=0.03),
        add_box("rf_haz",  (2.65, 0.28, 0.32), (1.25, -2.65, 0.56), M["hazard"]),
        # Tall smelting smokestack
        add_cyl("rf_stk",  0.34, 0.26, 2.45, (-2.35, 2.05, 3.85), M["armor_dark"], segs=10),
    ]
    return union_objects(parts, "refinery_base")

def build_vault(M):
    """Vault: 4.2 x 4.2 footprint, heavy armored titanium stockpile bunker with iconic circular vault door."""
    parts = [
        add_box("vt_pad",  (4.1, 4.1, 0.38), (0.0, 0.0, 0.19), M["armor_dark"], bevel=0.06),
        # Fortified angled main bunker block
        add_box("vt_body", (3.55, 3.35, 1.68), (0.0, 0.0, 1.20), M["steel"], bevel=0.10),
        add_box("vt_trim", (3.68, 3.48, 0.26), (0.0, 0.0, 2.10), M["armor_dark"], bevel=0.04),
        add_box("vt_roof", (2.95, 2.75, 0.38), (0.0, 0.0, 2.38), M["roof"], bevel=0.06),
        # Heavy circular vault door on front face (-Y in Blender -> +Z in Three.js)
        add_cyl("vt_door", 0.72, 0.72, 0.32, (0.0, -1.68, 1.15), M["armor_light"], segs=16, rot=(math.pi * 0.5, 0, 0)),
        add_cyl("vt_hub",  0.46, 0.46, 0.38, (0.0, -1.78, 1.15), M["gold"], segs=12, rot=(math.pi * 0.5, 0, 0)),
        # Flanking hazard-striped blast jambs
        add_box("vt_jmbL", (0.28, 0.26, 1.42), (-1.12, -1.66, 1.15), M["hazard"]),
        add_box("vt_jmbR", (0.28, 0.26, 1.42), ( 1.12, -1.66, 1.15), M["hazard"]),
        # Security beacon & top lock core
        add_box("vt_core", (1.20, 1.20, 0.22), (0.0, 0.0, 2.64), M["glow_amber"]),
        add_box("vt_ribL", (0.32, 2.80, 1.55), (-1.78, 0.0, 1.15), M["armor_dark"]),
        add_box("vt_ribR", (0.32, 2.80, 1.55), ( 1.78, 0.0, 1.15), M["armor_dark"]),
    ]
    return union_objects(parts, "vault_base")


# ============================================================================
# RUIN FOUNDATION GENERATORS (low-profile scorched slab + jagged stubs + embers)
# ============================================================================

def build_ruin(name, fx, fy, M, ember_mat_key="glow_ember", seed=100):
    rng = random.Random(seed)
    objs = []
    # Main scorched foundation slab (base strictly at z=0)
    slab = add_box(f"{name}_slab", (fx, fy, 0.26), (0, 0, 0.13), M["inner_char"], bevel=0.04)
    objs.append(slab)

    # Inner cracked concrete/armor deck
    deck = add_box(f"{name}_deck", (fx * 0.88, fy * 0.88, 0.16), (0, 0, 0.28), M["concrete_dk"], bevel=0.03)
    objs.append(deck)

    # Jagged broken perimeter wall stubs (6-8 low-profile angled shards)
    hx, hy = fx * 0.42, fy * 0.42
    stub_positions = [
        (-hx, -hy * 0.6, 0.0),
        (-hx * 0.6, -hy, 0.2),
        ( hx * 0.7, -hy, -0.15),
        ( hx, -hy * 0.4, 0.1),
        ( hx,  hy * 0.65, -0.25),
        ( hx * 0.5,  hy, 0.12),
        (-hx * 0.75, hy, -0.18),
        (-hx,  hy * 0.5, 0.22),
    ]
    for i, (sx, sy, yaw) in enumerate(stub_positions):
        w = rng.uniform(0.55, 1.15)
        d = rng.uniform(0.28, 0.52)
        h = rng.uniform(0.38, 0.92)
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
        # Shear top vertices into jagged broken profile
        for v in bm.verts:
            if v.co.z > 0:
                v.co.z += rng.uniform(-0.22, 0.24)
                v.co.x *= rng.uniform(0.65, 0.92)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new(f"{name}_stub_{i}")
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(f"{name}_stub_{i}", mesh)
        obj.location = (sx, sy, h * 0.5 + 0.18)
        obj.rotation_euler = (rng.uniform(-0.12, 0.12), rng.uniform(-0.12, 0.12), yaw)
        obj.data.materials.append(M["armor_dark"] if i % 2 == 0 else M["inner_char"])
        bpy.context.collection.objects.link(obj)
        objs.append(obj)

    # Low scorched rubble mounds inside crater
    for i in range(5):
        rx = rng.uniform(-hx * 0.6, hx * 0.6)
        ry = rng.uniform(-hy * 0.6, hy * 0.6)
        rr = rng.uniform(0.35, 0.72)
        rh = rng.uniform(0.22, 0.45)
        obj = add_cyl(f"{name}_rubble_{i}", rr, rr * 0.35, rh, (rx, ry, 0.24 + rh * 0.4), M["inner_char"], segs=7,
                      rot=(rng.uniform(-0.15, 0.15), rng.uniform(-0.15, 0.15), rng.uniform(0, 3.14)))
        objs.append(obj)

    # Glowing ember / plasma fissure strips in the crater center
    ember_mat = M[ember_mat_key]
    for i in range(3):
        ex = rng.uniform(-hx * 0.45, hx * 0.45)
        ey = rng.uniform(-hy * 0.45, hy * 0.45)
        el = rng.uniform(0.85, 1.65)
        ew = rng.uniform(0.12, 0.24)
        obj = add_box(f"{name}_ember_{i}", (el, ew, 0.08), (ex, ey, 0.36), ember_mat,
                      rot=(0, 0, rng.uniform(0, math.pi)))
        objs.append(obj)

    # Join all ruin meshes into one single clean draw-call mesh (preserving materials)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ruin = bpy.context.view_layer.objects.active
    ruin.name = f"{name}_ruin"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return ruin


# ============================================================================
# DEMOLITION C4 CHARGE PROP (with distinct emissive node named 'c4_led')
# ============================================================================

def build_c4_charge(M):
    """
    Tactical sci-fi demolition satchel/breach charge (~0.44m x 0.30m x 0.16m).
    Base rests at Z=0 so it mounts flush onto walls/ground.
    Distinct separate mesh node named 'c4_led' for rapid countdown blinking.
    """
    body_parts = [
        # Main chamfered armored housing
        add_box("c4_housing", (0.42, 0.28, 0.11), (0.0, 0.0, 0.055), M["c4_body"], bevel=0.018),
        # Twin molded explosive bricks recessed on top
        add_box("c4_brick_l", (0.14, 0.21, 0.045), (-0.095, 0.0, 0.122), M["c4_brick"], bevel=0.006),
        add_box("c4_brick_r", (0.14, 0.21, 0.045), ( 0.095, 0.0, 0.122), M["c4_brick"], bevel=0.006),
        # Central detonator bridge & keypad plate
        add_box("c4_det_hub", (0.085, 0.23, 0.058), (0.0, 0.0, 0.130), M["armor_dark"], bevel=0.006),
        # 4 side magnetic mounting clamps
        add_box("c4_clamp_fl", (0.06, 0.07, 0.075), (-0.225, -0.085, 0.042), M["c4_clamp"], bevel=0.005),
        add_box("c4_clamp_bl", (0.06, 0.07, 0.075), (-0.225,  0.085, 0.042), M["c4_clamp"], bevel=0.005),
        add_box("c4_clamp_fr", (0.06, 0.07, 0.075), ( 0.225, -0.085, 0.042), M["c4_clamp"], bevel=0.005),
        add_box("c4_clamp_br", (0.06, 0.07, 0.075), ( 0.225,  0.085, 0.042), M["c4_clamp"], bevel=0.005),
        # Det-cord leads linking central hub to bricks
        add_box("c4_wire_l", (0.09, 0.016, 0.016), (-0.055, -0.055, 0.148), M["c4_wire"]),
        add_box("c4_wire_r", (0.09, 0.016, 0.016), ( 0.055,  0.055, 0.148), M["c4_wire"]),
        # Protective LED bezel collar
        add_cyl("c4_bezel", 0.036, 0.032, 0.022, (0.0, 0.0, 0.165), M["c4_clamp"], segs=12),
    ]
    bpy.ops.object.select_all(action='DESELECT')
    for o in body_parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body_parts[0]
    bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = "c4_body"
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Separate distinct emissive LED node named 'c4_led'
    led = add_cyl("c4_led", 0.026, 0.022, 0.022, (0.0, 0.0, 0.178), M["c4_led"], segs=12)
    return [body, led]


def export_glb(filepath):
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
        export_normals=True,
        export_texcoords=False,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
    )


def main():
    buildings_cfg = [
        {
            "key": "power_plant",
            "game_def_key": "power",
            "builder": build_power_plant,
            "footprint": (5.0, 5.0),
            "material_type": "crystal",
            "ember_mat": "glow_plasma",
            "target_chunks": 15,
            "seed": 101,
            "blast_impulse": 14.5,
            "upward_bias": 0.42,
            "angular_impulse": 5.5,
        },
        {
            "key": "barracks",
            "game_def_key": "barracks",
            "builder": build_barracks,
            "footprint": (5.0, 5.0),
            "material_type": "stone",
            "ember_mat": "glow_ember",
            "target_chunks": 14,
            "seed": 202,
            "blast_impulse": 12.0,
            "upward_bias": 0.36,
            "angular_impulse": 4.2,
        },
        {
            "key": "refinery",
            "game_def_key": "refinery",
            "builder": build_refinery,
            "footprint": (6.5, 6.0),
            "material_type": "metal",
            "ember_mat": "glow_ember",
            "target_chunks": 16,
            "seed": 303,
            "blast_impulse": 15.5,
            "upward_bias": 0.38,
            "angular_impulse": 5.0,
        },
        {
            "key": "vault",
            "game_def_key": "vault",
            "builder": build_vault,
            "footprint": (4.2, 4.2),
            "material_type": "metal",
            "ember_mat": "glow_ember",
            "target_chunks": 14,
            "seed": 404,
            "blast_impulse": 13.0,
            "upward_bias": 0.34,
            "angular_impulse": 3.8,
        },
    ]

    manifest = {
        "version": "v46.1",
        "coordinate_system": "Three.js / glTF Y-up (base at y=0, each chunk origin centered at its own center of mass)",
        "audio_bridge_contract": "material_type matches /workspace/audio_sprint_v45_v47/js/physics_audio_bridge.js ('stone' | 'metal' | 'crystal')",
        "rapier3d_defaults": {
            "collider_type": "convexHull",
            "linear_damping": 0.35,
            "angular_damping": 0.45,
            "restitution": 0.18,
            "friction": 0.78,
            "blast_falloff_radius": 6.5,
            "rubble_sleep_after_sec": 15.0,
            "rubble_sink_duration_sec": 2.0,
            "max_active_chunks_global": 64,
        },
        "buildings": {},
        "props": {},
    }

    for cfg in buildings_cfg:
        key = cfg["key"]
        # 1) Build and fracture chunks
        clear_scene()
        M = get_materials()
        base_obj = cfg["builder"](M)
        chunk_objs, chunk_meta = voronoi_fracture(
            base_obj,
            inner_mat=M["inner_char"],
            target_chunks=cfg["target_chunks"],
            seed=cfg["seed"],
        )
        chunks_path = os.path.join(OUT_DIR, f"{key}_chunks.glb")
        export_glb(chunks_path)
        chunks_kb = round(os.path.getsize(chunks_path) / 1024.0, 2)

        # 2) Build and export ruin foundation
        clear_scene()
        M = get_materials()
        fx, fy = cfg["footprint"]
        build_ruin(key, fx, fy, M, ember_mat_key=cfg["ember_mat"], seed=cfg["seed"] + 50)
        ruin_path = os.path.join(OUT_DIR, f"{key}_ruin.glb")
        export_glb(ruin_path)
        ruin_kb = round(os.path.getsize(ruin_path) / 1024.0, 2)

        manifest["buildings"][key] = {
            "game_def_key": cfg["game_def_key"],
            "footprint_xz": [fx, fy],
            "chunks_glb": f"{key}_chunks.glb",
            "chunks_size_kb": chunks_kb,
            "ruin_glb": f"{key}_ruin.glb",
            "ruin_size_kb": ruin_kb,
            "material_type": cfg["material_type"],
            "chunk_count": len(chunk_meta),
            "chunks": chunk_meta,
            "rapier3d_blast": {
                "base_impulse": cfg["blast_impulse"],
                "upward_bias": cfg["upward_bias"],
                "angular_impulse": cfg["angular_impulse"],
                "total_building_mass": 120.0,
                "sleep_after_sec": 15.0,
                "cleanup_after_sec": 17.0,
            },
        }
        print(f"[BUILT] {key}: {len(chunk_meta)} chunks ({chunks_kb} KB), ruin ({ruin_kb} KB)")

    # 3) Build and export C4 charge prop
    clear_scene()
    M = get_materials()
    build_c4_charge(M)
    c4_path = os.path.join(OUT_DIR, "c4_charge.glb")
    export_glb(c4_path)
    c4_kb = round(os.path.getsize(c4_path) / 1024.0, 2)
    manifest["props"]["c4_charge"] = {
        "glb": "c4_charge.glb",
        "size_kb": c4_kb,
        "dimensions_m": [0.49, 0.19, 0.28],
        "led_node_name": "c4_led",
        "led_blink_note": "Locate child mesh 'c4_led' and modulate material.emissiveIntensity (0.2..8.0) accelerating as C4 countdown approaches 0.",
    }
    print(f"[BUILT] c4_charge: {c4_kb} KB")

    # 4) Write manifest JSON
    manifest_path = os.path.join(OUT_DIR, "destruction_manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print(f"[MANIFEST] Wrote {manifest_path}")

    # 5) Re-import verification pass on every single GLB
    print("=== RE-IMPORT VERIFICATION ===")
    glb_files = [
        "power_plant_chunks.glb", "power_plant_ruin.glb",
        "barracks_chunks.glb", "barracks_ruin.glb",
        "refinery_chunks.glb", "refinery_ruin.glb",
        "vault_chunks.glb", "vault_ruin.glb",
        "c4_charge.glb",
    ]
    for gf in glb_files:
        clear_scene()
        fp = os.path.join(OUT_DIR, gf)
        bpy.ops.import_scene.gltf(filepath=fp)
        meshes = [o for o in bpy.data.objects if o.type == 'MESH']
        tris = sum(len(o.data.polygons) for o in meshes)
        names = sorted(o.name for o in meshes)
        kb = round(os.path.getsize(fp) / 1024.0, 2)
        print(f"[VERIFY OK] {gf}: {kb} KB | {len(meshes)} mesh nodes | {tris} polys | sample={names[:4]}..{names[-1:]}")
        if gf == "c4_charge.glb":
            assert "c4_led" in names, "Missing c4_led node!"
        if gf.endswith("_chunks.glb"):
            assert 12 <= len(meshes) <= 16, f"Expected 12-16 chunks in {gf}, got {len(meshes)}"
            for idx in range(len(meshes)):
                assert f"chunk_{idx:02d}" in names, f"Missing chunk_{idx:02d} in {gf}"

if __name__ == "__main__":
    main()
