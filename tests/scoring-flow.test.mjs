// Deterministic score-flow regression. Uses actual game functions; no browser or network required.
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../index.template.html',import.meta.url),'utf8');
const run=async()=>{
const code = source.slice(source.indexOf('async function playExchange('), source.indexOf('function abortMatch('));
const score = source.match(/^function scoreExchange\(a,d\).*$/m)[0];
const pattern = source.match(/^function patternPoints\(rec\).*$/m)[0];
const harness = new Function(score + '\n' + pattern + '\n' + code + '\n' + `
let match, visual, result, recorded, nodes, gongCounts;
const noop=()=>{}, alive=()=>true, hud=noop, textBanner=noop, sfx=noop, flashFx=noop, counterFx=noop, vib=noop, cutInFx=noop, setStatus=noop, begin=noop, clearClock=noop, renderPatternHistory=noop, tourRecord=noop;
const sleep=async()=>{}, roster=['fighter1','fighter2'], specialName=()=>'', punchName=()=>'', t=(k)=>k, fighterName=x=>x;
const el=()=>({classList:{add:noop}}), $=id=>nodes[id]||(nodes[id]={append:noop,replaceChildren:noop,style:{}});
const performance={now:()=>0}, gong=n=>gongCounts.push(n), setTimeout=noop, Music={stop:noop}, recordMatch=x=>recorded=x, show=x=>result=x;
return {
 start(rounds,mode='cpu',mySide=0){nodes={};result=null;recorded=null;gongCounts=[];lastMatch=null;match={s:[0,0],exchange:[],patterns:[],roundRows:[],history:[],roundStart:[0,0],round:1,rounds,player:0,cpu:1,attack:0,sdActive:false,sdCount:0,mySide,mode}},
 async exchange(atk,def,a){await playExchange(atk,def,a,1);await Promise.resolve();return match},
 state(){return {match,result,recorded,nodes,gongCounts,visual}},
 points:patternPoints
};`)();
const check=(v,msg)=>{if(!v)throw new Error(msg)};
const equal=(a,b,msg)=>check(JSON.stringify(a)===JSON.stringify(b),msg+': '+JSON.stringify(a)+' != '+JSON.stringify(b));
const hands=n=>Array.from({length:5},(_,i)=>n&(1<<i)?'L':'R');
const expected=n=>{const normal=[0,1,2,3].filter(i=>n&(1<<i)).length, special=Boolean(n&16);return {attack:normal+(special?2:0)+(n===31?1:0),defense:n===0?3:special?0:1}};
let checked=0;
for(let x=0;x<32;x++)for(let y=0;y<32;y++){
 harness.start(3);
 await harness.exchange(hands(x),hands(0),0);
 await harness.exchange(hands(y),hands(0),1);
 const {match}=harness.state(),a=expected(x),b=expected(y);
 const total=[a.attack+b.defense,b.attack+a.defense];
 equal(match.s,total,'round points '+x+'/'+y);
 equal(match.roundRows,[{label:'R1',score:total}],'round row');
 for(let i=0;i<2;i++){const p=harness.points(match.patterns[i]);const e=i===0?a:b;equal([p.attack,p.defense],[e.attack,e.defense],'history points')}
 check(match.round===2&&match.attack===0,'next round');
 checked++;
}
for(const n of [3,5])for(const winner of [0,1]){
 harness.start(n,'cpu',0);
 for(let r=0;r<n;r++){
  await harness.exchange(hands(winner===0?31:0),hands(0),0);
  await harness.exchange(hands(winner===1?31:0),hands(0),1);
 }
 const st=harness.state(),score=winner===0?[10*n,0]:[0,10*n];
 equal(st.match.s,score,'full match score');equal(st.match.roundRows.length,n,'result rows');
 equal(st.result,'result','result screen');equal(st.nodes.total.textContent,score.join(' – '),'result total');
 equal(st.recorded.winner,winner,'recorded winner');equal(st.visual.ko,true,'KO');equal(st.gongCounts,[3],'finish gong');
}
harness.start(3,'local');
for(let r=0;r<3;r++){await harness.exchange(hands(0),hands(0),0);await harness.exchange(hands(0),hands(0),1)}
let st=harness.state();equal(st.match.s,[9,9],'tie');equal(st.match.sdActive,true,'sudden death entered');equal(st.match.sdCount,1,'SD1');
await harness.exchange(hands(1),hands(0),0);await harness.exchange(hands(0),hands(0),1);
st=harness.state();equal(st.match.s,[13,10],'sudden death points');equal(st.match.roundRows.at(-1),{label:'SD1',score:[4,1]},'SD row');
equal(st.result,'result','SD result');equal(st.visual.ko,false,'decision');equal(st.nodes.verdict.textContent,'player1 win','local winner');
harness.start(3,'net',1);
for(let r=0;r<3;r++){await harness.exchange(hands(15),hands(0),0);await harness.exchange(hands(0),hands(0),1)}
st=harness.state();equal(st.match.s,[21,3],'special block match score');equal(st.recorded.winner,1,'guest defeat perspective');equal(st.nodes.resultStats.textContent,'perfectAtk 0 / perfectDef 3 / specialBlock 3','result stats');
harness.start(3);
for(let r=0;r<12;r++){await harness.exchange(hands(0),hands(0),0);await harness.exchange(hands(0),hands(0),1)}
st=harness.state();equal(st.match.sdCount,9,'SD cap');equal(st.result,'result','cap result');equal(st.nodes.verdict.textContent,'draw','cap draw');
return {roundPairs:checked,fullMatches:7,scope:'actual exchange, sudden death and finish functions; rendering/audio/network/timers mocked'};

};
console.log('scoring-flow.test.mjs PASS',await run());

 // Validate the actual rope-building block with the bundled Three.js, not a renderer mock.
const scene=fs.readFileSync(new URL('../src/scene3d.js',import.meta.url),'utf8');
const three=fs.readFileSync(new URL('../vendor/three.module.js',import.meta.url),'utf8');
const sceneLayout=(s,t)=>{
  const win={};
  new Function('window',t.replace('export {','window.THREE = {'))(win);
  const THREE=win.THREE;
  const ring=Number(s.match(/var RING = ([\d.]+)/)[1]);
  const ropeBlock=s.slice(s.indexOf('    var ropeCols ='),s.indexOf('    // steps at the back corners'));
  const group=new THREE.Group();
  new Function('THREE','V3','RING','g','mat',ropeBlock)(THREE,THREE.Vector3,ring,group,c=>new THREE.MeshStandardMaterial({color:c}));
  const counts={front:0,back:0,left:0,right:0};
  for(const obj of group.children){
    const path=obj.geometry.parameters.path,a=path.getPoint(0),b=path.getPoint(1);
    if(a.z===ring&&b.z===ring)counts.front++;
    else if(a.z===-ring&&b.z===-ring)counts.back++;
    else if(a.x===-ring&&b.x===-ring)counts.left++;
    else if(a.x===ring&&b.x===ring)counts.right++;
    else throw new Error('Unexpected rope');
  }
  if(JSON.stringify(counts)!==JSON.stringify({front:0,back:4,left:4,right:4}))throw new Error('Wrong rope counts '+JSON.stringify(counts));
  const bases=s.match(/var BASE_L = \{ x: -([\d.]+), z: ([\d.]+) \}, BASE_R = \{ x: ([\d.]+), z: ([\d.]+) \}/);
  const gap=Number(bases[1])+Number(bases[3]);
  /* a long step of air between the guards, as in the reference photo: each
     man's lead foot on the centre circle and his rear foot outside it
     (1.76-1.92 m) */
  if(gap<1.76-1e-9||gap>1.92+1e-9)throw new Error('Guard distance out of range '+gap);
  const yaw=Number(s.match(/var GUARD_YAW = ([\d.]+)/)[1]);
  /* The guard faces the other man but stays a three-quarter view (~42-55
     degrees off the camera): square him up further and his chest turns away,
     the near arm hides the far one and every punch shows his back. */
  if(yaw<0.72-1e-9||yaw>0.96+1e-9)throw new Error('Guard facing out of range '+yaw);
  if(!s.includes('BASE_L, GUARD_YAW, 1')||!s.includes('BASE_R, -GUARD_YAW, -1'))throw new Error('Guard facing must be mirrored inward');
  const forwardL=new THREE.Vector3(0,0,1).applyAxisAngle(new THREE.Vector3(0,1,0),yaw);
  const forwardR=new THREE.Vector3(0,0,1).applyAxisAngle(new THREE.Vector3(0,1,0),-yaw);
  if(forwardL.x<.65||forwardR.x>-.65)throw new Error('Guard must face opponent');
  if(forwardL.z<.55||forwardR.z<.55)throw new Error('Guard must stay open toward the camera');
  /* the head turns past the chest so the eyes are on the other man */
  const headTurn=Number(s.match(/var HEAD_TURN = ([\d.]+)/)[1]);
  if(headTurn<0.18||headTurn>0.40)throw new Error('Head turn out of range '+headTurn);
  /* the baked take owns its own lunge; the choreography tops it up to STEP_IN.
     The guard is 1.80 m apart, so the step in is most of a stride and the
     contact reach only makes up the last few centimetres. */
  const stepIn=Number(s.match(/var STEP_IN = ([\d.]+)/)[1]);
  if(stepIn<0.50||stepIn>0.80)throw new Error('Step-in out of range '+stepIn);
  if(!s.includes('window.FPBOXER.clipLunge(clipRole)'))throw new Error('Step must account for the clip lunge');
  /* the fist itself reaches past the wrist: the contact aim has to hold the
     wrist back by that much, or the whole glove passes through the face */
  const standoff=Number(s.match(/var GLOVE_STANDOFF = ([\d.]+)/)[1]);
  if(standoff<0.16||standoff>0.32)throw new Error('Glove standoff out of range '+standoff);
  if(!s.includes('target.addScaledVector(aim, -GLOVE_STANDOFF / aimLen)'))throw new Error('Contact aim must hold the glove off the face');
  /* and the body may never close past a body's width: the two men must not
     end the contact frame inside one another */
  if(!s.includes('bodyClearance(attacker, defender)'))throw new Error('Contact reach must respect body clearance');
  if(!s.includes('window.FPBOXER.resetReach(attacker)'))throw new Error('Clearance must be measured before the reach steps in');
  if(!/var BODY_CLEAR = ([\d.]+)/.test(s))throw new Error('Body clearance constant missing');
  /* the fallen boxer is lifted out of the mat for the heavyweight */
  const sink=s.match(/var KO_SINK = \{ red: ([\d.]+), speed: ([\d.]+), gold: ([\d.]+), power: ([\d.]+) \}/);
  if(!sink||Number(sink[4])<=Number(sink[1]))throw new Error('Heavyweight must get the deepest KO lift');
  const lunge=s.match(/var LUNGE = \{ L: ([\d.]+), R: ([\d.]+) \}/);
  if(!lunge||Number(lunge[2])<=Number(lunge[1]))throw new Error('Rear hand must step in further than the lead hand');
  const curve=s.match(/var closeGap = (.*);/)[1];
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),smooth=x=>x*x*(3-2*x);
  const close=new Function('p','clamp','smooth','return '+curve);
  if(close(0,clamp,smooth)!==0||close(1,clamp,smooth)!==0||Math.abs(close(.38,clamp,smooth)-1)>1e-9||!s.includes('stepIn * closeGap')||!s.includes('(LUNGE[side] || .20)'))throw new Error('Impact approach must return to guard');
  const turn=s.match(/var TURN = \{ L: (-?[\d.]+), R: (-?[\d.]+) \}/);
  if(!turn||!s.includes('atk.yaw += dir * TURN[side] * closeGap'))throw new Error('Each hand must carry its own torso turn');
  /* both hands pivot a few degrees toward the camera rather than away from it,
     so the punching shoulder stays visible */
  if(Number(turn[1])>=0||Number(turn[2])>=0)throw new Error('Torso turn must open the chest, not hide it');
  if(Math.abs(Number(turn[2]))>0.18)throw new Error('Torso turn too large');
  return {counts,gap,yawDegrees:yaw*180/Math.PI,forwardL:forwardL.x,forwardR:forwardR.x,lunge,turn,three:THREE.REVISION};
};
console.log('scene-layout geometry PASS',sceneLayout(scene,three));

 // The baked punch takes were filmed square to the camera; their torso turn is
 // damped so a rear hand does not swing the fighter's back into shot.
const boxerSrc=fs.readFileSync(new URL('../src/boxer.js',import.meta.url),'utf8');
const twist=Number(boxerSrc.match(/var PUNCH_TWIST = ([\d.]+)/)[1]);
if(!(twist>0.05&&twist<0.5))throw new Error('Punch torso turn out of range '+twist);
if(!/var TORSO = \{ Hips: 1,[^}]*Head: 1 \}/.test(boxerSrc))throw new Error('Spine chain must be damped together');
if(!boxerSrc.includes("if (TORSO[name] && !NO_DAMP[def.role]) dampHipsTurn(vals, PUNCH_TWIST);"))throw new Error('Damping must be applied to the torso tracks');
if(!boxerSrc.includes('clipLunge: function (role)'))throw new Error('Clip lunge must be readable by the choreography');
if(!boxerSrc.includes('var limb = [shPos.distanceTo(elPos)'))throw new Error('Reach must measure the arm it is aiming');
if(!boxerSrc.includes('function gloveGap(arm, point, radius)'))throw new Error('Reach must know where the glove itself is');
if(!boxerSrc.includes('resetReach: function (f)'))throw new Error('The reach must be resettable for a spacing check');
if(!boxerSrc.includes('clipMeta: function (role)'))throw new Error('A take\'s own beats must be readable by the choreography');

// The defender plays his own Mixamo take: a graded hit reaction on a landed
// punch, a set guard or a slip when he read the hand right. The reaction has
// to be started early enough that the take's impact beat lands on the glove.
if(!scene.includes("reactRole = 'hit_face'"))throw new Error('Uppercuts must play the face reaction');
if(!scene.includes("atkId === 'power' ? 'hit_body'"))throw new Error('The heavyweight smash must fold the body');
if(!scene.includes("guardRole = v.idx % 2 === 0 ? 'block' : 'dodge'"))throw new Error('A read hand must set the guard or the slip');
if(!scene.includes('window.FPBOXER.clipMeta(reactRole)'))throw new Error('The reaction must be lined up on its own contact');
if(!scene.includes('p0 >= Math.max(0, contactP - lead / punchDur)'))throw new Error('The reaction must lead the glove by its contact');
if(!scene.includes('alignTo: contactP * punchDur'))throw new Error('The guard must be set on the contact frame');
console.log('boxer punch geometry PASS',{punchTwist:twist});
