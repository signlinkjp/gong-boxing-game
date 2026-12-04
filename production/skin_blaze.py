import bpy, math
from pathlib import Path
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(Path('production/red.glb').resolve()))
bpy.context.scene.frame_set(0)
skin_names=['Abdominal wall','Rib cage','Pectoral','Abdominal muscle','Neck muscles','Jaw cheeks and skull','Ear','Nose','Deltoid','Upper arm','Forearm','Quadriceps','Calf']
meshes=[o for o in bpy.data.objects if o.type=='MESH' and any(o.name.startswith(n) for n in skin_names)]
joints=[o for o in bpy.data.objects if o.type=='EMPTY' and o.name not in ['Eyelids']]
bpy.ops.object.select_all(action='DESELECT')
arm=bpy.data.armatures.new('Blaze skeleton')
rig=bpy.data.objects.new('Blaze Armature',arm);bpy.context.collection.objects.link(rig);bpy.context.view_layer.objects.active=rig;rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
bones={}
for joint in joints:
 bone=arm.edit_bones.new(joint.name);bone.head=joint.matrix_world.translation
 bone.tail=bone.head+Vector((0,0,.10));bones[joint.name]=bone
for joint in joints:
 if joint.parent and joint.parent.name in bones:bones[joint.name].parent=bones[joint.parent.name]
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.select_all(action='DESELECT')
for o in meshes:
 world=o.matrix_world.copy();o.parent=None;o.matrix_world=world;o.select_set(True)
bpy.context.view_layer.objects.active=meshes[0];bpy.ops.object.join()
body=bpy.context.object;body.name='Blaze continuous skin'
bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
rem=body.modifiers.new('Unified skin','REMESH');rem.mode='VOXEL';rem.voxel_size=.018;rem.use_smooth_shade=True
bpy.ops.object.modifier_apply(modifier=rem.name)
smooth=body.modifiers.new('Surface relaxation','SMOOTH');smooth.factor=.5;smooth.iterations=3;bpy.ops.object.modifier_apply(modifier=smooth.name)
# Smooth weights blend the closest anatomical joint anchors.
anchors=[(bone.name,bone.head_local.copy()) for bone in arm.bones]
groups={name:body.vertex_groups.new(name=name) for name,_ in anchors}
for vertex in body.data.vertices:
 nearest=sorted(((max((vertex.co-pos).length,.025),name) for name,pos in anchors))[:4]
 weights=[1/(d**4) for d,n in nearest];total=sum(weights)
 for (_,name),w in zip(nearest,weights):groups[name].add([vertex.index],w/total,'REPLACE')
mod=body.modifiers.new('Skin deformation','ARMATURE');mod.object=rig;body.parent=rig
for polygon in body.data.polygons:polygon.use_smooth=True
bpy.ops.wm.save_as_mainfile(filepath=str(Path('production/blaze-skin-work.blend').resolve()))
bpy.ops.export_scene.gltf(filepath=str(Path('production/blaze-skin-work.glb').resolve()),export_format='GLB',export_skins=True)
print('SKIN_CHECKPOINT',len(body.data.vertices),len(arm.bones))
