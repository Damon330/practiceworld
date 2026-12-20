import * as T from "./assets/three.module.min.js";

import {entry,facilityStops} from "./advanced-facility.js?v=access-entry";
import {createCallout} from "./advanced-callouts.js?v=mesh-aware";
import {createOperations} from "./advanced-operations.js";

const prettyName = name => name.replace(/^Servers \| /, "Server ").replace(" | ", " ");

export function createAdvancedEquipment(scene, controls, lighting, data, onChange, workstationModel, serviceKitModel) {
 const settings = data.equipment ??= {};
 const lights = data.lights ??= {};
 if(data.entryLayout!==2){
  const saved=data.kit;
  if(!saved||(saved.x===.95&&saved.z===.08)||(saved.x===-10.05&&saved.z===7.14))data.kit={x:entry.kit.x,z:entry.kit.z};
  else if(Math.hypot(saved.x+9.28,saved.z-7.35)<.48)data.kit={...entry.mat};
  data.entryLayout=2;
 }
 const kit = data.kit;
 const facilityPicks=new Map();
 const touchTargets=[],accessIndicators=[];
 const stations = [];
 const picks = new Map();
 const motion = new Map();
 const grabs=new Map();
 const bins = new T.Group();
 scene.add(bins);
 const box = (parent, size, position, color) => {
  const mesh = new T.Mesh(new T.BoxGeometry(...size), new T.MeshStandardMaterial({color}));
  mesh.position.set(...position);parent.add(mesh);return mesh;
 };
 const utilities=[];
 const addUtility=(parent,title,x,y,z,lead,width)=>{
  const tag=createCallout(parent,{title,x,y,z,lead,width});
  utilities.push(tag);return tag;
 };
 const rackLabels=new Map();
 const stopWidths={monitor:.84,network:.85,power:.79,cooling:.85,egress:.99};
 const stopTitles={monitor:"MONITORING",network:"NETWORK PATCH",power:"POWER ROOM",cooling:"COOLING PLANT",egress:"CONTROLLED ACCESS"};
 const worldAnchor=new T.Vector3(),worldOffset=new T.Vector3();
 const kitStand=new T.Group();kitStand.position.set(entry.kit.x,0,entry.kit.z);bins.add(kitStand);
 box(kitStand,[.57,.08,.46],[0,entry.kit.height-.04,0],"#4e7182");
 box(kitStand,[.09,entry.kit.height-.08,.09],[0,(entry.kit.height-.08)/2,0],"#324c5e");
 box(kitStand,[.43,.06,.36],[0,.03,0],"#324c5e");
 const kitGroup = new T.Group();bins.add(kitGroup);
 kitGroup.name="Inspection kit";
 kitGroup.add(serviceKitModel);
 const handleHeight=.372;
 const mat=entry.mat;
 const docked=()=>Math.hypot(kit.x-entry.kit.x,kit.z-entry.kit.z)<.025;
 const kitHeight=()=>docked()?entry.kit.height:Math.hypot(kit.x-mat.x,kit.z-mat.z)<.32?mat.height:0;
 addUtility(kitGroup,"INSPECTION KIT",0,.35,0,.17,.67);
 const matStop=facilityStops.find(stop=>stop.id==="service-mat");
 const matMesh=box(bins,[1.02,.010,.70],[mat.x,mat.height-.006,mat.z],"#20232b");
 const matCanvas=document.createElement("canvas");matCanvas.width=512;matCanvas.height=352;
 const matPaint=matCanvas.getContext("2d");
 matPaint.fillStyle="#f2ca58";matPaint.fillRect(0,0,512,352);
 matPaint.fillStyle="#282c33";matPaint.fillRect(22,22,468,308);
 matPaint.fillStyle="#3a4149";
 for(let y=37;y<316;y+=24)for(let x=37;x<482;x+=24)matPaint.fillRect(x,y,5,5);
 matPaint.fillStyle="#f3e1a1";matPaint.font="bold 43px system-ui";matPaint.textAlign="center";
 matPaint.fillText("SERVICE MAT",256,147);
 matPaint.font="bold 25px system-ui";matPaint.fillText("STAGE INSPECTION KIT HERE",256,194);
 const matTexture=new T.CanvasTexture(matCanvas);matTexture.colorSpace=T.SRGBColorSpace;matTexture.anisotropy=4;
 const matSurface=new T.Mesh(new T.PlaneGeometry(1.02,.70),new T.MeshBasicMaterial({map:matTexture,toneMapped:false}));
 matSurface.position.set(mat.x,mat.height,mat.z);matSurface.rotation.x=-Math.PI/2;bins.add(matSurface);
 const matTag=addUtility(bins,"SERVICE MAT",mat.x,mat.height,mat.z,.54,.86);
 for(const mesh of [matMesh,matSurface,matTag.plate])facilityPicks.set(mesh,matStop);
 const switchGroup=new T.Group();
 switchGroup.name="Data room light switch";bins.add(switchGroup);
 switchGroup.position.set(entry.switch.x,entry.switch.height,entry.switch.z);
 switchGroup.rotation.y=Math.PI/2;
 box(switchGroup,[.14,.22,.075],[0,0,-.018],"#37424c");
 const lightSwitch=box(switchGroup,[.116,.201,.012],[0,0,.027],"#b2b7b7");
 lightSwitch.material.metalness=.52;lightSwitch.material.roughness=.47;
 box(switchGroup,[.048,.071,.015],[0,-.011,.038],"#272d32");
 const toggle=box(switchGroup,[.032,.046,.050],[0,-.010,.066],"#e0dcd1");
 touchTargets.push({object:toggle,side:1});
 const pilot=box(switchGroup,[.020,.017,.011],[0,.058,.038],"#6e2017");
 pilot.material.emissive.set("#fc3925");
 for(const y of [-.083,.083])box(switchGroup,[.016,.008,.004],[0,y,.036],"#575e62");
 addUtility(switchGroup,"DATA ROOM LIGHTS",0,.01,.24,.17,.82);
 const portable=[];
 function tool(name,x,y,z,geometry){
  const root=new T.Group();root.position.set(x,y,z);bins.add(root);geometry(root);
  portable.push({name,root,height:y});
 }
 tool("Inspection clipboard",-10.0,.84,2.18,root=>{
  box(root,[.26,.022,.34],[0,0,0],"#34475a");
  box(root,[.223,.009,.29],[0,.015,0],"#dbe2e4");
  box(root,[.095,.012,.034],[0,.025,-.12],"#668391");
 });
 tool("Network cable tester",-9.84,.90,-2.76,root=>{
  box(root,[.12,.082,.22],[0,0,0],"#2c6e37");
  box(root,[.082,.009,.090],[0,.048,-.025],"#0d2737");
 });
 tool("Spare patch lead",-9.84,.90,-2.53,root=>{
  for(let i=0;i<3;i++){
   const coil=new T.Mesh(new T.TorusGeometry(.067,.006,6,24),new T.MeshStandardMaterial({color:"#1765cd"}));
   coil.rotation.x=Math.PI/2;coil.position.y=i*.011;root.add(coil);
  }
  box(root,[.025,.026,.042],[.073,.015,0],"#5997df");
 });
 const displays=[],plantIndicators=new Map();
 function displayScreen(screen,second){
  const canvas=document.createElement("canvas");canvas.width=640;canvas.height=352;
  const ctx=canvas.getContext("2d");
  const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  const surface=new T.Mesh(new T.PlaneGeometry(.565,.314),new T.MeshBasicMaterial({map:texture,toneMapped:false}));
  surface.position.z=.003;screen.add(surface);
  displays.push({ctx,texture,second});
 }
 function paintDisplays(status){
  for(const {ctx,texture,second} of displays){
   ctx.fillStyle="#08141e";ctx.fillRect(0,0,640,352);
   ctx.fillStyle="#79dce9";ctx.font="bold 26px sans-serif";
   ctx.fillText(second?"DCIM · Rack and server status":"BMS · Power and cooling",22,38);
   ctx.fillStyle="#d0e6ec";ctx.font="21px sans-serif";
   const values=second?[
    status.online+" / "+status.total+" servers online",
    "A feed "+(status.a?"live":"lost")+"  ·  B feed "+(status.b?"live":"lost"),
    "Inlet "+status.inlet+" °C  ·  Uplink "+(status.link?"up":"down")
   ]:[
    status.source+"  ·  UPS "+status.batteryPercent+"%",
    "Standby: "+status.standby+"  ·  Facility "+status.facilityKW+" kW",
    "CDU flow "+status.flow+" L/min  ·  "+status.pressure+" kPa"
   ];
   values.forEach((line,i)=>ctx.fillText(line,22,81+i*30));
   ctx.fillStyle=status.alarms.length?"#ffc279":"#75e4ad";
   ctx.fillText(status.alarms.length?status.alarms.length+" active · "+status.alarms[0]:"No active alarms",22,178,596);
   ctx.strokeStyle="#294552";
   for(let y=204;y<=292;y+=22){ctx.beginPath();ctx.moveTo(24,y);ctx.lineTo(612,y);ctx.stroke();}
   ctx.strokeStyle=second?"#58d6c2":"#f1c262";ctx.lineWidth=3;ctx.beginPath();
   const loadCeiling=second?1:status.trend.reduce((highest,point)=>Math.max(highest,point.itKW),1);
   status.trend.forEach((item,i)=>{
    const x=24+i*588/Math.max(59,status.trend.length-1);
    const y=291-86*(second?Math.min(1,Math.max(0,(item.inlet-20)/22)):item.itKW/loadCeiling);
    if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
   });
   ctx.stroke();
   ctx.font="17px sans-serif";ctx.fillStyle="#a6bec9";
   ctx.fillText((second?"Inlet temperature trend":"IT load trend")+" · training telemetry · "+status.second+" s",22,328);
   texture.needsUpdate=true;
  }
 }
 for(const stop of facilityStops.filter(stop=>Object.hasOwn(stopTitles,stop.id))){
  const group=new T.Group();group.position.set(stop.x,0,stop.z);scene.add(group);
  const modelName=stop.id==="monitor"?"Operations_Console":stop.id==="network"?"Network_Patch_Bay":null;
  const model=modelName&&workstationModel?.getObjectByName(modelName);
  if(model){
   group.rotation.y=-Math.PI/2;
   group.add(model);
   model.traverse(node=>{
    if(!node.isMesh)return;
    facilityPicks.set(node,stop);
    if(/^Screen_?[12]$/.test(node.name)){
     displayScreen(node,node.name.endsWith("2"));
     facilityPicks.set(node.children.at(-1),stop);touchTargets.push({object:node,side:1});
    }
   });
   if(stop.id==="network"){
    const board=document.createElement("canvas");board.width=1024;board.height=144;
    const ctx=board.getContext("2d");
    ctx.fillStyle="#dbe6e7";ctx.fillRect(0,0,1024,144);
    ctx.fillStyle="#122332";ctx.font="bold 48px sans-serif";ctx.fillText("PP-2  ·  COPPER PATCH PANEL",18,53);
    ctx.font="bold 26px sans-serif";
    for(let i=0;i<24;i++)ctx.fillText(String(i+1).padStart(2,"0"),18+i*41,115);
    const map=new T.CanvasTexture(board);map.colorSpace=T.SRGBColorSpace;
    const label=new T.Mesh(new T.PlaneGeometry(.54,.074),new T.MeshBasicMaterial({map,toneMapped:false}));
    label.position.set(0,1.634,.211);model.add(label);facilityPicks.set(label,stop);
   }
  }else if(stop.id==="egress"){
   group.rotation.y=Math.PI/2;
   for(const side of [1,-1]){
    const control=new T.Group();group.add(control);
    if(side<0){control.position.z=-.19;control.rotation.y=Math.PI;}
    const reader=box(control,[.092,.176,.038],[0,stop.height,.012],"#26323b");
    const scanFace=box(control,[.065,.103,.008],[0,stop.height-.017,.035],"#424f55");
    touchTargets.push({object:scanFace,side:1});
    const status=box(control,[.041,.012,.010],[0,stop.height+.055,.035],"#d29d4d");
    status.material.emissive.set("#b46d26");status.material.emissiveIntensity=.65;
    accessIndicators.push(status.material);
    for(const mesh of [reader,scanFace,status])facilityPicks.set(mesh,stop);
   }
  }else{
   const panel=box(group,[.34,.23,.19],[0,stop.height,.19],"#2d657e");
   box(group,[.09,stop.height,.09],[0,stop.height/2,0],"#2b4351");
   facilityPicks.set(panel,stop);touchTargets.push({object:panel,side:1});
   const indicator=box(group,[.11,.033,.011],[0,stop.height+.032,.29],"#72d7a8");
   plantIndicators.set(stop.id,indicator.material);
   facilityPicks.set(indicator,stop);
  }
  const tag=addUtility(group,stopTitles[stop.id],0,stop.id==="network"?2.11:stop.id==="monitor"?1.46:stop.height,model ? .36 : stop.id==="egress"?.048:0,.22,stopWidths[stop.id]);
  facilityPicks.set(tag.plate,stop);
 }
 let held=null, selected=null, selectedPart=null, tagText="", componentTag=null, flashlight=false,labelElapsed=1;
 // Carried equipment stays visible, but must not intercept clicks meant for the mat.
 kitGroup.traverse(object=>{
  if(!object.isMesh&&!object.isSprite)return;
  const raycast=object.raycast;
  object.raycast=function(raycaster,hits){if(held===null)raycast.call(this,raycaster,hits);};
 });
 const near=(pose,x,z,range=2.8)=>Math.hypot(pose.x-x,pose.z-z)<=range;
 function track(key, apply, current, target) {
  const step=motion.get(key)??{apply,current,target};step.target=target;
  motion.set(key,step);
 }
 const setPower=(rack,name,state)=>rack.setEmission(name,Number(state&&operations?.snapshot.a!==false));
 let operations;
 for(const [id,rack] of controls.racks){
  const state=settings[id]??={};
  const {x,z}=rack.root.position;
  const parts=[];
  for(const [name,node] of rack.parts){
   if(node===rack.root)continue;
   const flags=node.userData;
   const door=flags["Runtime Open Radians"]!==undefined;
   const slide=flags["Runtime Extend Metres"]!==undefined;
   const power=Boolean(flags["Runtime Emission Materials"]);
   const button=Boolean(flags["Runtime Target"]);
   if(!door&&!slide&&!power&&!button)continue;
   const value=state[name]??{};
   const part={name,label:prettyName(name).replace(" Button Control",""),node,door,slide,power,button,value};
   parts.push(part);
   if(button){
    const cap=rack.parts.get(flags["Runtime Target"]);
    if(cap){
     picks.set(cap,{id,name});
     touchTargets.push({object:cap,side:-Math.sign(cap.userData["Runtime Press Metres"])||1,id,name});
    }
   }else picks.set(node,{id,name});
   if(door&&value.open)rack.setDoor(name,1);
   if(slide&&value.out)rack.setSlide(name,1);
   if(power&&value.power===false)setPower(rack,name,false);
  }
  const tag=createCallout(scene,{title:id,detail:"SERVER RACK",x,y:1.61,z,lead:.45,width:.70});
  rackLabels.set(tag.plate,id);
  stations.push({id,rack,state,x,z,parts,tag});
 }
 for(const target of touchTargets){
  const station=stations.find(item=>item.id===target.id);
  if(station){
   target.station=station;
   target.door=station.parts.find(part=>part.name===(target.side===1?"Front Door":"Rear Door"));
  }
  // Caps with multiple materials can be exported as a group instead of a mesh.
  target.object.updateWorldMatrix(true,true);
  target.bounds=new T.Box3();
  const bounds=new T.Box3(),toLocal=new T.Matrix4().copy(target.object.matrixWorld).invert(),matrix=new T.Matrix4();
  target.object.traverse(mesh=>{
   if(!mesh.geometry)return;
   if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
   matrix.multiplyMatrices(toLocal,mesh.matrixWorld);
   target.bounds.union(bounds.copy(mesh.geometry.boundingBox).applyMatrix4(matrix));
  });
 }
 operations=createOperations(stations);
 let operationElapsed=0,lastDisplay=-1,lastBus=operations.snapshot.a;
 const facilitiesSupply=()=>["Utility","Standby generator"].includes(operations.snapshot.source);
 const circuitOn=name=>lights[name]!==false&&facilitiesSupply();
 const circuitLevels=new Map(lighting.names.map(name=>[name,Number(circuitOn(name))]));
 for(const [name,level] of circuitLevels)lighting.setCircuit(name,level);
 function updateCircuitLevels(dt){
  const blend=1-Math.exp(-14*dt);
  for(const [name,level] of circuitLevels){
   const target=Number(circuitOn(name)),gap=target-level;
   if(!gap)continue;
   const next=Math.abs(gap)<.002?target:level+gap*blend;
   circuitLevels.set(name,next);
   lighting.setCircuit(name,next);
  }
 }
 function syncOperations(force=false){
  const status=operations.snapshot;
  if(force||status.second!==lastDisplay){
   paintDisplays(status);lastDisplay=status.second;
   for(const [id,material] of plantIndicators){
    const healthy=id==="power"?status.source==="Utility":status.cooling;
    const available=id==="power"?status.a:status.cooling;
    const color=healthy?"#58e2a5":available?"#ffb951":"#e75f64";
    material.color.set(color);material.emissive.set(color);material.emissiveIntensity=.65;
   }
  }
  if(status.a!==lastBus){
   lastBus=status.a;
   for(const {rack,parts} of stations)for(const part of parts)if(part.power)setPower(rack,part.name,part.value.power!==false);
  }
 }
 function canCloseDoor(station,part){
  return part.name!=="Front Door"||!station.parts.some(item=>item.value.out||[...grabs.values()].some(grab=>grab.part===item&&item.slide));
 }
 function activate(id,name,kind,pose,travelFrom) {
  if(data.practice?.incident&&["slide","power","button"].includes(kind))return false;
  const station=stations.find(item=>item.id===id);
  if(!station||!near(pose,station.x,station.z))return false;
  const {rack,state}=station;
  const part=station.parts.find(item=>item.name===name);
  if(!part||!part[kind]||[...grabs.values()].some(grab=>grab.part===part))return false;
  const value=state[name]??=part.value;
  if(kind==="door"){
   if(value.open&&!canCloseDoor(station,part))return false;
   value.open=!value.open;track(part,n=>rack.setDoor(name,n),travelFrom??Number(!value.open),Number(value.open));
  }
  if(kind==="slide"){
   const door=station.parts.find(item=>item.name==="Front Door");
   if(!door.value.open)return false;
   value.out=!value.out;track(part,n=>rack.setSlide(name,n),travelFrom??Number(!value.out),Number(value.out));
  }
  if(kind==="power") {
   value.power=value.power===false;setPower(rack,name,value.power);
   const button=station.parts.find(item=>item.button&&item.name.startsWith(name+" Power"));
   if(button){rack.setButton(button.name,1);track(button,n=>rack.setButton(button.name,n),1,0);}
  }
  if(kind==="button"){
   if(part.power){value.power=value.power===false;setPower(rack,name,value.power);}
   const parent=station.parts.find(item=>item.power&&(name.startsWith(item.name+" Power")||name.startsWith(item.name+" Rocker")));
   if(parent){state[parent.name]=parent.value;parent.value.power=parent.value.power===false;setPower(rack,parent.name,parent.value.power);}
   rack.setButton(name,1);track(part,n=>rack.setButton(name,n),1,0);
  }
  operations.update();syncOperations(true);
  selected=id;selectedPart=name;onChange?.();return true;
 }
 function setCircuit(name,on) {
  lights[name]=on;onChange?.();
 }
 function toggleKit(pose,hand=null) {
  if(held!==null){
   kit.x=pose.x;kit.z=pose.z;held=null;onChange?.();return true;
  }
  if(!near(pose,kit.x,kit.z,1.2))return false;
  held=hand??"desktop";onChange?.();return true;
 }
 function stageKit(pose){
  if(held===null||!near(pose,mat.x,mat.z,1.35))return false;
  kit.x=mat.x;kit.z=mat.z;held=null;onChange?.();return true;
 }
 function handPoint(hand,pose) {
  return new T.Vector3(hand.x,hand.y,hand.z).applyAxisAngle(T.Object3D.DEFAULT_UP,-pose.yaw).add(new T.Vector3(pose.x,pose.xrHeight??0,pose.z));
 }
 const localTip=new T.Vector3(),localBase=new T.Vector3();
 function doorAngle(position,station,part){
  const point=station.rack.root.worldToLocal(position.clone()).sub(part.node.position);
  return Math.atan2(-point.z,point.x);
 }
 function dragDoor(grab,position){
  const {station,part,value,initial}=grab;
  const delta=doorAngle(position,station,part)-initial;
  const travel=Math.atan2(Math.sin(delta),Math.cos(delta))/part.node.userData["Runtime Open Radians"];
  grab.amount=value&&!canCloseDoor(station,part)?1:T.MathUtils.clamp(value+travel,0,1);
  station.rack.setDoor(part.name,grab.amount);
 }
 return {
  stations, portable, lights, circuits:[...lighting.names,"Power room","Cooling plant"], kit, mat, activate, facilityStops,circuitOn,
  get operations(){return operations.snapshot;},
  resetOperations(){operations=createOperations(stations);operationElapsed=0;syncOperations(true);},
  acknowledgeAlarm(id){return operations.acknowledge(id);},
  operate(input,value){
   if(data.practice?.incident||!operations.change(input,value))return false;
   syncOperations(true);return true;
  },
  advanceOperations(dt){
   operationElapsed+=dt;
   if(operationElapsed<.25&&lastDisplay>=0)return;
   operations.update(operationElapsed);operationElapsed=0;syncOperations();
  },
  get selected(){return selected;},
  get carrying(){return held!==null;},
  get teleportBlocked(){return grabs.size>0;},
  get holdingWithXR(){return grabs.size>0||(held!==null&&held!=="desktop");},
  get kitOnStand(){return held===null&&docked();},
  kitHeight,
  kitPoint(target){
   if(held!==null)return null;
   kitGroup.updateWorldMatrix(true,false);
   return kitGroup.localToWorld(target.set(0,.20,0));
  },
  returnKit(){
   if(held!==null)return false;
   kit.x=entry.kit.x;kit.z=entry.kit.z;onChange?.();return true;
  },
  get torch(){return flashlight;},
  toggleTorch(){flashlight=!flashlight;onChange?.();},
  toggleKit,stageKit,
  clearSelection(){selected=null;selectedPart=null;onChange?.();},
  select(id,name=null){if(stations.some(item=>item.id===id)){selected=id;selectedPart=name;onChange?.();}},
  setCircuit,
  setAccessOpen(open){
   for(const material of accessIndicators){
    material.color.set(open?"#58e2a5":"#d29d4d");
    material.emissive.set(open?"#38b97e":"#b46d26");
   }
  },
  touchTarget(tip,base,pose,previous){
   if(!tip||!base)return null;
   const hand=handPoint(tip,pose),fingerBase=handPoint(base,pose);
   let best=null,distance=Infinity;
   for(const target of touchTargets){
    const {object,station,door,bounds,side}=target;
    if(station&&!near(hand,station.x,station.z,1.3))continue;
    if(door&&Math.abs(door.node.rotation.y)<.9)continue;
    if(!station&&object===toggle&&Math.hypot(hand.x-entry.switch.x,hand.z-entry.switch.z)>2.5)continue;
    object.worldToLocal(localTip.copy(hand));object.worldToLocal(localBase.copy(fingerBase));
    const latched=target===previous?.target;
    const extra=latched ? .014 : 0;
    const margin=.016+extra;
    const depth=side*(localTip.z-(side===1?bounds.max.z:bounds.min.z));
    if(side*(localBase.z-localTip.z)<(latched?-.003:.002)||depth<(latched?-.14:-.034)||depth>.022+extra)continue;
    if(localTip.x<bounds.min.x-margin||localTip.x>bounds.max.x+margin||
       localTip.y<bounds.min.y-margin||localTip.y>bounds.max.y+margin)continue;
    const score=Math.hypot(localTip.x-(bounds.min.x+bounds.max.x)*.5,localTip.y-(bounds.min.y+bounds.max.y)*.5,depth);
    if(latched||score<distance){best=target;distance=score;if(latched)break;}
   }
   return best?{target:best,object:best.object,station:best.station,part:best.station?.parts.find(part=>part.name===best.name)}:null;
  },
  get pickables(){return [...picks.keys(),...rackLabels.keys(),kitGroup,switchGroup,...facilityPicks.keys()];},
  pick(object,pose){
   for(let node=object;node;node=node.parent){
    if(node===kitGroup){toggleKit(pose);return;}
    if(node===switchGroup&&near(pose,entry.switch.x,entry.switch.z)){setCircuit("GPU Hall",lights["GPU Hall"]===false);return;}
    const id=rackLabels.get(node);
    if(id){selected=id;selectedPart=null;onChange?.();return {rack:id};}
    const facility=facilityPicks.get(node);
    if(facility===matStop)stageKit(pose);
    if(facility)return {facility,accessReader:facility.id==="egress"};
    const hit=picks.get(node);
    if(!hit)continue;
    const part=stations.find(item=>item.id===hit.id).parts.find(item=>item.name===hit.name);
    selected=hit.id;selectedPart=hit.name;
    if(part.door||part.button)activate(hit.id,hit.name,part.door?"door":"button",pose);
    else{onChange?.();}
    return {rack:hit.id,part:hit.name};
   }
  },
  grip(input,hand,pose,maySlide){
   if(!hand||grabs.has(input)||held===input)return false;
   const position=handPoint(hand,pose);
   if(held===null&&position.distanceTo(new T.Vector3(kit.x,kitHeight()+handleHeight,kit.z))<.27){
    held=input;onChange?.();return true;
   }
   const tool=portable.find(item=>![...grabs.values()].some(grab=>grab.tool===item)&&item.root.position.distanceTo(position)<.18);
   if(tool){grabs.set(input,{tool});return true;}
   let closest=null,range=.22;
   for(const station of stations){
    if(!near(position,station.x,station.z,1.4))continue;
    for(const part of station.parts){
     if(!part.door||motion.has(part)||[...grabs.values()].some(grab=>grab.part===part))continue;
     const side=part.name==="Front Door"?1:-1;
     const local=part.node.worldToLocal(position.clone());
     if(Math.abs(local.x-side*.52)>.12||local.y<.65||local.y>1.13||Math.abs(local.z-side*.035)>.11)continue;
     const value=Number(Boolean(part.value.open));
     grabs.set(input,{station,part,value,amount:value,initial:doorAngle(position,station,part)});
     return true;
    }
    if(!station.parts.find(item=>item.name==="Front Door")?.value.open)continue;
    const root=station.rack.root;
    const local=root.worldToLocal(position.clone());
    if(local.z<.32)continue;
    for(const part of station.parts){
     if(!part.slide||motion.has(part)||[...grabs.values()].some(grab=>grab.part===part))continue;
     const handle=part.node.getWorldPosition(new T.Vector3());
     root.worldToLocal(handle);handle.z+=.42;
     const distance=local.distanceTo(handle);
     if(distance<range){range=distance;closest={station,part,initial:local.z,value:Number(Boolean(part.value.out))};}
    }
   }
   if(!closest||maySlide?.(closest.station,closest.part)===false)return false;
   closest.amount=closest.value;grabs.set(input,closest);return true;
  },
  release(input,hand,pose,canWalk,commit){
   if(input===undefined||input===null){
    for(const source of [...grabs.keys()])this.release(source,null,pose,canWalk,commit);
    if(held!==null)this.release(held,null,pose,canWalk,commit);
    return;
   }
   const grab=grabs.get(input);
   if(grab){
    grabs.delete(input);
    if(grab.tool){
     const point=hand?handPoint(hand,pose):grab.tool.root.position;
     const safe=canWalk(point.x,point.z)?point:pose;
     grab.tool.root.position.set(safe.x,.06,safe.z);
    }else{
     const {station,part,value}=grab;
     if(hand&&part.door)dragDoor(grab,handPoint(hand,pose));
     const kind=part.door?"door":"slide",amount=grab.amount;
     const toggled=Boolean(hand)&&Math.abs(amount-value)>(part.door ? .24 : .48)&&commit?.(station,part,kind,amount);
     if(!toggled)track(part,n=>part.door?station.rack.setDoor(part.name,n):station.rack.setSlide(part.name,n),amount,value);
    }
    return;
   }
   if(held!==input)return;
   const drop=hand?handPoint(hand,pose):kitGroup.position;
   if(hand&&Math.hypot(drop.x-mat.x,drop.z-mat.z)<.39){
    kit.x=mat.x;kit.z=mat.z;
   }else{
    const safe=canWalk(drop.x,drop.z)?drop:pose;
    kit.x=safe.x;kit.z=safe.z;
   }
   held=null;onChange?.();
  },
  update(dt,pose,hands=[],camera,clear,viewer=pose){
   updateCircuitLevels(dt);
   for(const [input,grab] of grabs){
    const hand=hands.find(item=>item.id===input);
    if(!hand)continue;
    const position=handPoint(hand.position,pose);
    if(grab.tool)grab.tool.root.position.copy(position);
    else if(grab.part.door)dragDoor(grab,position);
    else{
     const {station,part}=grab;
     station.rack.root.worldToLocal(position);
     const length=part.node.userData["Runtime Extend Metres"];
     if(length>0){
      grab.amount=T.MathUtils.clamp(grab.value+(position.z-grab.initial)/length,0,1);
      station.rack.setSlide(part.name,grab.amount);
     }
    }
   }
   for(const [key,step] of motion){
    const diff=step.target-step.current;
    step.current+=Math.sign(diff)*Math.min(Math.abs(diff),dt*3.5);
    step.apply(step.current);
    if(step.current===step.target)motion.delete(key);
   }
   labelElapsed+=dt;
   if(labelElapsed>=1/30||dt===0){
    labelElapsed=0;
    const occupied=[];
    const rackLabelsByPriority=stations.map(station=>({station,distance:Math.hypot(viewer.x-station.x,viewer.z-station.z)}))
     .sort((a,b)=>Number(b.station.id===selected)-Number(a.station.id===selected)||a.distance-b.distance);
    for(const station of stations)station.tag.root.visible=false;
    for(const tag of utilities)tag.root.visible=false;
    const station=stations.find(item=>item.id===selected);
    const part=station?.parts.find(item=>item.name===selectedPart);
    const caption=part?selected+"  "+part.label:"";
    if(caption!==tagText){
     componentTag?.dispose();
     componentTag=caption?createCallout(scene,{title:part.label,detail:selected,lead:.18,width:.75,active:true}):null;
     tagText=caption;
    }
    if(componentTag){
     const root=station.rack.root,side=/\brear\b/i.test(part.name)?-1:1;
     root.worldToLocal(part.node.getWorldPosition(worldOffset));
     worldOffset.z=side*Math.max(.50,side*worldOffset.z+.40);
     root.localToWorld(componentTag.root.position.copy(worldOffset));
     componentTag.root.visible=near(viewer,station.x,station.z,4)&&componentTag.place(camera,occupied,clear);
    }
    for(const tag of utilities){
     tag.root.getWorldPosition(worldAnchor);
     if(near(viewer,worldAnchor.x,worldAnchor.z,6))tag.place(camera,occupied,clear);
    }
    let shown=0;
    for(const {station,distance} of rackLabelsByPriority){
     const {tag,rack,id}=station,active=id===selected;
     if(shown>=3||distance>(active?10:7.5))continue;
     const root=rack.root;
     root.worldToLocal(worldOffset.set(viewer.x,0,viewer.z));
     const side=worldOffset.z<0?-1:1;
     root.localToWorld(tag.root.position.set(0,1.92,side*.48));
     tag.highlight(active);
     if(tag.place(camera,occupied,clear))shown++;
    }
   }
   if(held!==null){
    const hand=hands.find(item=>item.id===held);
    if(hand){
     kitGroup.position.copy(handPoint(hand.position,pose));
     kitGroup.position.y-=handleHeight;
    }
    else kitGroup.position.set(pose.x+Math.sin(pose.yaw)*.62,.83,pose.z-Math.cos(pose.yaw)*.62);
    kitGroup.rotation.y=-pose.yaw;
   }else{
    kitGroup.position.set(kit.x,kitHeight(),kit.z);
    kitGroup.rotation.y=Math.atan2(entry.spawn.x-kit.x,entry.spawn.z-kit.z);
   }
   const hallLightsOn=circuitOn("GPU Hall");
   toggle.rotation.x=hallLightsOn?-.39:.39;
   pilot.material.emissiveIntensity=hallLightsOn?1.1:0;
  },
  staged(){return held===null&&Math.hypot(kit.x-mat.x,kit.z-mat.z)<.48;}
 };
}

