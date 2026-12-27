import bpy,sys,glob
D='x_cute/Cute Animated Monsters - Aug 2020/'
for n in sys.argv[sys.argv.index('--')+1:]:
    bpy.ops.wm.open_mainfile(filepath=D+f'Blends/{n}.blend',use_scripts=False)
    for o in list(bpy.data.objects):
        if o.type not in('MESH','ARMATURE'):bpy.data.objects.remove(o)
    for a in list(bpy.data.actions):
        if a.name not in('Idle','Flying','Bite_Front','HitRecieve','Death','Dance'):bpy.data.actions.remove(a)
    m=bpy.data.materials.new('body');m.use_nodes=True;t=m.node_tree;p=next(x for x in t.nodes if x.type=='BSDF_PRINCIPLED');p.inputs['Roughness'].default_value=.75
    q=t.nodes.new('ShaderNodeTexImage');q.image=bpy.data.images.load(bpy.path.abspath('//../Textures/'+n+'_Texture.png'));t.links.new(q.outputs[0],p.inputs['Base Color'])
    for o in bpy.data.objects:
        if o.type=='MESH':
            o.data.materials.clear();o.data.materials.append(m)
            for f in o.data.polygons:f.use_smooth=True
    bpy.ops.export_scene.gltf(filepath=f'out/{n.lower()}.glb',export_format='GLB',export_animation_mode='ACTIONS',export_force_sampling=True)
    print('OK',n)
