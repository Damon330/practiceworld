const deadzone=.19;
const riseLimit=.70;

export function readStick(gamepad){
 const axes=gamepad?.axes;
 const x=axes?.length>=4?axes[2]:axes?.[0]??0;
 const y=axes?.length>=4?axes[3]:axes?.[1]??0;
 const length=Math.hypot(x,y);
 if(!Number.isFinite(length)||length<=deadzone)return {x:0,y:0};
 const speed=((Math.min(length,1)-deadzone)/(1-deadzone))**1.30/length;
 return {x:x*speed,y:y*speed};
}

export function readControllers(sources){
 const get=side=>sources.find(s=>!s.hand&&s.handedness===side&&s.gamepad)?.gamepad;
 const left=get("left"),right=get("right"),walk=readStick(left),turn=readStick(right);
 const pressed=(pad,index)=>Boolean(pad?.buttons[index]?.pressed);
 return {forward:-walk.y,strafe:walk.x,turn:turn.x,
  teleportAxis:-(right?.axes[right.axes.length>=4?3:1]??0),
  vertical:Number(pressed(right,4))-Number(pressed(left,4)),
  menu:pressed(right,5)||pressed(left,5)};
}

export function teleportInput(state,axis,turn,available){
 if(!available)return {state:"blocked",aiming:false,released:false};
 if(Math.hypot(axis,turn)<.20)return {state:"ready",aiming:false,released:state==="aiming"};
 if(state==="aiming"&&axis<-.24)return {state:"blocked",aiming:false,released:false};
 if(state==="ready"&&axis>.64&&Math.abs(turn)<.50)state="aiming";
 return {state,aiming:state==="aiming",released:false};
}

export function heading(orientation){
 if(!orientation)return 0;
 const {x,y,z,w}=orientation;
 return Math.atan2(-2*(x*z+w*y),1-2*(x*x+y*y));
}

export function floorOffset(yaw,position){
 if(!position)return {x:0,z:0};
 const sin=Math.sin(yaw),cos=Math.cos(yaw);
 return {x:position.x*cos-position.z*sin,z:position.x*sin+position.z*cos};
}

export function viewerFloor(pose,position){
 const offset=floorOffset(pose.yaw,position);
 return {x:pose.x+offset.x,z:pose.z+offset.z};
}

export function teleportArc(pose,ray,viewer,canWalk){
 if(!ray)return null;
 const {position:p,orientation:{x,y,z,w}}=ray;
 const origin=viewerFloor(pose,p),player=viewerFloor(pose,viewer);
 const horizontal=floorOffset(pose.yaw,{x:-2*(x*z+w*y),z:2*(x*x+y*y)-1});
 const upward=2*(w*x-y*z);
 const originY=p.y+(pose.xrHeight??0);
 const points=[{...origin,y:originY}];
 const duration=(upward*6+Math.sqrt((upward*6)**2+16*Math.max(0,originY)))/8;
 if(!Number.isFinite(duration)||duration<=0)return null;
 const time=Math.min(duration,.95);
 const end={x:origin.x+horizontal.x*6*time,z:origin.z+horizontal.z*6*time};
 const span=Math.hypot(end.x-player.x,end.z-player.z);
 const samples=Math.max(1,Math.ceil(span/.08));
 let blocked=0;
 while(blocked<samples){
  const t=(blocked+1)/samples;
  if(!canWalk(player.x+(end.x-player.x)*t,player.z+(end.z-player.z)*t,blocked+1===samples))break;
  blocked++;
 }
 const clear=blocked===samples;
 const limit=time*(clear?1:Math.max(.07,blocked/samples));
 for(let i=1;i<=24;i++){
  const t=limit*i/24;
  points.push({x:origin.x+horizontal.x*6*t,y:Math.max(0,originY+upward*6*t-4*t*t),z:origin.z+horizontal.z*6*t});
 }
 return {points,target:clear&&duration<=.95&&span>.30?end:null};
}

export function teleportTo(pose,target,viewer){
 const offset=floorOffset(pose.yaw,viewer);
 pose.x=target.x-offset.x;pose.z=target.z-offset.z;
}

export function moveOnFloor(pose,dx,dz,canWalk,position){
 const offset=floorOffset(pose.yaw,position);
 const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.09));
 for(let i=0;i<steps;i++){
  const x=pose.x+dx/steps,z=pose.z+dz/steps;
  if(canWalk(x+offset.x,pose.z+offset.z))pose.x=x;
  if(canWalk(pose.x+offset.x,z+offset.z))pose.z=z;
 }
}

export function turnInPlace(pose,angle,viewer){
 const old=floorOffset(pose.yaw,viewer);
 pose.yaw+=angle;
 const next=floorOffset(pose.yaw,viewer);
 pose.x+=old.x-next.x;pose.z+=old.z-next.z;
}

export function shiftHeight(pose,amount,viewerY=1.65){
 const lowerLimit=Math.min(0,.22-(Number.isFinite(viewerY)?viewerY:1.65));
 pose.xrHeight=Math.max(lowerLimit,Math.min(riseLimit,(pose.xrHeight??0)+amount));
}

export function stepMovement(input,viewerYaw,pose,move){
 const yaw=pose.yaw+viewerYaw,sin=Math.sin(yaw),cos=Math.cos(yaw);
 move(input.forward*sin+input.strafe*cos,-input.forward*cos+input.strafe*sin);
}

export function walkInVR(input,pose,move){
 const forward=input.forward*(input.forward<0?1.10:1.65);
 const strafe=input.strafe*1.30;
 stepMovement({forward:forward*input.dt,strafe:strafe*input.dt},input.viewerYaw??0,pose,move);
}

export function smoothInput(previous,next,dt){
 for(const key of ["forward","strafe","turn","vertical"]){
  const blend=1-Math.exp(-dt*(next[key]===0||previous[key]*next[key]<0?22:13));
  const value=previous[key]+(next[key]-previous[key])*blend;
  previous[key]=Math.abs(value)<.006?0:value;
 }
 return previous;
}
