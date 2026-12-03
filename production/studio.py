import bpy, math
from pathlib import Path
from mathutils import Vector
b=bpy;b.ops.wm.read_factory_settings(use_empty=True)
for i,id in enumerate(['old','red','speed','power','gold']):
    b.ops.import_scene.gltf(filepath=str(Path('production/'+id+'.glb').resolve()))
    roots=[o for o in b.context.selected_objects if o.parent is None]
    for root in roots:root.location.x+=i*1.45;root.rotation_euler.z=.12
s=b.context.scene
s.world=b.data.worlds.new('Studio');s.world.color=(.15,.18,.22)
s.render.engine='CYCLES';s.cycles.use_denoising=False;s.cycles.samples=8;s.render.resolution_x=1400;s.render.resolution_y=500;s.render.resolution_percentage=100
def point(obj,target):obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
for pos,energy,size in [((0,-5,6),750,5),((6,3,5),1050,4),((7,-4,4),450,4)]:
    b.ops.object.light_add(type='AREA',location=pos);o=b.context.object;o.data.energy=energy;o.data.shape='DISK';o.data.size=size;point(o,(2.8,0,1))
b.ops.object.camera_add(location=(1.95,-9,2.45));o=b.context.object;point(o,(1.95,0,1.08));o.data.type='ORTHO';o.data.ortho_scale=7.6;s.camera=o
b.ops.mesh.primitive_plane_add(size=200);o=b.context.object;o.location.z=-.02;m=b.data.materials.new('Slate');m.diffuse_color=(.075,.094,.122,1);o.data.materials.append(m)
s.frame_set(4);s.render.filepath=str(Path('../lineup.png').resolve());b.ops.wm.save_as_mainfile(filepath=str(Path('../FIVE-PUNCH-studio.blend').resolve()));b.ops.render.render(write_still=True)
