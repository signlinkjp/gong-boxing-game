import bpy as b,math
from mathutils import Vector
from pathlib import Path
b.ops.wm.read_factory_settings(use_empty=True)
def metal(name,col,metallic,rough):
 m=b.data.materials.new(name);m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*col,1);bs.inputs['Metallic'].default_value=metallic;bs.inputs['Roughness'].default_value=rough;return m
brass=metal('Hammered brass',(.83,.45,.075),.79,.24);wood=metal('Oiled walnut',(.18,.063,.022),0,.32);steel=metal('Striker steel',(.45,.48,.54),.72,.29)
def oval(name,pos,scale,mat):
 b.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=24,location=pos);o=b.context.object;o.name=name;o.scale=scale;o.data.materials.append(mat)
 for p in o.data.polygons:p.use_smooth=True
 return o
bell=oval('Domed ringside gong',(0,0,0),(1.13,.27,1.13),brass)
for radius in [.92,1.04]:
 b.ops.mesh.primitive_torus_add(major_radius=radius,minor_radius=.018,location=(0,-.12,0),rotation=(math.pi/2,0,0));b.context.object.data.materials.append(brass)
oval('Bell boss',(0,-.26,0),(.23,.115,.23),brass)
hammer=b.data.objects.new('Hammer pivot',None);b.context.collection.objects.link(hammer);hammer.location=(.97,-.67,-.86)
for name,pos,scale,mat in [('Handle',(0,0,.48),(.052,.052,.50),wood),('Head',(0,0,1),(.185,.135,.13),steel)]:
 o=oval(name,pos,scale,mat);o.parent=hammer
for frame,ang in [(1,-.88),(3,-.75),(11,.30),(18,.48)]:
 hammer.rotation_euler.y=ang;hammer.keyframe_insert(data_path='rotation_euler',frame=frame)
s=b.context.scene;s.world=b.data.worlds.new('Arena');s.world.color=(.2,.20,.22)
for pos,power,size in [((-3,-3,4),450,3),((3,-2,1),280,2),((1,1,4),600,2)]:
 b.ops.object.light_add(type='AREA',location=pos);o=b.context.object;o.data.energy=power;o.data.size=size;o.rotation_euler=(-o.location).to_track_quat('-Z','Y').to_euler()
b.ops.object.camera_add(location=(2,-6,1.35));cam=b.context.object;cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler();cam.data.type='ORTHO';cam.data.ortho_scale=3.7;s.camera=cam
s.render.engine='CYCLES';s.cycles.samples=5;s.cycles.use_denoising=False;s.render.film_transparent=True;s.render.resolution_x=448;s.render.resolution_y=320;s.render.resolution_percentage=100;s.frame_end=18;s.render.filepath='/tmp/fpgong/f'
b.ops.wm.save_as_mainfile(filepath=str(Path('production/gong.blend').resolve()));b.ops.render.render(animation=True)
