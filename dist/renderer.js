import {closeEntrance} from "./court-entrance.js";
import {sampleHands,createHands} from "./xr-hands.js?v=flex4";
import {createCallout} from "./advanced-callouts.js?v=court-labels";
import * as T from "./assets/three.module.min.js";
import {buildUpperRoom} from "./upper-room.js?v=quests";
import {buildRack} from "./rack-mesh.js?v=target-ids";
import {createSpatialPanel} from "./vr-panel.js?v=steady-visuals";
import {stepAround,chooseYieldSpot} from "./advanced-learning.js";
import {widenRackAisles,widenedRackBounds} from "./advanced-rack-layout.js";
import {addTrainer} from "./trainer-model.js?v=robes1";
import {WorldCast,DataInstructor,CourtActor} from "./world-actor.js?v=robes1";
import {addFacilities} from "./facilities-mesh.js?v=hall-arrival";
import {entry,walkingRoute} from "./advanced-facility.js?v=operations";
import {createCourtPost,finishCourtMaterials,lightCourt} from "./court-visuals.js";
import * as navigation from "./xr-navigation.js?v=floor-hands";
const texSize=64,grain=new Uint8Array(texSize*texSize*4);
let seed=143;
for(let i=0;i<grain.length;i+=4){
 seed=(Math.imul(seed,1664525)+1013904223)>>>0;
 const n=140+(seed>>>27)*3;
 grain[i]=grain[i+1]=grain[i+2]=n;grain[i+3]=255;
}
const bump=new T.DataTexture(grain,texSize,texSize);
bump.wrapS=bump.wrapT=T.RepeatWrapping;bump.magFilter=T.LinearFilter;bump.needsUpdate=true;
function surfaceTexture(kind){
 const size=128, pixels=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=(y*size+x)*4, noise=grain[((x%64)+(y%64)*64)*4]/255;
  const seam=x<2||y<2||x>125||y>125;
  const value=kind==="floor"?(seam?115:192+34*noise):kind==="wall"?(x<2?120:188+30*noise):kind==="ceiling"?(seam?112:180+43*noise):180+noise*40+18*Math.sin(y*1.9);
  pixels.set([value,value,value,255],i);
 }
 const texture=new T.DataTexture(pixels,size,size);texture.wrapS=texture.wrapT=T.RepeatWrapping;
 texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;texture.generateMipmaps=true;
 texture.colorSpace=T.SRGBColorSpace;texture.needsUpdate=true;return texture;
}
const surfaces=Object.fromEntries(["floor","wall","ceiling","brushed"].map(kind=>[kind,surfaceTexture(kind)]));
function surfaceKind(face){
 const all=(axis,value)=>face.points.every(p=>p[axis]===value);
 if(all(1,0))return "floor";
 if(all(1,4))return "ceiling";
 if(all(0,7)||all(0,-7)||all(2,8)||all(2,-8))return "wall";
 return "brushed";
}
let renderer, vrSession;
function inVR(){return Boolean(vrSession);}
async function exitVR(){if(vrSession)await vrSession.end().catch(()=>{});}
function placeViewer(camera,rig,pose,xr,eye){
 if(xr){
  rig.position.set(pose.x,pose.xrHeight??0,pose.z);
  rig.rotation.y=-pose.yaw;
  camera.position.copy(xr.viewer?.position??{x:0,y:xr.viewerY??1.65,z:0});
  camera.quaternion.copy(xr.viewer?.orientation??{x:0,y:0,z:0,w:1});
 }else{
  rig.position.set(0,0,0);rig.rotation.y=0;rig.updateMatrixWorld();
  const pitch=pose.pitch??0,cp=Math.cos(pitch);
  camera.position.set(pose.x,eye,pose.z);
  camera.lookAt(pose.x+Math.sin(pose.yaw)*cp,eye+Math.sin(pitch),pose.z-Math.cos(pose.yaw)*cp);
 }
 rig.updateMatrixWorld();
}
async function enterVR(callbacks){
 const output=acquireRenderer();
 const session=await navigator.xr.requestSession("immersive-vr",{requiredFeatures:["local-floor"],optionalFeatures:["hand-tracking"]});
 vrSession=session;
 session.addEventListener("end",()=>{
  queueMicrotask(()=>{
   if(vrSession!==session)return;
   vrSession=null;output.setAnimationLoop(null);output.xr.enabled=false;callbacks.ended();
  });
 },{once:true});
 try{
  output.xr.enabled=true;
  output.xr.setReferenceSpaceType("local-floor");
  // Keep the render target at the headset-recommended size for the whole session.
  output.xr.setFramebufferScaleFactor?.(1);
  output.xr.setFoveation?.(0);
  const targetRay=(frame,source)=>{
   const ref=output.xr.getReferenceSpace();
   const transform=ref&&frame.getPose(source.targetRaySpace,ref)?.transform;
   return transform?{position:transform.position,orientation:transform.orientation,source}:null;
  };
  const directGrabs=new WeakSet(),selecting=new WeakSet(),touchedSelect=new WeakSet(),panelSelect=new WeakSet(),touches=new Map();
  let lastTime=null,menuPressed=null,teleportState="blocked",panelDragSource=null;
  function endPanelDrag(ray){
   if(!panelDragSource)return;
   callbacks.endPanelDrag?.(panelDragSource,ray);
   panelDragSource=null;
  }
  session.addEventListener("end",()=>endPanelDrag(),{once:true});
  session.addEventListener("selectstart",event=>{
   const {frame,inputSource}=event;
   if(session.visibilityState!=="visible"||teleportState==="aiming")return;
   panelSelect.delete(inputSource);
   touchedSelect.delete(inputSource);
   directGrabs.delete(inputSource);
   const recent=touches.get(inputSource);
   if(recent?.contact||recent?.cooldown>0){touchedSelect.add(inputSource);return;}
   if(inputSource.hand){
    selecting.add(inputSource);
   }
   if(!panelDragSource&&callbacks.beginPanelDrag?.(inputSource,targetRay(frame,inputSource))){
    panelDragSource=inputSource;panelSelect.add(inputSource);return;
   }
   if(inputSource.hand&&callbacks.grip(inputSource,position(frame,inputSource)))directGrabs.add(inputSource);
  });
  session.addEventListener("select",event=>{
   if(session.visibilityState==="visible"&&teleportState!=="aiming"&&!directGrabs.has(event.inputSource)&&!touchedSelect.has(event.inputSource)&&!panelSelect.has(event.inputSource)){
    callbacks.interact(targetRay(event.frame,event.inputSource));
   }
  });
  session.addEventListener("selectend",event=>{
   selecting.delete(event.inputSource);
   if(panelDragSource===event.inputSource)endPanelDrag(targetRay(event.frame,event.inputSource));
   if(directGrabs.delete(event.inputSource))callbacks.release(event.inputSource,position(event.frame,event.inputSource));
  });
  const joint=(frame,source,ref,key)=>{
   const space=source.hand?.get(key);
   return ref&&space&&frame.getJointPose?.(space,ref)?.transform.position;
  };
  const position=(frame,source)=>{
   const ref=output.xr.getReferenceSpace();
   if(!ref)return null;
   if(source.hand&&frame.getJointPose){
    const a=joint(frame,source,ref,"index-finger-tip"),b=joint(frame,source,ref,"thumb-tip");
    if(a&&b)return {x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,z:(a.z+b.z)*.5};
   }
   return source.gripSpace?frame.getPose(source.gripSpace,ref)?.transform.position??null:null;
  };
  session.addEventListener("squeezestart",event=>{
   if(!event.inputSource.hand&&event.inputSource!==panelDragSource&&session.visibilityState==="visible"&&teleportState!=="aiming")callbacks.grip(event.inputSource,position(event.frame,event.inputSource));
  });
  session.addEventListener("squeezeend",event=>{
   if(!event.inputSource.hand)callbacks.release(event.inputSource,position(event.frame,event.inputSource));
  });
  session.addEventListener("inputsourceschange",event=>{
   for(const source of event.removed){
    if(source===panelDragSource)endPanelDrag();
    touches.delete(source);callbacks.release(source,null);
   }
   if(event.removed.some(source=>source.handedness==="right"&&!source.hand))teleportState="blocked";
  });
  const filtered={forward:0,strafe:0,turn:0,vertical:0};
  function resetInput(){
   endPanelDrag();
   lastTime=null;menuPressed=null;teleportState="blocked";
   touches.clear();
   Object.assign(filtered,{forward:0,strafe:0,turn:0,vertical:0});
  }
  session.addEventListener("visibilitychange",()=>{
   resetInput();
   if(session.visibilityState==="hidden")callbacks.hidden?.();
  });
  output.setAnimationLoop((time,frame)=>{
   if(!frame)return;
   const ref=output.xr.getReferenceSpace(),viewer=ref&&frame.getViewerPose(ref)?.transform;
   const focused=session.visibilityState==="visible";
   if(!viewer||!focused)resetInput();
   if(!viewer)return;
   const sources=Array.from(session.inputSources);
   const right=sources.find(source=>source.handedness==="right"&&!source.hand&&source.gamepad);
   const teleportRay=focused&&right?targetRay(frame,right):null;
   const input=navigation.readControllers(sources);
   if(focused&&input.menu&&menuPressed===false){endPanelDrag();callbacks.toggleMenu?.();}
   if(focused)menuPressed=input.menu;
   const teleport=navigation.teleportInput(teleportState,input.teleportAxis,input.turn,Boolean(teleportRay)&&!panelDragSource&&!callbacks.teleportBlocked?.());
   teleportState=teleport.state;
   const dt=lastTime===null?0:Math.max(0,Math.min(.05,(time-lastTime)/1000));
   if(focused){
    lastTime=time;
    if(teleport.aiming||teleport.released||panelDragSource)Object.assign(filtered,{forward:0,strafe:0,turn:0,vertical:0});
    else navigation.smoothInput(filtered,input,dt);
   }
   const hands=focused?sources.map(source=>sampleHands(frame,ref,source,position(frame,source))).filter(hand=>hand.position):[];
   const rays=focused?sources.map(source=>targetRay(frame,source)).filter(Boolean):[];
   const handsOnly=sources.some(source=>source.hand)&&!sources.some(source=>!source.hand&&source.gamepad);
   if(focused&&!teleport.aiming&&!teleport.released&&callbacks.touch){
    const occupied=new Set([...touches.values()].map(state=>state.contact?.target));
    for(const hand of hands){
     const {id,tracked}=hand;
     const {tip,base,thumb}=hand;
     if(selecting.has(id)||directGrabs.has(id)||panelDragSource===id||!tip||!base||(tracked&&!thumb)||(!tracked&&id.gamepad?.buttons?.some((b,i)=>i<2&&b.pressed))){touches.delete(id);continue;}
     const previous=touches.get(id);
     const spread=!tracked?1:Math.hypot(tip.x-thumb.x,tip.y-thumb.y,tip.z-thumb.z);
     const contact=spread>.026?callbacks.touch(tip,base,previous?.contact,viewer.position):null;
     let cooldown=Math.max(0,(previous?.cooldown??0)-dt);
     if(contact){
      if(previous?.clear>=.055&&cooldown===0&&!occupied.has(contact.target)){
       callbacks.press?.(contact,viewer.position);
       cooldown=.16;
       if(!tracked)id.gamepad?.hapticActuators?.[0]?.pulse?.(.25,32)?.catch?.(()=>{});
      }
      occupied.add(contact.target);
     }
     touches.set(id,{contact,cooldown,clear:contact?0:(previous?.clear??0)+dt});
     hand.tip=tip;hand.onControl=Boolean(contact);
    }
    for(const id of touches.keys())if(!hands.some(hand=>hand.id===id))touches.delete(id);
   }else touches.clear();
   callbacks.frame(time,{hands,rays,handsOnly,viewer,viewerY:viewer.position.y,viewerYaw:navigation.heading(viewer.orientation),dt,
    teleportAim:teleport.aiming,teleportReleased:teleport.released,teleportRay,...filtered});
  });
  await output.xr.setSession(session);
  output.xr.setFoveation?.(0);
  callbacks.started();
 }catch(error){await exitVR();throw error;}
}
function createTeleportPreview(scene){
 const positions=new T.BufferAttribute(new Float32Array(25*3),3);
 positions.setUsage(T.DynamicDrawUsage);
 const geometry=new T.BufferGeometry();
 geometry.setAttribute("position",positions);
 const material=new T.LineBasicMaterial({color:"#65edff",toneMapped:false});
 const arc=new T.Line(geometry,material);
 arc.frustumCulled=false;
 const ring=new T.Mesh(new T.RingGeometry(.20,.245,32),new T.MeshBasicMaterial({color:"#65edff",toneMapped:false,side:T.DoubleSide}));
 ring.rotation.x=-Math.PI/2;
 arc.visible=ring.visible=false;scene.add(arc,ring);
 return preview=>{
  arc.visible=Boolean(preview);
  ring.visible=Boolean(preview?.target);
  if(!preview)return;
  material.color.set(preview.target?"#65edff":"#ff9778");
  preview.points.forEach(({x,y,z},i)=>positions.setXYZ(i,x,y,z));
  geometry.setDrawRange(0,preview.points.length);
  positions.needsUpdate=true;
  if(preview.target)ring.position.set(preview.target.x,.04,preview.target.z);
 };
}
function acquireRenderer(){
 if(!renderer){
  renderer=new T.WebGLRenderer({antialias:true,powerPreference:"high-performance"});
  const reduced=window.matchMedia("(pointer: coarse)").matches;
  renderer.setSize(reduced?768:960,reduced?456:570);
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.25;
 }
 return renderer;
}
function meshFor(color,faces,kind){
 const positions=[],uv=[];
 for(const face of faces){
  const vertices=face.points;
  const along=new T.Vector3(...vertices[1]).sub(new T.Vector3(...vertices[0]));
  const upward=new T.Vector3(...vertices[3]).sub(new T.Vector3(...vertices[0]));
  const w=along.length(),h=upward.length();
  const coordinates=[[0,0],[w,0],[w,h],[0,h]];
  for(const index of [0,1,2,0,2,3]){positions.push(...vertices[index]);uv.push(...coordinates[index]);}
 }
 const g=new T.BufferGeometry();
 g.setAttribute("position",new T.Float32BufferAttribute(positions,3));
 g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
 g.computeVertexNormals();
 const luminant=["#b9e5e4","#6bc5ad","#7ccca3","#57abc1"].includes(color);
 const material=new T.MeshStandardMaterial({color,map:luminant?null:surfaces[kind],side:T.DoubleSide,roughness:kind==="floor"?.48:kind==="brushed"?.62:.88,metalness:kind==="brushed"?.34:.10,bumpMap:bump,bumpScale:kind==="floor"?.005:.016,emissive:luminant?color:"#000000",emissiveIntensity:luminant?.8:0});
 return new T.Mesh(g,material);
}
async function mountAdvanced(data,onChange,onStage=()=>{}){
 const [{GLTFLoader},{createTrainingRackControls,createFacilityLightingControls},{createAdvancedEquipment}]=await Promise.all([
  import("./assets/GLTFLoader.js"),import("./training-rack-controls.js?v=steady-visuals"),import("./advanced-equipment.js?v=steady-visuals")
 ]);
 onStage("Loading the building and its textures…");
 const loader=new GLTFLoader();
 const [gltf,workstations,serviceKit]=await Promise.all([
  loader.loadAsync(new URL("./assets/wolfia-data-centre-interior.glb?v=access-entry",import.meta.url).href),
  loader.loadAsync(new URL("./assets/wolfia-operations.glb",import.meta.url).href),
  loader.loadAsync(new URL("./assets/wolfia-service-kit.glb",import.meta.url).href)
 ]);
 widenRackAisles(gltf.scene);
 onStage("Preparing the racks and equipment…");
 const controls=await createTrainingRackControls(gltf);
 const lighting=await createFacilityLightingControls(gltf);
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(55,960/570,.08,66);
 const rig=new T.Group(),eyePosition=new T.Vector3();
 rig.add(camera);scene.add(rig);
 scene.background=new T.Color("#829bb1");
 const ambient=new T.HemisphereLight("#e2f0ff","#586780",.68);
 scene.add(gltf.scene,ambient);
 const daylight=new T.DirectionalLight("#e7f0ff",.22);
 daylight.position.set(-7,9,4);scene.add(daylight);
 const accents=new Map([
  ["Facility | Polished concrete",["#a2b0c3",.70]],
  ["Facility Finish | Honed concrete slab",["#bac7d5",.76]],
  ["Facility Finish | Honed concrete slab variation",["#b8c8db",.72]],
  ["Facility Finish | Tile joint",["#5e738d",.90]]
 ]);
 const output=acquireRenderer();
 const filteredTextures=new Set();
 const anisotropy=Math.min(4,output.capabilities?.getMaxAnisotropy?.()||1);
 gltf.scene.traverse(object=>{
  for(const material of Array.isArray(object.material)?object.material:[object.material]){
   const style=material&&accents.get(material.name);
   if(style&&material.color){material.color.set(style[0]);material.roughness=style[1];}
   if(material?.name.includes("Perforated Door Screen")){
    material.polygonOffset=true;
    material.polygonOffsetFactor=-1;
    material.polygonOffsetUnits=-1;
   }
   const texture=material?.map;
   if(texture&&!filteredTextures.has(texture)){
    filteredTextures.add(texture);
    texture.magFilter=T.LinearFilter;
    texture.minFilter=T.LinearMipmapLinearFilter;
    texture.generateMipmaps=true;
    texture.anisotropy=anisotropy;
    texture.needsUpdate=true;
   }
  }
 });
 const torch=new T.SpotLight("#edfaff",0,12,.32,.6,1.5);
 scene.add(torch,torch.target);
 const panel=createSpatialPanel(scene),showTeleport=createTeleportPreview(scene),raycaster=new T.Raycaster();
 const previousSize=output.getSize(new T.Vector2());
 if(!output.xr.isPresenting&&!window.matchMedia("(pointer: coarse)").matches)output.setSize(1280,760,false);
 const equipment=createAdvancedEquipment(scene,controls,lighting,data,onChange,workstations.scene,serviceKit.scene);
 const handModels=createHands(rig,loader,disposeMeshes);
 const handsReady=navigator.xr?handModels.preload():Promise.resolve();
 const handDots=Array.from({length:2},()=>{
  const dot=new T.Mesh(new T.SphereGeometry(.017,8,6),new T.MeshBasicMaterial({color:"#69e5ec"}));
  dot.visible=false;scene.add(dot);return dot;
 });
 let exterior,exteriorLighting,exteriorPending,exteriorNear=false,disposed=false,nextExteriorTry=0;
 function disposeMeshes(root){
  const geometries=new Set(),materials=new Set(),textures=new Set();
  root.traverse(object=>{
   if(object.geometry)geometries.add(object.geometry);
   for(const material of Array.isArray(object.material)?object.material:[object.material]){
    if(!material)continue;
    materials.add(material);
    for(const value of Object.values(material))if(value?.isTexture)textures.add(value);
   }
  });
  geometries.forEach(geometry=>geometry.dispose());
  materials.forEach(material=>material.dispose());
  textures.forEach(texture=>{texture.dispose();texture.source.data?.close?.();});
 }
 function updateExterior(pose){
  exteriorNear=pose.x<(exteriorNear?-12.6:-14)||pose.x>(exteriorNear?15.5:17)||Math.abs(pose.z)>(exteriorNear?7.5:8.4);
  const approaching=pose.x< -12||pose.x>15||Math.abs(pose.z)>7.3;
  const now=performance.now();
  if(exterior){
   exterior.visible=exteriorNear;
   if(exteriorNear)for(const name of exteriorLighting.names){
    const on=equipment.circuitOn(name);
    if(exterior.userData[name]!==on){
     exteriorLighting.setCircuit(name,Number(on));
     exterior.userData[name]=on;
    }
   }
   return;
  }
  if(!approaching||exteriorPending||now<nextExteriorTry)return;
  exteriorPending=loader.loadAsync(new URL("./assets/wolfia-data-centre-exterior.glb",import.meta.url).href)
   .then(async gltf=>{
    try{
     const controls=await createFacilityLightingControls(gltf);
     if(disposed){disposeMeshes(gltf.scene);return;}
     exterior=gltf.scene;exteriorLighting=controls;exterior.visible=exteriorNear;scene.add(exterior);
    }catch(error){disposeMeshes(gltf.scene);throw error;}
   }).catch(error=>{
    nextExteriorTry=performance.now()+10000;
    console.warn("Exterior is temporarily unavailable",error);
   }).finally(()=>{exteriorPending=null;});
 }
 const fixedLights=[
  ["GPU Hall",-8.5,3.4,58,13],["GPU Hall",.8,-3.6,57,13],["GPU Hall",9.4,3.1,54,13],
  ["Power room",17.5,4.6,36,6],["Cooling plant",17.5,-4.5,36,6],["Reception",-17.6,7.3,24,6],
  ["Controlled Access",-13.5,6.55,18,4]
 ].map(([zone,x,z,intensity,range])=>{
  const nominal=intensity*.69;
  const light=new T.PointLight("#e7f3ff",equipment.circuitOn(zone)?nominal:0,range,1.8);
  light.position.set(x,2.94,z);
  scene.add(light);
  return {light,zone,nominal};
 });
 function updateLights(dt){
  const blend=1-Math.exp(-14*dt);
  for(const {light,zone,nominal} of fixedLights){
   const target=equipment.circuitOn(zone)?nominal:0;
   const change=target-light.intensity;
   if(change)light.intensity=Math.abs(change)<.02?target:light.intensity+change*blend;
  }
 }
 const tutorTarget=new T.Mesh(new T.SphereGeometry(.36,8,6),new T.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false}));
 scene.add(tutorTarget);
 const accessData=data.access??={};
 const nodes=gltf.parser.json.nodes;
 const facilityDoorSpecs=nodes.map((node,index)=>({node,index})).filter(({node})=>node.name?.includes("Glazed End Door")||node.name==="Access | Glazed Sliding Barrier");
 const doors=await Promise.all(facilityDoorSpecs.map(async ({node,index})=>{
  const object=await gltf.parser.getDependency("node",index);
  const barrier=node.name.startsWith("Access");
  const x=barrier?-12.1:object.position.x,z=barrier?6.64:object.position.z-.38;
  const label=barrier?"Access barrier":node.name.replace(" | Glazed End Door "," containment door ");
  return {object,x,z,label,barrier,atRest:object.position.z,rotation:node.extras?.["Runtime Open Radians"],open:accessData[label]??!barrier,amount:Number(accessData[label]??!barrier)};
 }));
 const gate=doors.find(door=>door.barrier);
 equipment.setAccessOpen(Boolean(gate?.open));
 // Transparent glass must still accept rays from both sides.
 if(gate){
  const surface=new T.Mesh(new T.BoxGeometry(.104,2.39,1.89),new T.MeshBasicMaterial({colorWrite:false,depthWrite:false,side:T.DoubleSide}));
  surface.position.set(gate.x,1.21,gate.z);
  gate.object.add(surface);
 }
 function touchGate(tip,base,pose,previous){
  if(!gate||!tip||!base||Math.abs(gate.amount-Number(gate.open))>.01)return null;
  const p=navigation.viewerFloor(pose,tip),b=navigation.viewerFloor(pose,base);
  const y=tip.y+(pose.xrHeight??0),z=gate.z-1.7*gate.amount;
  if(y<.12||y>2.4||Math.abs(p.z-z)>.94)return null;
  if(Math.abs(p.x-gate.x)>(previous?.target===gate ? .13 : .067)||Math.abs(b.x-gate.x)<Math.abs(p.x-gate.x))return null;
  return {target:gate,gate};
 }
 const alertIndex=nodes.findIndex(node=>node.name==="NOC | Alert Beacons");
 const alertMeshes=alertIndex<0?null:await gltf.parser.getDependency("node",alertIndex);
 const alertMaterials=new Set();
 alertMeshes?.traverse(object=>{
  for(const material of Array.isArray(object.material)?object.material:[object.material])if(material?.emissive)alertMaterials.add(material);
 });
 let alertOn=null;
 function toggleFacilityDoor(door,pose){
  if(!door||Math.hypot(pose.x-door.x,pose.z-door.z)>2.5)return false;
  door.open=!door.open;accessData[door.label]=door.open;
  if(door.barrier)equipment.setAccessOpen(door.open);
  onChange();return true;
 }
 function drawDoors(dt){
  for(const door of doors){
   const target=Number(door.open),gap=target-door.amount;
   door.amount+=Math.sign(gap)*Math.min(Math.abs(gap),dt*2.6);
   if(door.barrier)door.object.position.z=door.atRest-1.7*door.amount;
   else door.object.rotation.y=door.rotation*door.amount;
  }
 }
 const pickables=[...equipment.pickables,...doors.map(door=>door.object),tutorTarget];
 const rawBounds=widenedRackBounds(gltf.parser.json.nodes.find(node=>node.extras?.["Collision Bounds Y Up"])?.extras["Collision Bounds Y Up"]??[]);
 const bounds=[[-10.13,-9.47,1.26,2.74],[-9.94,-9.32,-3.12,-2.38]],labelObstacles=[];
 for(let i=0;i+5<rawBounds.length;i+=6){
  const [left,bottom,near,right,top,far]=rawBounds.slice(i,i+6);
  if(top>.2&&bottom<1.75)bounds.push([left,right,near,far]);
  if(top>.2&&bottom<3.5)labelObstacles.push(new T.Box3(new T.Vector3(left,bottom,near),new T.Vector3(right,top,far)));
 }
 const direction=new T.Vector3(),rotation=new T.Quaternion();
 const handRotation=new T.Quaternion(),trainerPoint=new T.Vector3();
 const trainerPose={...entry.trainer,x:-6.77,z:5.66,yaw:0,speed:0};
 const guideAnchor=new T.Vector3(),guideProjection=new T.Vector3();
 const guideHalo=new T.Group();
 for(const [inner,outer,opacity] of [[.35,.48,.045],[.35,.40,.19],[.337,.358,.88],[.393,.403,.47]]){
  const halo=new T.Mesh(new T.RingGeometry(inner,outer,56),new T.MeshBasicMaterial({
   color:"#46eafb",transparent:true,opacity,depthWrite:false,toneMapped:false,side:T.DoubleSide,blending:opacity>.4?T.NormalBlending:T.AdditiveBlending
  }));
  halo.rotation.x=-Math.PI/2;guideHalo.add(halo);
 }
 scene.add(guideHalo);
 const beacon=new T.Mesh(new T.RingGeometry(.24,.34,32),new T.MeshBasicMaterial({color:"#74ecdb",side:T.DoubleSide}));
 beacon.rotation.x=-Math.PI/2;beacon.visible=false;scene.add(beacon);
 let demonstration=null,locate=null,followRoute=null,nextFollow=0;
 const labelRay=new T.Ray(),labelHit=new T.Vector3();
 function clearLabel(point){
  const length=labelRay.direction.copy(point).sub(eyePosition).length();
  labelRay.origin.copy(eyePosition);
  labelRay.direction.divideScalar(length||1);
  return !labelObstacles.some(box=>labelRay.intersectBox(box,labelHit)&&labelHit.distanceToSquared(eyePosition)<(length-.045)**2);
 }
 function canWalk(x,z){return x>-21&&x<21&&z>-9.7&&z<9.7&&!bounds.some(([l,r,n,f])=>x>l-.19&&x<r+.19&&z>n-.19&&z<f+.19)&&!doors.some(door=>door.amount<.8&&Math.abs(x-door.x)<.24&&Math.abs(z-door.z)<(door.barrier?1.15:.53));}
 function pick(pose){
  raycaster.camera=camera;
  const hit=raycaster.intersectObjects(pickables,true).find(({object,distance})=>{
   if(distance>3||(!object.isMesh&&!object.isSprite))return false;
   for(let node=object;node;node=node.parent)if(!node.visible)return false;
   return true;
  });
  if(hit){
   if(hit.object===tutorTarget)return {tutor:true};
   for(let node=hit.object;node;node=node.parent){
    const door=doors.find(item=>item.object===node);
    if(door)return toggleFacilityDoor(door,pose)?{facilityDoor:door}:{doorTooFar:true};
   }
   return useEquipment(hit.object,pose);
  }
 }
 function useEquipment(object,pose){
  const selection=equipment.pick(object,pose);
  if(selection?.accessReader){
   const access=doors.find(door=>door.barrier);
   if(access)return toggleFacilityDoor(access,pose)?{facilityDoor:access}:{doorTooFar:true};
  }
  return selection;
 }
 function rackStands(station,side=1){
  const root=station.rack.root;
  return [1.13,.93,1.42].flatMap(depth=>[0,.36,-.36,.58,-.58].map(offset=>{
   const point=root.localToWorld(new T.Vector3(offset,0,depth*side));
   return [point.x,point.z];
  })).filter(([x,z])=>canWalk(x,z));
 }
 function marker(id){
  const station=equipment.stations.find(item=>item.id===id);
  if(!station)return;
  const spot=rackStands(station)[0];
  if(spot)setMarker(id,...spot);
 }
 function setMarker(id,x,z){
  locate={id,x,z};beacon.position.set(x,.027,z);beacon.visible=true;
 }
 function startWalk(target,point,pose,speak,watch=null,onAbort){
  const [x,z]=target.stand;
  const goal={x,z};
  const route=walkingRoute(trainerPose,goal,canWalk);
  if(!route||!walkingRoute(pose,goal,canWalk))return false;
  setMarker(target.name,x,z);
  demonstration={goal,route,point,speak,watch,onAbort,settled:0,aimTime:0,said:false,stalled:0,elapsed:0,replanned:false,leadStart:1.35};
  followRoute=null;nextFollow=0;
  return true;
 }
 function abortWalk(reason){
  const onAbort=demonstration?.onAbort;
  mounted.cancelGuide();onAbort?.(reason);
 }
 onStage("Loading Mr Jide and his animation rig…");
 const actors=new WorldCast(scene);
 const trainer=actors.add(DataInstructor);
 const mounted={
  equipment,canWalk,marker,doors,toggleFacilityDoor,useEquipment,
  actors,actor:trainer,get instructorPosition(){return {x:trainerPose.x,z:trainerPose.z};},
  canTeleport(x,z,landing){return !equipment.teleportBlocked&&canWalk(x,z)&&(!landing||Math.hypot(x-trainerPose.x,z-trainerPose.z)>.72);},
  get locate(){return locate;},
  projectTutor(){
   guideAnchor.set(trainerPose.x,1.43-trainer.drop,trainerPose.z);
   guideProjection.copy(guideAnchor).project(camera);
   if(Math.abs(guideProjection.x)>.65||Math.abs(guideProjection.y)>.78||guideProjection.z<=-1||guideProjection.z>=1||!clearLabel(guideAnchor))return null;
   return {x:(guideProjection.x*.5+.5)*100,y:(.5-guideProjection.y*.5)*100};
  },
  get guiding(){return Boolean(demonstration&&!demonstration.said);},
  cancelGuide(){demonstration=null;followRoute=null;locate=null;beacon.visible=false;},
  markKit(){
   if(equipment.carrying)return false;
   setMarker("Inspection kit",equipment.kit.x,equipment.kit.z);
   return true;
  },
  visit(stop,pose,speak,invalid,onAbort){
   if(stop.id==="kit-stop"){
    if(equipment.carrying)return false;
    const {x,z}=equipment.kit;
    const stand=[[x-.73,z],[x+.73,z],[x,z-.73],[x,z+.73]].find(([px,pz])=>canWalk(px,pz));
    if(!stand)return false;
    const moved=()=>equipment.carrying||Math.hypot(equipment.kit.x-x,equipment.kit.z-z)>.035;
    const started=startWalk({...stop,stand},()=>equipment.kitPoint(trainerPoint),pose,speak,{moved,invalid,handoff:stop.handoff},onAbort);
    if(started)setMarker("Inspection kit",x,z);
    return started;
   }
   return startWalk(stop,()=>trainerPoint.set(stop.pointX??stop.x,stop.height,stop.z),pose,speak,null,onAbort);
  },
  demonstrate(id,name,pose,speak,onAbort){
   const rack=equipment.stations.find(item=>item.id===id);
   const part=rack?.parts.find(item=>item.name===name);
   if(!part)return false;
   const rear=/\brear\b/i.test(part.name),side=rear?-1:1;
   const root=rack.rack.root;
   const aimPoint=()=>{
    if(part.door)return root.localToWorld(trainerPoint.set(0,1.2,side*.45));
    root.worldToLocal(part.node.getWorldPosition(trainerPoint));
    trainerPoint.z=side*Math.max(.46,side*trainerPoint.z+.37);
    return root.localToWorld(trainerPoint);
   };
   const target={name:id+" "+part.label};
   for(const stand of rackStands(rack,side)){
    if(startWalk({...target,stand},aimPoint,pose,speak,null,onAbort))return true;
   }
   return false;
  },
  advanceGuide(dt,pose,assist,xr){
   const current=demonstration;
   if(!dt)return;
   const player=xr?navigation.viewerFloor(pose,xr.viewer?.position):pose;
   const gap=Math.hypot(player.x-trainerPose.x,player.z-trainerPose.z);
   if(!current||current.said){
    if(!current&&gap<.64){
     const yieldSpot=chooseYieldSpot(trainerPose,player,canWalk);
     if(yieldSpot)stepAround(trainerPose,yieldSpot,dt*.95,canWalk,player);
    }
    return;
   }
   if(current.watch?.moved())return;
   const waiting=Boolean(xr&&!assist&&gap>6.4&&current.leadStart<=0);
   if(waiting){current.stalled=0;return;}
   if(current.route.length||!xr)current.elapsed+=dt;
   if(current.elapsed>55){abortWalk("The walk timed out. Ask me to guide you again, or read the briefing in Training.");return;}
   const before={x:trainerPose.x,z:trainerPose.z,px:pose.x,pz:pose.z};
   const route=current.route;
   if(route.length&&(gap<(xr?6.4:4.4)||(xr&&current.leadStart>0))){
    const next=route[0],onFinalStep=route.length===1&&Math.hypot(next.x-player.x,next.z-player.z)<.55;
    current.leadStart-=dt;
    if(onFinalStep&&Math.hypot(trainerPose.x-next.x,trainerPose.z-next.z)<1.12)route.shift();
    else if(stepAround(trainerPose,next,dt*1.77,canWalk,player))route.shift();
   }
   if(assist&&gap>=1.42){
    nextFollow-=dt;
    if(nextFollow<=0){followRoute=walkingRoute(player,trainerPose,canWalk);nextFollow=.55;}
    const target=followRoute?.[0];
    if(target){
     const dx=target.x-player.x,dz=target.z-player.z;
     if(!xr&&Math.hypot(dx,dz)>.04)pose.yaw=Math.atan2(dx,-dz);
     const {x,z}=player;
     if(stepAround(player,target,Math.min(dt*(xr?1.25:2.34),gap-1.36),canWalk))followRoute.shift();
     if(xr){pose.x+=player.x-x;pose.z+=player.z-z;}
    }
   }
   if(!route.length&&(xr||Math.hypot(pose.x-trainerPose.x,pose.z-trainerPose.z)<2.5)){current.stalled=0;return;}
   const progress=Math.hypot(trainerPose.x-before.x,trainerPose.z-before.z)+Math.hypot(pose.x-before.px,pose.z-before.pz);
   current.stalled=progress>.001?0:current.stalled+dt;
   if((assist||xr)&&current.stalled>2.4&&!current.replanned){
    current.replanned=true;
    const retry=walkingRoute(trainerPose,current.goal,canWalk);
    if(retry)current.route=retry;
    nextFollow=0;
   }
   if(current.stalled>(assist?6:xr?12:24)){
    abortWalk(assist?"The path is blocked. Open the door or move clear and try the walk again.":"The walk paused while waiting for you. Ask me to guide you again, or read the briefing.");
   }
  },
  draw(ctx,pose,dt,xr,model,face,listener){
   const vr=Boolean(xr);
   placeViewer(camera,rig,pose,xr,pose.eye??1.65);
   camera.getWorldPosition(eyePosition);
   const viewer=xr?navigation.viewerFloor(pose,xr.viewer?.position):pose;
   updateExterior(viewer);updateLights(dt);
   controls.update(eyePosition,vr);equipment.update(dt,pose,xr?.hands,camera,clearLabel,viewer);drawDoors(dt);
   const tracked=xr?.hands??[];
   handModels.update(tracked,dt);
   handDots.forEach((dot,i)=>{
    const hand=tracked[i],point=hand?.tip??hand?.position;
    dot.visible=Boolean(point)&&(!hand.hasMesh||hand.onControl);
    dot.scale.setScalar(hand?.hasMesh?.49:1);
    if(point){
     dot.position.set(point.x,point.y,point.z).applyAxisAngle(T.Object3D.DEFAULT_UP,-pose.yaw).add(rig.position);
     dot.material.color.set(hand.onControl?"#7bffbc":"#69e5ec");
    }
   });
   const alarming=Boolean(data.practice?.incident&&!data.practice.incident.verified);
   if(alarming!==alertOn){
    alertOn=alarming;
    for(const material of alertMaterials)material.emissiveIntensity=alarming?.82:0;
   }
   torch.intensity=equipment.torch?42:0;
   torch.position.copy(eyePosition);
   torch.target.position.copy(eyePosition).add(camera.getWorldDirection(direction));
   if(demonstration?.watch?.moved()&&!(demonstration.said&&demonstration.watch.handoff)){
    const invalid=demonstration.watch.invalid;
    mounted.cancelGuide();
    invalid?.();
   }
   if(demonstration?.said&&!demonstration.speaking?.())demonstration=null;
   const atStop=demonstration&&!demonstration.route.length&&(demonstration.said||Math.hypot(viewer.x-trainerPose.x,viewer.z-trainerPose.z)<2.5);
   const point=atStop?demonstration.point():null;
   tutorTarget.position.set(trainerPose.x,1.39-trainer.drop,trainerPose.z);
   guideHalo.position.set(trainerPose.x,.028,trainerPose.z);
   trainer.update(dt,{...trainerPose,viewer,point,speaking:Boolean(model?.trainerSpeaking),gesture:model?.trainerGesture,face,listener,eyeHeight:eyePosition.y});
   if(atStop&&point&&!demonstration.said){
    demonstration.aimTime+=dt;
    demonstration.settled=trainer.pointReady?demonstration.settled+dt:0;
    if(demonstration.settled>.18){
     const current=demonstration;
     current.said=true;
     current.speaking=current.speak();
    }else if(demonstration.aimTime>3.2){
     const current=demonstration;
     demonstration=null;
     current.speak();
    }
   }
   showTeleport(xr?.teleportPreview);
   panel.draw(pose,vr?model:null,xr?.rays??[],xr?.viewerY??1.65,xr);
   output.render(scene,camera);
   if(!vr)ctx.drawImage(output.domElement,0,0,ctx.canvas.width,ctx.canvas.height);
  },
  selectScreen(pose,x=0,y=0){raycaster.setFromCamera({x,y},camera);return pick(pose);},
  touchPanel(tip,base,previous){return panel.touch(tip,base,previous);},
  touchGate,
  beginPanelDrag(source,ray){return panel.beginDrag(source,ray);},
  endPanelDrag(source,ray){panel.endDrag(source,ray);},
  selectVR(ray,pose,viewer){
   if(!ray)return null;
   const hit=panel.click(ray);if(hit)return hit;
   const {position,orientation}=ray;
   rotation.setFromAxisAngle(T.Object3D.DEFAULT_UP,-pose.yaw);
   raycaster.ray.origin.set(position.x,position.y,position.z).applyQuaternion(rotation);
   raycaster.ray.origin.x+=pose.x;raycaster.ray.origin.z+=pose.z;raycaster.ray.origin.y+=pose.xrHeight??0;
   handRotation.set(orientation.x,orientation.y,orientation.z,orientation.w);
   direction.set(0,0,-1).applyQuaternion(handRotation).applyQuaternion(rotation);
   raycaster.ray.direction.copy(direction);
   return pick({...pose,...navigation.viewerFloor(pose,viewer)});
  },
  dispose(){
   disposed=true;handModels.dispose();actors.dispose();panel.dispose();
   if(!output.xr.isPresenting)output.setSize(previousSize.x,previousSize.y,false);
   disposeMeshes(scene);
  }
 };
 try{
  await Promise.all([trainer.whenReady(),handsReady]);
  if(navigator.xr&&output.compileAsync)await output.compileAsync(scene,camera).catch(error=>console.warn("XR warmup skipped",error));
  return mounted;
 }catch(error){
  mounted.dispose();
  throw error;
 }
}
function mount(faces, world, npcPosition, courtLandmarks=[]){
 const output=acquireRenderer(), scene=new T.Scene(), camera=new T.PerspectiveCamera(49.8,960/570,.16,45);
 const rig=new T.Group();
 rig.add(camera);scene.add(rig);
 scene.background=new T.Color("#172c37");scene.fog=new T.FogExp2(world==="data"?"#142632":"#292a2e",.036);
 const ambient=new T.HemisphereLight("#ddeeff","#524940",2.0);scene.add(ambient);
 const court=world==="law";
 const courtPost=court?createCourtPost(output):null;
 if(court)lightCourt(scene,ambient);
 const fixtures=[],fixtureMaterials=[];
 const keyed=new Map();
 for(const face of faces){if(face.meshBay||face.opsPlaceholder||face.upperRoomPlaceholder)continue;const kind=surfaceKind(face),key=face.color+" "+kind;if(!keyed.has(key))keyed.set(key,[]);keyed.get(key).push(face);}
 for(const [key,group] of keyed){
  const [color,kind]=key.split(" "),mesh=meshFor(color,group,kind);
  if(color==="#b9e5e4")fixtureMaterials.push(mesh.material);scene.add(mesh);
 }
 let environmentReady=world!=="law",disposed=false;
 const courtLabels=[];
 if(court){
  const asset=new URL("./assets/courtroom.glb?v=counsel-tables",import.meta.url).href;
  import("./assets/GLTFLoader.js").then(async ({GLTFLoader})=>{
   const loader=new GLTFLoader();
   const [courtFile,crest]=await Promise.all([loader.loadAsync(asset),loader.loadAsync(new URL("./assets/nigeria-relief.glb",import.meta.url).href).catch(()=>null)]);
   const model=courtFile.scene;closeEntrance(model);
   if(crest){
    // The old emblem shares primitives with flags and lettering. Keep those triangles.
    const props=model.getObjectByName("PROP_Court");
    props?.traverse(mesh=>{
     if(!mesh.isMesh||!["Gold lettering","Heraldic red","Nigeria green","Flag ivory","Charcoal electronics"].includes(mesh.material.name))return;
     const g=mesh.geometry,index=g.index,p=g.attributes.position;
     if(!index)return;
     const keep=[];
     for(let i=0;i<index.count;i+=3){
      const triangle=[index.getX(i),index.getX(i+1),index.getX(i+2)];
      if(!triangle.every(v=>Math.abs(p.getX(v))<1.16&&p.getZ(v)<-18.5&&p.getY(v)>2.73&&p.getY(v)<4.34))keep.push(...triangle);
     }
     if(!keep.length)mesh.visible=false;
     else if(keep.length!==index.count)g.setIndex(keep);
    });
    const relief=crest.scene;
    relief.name="Nigerian national emblem";
    relief.scale.setScalar(.81);relief.position.set(0,3.36,-18.68);
    relief.traverse(mesh=>{
     if(!mesh.isMesh)return;
     mesh.geometry.computeVertexNormals();
     mesh.material.color.setScalar(.63);mesh.material.userData.ownedTexture=mesh.material.map;
     mesh.material.map.anisotropy=4;
    });
    model.add(relief);
   }
   if(disposed){model.traverse(item=>{item.geometry?.dispose();for(const mat of [].concat(item.material??[]))mat.dispose();});return;}
   model.scale.setScalar(.75);model.position.z=7;finishCourtMaterials(model);scene.add(model);
   for(const {title,at:[x,y,z]} of courtLandmarks) {
    const tag=createCallout(scene,{title,x:title==="Judge’s bench"?-1.28:x,y,z,width:1.19,lead:.31,theme:"court"});
    courtLabels.push(tag);
   }
   environmentReady=true;
  }).catch(error=>console.error("Abuja courtroom could not load",error));
 }
 const upperRoom=world==="bible"?buildUpperRoom(T,scene):null;
 const racks=world==="data"?[-1,1].map(side=>buildRack(T,side,surfaces)):[];
 racks.forEach(({rack})=>scene.add(rack));
 const hardwareById=new Map(racks.flatMap((rig,station)=>rig.componentIds.map((id,part)=>[id,{rig,station,part}])));
 const facilities=world==="data"?addFacilities(T,scene,surfaces):null;
 const architecture=world==="data"?addHallLighting(scene):null;
 if(world==="data")addAisleCabling(scene);
 for(const z of court?[]:[-6,-2,2,6]){
  const light=new T.PointLight(world==="data"?"#b1ddff":"#ffe3c6",34,12,2);
  light.position.set(0,3.7,z);scene.add(light);fixtures.push(light);
 }
 const fill=new T.DirectionalLight("#fff2df",1.35);fill.position.set(1,4,6);if(!court)scene.add(fill);
 const glow=new T.PointLight("#ff6525",0,8,2);scene.add(glow);
 const flashlight=new T.SpotLight("#e7f1ff",0,12,.32,.6,1.5);scene.add(flashlight,flashlight.target);
 const egress=new T.PointLight("#5da6a2",3.2,8,2);egress.position.set(0,2.65,-7.36);
 if(facilities)scene.add(egress);
 let hearing=null,clerk=null,entry=null;
 function beginEntry(done){
  entry={time:0,done,caption:"Prepare for court"};
  try{
   const ac=window.courtKnocks??=new AudioContext();
   ac.resume().catch(()=>{});
   const buffer=ac.createBuffer(1,Math.ceil(ac.sampleRate*.28),ac.sampleRate),samples=buffer.getChannelData(0);
   for(let i=0;i<samples.length;i++){
    const t=i/ac.sampleRate;
    samples[i]=.45*Math.exp(-21*t)*(Math.sin(816*t)+.48*Math.sin(1543*t))+.28*Math.exp(-82*t)*(Math.random()*2-1);
   }
   entry.knock=()=>{const hit=ac.createBufferSource();hit.buffer=buffer;hit.connect(ac.destination);hit.start()};
  }catch{}
 }
 function finishEntry(){
  const old=entry;entry=null;old?.done?.();
 }
 const actors=new WorldCast(scene);
 const trainer=world==="data"?addTrainer(scene):court?actors.add(CourtActor):null;
 function partner(id="counsel"){
  return actors.members.get(id)??actors.add(CourtActor,{id,name:id==="respondent"?"Respondent counsel":"Claimant counsel",world:"law-"+id});
 }
 const controllerMarkers=Array.from({length:2},()=>{
  const marker=new T.Mesh(new T.SphereGeometry(.045,10,7),new T.MeshBasicMaterial({color:"#6ee8ff"}));
  marker.visible=false;scene.add(marker);return marker;
 });
 let roomLevel=1;
 const spatialPanel=createSpatialPanel(scene);
 const showTeleport=createTeleportPreview(scene);
 const shadow=new T.Mesh(new T.CircleGeometry(.43,32),new T.MeshBasicMaterial({color:"#101416",transparent:true,opacity:.32,depthWrite:false}));
 shadow.rotation.x=-Math.PI/2;shadow.scale.y=.68;shadow.position.set(npcPosition[0],.013,npcPosition[1]);if(world!=="law")scene.add(shadow);
 return {actors,trainer,partner,beginEntry,finishEntry,setHearing(value){hearing=value;if(!value)entry=null},get hearingStage(){return entry?.caption||hearing?.label||(clerk?"Court in session":"")},get environmentReady(){return environmentReady&&(world!=="law"||Boolean(trainer?.ready));},get trainerPointReady(){return Boolean(trainer?.pointReady);},get trainerReady(){return Boolean(trainer?.ready);},draw(ctx,pose,alarm,guide=npcPosition,equipment=null,room=null,hudLines=null,trainerState=null,dt=0,hands=[],rays=[],viewerY=1.65,upperRoomCue=null,xr=null){
   const vr=inVR();
   placeViewer(camera,rig,pose,xr,1.65);
   controllerMarkers.forEach((marker,i)=>{
    const hand=hands[i];marker.visible=vr&&Boolean(hand);if(hand)marker.position.set(hand.x,hand.y,hand.z);
   });
   if(facilities){
    roomLevel+=((room?.lights===false?0:1)-roomLevel)*.16;
    ambient.intensity=.19+1.28*roomLevel;fill.intensity=.07+1.12*roomLevel;
    architecture.setLevel(roomLevel);
    fixtures.forEach(light=>{light.intensity=34*roomLevel;});
    fixtureMaterials.forEach(material=>{material.emissiveIntensity=.8*roomLevel;});
    flashlight.intensity=room?.flashlight?22:0;
    camera.getWorldPosition(flashlight.position);flashlight.target.position.copy(flashlight.position).add(camera.getWorldDirection(new T.Vector3()).multiplyScalar(8));
    facilities.update(room,camera);
   }
   if(alarm){glow.position.set(alarm.x,2.3,alarm.z);glow.intensity=alarm.strength;}else{glow.intensity=0;}
   const sitting=court&&trainerState&&(hearing||trainerState.inCourt||actors.dialogue);
   const box=court&&(trainerState?.witnessBox||hearing?.witness);
   const bench={x:0,z:-6.51},bar={x:0,z:-.6};
   if(box)partner("witness");
   if(sitting){
    partner("judge");partner("counsel");partner("respondent");
    if(!clerk){
     const start={x:trainerState.x,z:trainerState.z};
     const waypoints=trainerState.deskRoute(start);
     clerk={...start,waypoints,back:[],home:start};
    }
   }
   if(!sitting)entry=null;
   if(entry){
    const before=entry.time;
    if(["judge","counsel","respondent"].every(id=>actors.members.get(id)?.ready))entry.time+=Math.min(.08,dt);
    for(const hit of [.85,1.26,1.67])if(before<hit&&entry.time>=hit)entry.knock?.();
    entry.caption=entry.time<.85?"Prepare for court":entry.time<2.45?"All rise":entry.time<6.8?"Remain standing for the judge":"Please be seated";
    if(entry.time>=7.9)finishEntry();
   }
   const time=entry?.time??99;
   if(clerk&&trainerState){
    if(!sitting&&!clerk.returning){
     clerk.returning=true;clerk.wait=.5;
     clerk.waypoints=clerk.back.reverse().concat(clerk.home);
    }
    if(sitting&&clerk.returning){
     clerk.returning=false;clerk.back=[];clerk.waypoints=trainerState.deskRoute(clerk);
    }
    const goal=clerk.waypoints[0];
    if(clerk.wait>0)clerk.wait-=dt;
    else if(goal){
     const dx=goal.x-clerk.x,dz=goal.z-clerk.z,d=Math.hypot(dx,dz),f=Math.min(1,dt*1.52/(d||1));
     clerk.x+=dx*f;clerk.z+=dz*f;
     if(d<.035){clerk.waypoints.shift();if(!clerk.returning)clerk.back.push(goal)}
    }
    trainer.update(dt,{...trainerState,x:clerk.x,z:clerk.z,viewer:bar,seated:!!sitting&&!goal&&time>=6.8,gesture:"idle",point:null});
    if(!sitting&&!goal)clerk=null;
   }else trainer?.update(dt,trainerState);
   for(const actor of actors.members.values()){
    if(actor===trainer)continue;
    let state=null;
    if(actor.id==="witness"&&box)state={x:3.46,z:-1.97,viewer:bar};
    if(sitting&&actor.id==="judge"&&time>=2.45){
     const walk=Math.min(1,(time-2.45)/3.05);
     state={x:-3.33*(1-walk),z:-6.51-.35*(1-walk),viewer:bar,seated:time>=5.95,floorY:.45,gesture:"idle"};
    }
    if(sitting&&["counsel","respondent"].includes(actor.id)){
     const side=actor.id==="counsel"?1:-1;
     const seated=time<1.03||(time>=6.8&&(entry||!(hearing?.label==="Appearance"||trainerState.announcing||actors.dialogue)));state={x:side*1.27,z:seated?.71:.95,viewer:bench,seated:Boolean(seated),gesture:actor.audio?.speaking?"explain":"idle"};
    }
    actor.update(dt,state);
   }
   upperRoom?.update(upperRoomCue,dt);
   shadow.visible=world!=="data"||Boolean(trainerState);
   if(!Array.isArray(guide))shadow.position.set(guide.x,.013,guide.z);
   racks.forEach((rig,index)=>rig.update(Boolean(equipment?.open&&equipment.station===index),equipment?.part,equipment?.pulled,dt,equipment?.identify&&equipment.station===index,equipment?.station===index?equipment.gripTravel:null));
   if(courtLabels.length){
    camera.updateMatrixWorld();
    const occupied=[];
    for(const label of courtLabels){
     const {x,z}=label.root.position;
     const dx=x-pose.x,dz=z-pose.z;
     label.root.visible=false;
     if(Math.hypot(dx,dz)<7&&dx*Math.sin(pose.yaw)-dz*Math.cos(pose.yaw)>0)label.place(camera,occupied,()=>true);
    }
   }
   showTeleport(xr?.teleportPreview);
   spatialPanel.draw(pose,vr?hudLines:null,rays,viewerY,xr);
   if(court){
    const exposure=output.toneMappingExposure;
    output.toneMappingExposure=1.05;
    try{if(courtPost&&!vr)courtPost.render(scene,camera);else output.render(scene,camera);}
    finally{output.toneMappingExposure=exposure;}
   }else output.render(scene,camera);
   if(!inVR())ctx.drawImage(output.domElement,0,0,ctx.canvas.width,ctx.canvas.height);
 },selectVR(ray){return spatialPanel.click(ray);},
 courtHit(pose,x,y,ray){
  if(!court)return null;
  const caster=new T.Raycaster();
  if(ray){
   const yaw=new T.Quaternion().setFromAxisAngle(T.Object3D.DEFAULT_UP,-pose.yaw);
   caster.ray.origin.copy(ray.position).applyQuaternion(yaw).add(new T.Vector3(pose.x,pose.xrHeight??0,pose.z));
   caster.ray.direction.set(0,0,-1).applyQuaternion(new T.Quaternion().copy(ray.orientation)).applyQuaternion(yaw);
  }else caster.setFromCamera({x,y},camera);
  const box=new T.Box3(new T.Vector3(2.8,.3,-2.65),new T.Vector3(4.25,1.48,-1.34));
  if(caster.ray.intersectsBox(box))return courtLandmarks.find(p=>p.title==="Witness box");
  const i=courtLabels.findIndex(label=>label.root.visible&&caster.intersectObject(label.root,true).length);
  return courtLandmarks[i];
 },
 beginPanelDrag(source,ray){return spatialPanel.beginDrag(source,ray);},
 endPanelDrag(source,ray){spatialPanel.endDrag(source,ray);},
 hardwareTarget(id){
  const target=hardwareById.get(id);
  if(!target)return null;
  const {rig,station,part}=target;
  return {id,rackId:rig.id,station,part,point:rig.anchor(part)?.toArray()};
 },hardwarePoint(station,index){return racks[station]?.anchor(index)?.toArray();},dispose(){
   disposed=true;courtPost?.dispose();courtLabels.forEach(label=>label.dispose());actors.dispose();if(!court)trainer?.dispose();
   const geometries=new Set(),materials=new Set();
   scene.traverse(object=>{if(object.geometry)geometries.add(object.geometry);if(object.material)materials.add(object.material);});
   spatialPanel.dispose();
   geometries.forEach(geometry=>geometry.dispose());materials.forEach(material=>{material.userData.ownedTexture?.dispose();material.dispose();});
 }};
}
function addHallLighting(scene){
 const geometry=new T.BoxGeometry(1,1,1), dummy=new T.Object3D();
 const structural=new T.MeshStandardMaterial({color:"#263846",roughness:.69,metalness:.38});
 const emit=new T.MeshBasicMaterial({color:"#44caff",toneMapped:false});
 function boxes(material,items){
  const mesh=new T.InstancedMesh(geometry,material,items.length);
  items.forEach(([x,y,z,w,h,d],i)=>{
   dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
  });
  scene.add(mesh);
 }
 const beams=[],strips=[];
 for(const z of [-6.2,-3,0,3,6.2]){
  beams.push([0,3.77,z,13.8,.18,.14],[0,3.86,z+.12,3.8,.08,.25]);
  strips.push([0,3.81,z+.12,3.45,.022,.13]);
 }
 for(const x of [-4.36,4.36]){
  beams.push([x,3.70,0,.12,.2,15.8]);
  for(const z of [-5.6,-3.93,-.59,1.08,2.75,4.42]){
   strips.push([x,2.69,z, .027,.014,1.10],[x,.10,z,.022,.016,1.27]);
  }
 }
 boxes(structural,beams);boxes(emit,strips);
 const textureCanvas=document.createElement("canvas");textureCanvas.width=64;textureCanvas.height=64;
 const ctx=textureCanvas.getContext("2d"),gradient=ctx.createRadialGradient(32,32,0,32,32,32);
 gradient.addColorStop(0,"rgba(63,179,255,.46)");gradient.addColorStop(.55,"rgba(50,142,210,.19)");gradient.addColorStop(1,"rgba(50,142,210,0)");
 ctx.fillStyle=gradient;ctx.fillRect(0,0,64,64);
 const map=new T.CanvasTexture(textureCanvas);map.colorSpace=T.SRGBColorSpace;
 const spill=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
 spill.userData.ownedTexture=map;
 const pools=new T.InstancedMesh(new T.PlaneGeometry(1,1),spill,12);
 let i=0;
 for(const x of [-3.9,3.9])for(const z of [-5.6,-3.93,-2.26,-.59,1.08,2.75]){
  dummy.position.set(x,.016,z);dummy.scale.set(1.65,1.54,1);dummy.rotation.x=-Math.PI/2;dummy.updateMatrix();pools.setMatrixAt(i++,dummy.matrix);
 }
 scene.add(pools);
 return {setLevel(level){emit.color.setRGB(.055+.09*level,.20+.41*level,.28+.72*level);spill.opacity=.18+.52*level;}};
}
function addAisleCabling(scene){
 const rail=new T.MeshStandardMaterial({color:"#667680",metalness:.72,roughness:.49,bumpMap:bump,bumpScale:.008});
 const trays=new T.InstancedMesh(new T.BoxGeometry(1,1,1),rail,50), pen=new T.Object3D();
 let n=0;
 for(const side of [-1,1]){
  for(let z=-6.8;z<=6.8;z+=.59){
   pen.position.set(side*5.04,3.40,z);pen.scale.set(.62,.035,.057);pen.updateMatrix();trays.setMatrixAt(n++,pen.matrix);
  }
  for(const [i,color] of ["#2575b5","#3178a7","#eac44d","#243c5a"].entries()){
   const x=side*5.04+(i-1.5)*.09;
   const points=[[-7.5,x,3.48],[-4,x,3.52],[-2.2,x,3.54],[1.7,x,3.50],[4.9,x,3.49],[7.5,x,3.52]];
   const curve=new T.CatmullRomCurve3(points.map(([z,px,y])=>new T.Vector3(px,y,z)));
   scene.add(new T.Mesh(new T.TubeGeometry(curve,22,.025,5,false),new T.MeshStandardMaterial({color,roughness:.72})));
  }
 }
 trays.count=n;trays.instanceMatrix.needsUpdate=true;scene.add(trays);
}
window.practiceRenderer={mount,mountAdvanced,enterVR,exitVR,inVR,navigation};

