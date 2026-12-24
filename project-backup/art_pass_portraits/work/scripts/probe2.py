import bpy, sys
from mathutils import Vector
for p in sys.argv[sys.argv.index('--')+1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=p)
    print('##', p.split('/')[-1])
    for o in bpy.data.objects:
        if o.type=='MESH':
            pts=[o.matrix_world@Vector(c) for c in o.bound_box]
            print('  ',o.name,len(o.data.polygons),'parent',o.parent and o.parent.name,[round(min(q[i] for q in pts),2) for i in range(3)],[round(max(q[i] for q in pts),2) for i in range(3)], o.hide_render)
        else: print('  ',o.type,o.name)
