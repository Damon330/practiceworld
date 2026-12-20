import {Vector3 as V,Quaternion as Q} from "./assets/three.module.min.js";

// Eric has metre-scale bones and a different bind pose from the worker rig.
// Solve each leg in the actor's frame, then blend local rotations with idle.
export function courtWalk(root,joints,robed=false){
 const hip=joints.get("hip"),tracks=[],p=new V(),q=new Q(),parent=new Q(),frame=new Q();
 const up=new V(0,1,0),right=new V(1,0,0),forward=new V(0,0,1);
 const origin=new V(),hipBase=new V(),base=hip.position.clone();
 root.updateMatrixWorld(true);
 function track(name,child){
  const bone=joints.get(name),bind=bone.getWorldQuaternion(new Q());
  const axis=child?joints.get(child).getWorldPosition(new V()).sub(bone.getWorldPosition(p)):new V();
  const t={bone,bind,axis,length:axis.length(),before:new Q()};
  axis.normalize();tracks.push(t);return t;
 }
 const pelvis=track("hip"),chest=track("spine_03");
 const legs=[1,-1].map(sign=>{
  const s=sign===1?"_l":"_r";
  return {sign,thigh:track("upperleg"+s,"lowerleg"+s),shin:track("lowerleg"+s,"foot"+s),
   shoe:track("foot"+s),arm:track("upperarm"+s,"lowerarm"+s),forearm:track("lowerarm"+s,"hand"+s)};
 });
 const rotation=new Q(),ankle=new V(),knee=new V(),bend=new V(),offset=new V();
 function orient(t,delta){
  t.bone.parent.getWorldQuaternion(parent).invert();
  t.bone.quaternion.copy(parent).multiply(frame).multiply(delta).multiply(t.bind);
 }
 function aim(t,dir){orient(t,q.setFromUnitVectors(t.axis,dir.normalize()))}
 let applied=false,phase=.24;
 function restore(){
  if(!applied)return;
  for(const t of tracks)t.bone.quaternion.copy(t.before);
  hip.position.copy(hipBase);applied=false;
 }
 function step(distance,weight,angle){
  if(weight<.002&&!robed)return;
  for(const t of tracks)t.before.copy(t.bone.quaternion);
  hipBase.copy(hip.position);applied=true;
  root.getWorldQuaternion(frame);
  phase=(phase+distance/1.36)%1;
  const cycle=phase*Math.PI*2,swing=Math.cos(cycle-.18);
  // Shift weight over the supporting leg and lower the pelvis at heel strike.
  offset.set(.026*Math.sin(cycle),-.035-.034*Math.cos(2*cycle),0);
  hip.position.copy(base);
  hip.getWorldPosition(origin).add(offset.applyQuaternion(frame));
  hip.position.copy(hip.parent.worldToLocal(origin));
  orient(pelvis,q.setFromAxisAngle(up,-.085*swing));
  orient(chest,q.setFromAxisAngle(up,.08*swing).multiply(rotation.setFromAxisAngle(right,.034)));
  for(const {sign,thigh,shin,shoe,arm,forearm} of legs){
   const t=(phase+(sign===1?0:.5))%1;
   const u=Math.max(0,(t-.54)/.46),lift=Math.sin(Math.PI*u);
   const z=1.36*(.27-t+(u*u*(3-2*u)));
   const pitch=.24*lift-.095*Math.max(0,1-Math.min(t,1-t)*14);
   // Keep left and right tracks apart even during a change of heading.
   ankle.set(sign*.094+z*Math.sin(angle)*.16,.128+.104*lift*lift,z*Math.cos(angle)-.02);
   thigh.bone.getWorldPosition(origin).sub(root.position).applyQuaternion(parent.copy(frame).invert());
   ankle.sub(origin);
   const d=Math.min(ankle.length(),thigh.length+shin.length-.0004);
   ankle.setLength(d);
   const along=(thigh.length**2-shin.length**2+d*d)/(2*d);
   bend.copy(forward).addScaledVector(ankle,-ankle.z/(d*d)).normalize();
   knee.copy(ankle).multiplyScalar(along/d).addScaledVector(bend,Math.sqrt(Math.max(0,thigh.length**2-along**2)));
   aim(thigh,p.copy(knee));aim(shin,p.copy(ankle).sub(knee));
   orient(shoe,q.setFromAxisAngle(up,sign*.075).multiply(rotation.setFromAxisAngle(right,pitch)));
   const beat=-sign*swing;
   aim(arm,p.set(sign*.18,-1,.30*beat-.08));
   aim(forearm,p.set(sign*.09,-1,.36*beat+.24));
  }
  for(const t of tracks)t.bone.quaternion.slerp(t.before,1-weight);
  hip.position.lerp(hipBase,1-weight);
  if(robed&&weight<1){
   for(const {arm,forearm,sign} of legs){
    arm.beforeWalk??=new Q();forearm.beforeWalk??=new Q();
    arm.beforeWalk.copy(arm.bone.quaternion);forearm.beforeWalk.copy(forearm.bone.quaternion);
    aim(arm,p.set(sign*.31,-1,-.03));aim(forearm,p.set(sign*.05,-1,.34));
    arm.bone.quaternion.slerp(arm.beforeWalk,weight);
    forearm.bone.quaternion.slerp(forearm.beforeWalk,weight);
   }
  }
 }
 function sit(weight){
  if(weight<=0)return;
  for(const t of tracks)t.before.copy(t.bone.quaternion);
  hipBase.copy(hip.position);applied=true;
  root.getWorldQuaternion(frame);
  hip.position.copy(base);
  hip.getWorldPosition(origin).add(offset.set(0,-.475,.02).applyQuaternion(frame));
  hip.position.copy(hip.parent.worldToLocal(origin));
  orient(pelvis,q.identity());
  orient(chest,q.setFromAxisAngle(right,.06));
  for(const {sign,thigh,shin,shoe,arm,forearm} of legs){
   aim(thigh,p.set(sign*.12,.04,1));
   aim(shin,p.set(0,-1,.22));
   orient(shoe,q.setFromAxisAngle(up,sign*.09));
   aim(arm,p.set(sign*.18,-1,.13));
   aim(forearm,p.set(-sign*.24,.16,1));
  }
  for(const t of tracks)t.bone.quaternion.slerp(t.before,1-weight);
  hip.position.lerp(hipBase,1-weight);
 }
 return {step,restore,sit};
}
