import * as T from "./assets/three.module.min.js";

// Cues are driven by lesson events and actual playback, never by a free-running
// animation loop. A quiet microphone must not keep the instructor posing.
export function createPoseDirector(){
 let cue="",remaining=0,talking=0,waiting=0,hearing=0;
 function reset(){cue="";remaining=talking=waiting=hearing=0;}
 return {
  reset,
  signal(name,seconds){
   if(cue==="success"&&remaining>0&&name==="tablet")return;
   cue=name;remaining=seconds;
  },
  update(dt,{speaking,text="",thinking,heard}){
   remaining=Math.max(0,remaining-dt);
   talking=speaking?talking+dt:0;
   hearing=heard?hearing+dt:0;
   waiting=thinking?waiting+dt:0;
   if(heard){remaining=0;return hearing>.72&&hearing<4.8?"crossed":"idle";}
   if(remaining)return cue;
   if(speaking){
    if(talking<2.65&&/^(?:welcome|hello|hi\b|good (?:morning|afternoon|evening)|follow me|let.s begin)/i.test(text.trim()))return "welcome";
    if(talking<2.1&&/^(?:well done|excellent|great job|correct\b|that.s right|nicely done)/i.test(text.trim()))return "success";
    if(talking<3.6&&/^(?:monitoring is open|here (?:is|are) (?:your|the) (?:report|readings|work order)|your (?:score|progress))/i.test(text.trim()))return "tablet";
    return "explain";
   }
   if(waiting>.42&&waiting<4.2)return "think";
   return "idle";
  }
 };
}

const {Vector3:V,Quaternion:Q}=T;
const clamp=T.MathUtils.clamp;
const ease=x=>x*x*(3-2*x);
const up=new V(0,1,0),right=new V(1,0,0);
const poses=new Set(["explain","think","tablet","crossed","success","welcome"]);
const fingers=["index","middle","ring","pinky"];

function makeTablet(){
 const group=new T.Group();
 group.name="Instructor tablet";
 function panel(w,h,d,x,y,z,color,lit=false){
  const material=lit?new T.MeshBasicMaterial({color}):new T.MeshStandardMaterial({color,roughness:.54,metalness:.25});
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),material);
  mesh.position.set(x,y,z);group.add(mesh);
 }
 panel(.248,.172,.012,0,0,0,0x17202b);
 panel(.232,.156,.002,0,0,.006,0x102938,true);
 panel(.16,.009,.001,.021,.053,.0075,0x5cdad5,true);
 for(let i=0;i<3;i++)panel(.096+i*.028,.006,.001,.053-i*.014,.022-i*.021,.0075,0xa3bccb,true);
 panel(.015,.015,.002,-.096,.052,.008,0x6eeeaa,true);
 panel(.013,.013,.002,.101,.064,-.006,0x0b1016);
 group.rotation.set(.87,Math.PI,0);
 group.visible=false;
 return group;
}

// Quinn faces local +Z. Pose goals are in metres around the trainer, independent
// of the viewer, the heading of the rack or the headset's tracking origin.
export function createInstructorPoses(root,joints){
 const get=name=>joints.get(name);
 const bones=[];
 const sides=["r","l"];
 const names=["pelvis","spine_02","spine_04"];
 for(const s of sides){
  for(const key of ["thigh","calf","foot","upperarm","lowerarm","hand","thumb_01","thumb_02","thumb_03"])names.push(key+"_"+s);
  for(const f of fingers)for(let i=1;i<=3;i++)names.push(f+"_0"+i+"_"+s);
 }
 for(const name of names){
  const bone=get(name);
  if(!bone)return null;
  bones.push({bone,base:new Q(),offset:new Q(),start:new Q(),leg:/^(pelvis|thigh_|calf_|foot_)/.test(name)});
 }
 const pelvis=get("pelvis"),basePos=new V(),rootQ=new Q(),parent=new Q(),rot=new Q(),scratch=new Q(),desired=new Q();
 const xAxis=new V(),yAxis=new V(),zAxis=new V(),matrix=new T.Matrix4(),origin=new V(),from=new V(),to=new V();
 const a=new V(),b=new V(),c=new V(),direction=new V(),pole=new V(),elbow=new V(),wrist=new V();
 const goal=new V(),hint=new V(),footRot=new Q(),bodyDelta=new V(),shift=new V();
 const knee=new V(),ankle=new V(),hip=new V(),axis=new V();
 const tablet=makeTablet();root.add(tablet);
 let applied=false,mode="idle",time=0,blend=1,duration=.5,lower=0,tabletAmount=0,accent=0;
 function restore(){
  if(!applied)return;
  for(const {bone,base} of bones)bone.quaternion.copy(base);
  pelvis.position.copy(basePos);applied=false;
 }
 function orient(bone,q){
  bone.parent.getWorldQuaternion(parent).invert();
  bone.quaternion.multiplyQuaternions(parent,q).normalize();
 }
 function rotate(bone,axis,angle){
  bone.getWorldQuaternion(scratch);
  rot.setFromAxisAngle(to.copy(axis).applyQuaternion(rootQ),angle);
  orient(bone,scratch.premultiply(rot));
 }
 function steer(bone,child,target){
  bone.getWorldPosition(origin);
  child.getWorldPosition(from).sub(origin).normalize();
  to.subVectors(target,origin).normalize();
  rot.setFromUnitVectors(from,to);
  bone.getWorldQuaternion(scratch);
  orient(bone,scratch.premultiply(rot));
 }
 function solve(upper,lower,end,endpoint,bend){
  upper.getWorldPosition(a);lower.getWorldPosition(b);end.getWorldPosition(c);
  const u=a.distanceTo(b),l=b.distanceTo(c);
  direction.subVectors(endpoint,a);
  const span=clamp(direction.length(),Math.abs(u-l)+.012,(u+l)*.994);
  direction.normalize();
  pole.copy(bend).addScaledVector(direction,-bend.dot(direction)).normalize();
  const along=(u*u-l*l+span*span)/(2*span);
  elbow.copy(a).addScaledVector(direction,along).addScaledVector(pole,Math.sqrt(Math.max(0,u*u-along*along)));
  wrist.copy(a).addScaledVector(direction,span);
  steer(upper,lower,elbow);steer(lower,end,wrist);
 }
 function arm(s,x,y,z,bx,by,bz,fx,fy,fz,px,py,pz,curl=0,point=false){
  const hand=get("hand_"+s),sign=s==="r"?-1:1;
  goal.set(x,y,z).applyMatrix4(root.matrixWorld);
  hint.set(bx,by,bz).applyQuaternion(rootQ);
  solve(get("upperarm_"+s),get("lowerarm_"+s),hand,goal,hint);
  // The left and right hands have mirrored longitudinal and palm axes.
  xAxis.set(fx,fy,fz).normalize().multiplyScalar(sign);
  yAxis.set(px,py,pz).normalize().multiplyScalar(sign);
  zAxis.crossVectors(xAxis,yAxis).normalize();yAxis.crossVectors(zAxis,xAxis);
  desired.setFromRotationMatrix(matrix.makeBasis(xAxis,yAxis,zAxis)).premultiply(rootQ);
  orient(hand,desired);
  for(const f of fingers){
   const grip=point&&f==="index"?0:curl;
   for(let i=1;i<=3;i++){
    const finger=get(f+"_0"+i+"_"+s);
    finger.rotateZ((i===1?-.41:i===2?-.29:-.19)+grip*(i===1?1.16:i===2?1.58:1.02));
   }
  }
 }
 function thumbUp(){
  for(let i=1;i<=2;i++){
   const bone=get("thumb_0"+i+"_r");
   bone.getWorldPosition(goal).add(hint.set(.04,1,i===1?.26:.04).applyQuaternion(rootQ));
   steer(bone,get("thumb_0"+(i+1)+"_r"),goal);
  }
 }
 function kneel(k){
  // Separate feet before lowering the hips. Keep the forward boot level and
  // roll the trailing boot onto the toe while the right knee approaches the floor.
  const load=ease(clamp((k-.13)/.87,0,1)),step=ease(clamp(k/.68,0,1));
  const lift=Math.sin(Math.PI*step);
  pelvis.getWorldPosition(bodyDelta);
  shift.set(-.015*load,-.476*load,-.07*load).applyQuaternion(rootQ);
  bodyDelta.add(shift);
  pelvis.position.copy(pelvis.parent.worldToLocal(bodyDelta));
  for(const s of sides){
   const foot=get("foot_"+s),thigh=get("thigh_"+s),calf=get("calf_"+s),front=s==="l";
   // Start in the clip's own knee plane. Jumping straight to the final pole
   // would swing the knee sideways on the first frame of a descent.
   thigh.getWorldPosition(hip);calf.getWorldPosition(knee);foot.getWorldPosition(ankle);
   axis.subVectors(ankle,hip).normalize();knee.sub(hip);
   knee.addScaledVector(axis,-axis.dot(knee)).normalize();
   foot.getWorldPosition(goal).sub(shift);foot.getWorldQuaternion(footRot);
   if(front)goal.add(hint.set(-.015*step,.065*lift+.019*step,.225*step).applyQuaternion(rootQ));
   else{
    goal.add(hint.set(-.045*step,.09*load,-.155*step).applyQuaternion(rootQ));
    footRot.premultiply(rot.setFromAxisAngle(to.copy(right).applyQuaternion(rootQ),1.23*load));
    footRot.premultiply(rot.setFromAxisAngle(to.copy(up).applyQuaternion(rootQ),.71*load));
   }
   hint.set(front?.23:-.04,0,1).applyQuaternion(rootQ).lerp(knee,1-step);
   solve(thigh,calf,foot,goal,hint);
   orient(foot,footRot);
  }
  rotate(get("spine_02"),right,.30*load);
  rotate(get("spine_04"),right,.09*load);
  return load;
 }
 function step(dt,active,moving,pointing,walkWeight){
  const point=active.point;
  const inspect=pointing&&point.y<(lower>.15 ? .93 : .82)&&walkWeight<.12;
  let modeNext=poses.has(active.gesture)?active.gesture:"idle";
  if(pointing)modeNext=inspect?"inspect":"point";
  if(moving||walkWeight>.15)modeNext="idle";
  if(mode!==modeNext){
   for(const j of bones)j.start.copy(j.offset);
   duration=moving ? .28 : pointing ? .36 : modeNext==="idle" ? .56 : .52;
   mode=modeNext;time=0;blend=0;
  }
  const blending=blend<1;
  time+=dt;blend=Math.min(1,blend+dt/duration);
  accent+=((active.face?.stress??0)-accent)*(1-Math.exp(-9*dt));
  lower=clamp(lower+(inspect?dt/.87:-dt/(moving?.49:.78)),0,1);
  tabletAmount=clamp(tabletAmount+(mode==="tablet"?dt/.52:-dt/.28),0,1);
  tablet.visible=tabletAmount>.05;
  if(mode==="idle"&&blend===1&&!lower&&!tablet.visible){
   if(blending)for(const j of bones)j.offset.identity();
   return {drop:0,look:0,smile:0};
  }
  root.updateWorldMatrix(true,false);
  root.getWorldQuaternion(rootQ);
  basePos.copy(pelvis.position);
  for(const j of bones)j.base.copy(j.bone.quaternion);
  applied=true;
  const down=lower?kneel(lower):0;
  const beat=Math.sin(time*3.48);
  if(poses.has(mode)){
   rotate(get("spine_04"),up,mode==="welcome"?-.08:.26);
   rotate(get("spine_02"),right,mode==="tablet"?.105:mode==="think"?-.042:.015);
  }
  switch(mode){
   case "explain":
    for(const s of sides){
     const sign=s==="r"?-1:1;
     const lift=Math.sin(time*3.1+sign*1.15)*.039+.022*accent;
     arm(s,sign*(.30+.042*beat),1.19+lift,.295+lift,sign*.47,-1,-.14,sign*.36,.17+lift*3,1,-sign*.18,1,-.1,.11);
    }
    break;
   case "welcome":
    arm("l",.55,1.27+.028*beat,.31,.37,-1,-.23,.94,.21,.32,-.12,1,.26,.075);
    break;
   case "success":
    arm("r",-.232,1.30+.018*beat,.36,-.55,-1,-.15,.61,.08,1,1,0,-.61,1.05);
    thumbUp();break;
   case "crossed":
    arm("r",.102,1.295,.224,-1,-.72,.86,1,.24,-.35,-.24,-.32,-1,.24);
    arm("l",-.098,1.19,.204,1,-.88,.82,-1,.33,-.32,.18,-.27,-1,.26);
    break;
   case "think":
    arm("l",-.112,1.172,.257,1,-.91,.85,-1,.1,.07,0,1,-.1,.28);
    arm("r",-.072,1.449,.228,-.69,-1,1,.61,.77,-.24,-.08,.08,-1,.42);
    break;
   case "tablet":{
    const tap=Math.max(0,Math.cos(time*5.5))**3;
    arm("l",.196,1.165,.299,.72,-1,.08,-.25,.7,.78,-1,.05,-.2,.56);
    arm("r",-.163,1.35-.035*tap,.22+.03*tap,-.86,-1,.2,.76,-.31,.55,.8,.12,-.92,.7,true);
    break;
   }
   case "inspect":
    arm("l",.235,1.11-.525*down,.31,.78,-1,-.36,.03,-.63,.75,-1,-.3,0,.23);
    break;
  }
  if(pointing)for(const f of ["middle","ring","pinky"]){
   get(f+"_01_r").rotateZ(.54);get(f+"_02_r").rotateZ(.87);get(f+"_03_r").rotateZ(.51);
  }
  // Interpolate additive local rotations over the moving idle/walk clips. A
  // changed cue starts from the visible pose, including a half-finished blend.
  const amount=ease(blend);
  for(const j of bones){
   const {bone,base,offset,start}=j;
   if(j.leg)continue;
   desired.copy(base).invert().multiply(bone.quaternion);
   if(bone.name==="spine_02"||bone.name==="spine_04"){
    // Kneeling has its own timing so the torso follows the pelvis.
    if(lower>0){offset.copy(desired);continue;}
   }
   offset.copy(start).slerp(desired,amount);
   bone.quaternion.copy(base).multiply(offset);
  }
  if(tablet.visible){
   get("hand_l").getWorldPosition(goal);
   tablet.position.copy(root.worldToLocal(goal)).add(hint.set(-.129,.114,.053).multiplyScalar(ease(tabletAmount)));
   tablet.scale.setScalar(ease(tabletAmount));
  }
  return {drop:down*.476,look:mode==="tablet"?-.55:mode==="think"?.10:0,smile:mode==="success"?amount:0};
 }
 return {step,restore,dispose(){root.remove(tablet);for(const mesh of tablet.children){mesh.material.dispose();mesh.geometry.dispose();}}};
}

