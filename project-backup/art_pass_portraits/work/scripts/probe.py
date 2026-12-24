import bpy, sys
from mathutils import Vector
for p in sys.argv[sys.argv.index('--')+1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=p)
    objs=[o for o in bpy.data.objects if o.type=='MESH']
    pts=[o.matrix_world@Vector(c) for o in objs for c in o.bound_box]
    lo=[min(q[i] for q in pts) for i in range(3)]; hi=[max(q[i] for q in pts) for i in range(3)]
    print('##',p.split('/')[-1],'meshes',len(objs),'arm',len([o for o in bpy.data.objects if o.type=='ARMATURE']),'actions',[a.name for a in bpy.data.actions][:8],'size',[round(h-l,2) for h,l in zip(hi,lo)])
    for m in bpy.data.materials:
        b=m.node_tree.nodes.get('Principled BSDF') if m.use_nodes else None
        if b:
            bc=b.inputs['Base Color']; tex=bool(bc.links)
            print('   mat',m.name,'col',[round(v,2) for v in bc.default_value[:3]],'tex',tex,'metal',round(b.inputs['Metallic'].default_value,2),'em',[round(v,2) for v in b.inputs['Emission Color'].default_value[:3]],round(b.inputs['Emission Strength'].default_value,2))
