import * as T from "./assets/three.module.min.js";
import {floorOffset} from "./xr-navigation.js?v=quest-teleport";

export function createSpatialPanel(scene){
 const width=1024,height=704,canvas=document.createElement("canvas");
 canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext("2d"),texture=new T.CanvasTexture(canvas);
 texture.colorSpace=T.SRGBColorSpace;
 const panel=new T.Mesh(new T.PlaneGeometry(1.63,1.12),new T.MeshBasicMaterial({map:texture,toneMapped:false,depthTest:false,depthWrite:false}));
 panel.visible=false;panel.renderOrder=100;scene.add(panel);
 const raycaster=new T.Raycaster(),rotation=new T.Quaternion(),yaw=new T.Quaternion(),axis=new T.Vector3(0,1,0);
 const origin=new T.Vector3(),direction=new T.Vector3(),end=new T.Vector3(),viewer=new T.Vector3(),target=new T.Vector3();
 const beams=Array.from({length:2},()=>{
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.BufferAttribute(new Float32Array(6),3));
  const line=new T.Line(geometry,new T.LineBasicMaterial({color:"#68defe",transparent:true,opacity:.86}));
  line.frustumCulled=false;line.visible=false;scene.add(line);return line;
 });
 let boxes=[],cache="",current,hover="",focused=false,compact=false,anchorYaw=0;
 let lastFullModel=null,contentKey="";
 let placement="automatic",custom=null,drag=null,frontOffset=0;
 function setRay(pose,ray){
  yaw.setFromAxisAngle(axis,-pose.yaw);
  origin.set(ray.position.x,ray.position.y,ray.position.z).applyQuaternion(yaw);
  origin.x+=pose.x;origin.z+=pose.z;origin.y+=pose.xrHeight??0;
  rotation.set(ray.orientation.x,ray.orientation.y,ray.orientation.z,ray.orientation.w);
  direction.set(0,0,-1).applyQuaternion(rotation).applyQuaternion(yaw);
  raycaster.set(origin,direction);
 }
 function cast(pose,ray){
  setRay(pose,ray);
  return raycaster.intersectObject(panel,false)[0];
 }
 function hitBox(hit){
  if(!hit?.uv)return null;
  const x=hit.uv.x*width,y=(1-hit.uv.y)*height;
  return boxes.find(b=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h);
 }
 function box(action,x,y,w,h){
  const active=action.id===hover||action.active;
  ctx.beginPath();ctx.roundRect(x,y,w,h,11);ctx.fillStyle=active?"#19637b":"#143140";ctx.fill();
  ctx.strokeStyle=active?"#89ecff":"#46788b";ctx.lineWidth=2;ctx.stroke();
  ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="600 "+(action.id==="xr-menu-toggle"&&compact?112:24)+"px sans-serif";ctx.fillStyle="#effcff";
  ctx.fillText(action.label,x+w/2,y+h/2,w-16);
  boxes.push({...action,x,y,w,h});
 }
 function paint(model){
  boxes=[];
  ctx.fillStyle="#081b28";ctx.fillRect(0,0,width,height);
  ctx.strokeStyle="#56c9e3";ctx.lineWidth=5;ctx.strokeRect(3,3,width-6,height-6);
  if(compact){box({id:"xr-menu-toggle",label:model.micOn?"Mic on · Menu":"Open menu"},25,40,974,624);texture.needsUpdate=true;return;}
  ctx.textAlign="left";ctx.textBaseline="alphabetic";ctx.fillStyle="#a3f1ff";ctx.font="700 32px sans-serif";
  ctx.fillText(model.title,29,49,400);
  box({id:"xr-panel-move",label:"Move",active:Boolean(drag)},449,17,106,42);
  box({id:"xr-panel-left",label:"Left",active:placement==="left"},565,17,90,42);
  box({id:"xr-panel-center",label:"Center",active:placement==="center"},665,17,99,42);
  box({id:"xr-panel-right",label:"Right",active:placement==="right"},774,17,90,42);
  box({id:"xr-menu-toggle",label:"Close"},874,17,122,42);
  const tabWidth=(966-(model.tabs.length-1)*12)/Math.max(1,model.tabs.length);
  model.tabs.forEach((action,i)=>box(action,29+i*(tabWidth+12),69,tabWidth,52));
  ctx.textAlign="left";ctx.textBaseline="alphabetic";ctx.fillStyle="#f1f8fc";ctx.font="27px sans-serif";
  model.lines.forEach((text,i)=>ctx.fillText(text,29,170+i*36,958));
  const columns=model.keyboard?10:model.columns??2,gap=12,w=(966-(columns-1)*gap)/columns;
  const top=model.keyboard?292:479;
  model.actions.forEach((action,i)=>box(action,29+(i%columns)*(w+gap),top+Math.floor(i/columns)*55,w,47));
  model.footer.forEach((action,i)=>box(action,29+i*244,637,229,47));
  texture.needsUpdate=true;
 }
 function place(angle,reach,height,shift=0){
  const sin=Math.sin(angle),cos=Math.cos(angle);
  panel.position.set(viewer.x+sin*reach+cos*shift,height,viewer.z-cos*reach+sin*shift);
  panel.rotation.y=-angle;
  panel.updateMatrixWorld();
 }
 function movePanel(pose,ray){
  if(!ray)return;
  setRay(pose,ray);
  target.copy(origin).addScaledVector(direction,drag.depth).add(drag.offset);
  if(!drag.moved&&target.distanceToSquared(panel.position)<.0025)return;
  const dx=target.x-viewer.x,dz=target.z-viewer.z;
  const angle=Math.hypot(dx,dz)>.15?Math.atan2(dx,-dz):-panel.rotation.y;
 const range=T.MathUtils.clamp(Math.hypot(dx,dz),.42,3.15);
  const height=T.MathUtils.clamp(target.y,Math.max(.46,viewer.y-.95),Math.max(1.20,viewer.y+.81));
  drag.moved=true;
  placement="free";
  custom={angle:angle-pose.yaw,range,height:height-viewer.y};
  place(angle,range,height);
 }
 function activate(id){
  if(id==="xr-panel-left"||id==="xr-panel-center"||id==="xr-panel-right"){
   placement=id.slice("xr-panel-".length);
   return "panel-surface";
  }
  return id==="xr-panel-move"?"panel-surface":id??"panel-surface";
 }
 const localTip=new T.Vector3(),localBase=new T.Vector3();
 function local(point,out){
  out.copy(point).applyAxisAngle(axis,-current.yaw);
  out.x+=current.x;out.y+=current.xrHeight??0;out.z+=current.z;
  return panel.worldToLocal(out);
 }
 return {
  touch(tip,base,previous){
   if(!current||!panel.visible||drag)return null;
   const p=local(tip,localTip),b=local(base,localBase);
   const held=previous?.target===panel;
   if(p.z>(held?.042:.015)||p.z<(held?-.13:-.04)||b.z<p.z+.001)return null;
   const action=hitBox({uv:{x:.5+p.x/1.63,y:.5+p.y/1.12}});
   if(!action||action.id==="xr-panel-move")return null;
   return {target:panel,panel:()=>activate(action.id)};
  },
  draw(pose,model,rays,viewerY,xr){
   panel.visible=Boolean(model)&&!xr?.teleportAim;current=pose;
   if(!model){for(const beam of beams)beam.visible=false;focused=false;drag=null;return;}
   if(xr?.teleportAim){for(const beam of beams)beam.visible=false;return;}
   const modeChanged=compact!==Boolean(model.compact);
   compact=Boolean(model.compact);
   const trackingOffset=floorOffset(pose.yaw,xr?.viewer?.position);
   viewer.set(pose.x+trackingOffset.x,viewerY+(pose.xrHeight??0),pose.z+trackingOffset.z);
   const facing=pose.yaw+(xr?.viewerYaw??0);
   const following=!model.pinned||compact||xr?.handsOnly;
   const tooFar=Math.hypot(panel.position.x-viewer.x,panel.position.z-viewer.z)>3.35;
   if(!focused)frontOffset=xr?.viewerYaw??0;
   if(compact)drag=null;
   const close=xr?.handsOnly&&!drag&&placement!=="free";
   const scale=.78*(close?.36:placement==="free"&&custom?Math.min(1,custom.range/1.55):1);
   if(!drag)panel.scale.set(compact?(close?.13:.33):scale,compact?(close?.06:.135):scale,1);
   if(drag){
    movePanel(pose,rays.find(ray=>ray.source===drag.source));
   }else if(!compact&&placement!=="automatic"){
    if(placement==="free"){
     if(!focused||modeChanged||tooFar||following)place(pose.yaw+custom.angle,custom.range,Math.max(.46,viewer.y+custom.height));
    }else{
     const side=placement==="left"?-Math.PI/3:placement==="right"?Math.PI/3:0;
     place(pose.yaw+frontOffset+side,close?.5:2.02,Math.max(.24,viewer.y-.19));
    }
   }else{
    if(!focused||modeChanged||tooFar||(following&&Math.cos(facing-anchorYaw)<.72))anchorYaw=facing;
    if(!focused||modeChanged||following||tooFar){
     if(close)place(anchorYaw,.50,Math.max(.16,viewer.y-(compact?.28:.15)),compact?.22:.06);
     else place(anchorYaw,compact?1.65:2.05,Math.max(.48,viewer.y-(compact?.58:.19)),compact?.48:.36);
    }
   }
   let hovered="";
   beams.forEach((beam,i)=>{
    const ray=rays[i];beam.visible=Boolean(ray);if(!ray)return;
    const hit=cast(pose,ray),action=hitBox(hit);
    if(action)hovered=action.id;
    end.copy(origin).addScaledVector(direction,hit?.distance??2.65);
    const attribute=beam.geometry.attributes.position;
    attribute.setXYZ(0,origin.x,origin.y,origin.z);attribute.setXYZ(1,end.x,end.y,end.z);attribute.needsUpdate=true;
   });
   if(!compact&&lastFullModel!==model){
    lastFullModel=model;
    contentKey=JSON.stringify([model.title,model.tabs,model.lines,model.actions,model.footer,model.keyboard,model.columns]);
   }
   const key=compact?"compact:"+Boolean(model.micOn)+"|"+hovered:contentKey+"|"+hovered+"|"+placement+"|"+Boolean(drag);
   if(key!==cache||!focused){cache=key;hover=hovered;paint(model);}
   focused=true;
  },
  click(ray){
   if(!ray||!panel.visible||!current)return null;
   const hit=cast(current,ray);
   if(!hit)return null;
   if(drag)return "panel-surface";
   return activate(hitBox(hit)?.id);
  },
  beginDrag(source,ray){
   if(drag||!ray||!panel.visible||compact||!current)return false;
   const hit=cast(current,ray);
   if(!hit?.uv)return false;
   const title=hit.uv.x*width<445&&(1-hit.uv.y)*height<65;
   if(!title&&hitBox(hit)?.id!=="xr-panel-move")return false;
   drag={source,depth:hit.distance,offset:panel.position.clone().sub(hit.point),moved:false};
   return true;
  },
  endDrag(source,ray){
   if(!drag||drag.source!==source)return;
   if(ray&&panel.visible&&current)movePanel(current,ray);
   drag=null;
  },
  dispose(){texture.dispose();}
 };
}

