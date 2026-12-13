# Z-Anatomy の Startup.blend から、頭と首の声に関わる部位だけを GLB に書き出す(使い方は README)

import bpy, sys, re
from mathutils import Vector
out=sys.argv[-1]
tops={c.name:c for c in bpy.context.scene.collection.children}
def sysof(o):
    for k,c in tops.items():
        if o.name in c.all_objects: return k[:1]
    return '?'
SKIP_BONE=re.compile(r'^(Vertebra T1|Incus|Malleus|Stapes|.*cells of ethmoid|Sinus of)',re.I)
CART=re.compile(r'(cartilage|Epiglottis)',re.I)
TEETH=re.compile(r'(incisor|canine|premolar|molar tooth)',re.I)
TRACT=re.compile(r'^(Tongue|Soft palate|Uvula of palate|Nasopharynx|Oropharynx|Laryngopharynx|Mucosa of nasal cavity|Gingiva)$')
MUS=re.compile(r'(glossus|geniohyoid|mylohyoid|digastric|stylohyoid|thyrohyoid|sternohyoid|sternothyroid|omohyoid|arytenoid|cricothyroid|pharyngeal constrictor|palatopharyngeus|stylopharyngeus|masseter|pterygoid muscle|temporalis muscle|orbicularis oris|bucinator|zygomaticus|risorius|depressor anguli|depressor labii|levator labii|levator anguli|mentalis|sternocleidomastoid)',re.I)
JNT=re.compile(r'^(Quadrangular membrane|Median cricothyroid ligament|Median thyrohyoid ligament|Lateral thyrohyoid ligament|Articular disc of temporomandibular)',re.I)
keep={}
for o in bpy.data.objects:
    if o.type!='MESH' or o.name.endswith(('.j','.i','.t','.s')) or len(o.data.vertices)<8: continue
    bb=[o.matrix_world@Vector(c) for c in o.bound_box]
    zc=(min(v.z for v in bb)+max(v.z for v in bb))/2; zmin=min(v.z for v in bb)
    if not (zc>1.43 and zmin>1.38): continue
    s=sysof(o); n=o.name; g=None
    if s=='1':
        if SKIP_BONE.search(n): continue
        g='teeth' if TEETH.search(n) else ('cartilage' if CART.search(n) else 'bone')
    elif s=='8':
        if n=='Epiglottis': g='cartilage'
        elif TRACT.match(n): g='tract'
    elif s=='4':
        if MUS.search(n): g='muscle'
    elif s=='3':
        if JNT.search(n): g='ligament'
    if g: keep[o]=g
print('KEEP',len(keep))
for o,g in keep.items():
    for m in o.modifiers:
        if m.type=='SUBSURF': m.levels=min(m.levels,1)
        if m.type=='BOOLEAN': m.show_viewport=False
# make real copies so names/groups are clean
bpy.ops.object.select_all(action='DESELECT')
dg=bpy.context.evaluated_depsgraph_get()
col=bpy.data.collections.new('EXPORT'); bpy.context.scene.collection.children.link(col)
for o,g in keep.items():
    ev=o.evaluated_get(dg)
    me=bpy.data.meshes.new_from_object(ev)
    me.transform(o.matrix_world)
    me.materials.clear()
    nm=f"{g}|{o.name}"
    ob=bpy.data.objects.new(nm,me); col.objects.link(ob)
    # decimate heavy meshes
    nf=len(me.polygons)
    if nf>4000:
        d=ob.modifiers.new('dec','DECIMATE'); d.ratio=4000/nf
    ob.select_set(True)
# hide everything else
for c in bpy.context.scene.collection.children:
    if c.name!='EXPORT': bpy.context.view_layer.layer_collection.children[c.name].exclude=True
tot=0
dg=bpy.context.evaluated_depsgraph_get()
for ob in col.objects: tot+=len(ob.evaluated_get(dg).data.polygons)
print('FACES',tot)
bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_apply=True, export_format='GLB',
    export_normals=True, export_texcoords=False, export_materials='NONE', export_draco_mesh_compression_enable=False,
    export_draco_mesh_compression_level=7, export_draco_position_quantization=14, export_draco_normal_quantization=10)
