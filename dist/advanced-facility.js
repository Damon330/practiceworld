export const entry = {
 spawn:{x:-10.72,z:6.58,yaw:Math.PI/2,pitch:0},
 trainer:{x:-9.45,z:6.13},
 switch:{x:-12.12,z:7.73,height:1.22},
 reader:{x:-12.14,z:5.57,height:1.34},
 kit:{x:-9.68,z:6.93,height:1.03},
 mat:{x:-9.08,z:7.52,height:.029}
};

export const facilityStops=[
 {id:"hall-switch",name:"Data room light switch",...entry.switch,stand:[-11.15,7.43],topic:/light|switch.*light/i,
  text:"This wall switch on the entrance jamb controls the data room lights. Its pilot light shows when they are on. The power room has its own circuit."},
 {id:"kit-stop",name:"Inspection kit",x:entry.kit.x,z:entry.kit.z,stand:[entry.spawn.x,entry.spawn.z],height:entry.kit.height+.18,topic:/kit|tool/i,
  text:"The inspection kit starts on the stand by the entrance. Pick it up before rack service. Put it on the yellow-bordered service mat next to the stand."},
 {id:"service-mat",name:"Service mat",...entry.mat,stand:[-9.58,7.43],topic:/\b(?:service|staging|floor) mat\b/i,
  text:"The yellow-bordered service mat beside the kit stand is your staging point. Carry the inspection kit here, then select the mat to set the kit down. Keep the entrance passage clear."},
 {id:"monitor",name:"BMS and DCIM operations console",x:-9.8,z:2,stand:[-10.5,2],height:1.19,pointX:-9.82,topic:/monitor|bms|dcim|noc|alarm|temperature|inlet|console/i,
  text:"This local operator console shows building alarms on the BMS and rack inlet trends in DCIM. The sensor sits at the rack, and its readings travel to the console. Compare affected rack, time and trend with an independent reading before escalating."},
 {id:"network",name:"Network patch station",x:-9.6,z:-2.75,stand:[-10.35,-2.75],height:1.56,pointX:-9.82,topic:/network|patch|cable|fiber|fibre/i,
  text:"Trace the port and patch labels at both ends of a link. Check redundancy and service impact before requesting any physical change."},
 {id:"power",name:"Power room distribution and UPS",x:17,z:3,stand:[16.2,3],height:1.28,topic:/power room|power|switchgear|ups|pdu|electrical|generator/i,
  text:"This stop traces utility supply through switchgear and UPS to the rack PDU. Compare A and B paths and document any common upstream feed."},
 {id:"cooling",name:"Cooling plant and CDU",x:17,z:-5,stand:[16.2,-5],height:1.2,topic:/cooling|cdu|heat|airflow|chiller|pump/i,
  text:"The CDU circulates coolant and monitors equipment-loop conditions. Heat transfers to the facility loop. Compare supply and return readings on the same circuit."},
 {id:"egress",name:"Controlled access and exit",...entry.reader,stand:[-11.21,5.94],topic:/exit|egress|access|entrance/i,
  text:"The badge reader sits beside the opening so the marked passage stays clear. Use it for simulated access checks. Follow the marked exit route in an emergency."}
];

export function walkingRoute(start,goal,canWalk) {
 const step=.25;
 function clearSegment(a,b) {
  const samples=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.09));
  for(let i=1;i<=samples;i++){
   const t=i/samples;
   if(!canWalk(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t))return false;
  }
  return true;
 }
 if(clearSegment(start,goal))return [goal];
 const snap=p=>{
  const x=Math.round(p.x/step),z=Math.round(p.z/step);
  return [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]
   .map(([dx,dz])=>({x:(x+dx)*step,z:(z+dz)*step})).find(q=>clearSegment(p,q));
 };
 const origin=snap(start),target=snap(goal);
 if(!origin||!target)return null;
 const key=p=>Math.round(p.x/step)+","+Math.round(p.z/step);
 const queue=[origin],previous=new Map([[key(origin),null]]);
 for(let i=0;i<queue.length;i++){
  const from=queue[i],id=key(from);
  if(id===key(target)){
   const route=[goal];let cursor=from;
   while(cursor){route.unshift(cursor);cursor=previous.get(key(cursor));}
   const reduced=[];let anchor=start;
   for(let next=0;next<route.length;){
    let far=next;
    while(far+1<route.length&&clearSegment(anchor,route[far+1]))far++;
    anchor=route[far];reduced.push(anchor);next=far+1;
   }
   return reduced;
  }
  for(const [dx,dz] of [[step,0],[-step,0],[0,step],[0,-step]]){
   const p={x:from.x+dx,z:from.z+dz},id=key(p);
   if(previous.has(id)||!clearSegment(from,p))continue;
   previous.set(id,from);queue.push(p);
  }
 }
 return null;
}
