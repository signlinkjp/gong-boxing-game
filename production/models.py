"""Write glTF 2.0 meshes, rigid joint hierarchy and sampled motion tracks."""
import json,struct,numpy as np
from pathlib import Path
def export(id):
    src=json.loads(Path('/tmp/fp-'+id+'.json').read_text());data=bytearray()
    gl=dict(asset=dict(version='2.0',generator='FIVE PUNCH!!'),scene=0,scenes=[dict(nodes=[0])],nodes=[],meshes=[],materials=[],animations=[],accessors=[],bufferViews=[])
    def accessor(array,kind,dtype='<f4'):
        a=np.asarray(array,dtype=dtype); data.extend(bytes(-len(data)%4));offset=len(data);data.extend(a.tobytes()); width={'SCALAR':1,'VEC3':3,'VEC4':4}[kind];a=a.reshape(-1,width)
        gl['bufferViews'].append(dict(buffer=0,byteOffset=offset,byteLength=a.nbytes))
        gl['accessors'].append(dict(bufferView=len(gl['bufferViews'])-1,componentType=5126 if dtype=='<f4' else 5123,count=len(a),type=kind,min=a.min(0).tolist(),max=a.max(0).tolist()));return len(gl['accessors'])-1
    material={};geometry={}
    for i,n in enumerate(src['nodes']):
        node=dict(name=n['name'],translation=n['position'],rotation=n['rotation'],scale=n['scale'])
        if n['parent']>=0:gl['nodes'][n['parent']].setdefault('children',[]).append(i)
        if 'geo' in n:
            key=n['geo']; col=tuple(n['color'])
            if col not in material:
                material[col]=len(gl['materials']);gl['materials'].append(dict(pbrMetallicRoughness=dict(baseColorFactor=[*col,1],roughnessFactor=.55,metallicFactor=.02)))
            if key not in geometry:
                g=src['geo'][key];v=np.array(g['vertices']).reshape(-1,3);tri=np.array(g['indices']).reshape(-1,3)
                norm=np.zeros_like(v);face=np.cross(v[tri[:,1]]-v[tri[:,0]],v[tri[:,2]]-v[tri[:,0]])
                for k in range(3):np.add.at(norm,tri[:,k],face)
                norm/=np.maximum(np.linalg.norm(norm,axis=1,keepdims=True),1e-9);geometry[key]=(accessor(v,'VEC3'),accessor(norm,'VEC3'),accessor(tri,'SCALAR','<u2'))
            pos,norm,ind=geometry[key];node['mesh']=len(gl['meshes']);gl['meshes'].append(dict(primitives=[dict(attributes=dict(POSITION=pos,NORMAL=norm),indices=ind,material=material[col])]))
        gl['nodes'].append(node)
    times=accessor(np.arange(25)/24,'SCALAR')
    for name,frames in src['clips'].items():
        a=np.asarray(frames);sam=[];channels=[]
        for i,n in enumerate(gl['nodes']):
            for prop,sl,kind in [('translation',slice(0,3),'VEC3'),('rotation',slice(3,7),'VEC4'),('scale',slice(7,10),'VEC3')]:
                vals=a[:,i,sl]
                if np.max(np.abs(vals-n[prop]))<1e-6:continue
                channels.append(dict(sampler=len(sam),target=dict(node=i,path=prop)));sam.append(dict(input=times,output=accessor(vals,kind),interpolation='LINEAR'))
        gl['animations'].append(dict(name=name,samplers=sam,channels=channels))
    data.extend(bytes(-len(data)%4));gl['buffers']=[dict(byteLength=len(data))]
    j=json.dumps(gl,separators=(',',':')).encode();j+=b' '*(-len(j)%4)
    Path('production/'+id+'.glb').write_bytes(struct.pack('<4sIIII',b'glTF',2,28+len(j)+len(data),len(j),0x4E4F534A)+j+struct.pack('<II',len(data),0x004E4942)+data)
for id in ['red','speed','power','gold','old']:export(id)
