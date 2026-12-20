import {courtWalk} from "./court-walk.js?v=robes1";
import * as T from "./assets/three.module.min.js";
import { GLTFLoader } from "./assets/GLTFLoader.js";
import { clone } from "./assets/SkeletonUtils.js";
import {createInstructorPoses} from "./jide-poses.js?v=classroom-1";

const modelUrl=new URL("./assets/quinn-worker.glb?v=walk",import.meta.url).href;
const faceUrl=new URL("./assets/quinn-jide.glb?v=portrait-1",import.meta.url).href;
// The clips are in place. Root travel sets cadence, and left-foot contact aligns the cycles.
const walkDirections=[
 ["Fwd",4.5,.37],["Fwd_Right",Math.hypot(3.18,3.18),.37],["Right",4.601,.149],
 ["Bwd_Right",Math.hypot(4.54,4.54),.138],["Bwd",6.428,.138],["Bwd_Left",Math.hypot(4.54,4.54),.138],
 ["Left",4.612,.255],["Fwd_Left",Math.hypot(3.18,3.18),.37]
];
const models=new Map();
let sharedTrainer;
function loadModel(url){
 if(!models.has(url))models.set(url,new GLTFLoader().loadAsync(url).catch(error=>{models.delete(url);throw error;}));
 return models.get(url);
}

export function addTrainer(scene,{shared=true,softLighting=false,facialRig=false,asset=facialRig?faceUrl:modelUrl}={}){
 const trainer=shared?(sharedTrainer??=createTrainer()):createTrainer(softLighting,asset);
 scene.add(trainer.root);
 return {
  get ready(){return trainer.ready;},
  whenReady:trainer.whenReady,
  get pointReady(){return trainer.pointReady;},
  get drop(){return trainer.drop;},
  update:trainer.update,
  dispose(){scene.remove(trainer.root);if(!shared)trainer.dispose();}
 };
}

function createTrainer(softLighting=false,asset=modelUrl){
 const root=new T.Group();
 root.name="Mr Jide";
 const joints=new Map(),softMaterials=new Map();
 let disposed=false;
 let mixer,idle;
 const walks=[],weights=walkDirections.map((_,i)=>Number(i===0));
 let phase=0,walkWeight=0,pace=0;
 const lastTarget=new T.Vector3();
 let ready=false,pointReady=false,lastX,lastZ,yaw,pointWeight=0,gestureWeight=0,gesturePhase=0;
 const aim=createPointer(joints);
 const animatedPose=[];
 const gestureJoints=[];
 const gestureAxis=new T.Vector3(),gestureRotation=new T.Quaternion();
 let pointOverride=false;
 const folds=[],knee=new T.Vector3(),ankle=new T.Vector3();
 function dressPose(){
  const seated=seat*seat*(3-2*seat);
  const stride=side=>{
   root.worldToLocal(joints.get("lowerleg_"+side).getWorldPosition(knee));
   root.worldToLocal(joints.get("foot_"+side).getWorldPosition(ankle));
   return (1-seated)*T.MathUtils.clamp((knee.z*.72+ankle.z*.28+.006)/.25,0,1.26);
  };
  const left=stride("l"),right=stride("r");
  for(const mesh of folds){
   const dict=mesh.morphTargetDictionary,influence=mesh.morphTargetInfluences;
   influence[dict.BenchFold]=seated;
   influence[dict.StrideLeft]=left;
   influence[dict.StrideRight]=right;
  }
 }
 let seat=0,gait,animateFace,instructor,drop=0;
 const loaded=loadModel(asset).catch(error=>{
  if(asset!==faceUrl)throw error;
  console.warn("Portrait unavailable, using the previous trainer",error);
  return loadModel(new URL("./assets/quinn-face.glb?v=face-1",import.meta.url).href).catch(()=>loadModel(modelUrl));
 }).then(({scene,animations})=>{
  if(disposed)return;
  const rig=clone(scene);
  const eric=asset.includes("eric-clerk")||/\/(Judge|Barrister)\.glb/.test(asset);
  function soften(material){
   if(!material?.isMeshStandardMaterial)return material;
   if(!softMaterials.has(material)){
    const matte=material.clone();
    matte.roughness=Math.max(matte.roughness,.78);
    matte.metalness=Math.min(matte.metalness,.08);
    matte.color.multiplyScalar(.86);
    if(matte.isMeshPhysicalMaterial)matte.specularIntensity*=.55;
    softMaterials.set(material,matte);
   }
   return softMaterials.get(material);
  }
  rig.traverse(object=>{
   if(object.morphTargetDictionary?.BenchFold!==undefined)folds.push(object);
   if(object.isBone)joints.set(object.name,object);
   if(object.isSkinnedMesh)object.frustumCulled=false;
   if(softLighting&&object.isMesh&&object.morphTargetDictionary?.BenchFold===undefined)object.material=Array.isArray(object.material)?object.material.map(soften):soften(object.material);
  });
  if(!["head","upperarm_r","lowerarm_r","hand_r","index_01_r","index_02_r","index_03_r"].every(name=>joints.has(name))){
   throw Error("Quinn’s animation rig is incomplete.");
  }
  const idleClip=T.AnimationClip.findByName(animations,"Idle");
  if(!idleClip)throw Error("Quinn’s idle animation is missing.");
  for(const name of ["upperarm_r","lowerarm_r","hand_r","index_01_r","index_02_r","upperarm_l","lowerarm_l","hand_l"]){
   const joint=joints.get(name);
   if(!joint)continue;
   animatedPose.push([joint,new T.Quaternion()]);
   if(/^(?:upperarm|lowerarm|hand)_/.test(name))gestureJoints.push(joint);
  }
  root.add(rig);
  if(eric){
   gait=courtWalk(root,joints,folds.length>0);
   joints.set("pelvis",joints.get("hip"));
   joints.set("spine_04",joints.get("spine_03"));
   for(const side of ["_l","_r"]){
    joints.set("thigh"+side,joints.get("upperleg"+side));
    joints.set("calf"+side,joints.get("lowerleg"+side));
   }
   rig.traverse(o=>{
    if(!o.isSkinnedMesh)return;
    const m=o.material;
    if(m.map&&o.morphTargetDictionary?.BenchFold===undefined){
     m.map=m.map.clone();m.map.anisotropy=4;m.map.needsUpdate=true;
     m.bumpMap=m.map;m.bumpScale=.00045;m.roughness=.76;
     m.addEventListener("dispose",()=>m.map.dispose());
    }
   });
  }
  if(asset===faceUrl||eric){
   animateFace=bindFace(rig);
   instructor=createInstructorPoses(root,joints);
  }
  mixer=new T.AnimationMixer(rig);
  idle=mixer.clipAction(idleClip).play();
  for(const [direction,stride,offset] of walkDirections){
   const clip=T.AnimationClip.findByName(animations,"Walk_"+direction);
   if(!clip)throw Error("Quinn’s "+direction+" walk clip is missing.");
   const action=mixer.clipAction(clip).setEffectiveWeight(0).play();
   action.paused=true;
   const start=clip.tracks[0].times[0];
   walks.push({action,start,span:clip.duration-start,stride,offset});
  }
  mixer.update(0);
  ready=true;
 }).catch(error=>{
  sharedTrainer=null;
  console.warn("Trainer model unavailable",error);
  return error;
 });
 return {
  root,
  get ready(){return ready;},
  dispose(){disposed=true;instructor?.dispose();mixer?.stopAllAction();for(const material of softMaterials.values())material.dispose();},
  async whenReady(){const error=await loaded;if(!ready)throw error??Error("Mr Jide could not load.");},
  get pointReady(){return pointReady;},
  get drop(){return drop;},
  update(dt,active){
   pointReady=false;
   root.visible=ready&&Boolean(active);
   if(!root.visible)return;
   const {x,z,player,viewer,point}=active;
   const dx=x-(lastX??x),dz=z-(lastZ??z),distance=Math.hypot(dx,dz);
   lastX=x;lastZ=z;
   const measured=dt>0&&distance<.30?distance/dt:0;
   pace+=(measured-pace)*(1-Math.exp(-18*dt));
   const moving=pace>.11;
   const lookAt=point??viewer??player;
   const facing=moving&&distance>.001?Math.atan2(dx,dz):moving?yaw??0:lookAt?Math.atan2(lookAt.x-x,lookAt.z-z):yaw??0;
   const deltaAngle=yaw===undefined?0:Math.atan2(Math.sin(facing-yaw),Math.cos(facing-yaw));
   const turnStep=deltaAngle*(1-Math.exp(-10*dt));
   yaw=(yaw??facing)+(instructor?T.MathUtils.clamp(turnStep,-4*dt,4*dt):turnStep);
   root.rotation.y=yaw;
   root.position.set(x,active.floorY??0,z);
   if(moving&&!gait){
    // The local +Z axis faces forward and Quinn's anatomical right is -X.
    const sector=T.MathUtils.euclideanModulo((yaw-facing)/(Math.PI/4),8);
    const first=Math.floor(sector),second=(first+1)%8,mix=sector-first;
    const soften=walkWeight<.025?1:1-Math.exp(-11*dt);
    for(let i=0;i<weights.length;i++){
     const desired=i===first?1-mix:i===second?mix:0;
     weights[i]+=(desired-weights[i])*soften;
    }
    const stride=walks.reduce((total,walk,i)=>total+walk.stride*weights[i],0);
    // The exported root travel spans longer than one natural footfall cycle.
    const cyclesPerSecond=T.MathUtils.clamp(pace/(stride*.44),.28,1.35);
    phase=(phase+dt*cyclesPerSecond)%1;
   }
   walkWeight+=(Number(moving)-walkWeight)*(1-Math.exp(-(moving?9:8)*dt));
   if(!moving&&walkWeight<.002)walkWeight=0;
   idle.setEffectiveWeight(gait?1:1-walkWeight);
   walks.forEach(({action,start,span,offset},i)=>{
    action.time=start+((phase+offset)%1)*span;
    action.setEffectiveWeight(gait?0:walkWeight*weights[i]);
   });
   // Restore the clip pose before evaluating the next frame. Constant clip
   // tracks may skip writing an unchanged quaternion after a pointing override.
   if(pointOverride)for(const [bone,quaternion] of animatedPose)bone.quaternion.copy(quaternion);
   pointOverride=false;
   animateFace?.restore();
   instructor?.restore();
   gait?.restore();
   mixer.update(dt);
   seat=active.seated?Math.min(1,seat+dt*1.65):Math.max(0,seat-dt*2.3);
   
   if(seat)gait?.sit(seat*seat*(3-2*seat));
   else gait?.step(measured?distance:0,walkWeight,deltaAngle);
   const pointing=!moving&&point&&Number.isFinite(point.x)&&Number.isFinite(point.y)&&Number.isFinite(point.z);
   const posture=instructor?.step(dt,active,moving,pointing,walkWeight);
   drop=posture?.drop??0;
   if(folds.length)dressPose();
   animateFace?.update(dt,active,deltaAngle,moving,yaw,posture);
   if(pointing){
    if(!instructor||!pointWeight)lastTarget.set(point.x,point.y,point.z);
    else lastTarget.lerp(point,1-Math.exp(-10*dt));
   }
   const extend=Boolean(pointing)&&walkWeight<.08;
   if(instructor)pointWeight=T.MathUtils.clamp(pointWeight+(extend?dt/.46:-dt/(moving?.34:.51)),0,1);
   else pointWeight+=(Number(extend)-pointWeight)*(1-Math.exp(-(moving?12:8)*dt));
   gestureWeight+=(Number(!instructor&&Boolean(active.speaking)&&!moving)-gestureWeight)*(1-Math.exp(-7*dt));
   if(gestureWeight>.015)gesturePhase+=dt*(active.face ? .78+.47*active.face.stress : 1);
   if(pointWeight>.02||gestureWeight>.015){
    pointOverride=true;
    for(const [bone,quaternion] of animatedPose)quaternion.copy(bone.quaternion);
    if(gestureWeight>.015)for(const bone of gestureJoints){
     const right=bone.name.endsWith("_r");
     const weight=gestureWeight*(right?1-pointWeight:1);
     const beat=(.67+.33*Math.sin(gesturePhase*4.1+(right?2.1:0)))*(active.face ? .78+.27*active.face.stress : 1);
     const angle=bone.name.startsWith("upper")?.28:bone.name.startsWith("lower")?.48:.14;
     gestureAxis.set(0,0,right?1:-1);
     bone.quaternion.multiply(gestureRotation.setFromAxisAngle(gestureAxis,angle*beat*weight));
    }
    if(pointWeight>.02){
     root.updateMatrixWorld(true);
     const ease=pointWeight*pointWeight*(3-2*pointWeight);
     const angle=aim(lastTarget,instructor?1:ease);
     // Solve the entire arm first. Blending the elbow against a partly
     // rotated shoulder makes the hand jump ahead of the body.
     if(instructor&&ease<1)for(const [bone,base] of animatedPose){
      if(bone.name.endsWith("_r"))bone.quaternion.slerp(base,1-ease);
     }
     pointReady=Boolean(pointing)&&pointWeight>.91&&Math.abs(deltaAngle)<.13&&angle>.955&&
      (!instructor||lastTarget.distanceToSquared(point)<.0016&&(point.y>=.82||drop>.462));
    }
   }
  }
 };
}

function bindFace(rig){
 const targets=[];
 rig.traverse(mesh=>{
  if(!mesh.morphTargetDictionary||mesh.morphTargetDictionary.BenchFold!==undefined)return;
  for(const [name,index] of Object.entries(mesh.morphTargetDictionary)){
   targets.push([mesh.morphTargetInfluences,index,name]);
  }
 });
 const body=rig.getObjectByName("Ch17_Body")??rig.getObjectByProperty("isSkinnedMesh",true),head=body?.skeleton?.getBoneByName("head");
 if(!head)return;
 const bones=[];
 if(!targets.length){
  // Eric has weighted facial joints. Apply offsets in head space after animation.
  for(const bone of body.skeleton.bones){
   if(!/^(jaw|(?:eye|mouth|eyebrow|eyelid)_[lr])$/.test(bone.name))continue;
   bones.push({bone,rest:bone.position.clone(),side:bone.name.endsWith("_l")?1:-1});
  }
 }
 const linear=new T.Matrix3(),offset=new T.Vector3(),inverse=new T.Matrix4();
 // Measure the mesh's forward direction after skinning. Quinn's idle clip
 // pitches the head down even when the viewer and the eyes are level.
 const skin=head.matrixWorld.clone(),bind=body.skeleton.boneInverses[body.skeleton.bones.indexOf(head)].clone().multiply(body.bindMatrix);
 const forward=new T.Vector3(),desired=new T.Vector3(),parent=new T.Quaternion(),adjust=new T.Quaternion(),base=new T.Quaternion();
 const up=new T.Vector3(0,1,0);
 const speechKeys=["jawOpen","mouthFunnel","mouthStretch","upperLift","lipBite","lipPress","tongueLift"];
 const values={};
 let time=0,blinkAt=2.2,glanceAt=1.4,glance=0,lift=0,nodAt=-1,wasHearing=false,wasStressed=false;
 let applied=false;
 const clamp=T.MathUtils.clamp;
 function restore(){if(applied)head.quaternion.copy(base);for(const j of bones)j.bone.position.copy(j.rest);}
 function update(dt,{face,point,viewer,x,z,eyeHeight,listener},angle,moving,yaw,posture){
  time+=dt;
  const since=time-blinkAt;
  // Quick downstroke and slower reopening. Lash cards share the lid weights.
  const blink=since<0?0:since<.075?since/.075:1-clamp((since-.095)/.135,0,1);
  if(since>.24)blinkAt=time+2.6+Math.random()*3.4;
  values.blinkL=values.blinkR=blink;
  if(time>=glanceAt){
   glanceAt=time+.74+Math.random()*1.75;
   glance=(Math.random()-.5)*.23;
   lift=(Math.random()-.5)*.08;
  }
  const approach=(key,value,speed)=>{
   const was=values[key]??0;
   const next=was+(value-was)*(1-Math.exp(-speed*dt));
   values[key]=Math.abs(next)<.0005?0:next;
  };
  const focus=point??viewer;
  const range=focus?Math.max(.65,Math.hypot(x-focus.x,z-focus.z)):1;
  const pitch=Math.atan2((point?.y??eyeHeight??1.65)-1.65+(posture?.drop??0),range);
  const listening=Boolean(listener&&!face),hearing=listening&&listener.heard;
  const energy=listening?clamp(listener.level,0,1):0;
  const stressed=(face?.stress??0)>.72;
  if(!moving&&time-nodAt>1.45&&((hearing&&!wasHearing)||(stressed&&!wasStressed&&face.warm)))nodAt=time;
  wasHearing=hearing;wasStressed=stressed;
  const nod=Math.sin(Math.PI*clamp((time-nodAt)/.46,0,1))**2;
  const targetPitch=moving ? -.035 : point ? clamp(pitch,-.61,.26) : clamp(pitch,-.135,.18);
  approach("pitch",targetPitch,8);
  approach("poseLook",posture?.look??0,6);
  approach("attention",listening?1:0,6);
  approach("accent",face?.stress??energy,8);
  base.copy(head.quaternion);applied=true;
  head.updateWorldMatrix(true,false);
  skin.multiplyMatrices(head.matrixWorld,bind);
  forward.set(0,0,1).transformDirection(skin).applyAxisAngle(up,-yaw);
  const basePitch=Math.asin(clamp(forward.y,-1,1)),baseYaw=Math.atan2(forward.x,forward.z);
  const turn=moving?baseYaw*.65:clamp(angle*.33,-.24,.24)+baseYaw*.18;
  const look=values.pitch*(point ? .72 : .55)+basePitch*(moving ? .42 : .13)+.018
   +values.poseLook+values.attention*.018+values.accent*.018-nod*(listening ? .076 : .053);
  desired.set(Math.sin(turn)*Math.cos(look),Math.sin(look),Math.cos(turn)*Math.cos(look));
  head.parent.getWorldQuaternion(parent).invert();
  forward.applyAxisAngle(up,yaw).applyQuaternion(parent);
  desired.applyAxisAngle(up,yaw).applyQuaternion(parent);
  head.quaternion.premultiply(adjust.setFromUnitVectors(forward,desired));
  approach("gazeX",clamp((moving?0:(angle-turn)*5.4)+glance,-.84,.84),22);
  approach("gazeY",clamp((values.pitch+values.poseLook*1.16-look)*6.2+.13+lift,-.8,.86),20);
  const stress=face?.stress??0,question=face?.question?face.ending:0;
  const smile=face?.serious ? 0 : Math.max((posture?.smile??0)*.78,face?.warm ? .4+stress*.25 : face?.supportive ? .26 : .12+energy*.1);
  const brow=face?.serious?0:.05+stress*.29+question*.28+values.attention*.12+energy*.26;
  approach("cheekSmile",smile,5);
  approach("browRaiseL",brow+question*.27+(face?.supportive ? .23 : 0),7);
  approach("browRaiseR",brow*.81+(face?.warm ? .13 : 0),6);
  approach("browKnit",face?.serious ? .41+stress*.27 : point ? .13 : 0,6);
  approach("eyeSquint",(.04+smile*.4+stress*.07+nod*.15)*(1-blink),12);
  for(const key of speechKeys){
   const value=face?.[key]??0;
   approach(key,value,!face||face.lipPress||key==="lipPress"?51:28);
  }
  if(bones.length){
   head.updateWorldMatrix(true,true);
   const v=values;
   for(const j of bones){
    const {bone,side}=j,n=bone.name;
    j.rest.copy(bone.position);
    if(n==="jaw")offset.set(0,-.015*v.jawOpen,.003*v.jawOpen);
    else if(n.startsWith("mouth"))offset.set(side*(.003*v.mouthStretch-.003*v.mouthFunnel+.003*smile),.005*smile+.002*v.upperLift-.004*v.jawOpen,.004*v.mouthFunnel);
    else if(n.startsWith("eyelid"))offset.set(0,-.009*blink-.002*v.eyeSquint,.001*blink);
    else if(n.startsWith("eyebrow"))offset.set(-side*.003*v.browKnit,.005*(side>0?v.browRaiseL:v.browRaiseR)-.003*v.browKnit,0);
    else offset.set(.002*v.gazeX,.002*v.gazeY,0);
    // Transform a displacement from bind space into the joint parent's local axes.
    inverse.copy(bone.parent.matrixWorld).invert().multiply(head.matrixWorld).multiply(bind);
    bone.position.add(offset.applyMatrix3(linear.setFromMatrix4(inverse)));
   }
  }
  for(const [weights,i,key] of targets)weights[i]=values[key]??0;
 }
 return {restore,update};
}

function createPointer(joints){
 const target=new T.Vector3(),shoulder=new T.Vector3(),elbow=new T.Vector3(),wrist=new T.Vector3();
 const reach=new T.Vector3(),side=new T.Vector3(),bend=new T.Vector3();
 const desiredElbow=new T.Vector3(),desiredWrist=new T.Vector3(),fingerTarget=new T.Vector3();
 const current=new T.Vector3(),desired=new T.Vector3(),origin=new T.Vector3();
 const rotation=new T.Quaternion(),world=new T.Quaternion(),parent=new T.Quaternion();

 function steer(bone,child,endpoint,weight){
  bone.getWorldPosition(origin);
  child.getWorldPosition(current).sub(origin).normalize();
  desired.copy(endpoint).sub(origin).normalize();
  rotation.setFromUnitVectors(current,desired);
  bone.getWorldQuaternion(world);
  bone.parent.getWorldQuaternion(parent).invert();
  rotation.multiply(world).premultiply(parent);
  bone.quaternion.slerp(rotation,weight);
  bone.updateMatrixWorld(true);
 }

 return (point,weight)=>{
  const upper=joints.get("upperarm_r"),lower=joints.get("lowerarm_r"),hand=joints.get("hand_r");
  const index=joints.get("index_01_r"),middle=joints.get("index_02_r"),tip=joints.get("index_03_r");
  target.set(point.x,point.y,point.z);
  upper.getWorldPosition(shoulder);lower.getWorldPosition(elbow);hand.getWorldPosition(wrist);
  const upperLength=shoulder.distanceTo(elbow),lowerLength=elbow.distanceTo(wrist);
  reach.copy(target).sub(shoulder);
  const requested=reach.length();
  if(requested<.08)return 0;
  reach.normalize();
  const extension=T.MathUtils.clamp(requested-.12,Math.abs(upperLength-lowerLength)+.025,(upperLength+lowerLength)*.984);
  side.set(0,-1,0);
  bend.copy(side).addScaledVector(reach,-side.dot(reach));
  if(bend.lengthSq()<.05)bend.set(-1,0,0).addScaledVector(reach,reach.x);
  bend.normalize();
  const along=(upperLength**2-lowerLength**2+extension**2)/(2*extension);
  const drop=Math.sqrt(Math.max(0,upperLength**2-along**2));
  desiredElbow.copy(shoulder).addScaledVector(reach,along).addScaledVector(bend,drop);
  desiredWrist.copy(shoulder).addScaledVector(reach,extension);
  steer(upper,lower,desiredElbow,weight);
  steer(lower,hand,desiredWrist,weight);
  hand.getWorldPosition(wrist);
  fingerTarget.copy(target);
  if(target.distanceToSquared(wrist)<.015)fingerTarget.copy(wrist).addScaledVector(reach,.5);
  steer(hand,index,fingerTarget,weight);
  steer(index,middle,fingerTarget,weight);
  steer(middle,tip,fingerTarget,weight);
  middle.getWorldPosition(origin);
  tip.getWorldPosition(current).sub(origin).normalize();
  return current.dot(desired.copy(fingerTarget).sub(origin).normalize());
 };
}
