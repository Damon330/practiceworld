import * as T from "./assets/three.module.min.js";

// The WebXR profile stores all joints as siblings. Compose bends down each
// finger in bind space, keeping each phalanx at its original length.
export function controllerPose(joints,side){
 const sign=side==="left"?1:-1;
 const chains=["index","middle","ring","pinky","thumb"].map((name,i)=>{
  const prefix=i===4?"thumb":name+"-finger";
  const chain=["phalanx-proximal","phalanx-intermediate","phalanx-distal","tip"]
   .map(suffix=>joints.find(j=>j.node.name===prefix+"-"+suffix)).filter(Boolean);
  const axis=i===4?new T.Vector3(-.75,-.65*sign,0).normalize():new T.Vector3(0,0,sign);
  return {chain,axis,bends:i===4?[.58,.48]:[1.22,1.46,.82],curl:0};
 });
 const offset=new T.Vector3(),rotation=new T.Quaternion();
 return (pad,dt)=>{
  const analog=i=>Math.max(0,Math.min(1,pad?.buttons?.[i]?.value||Number(!!pad?.buttons?.[i]?.pressed)));
  const grip=analog(1),trigger=Math.max(analog(0),pad?.buttons?.[0]?.touched?.12:0);
  const thumb=pad?.buttons?.some((b,i)=>i>=3&&b.touched);
  const ease=1-Math.exp(-22*Math.min(.08,dt||1/72));
  for(let i=0;i<chains.length;i++){
   const finger=chains[i],{chain,bends,axis}=finger;
   const target=i===0?trigger:i===4?Math.max(thumb?.72:0,grip*.86,trigger*.42):Math.min(1,grip*(.91+.032*i)+.055*i*(1-grip));
   finger.curl+=(target-finger.curl)*ease;
   let angle=0;
   for(let k=0;k<chain.length;k++){
    const {node,pos,rot}=chain[k];
    if(k){
     const prev=chain[k-1];
     offset.subVectors(pos,prev.pos).applyQuaternion(rotation);
     node.position.copy(prev.node.position).add(offset);
    }
    angle+=(bends[k]??0)*finger.curl;
    rotation.setFromAxisAngle(axis,angle);
    node.quaternion.copy(rotation).multiply(rot);
   }
  }
 };
}

// Joint poses are in the same local-floor reference space as the camera rig.
export function sampleHands(frame,ref,source,position){
 const hand={id:source,position,tracked:!!source.hand};
 if(source.hand){
  const joints=new Map();
  for(const [name,space] of source.hand){
   const pose=frame.getJointPose?.(space,ref);
   if(pose)joints.set(name,pose.transform);
  }
  hand.joints=joints;
  hand.tip=joints.get("index-finger-tip")?.position;
  hand.base=joints.get("index-finger-phalanx-distal")?.position;
  hand.thumb=joints.get("thumb-tip")?.position;
 }else if(position&&source.gripSpace&&source.targetRaySpace){
  const ray=frame.getPose(source.targetRaySpace,ref)?.transform;
  if(ray){
   hand.rotation=new T.Quaternion().copy(ray.orientation);
   const along=z=>new T.Vector3(0,0,z).applyQuaternion(hand.rotation).add(position);
   hand.tip=along(-.10);hand.base=along(-.08);
  }
 }
 return hand;
}

export function createHands(rig,loader,dispose){
 const models=new Map();
 let ended=false;
 async function load(side){
  models.set(side,null);
  try{
   const {scene}=await loader.loadAsync(new URL("./assets/generic-hand/"+side+".glb",import.meta.url).href);
   if(ended){dispose(scene);return;}
   const joints=[],materials=new Set();
   scene.traverse(node=>{
    if(node.isBone)joints.push({node,pos:node.position.clone(),rot:node.quaternion.clone()});
    if(node.isSkinnedMesh){
     node.frustumCulled=false;
     // The floating panel renders at 100 without writing depth.
     node.renderOrder=101;
     node.material.color.set("#bddeed");
     node.material.roughness=.62;
     node.material.emissive.set("#29556b");
     materials.add(node.material);
    }
   });
   const index=scene.getObjectByName("index-finger-tip").position.clone();
   const basis=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(
    new T.Vector3(0,side==="left"?-1:1,0),new T.Vector3(0,0,1),new T.Vector3(side==="left"?-1:1,0,0)));
   scene.visible=false;rig.add(scene);
   models.set(side,{scene,joints,index,basis,materials,pose:controllerPose(joints,side),lastSeen:0});
  }catch(error){console.warn("Hand mesh unavailable, retaining pointers",error);}
 }
 return {
  preload(){return Promise.all(["left","right"].map(load));},
  update(hands,dt){
   for(const model of models.values())if(model)model.scene.visible=false;
   for(const hand of hands){
    const side=hand.id.handedness;
    if(side!=="left"&&side!=="right")continue;
    if(!models.has(side))load(side);
    const model=models.get(side);
    if(!model)continue;
    const {scene,joints,index,basis,materials}=model;
    if(hand.tracked){
     if(!joints.every(({node})=>hand.joints?.has(node.name))){
      scene.visible=model.lastSeen>0&&performance.now()-model.lastSeen<75;
      hand.hasMesh=scene.visible;
      continue;
     }
     if(!model.lastSeen)for(const finger of joints)finger.node.quaternion.copy(hand.joints.get(finger.node.name).orientation);
     model.lastSeen=performance.now();
     scene.position.setScalar(0);scene.quaternion.identity();
     for(const {node} of joints){
      const transform=hand.joints.get(node.name);
      node.position.copy(transform.position);node.quaternion.slerp(new T.Quaternion().copy(transform.orientation),1-Math.exp(-90*(dt||1/72)));
     }
    }else if(hand.rotation&&hand.tip){
     model.lastSeen=0;
     for(const {node,pos,rot} of joints){node.position.copy(pos);node.quaternion.copy(rot);}
     model.pose(hand.id.gamepad,dt);
     scene.quaternion.copy(hand.rotation).multiply(basis);
     scene.position.copy(index).applyQuaternion(scene.quaternion).negate().add(hand.tip);
    }else continue;
    for(const mat of materials)mat.emissiveIntensity=hand.onControl?1.25:.34;
    scene.visible=true;hand.hasMesh=true;
   }
  },
  dispose(){ended=true;}
 };
}
