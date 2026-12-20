export function learnerFirstName(name){
 const token=String(name??"").trim().split(/\s+/)[0]??"";
 return token.match(/[\p{L}][\p{L}\p{M}'’-]*/u)?.[0].slice(0,28)??"";
}

export function grantReward(state,id,points){
 const earned=state.rewards??={};
 if(Object.hasOwn(earned,id))return 0;
 earned[id]=points;
 return points;
}

export function rewardTotal(state){
 return Object.values(state.rewards??{}).reduce((total,points)=>total+points,0);
}

export function rewardPreviousProgress(state,modules){
 for(let index=0;index<modules;index++){
  grantReward(state,"knowledge-"+index,10);
  grantReward(state,"module-"+index,40);
 }
 if(Number.isInteger(state.quiz)&&state.quiz===modules)grantReward(state,"knowledge-"+modules,10);
}

export function stepAround(position,target,maxStep,canWalk,player=null){
 const dx=target.x-position.x,dz=target.z-position.z,length=Math.hypot(dx,dz);
 if(length<=.035)return true;
 const step=Math.min(length,maxStep);
 const previous=player?Math.hypot(position.x-player.x,position.z-player.z):Infinity;
 const angles=previous<.85?[0,.58,-.58,1.12,-1.12,1.62,-1.62]:[0];
 for(const angle of angles){
  const c=Math.cos(angle),s=Math.sin(angle);
  const x=position.x+step*(dx*c-dz*s)/length,z=position.z+step*(dx*s+dz*c)/length;
  if(!canWalk(x,z))continue;
  if(player){
   const next=Math.hypot(x-player.x,z-player.z);
   if(next<.66&&next<=previous+.001)continue;
  }
  position.x=x;position.z=z;
  return angle===0&&length<=step+.001;
 }
 return false;
}

export function chooseYieldSpot(position,player,canWalk){
 const dx=position.x-player.x,dz=position.z-player.z;
 const angle=Math.atan2(dz,dx);
 for(const offset of [0,.68,-.68,1.3,-1.3,2.1,-2.1]){
  const x=position.x+Math.cos(angle+offset)*.65,z=position.z+Math.sin(angle+offset)*.65;
  if(canWalk(x,z)&&Math.hypot(x-player.x,z-player.z)>.66)return {x,z};
 }
 return null;
}
