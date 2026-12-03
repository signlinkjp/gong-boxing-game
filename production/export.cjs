// Sample the production pose function. Renderer-only labels are excluded from mesh export.
const fs=require('fs'),vm=require('vm');
global.window=global;global.document={readyState:'loading',addEventListener(){}};
vm.runInThisContext(fs.readFileSync('vendor/three.module.js','utf8').replace('export {','window.THREE={'));
let source=fs.readFileSync('src/scene3d.js','utf8');
if(process.argv.includes('--before')) source=fs.readFileSync('../before.html','utf8').split('FIVE PUNCH!! — block 3D arena')[1].split('</script>')[0].replace(/^[\s\S]*?\(function \(\) \{/,'(function () {');
source=source.replace(/function markerSprite\([\s\S]*?\n  }/,'function markerSprite(){return new THREE.Group()}').replace(/function faceTexture\([\s\S]*?\n  }/,'function faceTexture(){return null}');
const sample=`
 window.sample=(id)=>{
 scene=new THREE.Scene(); leftF=buildFighter(id,'#ce2639',true);rightF=buildFighter('gold','#246fc4');scene.add(leftF,rightF);
 const group=leftF, nodes=[],geo={},clips={},G={roster:[{id},{id:'gold'}],palette:[[0,0,'#ce2639'],[0,0,'#246fc4']]};
 const match={player:0,cpu:1,color:0,cpuColor:1,round:1};
 const all=[];group.traverse(o=>all.push(o));
 for(const o of all){const m=Array.isArray(o.material)?o.material[0]:o.material;
 const n={name:o.name||o.type,parent:all.indexOf(o.parent),position:o.position.toArray(),rotation:o.quaternion.toArray(),scale:o.scale.toArray()};
 if(o.isMesh){let g=o.geometry;geo[g.uuid]??={vertices:Array.from(g.attributes.position.array),indices:g.index?Array.from(g.index.array):Array.from({length:g.attributes.position.count},(_,i)=>i)};n.geo=g.uuid;n.color=m.color.toArray();}
 nodes.push(n);}
 for(let idx=0;idx<5;idx++)for(const side of ['L','R']){
 let frames=[]; for(let i=0;i<=24;i++){
 poseBoxers({G,m:match,v:{kind:'punch',attack:0,idx,side,hit:true,t:100,d:1},now:100+1000*i/24},1/24);
 frames.push(all.map(o=>[...o.position.toArray(),...o.quaternion.toArray(),...o.scale.toArray()]));}
 clips[['Jab','Cross','Hook','Upper','Signature'][idx]+side]=frames;
 }return {nodes,geo,clips};};
 `;
vm.runInThisContext(source.replace('  var frozenVisual = null;',sample+'  var frozenVisual = null;'));
const ids=process.argv.includes('--before')?['red']:['red','speed','power','gold'];
for(const id of ids)fs.writeFileSync('/tmp/fp-'+(process.argv.includes('--before')?'old':id)+'.json',JSON.stringify(window.sample(id)));
