import bpy,sys,os
a=sys.argv[sys.argv.index('--')+1:];out=a[0]
bpy.ops.wm.read_factory_settings(use_empty=True)
idx={}
for r,_,fs in os.walk('.'):
    if 'x_food' in r or 'x_nature' in r:
        for f in fs:
            if f.endswith('.fbx'):idx[f[:-4]]=os.path.join(r,f)
for n in a[1:]:
    old=set(bpy.data.objects);bpy.ops.import_scene.fbx(filepath=idx[n]);new=[o for o in bpy.data.objects if o not in old]
    ms=[o for o in new if o.type=='MESH']
    with bpy.context.temp_override(active_object=ms[0],selected_editable_objects=ms,selected_objects=ms,object=ms[0]):
        if len(ms)>1:bpy.ops.object.join()
    o=ms[0];w=o.matrix_world.copy();o.parent=None;o.data.transform(w);o.matrix_world.identity()
    for x in new:
        if x!=o and x.name in bpy.data.objects:bpy.data.objects.remove(x)
    xs=[v.co for v in o.data.vertices];lo=[min(v[i] for v in xs) for i in range(3)];hi=[max(v[i] for v in xs) for i in range(3)];h=max(hi[i]-lo[i] for i in range(3))
    for v in o.data.vertices:v.co=((v.co[0]-(lo[0]+hi[0])/2)/h,(v.co[1]-(lo[1]+hi[1])/2)/h,(v.co[2]-lo[2])/h)
    o.name=n;print('IT',n,len(o.data.polygons),[round((hi[i]-lo[i])/h,2) for i in range(3)],[(m.name,[round(c,2) for c in (m.diffuse_color[:3])]) for m in o.data.materials][:4])
bpy.ops.export_scene.gltf(filepath='out/'+out,export_format='GLB',export_animations=False)
