import bpy,json,struct
from pathlib import Path
bpy.ops.wm.open_mainfile(filepath=str(Path('production/blaze-skin-work.blend').resolve()))
rig=bpy.data.objects['Blaze Armature']
# Follow the evaluated world transform of each original anatomical joint.
for bone in rig.pose.bones:
 source=bpy.data.objects.get(bone.name)
 if source:
  con=bone.constraints.new('COPY_TRANSFORMS');con.target=source
for obj in bpy.context.scene.objects:obj.select_set(False)
rig.select_set(True);bpy.context.view_layer.objects.active=rig
source_tracks=[]
for obj in bpy.data.objects:
 if obj==rig or not obj.animation_data:continue
 for track in obj.animation_data.nla_tracks:
  for strip in track.strips:
   source_tracks.append((obj,track,strip,strip.action))
names=sorted(set(action.name.split('_')[0] for _,_,_,action in source_tracks))
# Imported glTF actions are grouped by NLA track name.
names=sorted(set(track.name for _,track,_,_ in source_tracks))
print('SOURCE_TRACKS',names)
for name in names:
 for obj,track,strip,action in source_tracks:track.mute=track.name!=name
 bpy.context.scene.frame_set(0)
 rig.animation_data_create();rig.animation_data.action=None
 bpy.ops.object.mode_set(mode='POSE');bpy.ops.pose.select_all(action='SELECT');bpy.ops.nla.bake(frame_start=0,frame_end=24,step=1,only_selected=True,visual_keying=True,clear_constraints=False,use_current_action=False,bake_types={'POSE'})
 bpy.ops.object.mode_set(mode='OBJECT');action=rig.animation_data.action;action.name=name
 track=rig.animation_data.nla_tracks.new();track.name=name
 track.strips.new(name,0,action);track.mute=True
 rig.animation_data.action=None
for bone in rig.pose.bones:
 for con in list(bone.constraints):bone.constraints.remove(con)
for track in rig.animation_data.nla_tracks:track.mute=False
# Exclude old animated hierarchy. Export skin and armature only.
bpy.ops.object.select_all(action='DESELECT');rig.select_set(True)
for obj in bpy.data.objects:
 if obj.type=='MESH' and any(m.type=='ARMATURE' and m.object==rig for m in obj.modifiers):obj.select_set(True)
bpy.ops.wm.save_as_mainfile(filepath=str(Path('production/blaze-retarget.blend').resolve()))
bpy.ops.export_scene.gltf(filepath=str(Path('production/blaze-retarget.glb').resolve()),use_selection=True,export_format='GLB',export_skins=True,export_animation_mode='NLA_TRACKS')
raw=Path('production/blaze-retarget.glb').read_bytes();n=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+n]);joints={j for skin in g.get('skins',[]) for j in skin['joints']}
counts={a['name']:sum(c['target']['node'] in joints for c in a['channels']) for a in g.get('animations',[])}
Path('production/retarget-validation.json').write_text(json.dumps(counts,indent=2));print('BONE_CHANNELS',counts)
assert len(counts)>=10 and all(counts.values())
