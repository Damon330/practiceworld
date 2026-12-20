const standbyDelay=8;
const batteryRuntime=35;
const round=value=>Number(value.toFixed(1));
const server=part=>part.power&&!part.button&&/^Servers\s*\|/i.test(part.name);

export function createOperations(stations){
 let utility=true,standbyAvailable=true,coolingEnabled=true,feedB=true,uplink=true;
 let now=0,outage=0,battery=batteryRuntime,inlet=24,lastSample=-Infinity;
 let source="Utility",events=[],trend=[],lastAlarms=new Map(),snapshot;
 const acknowledged=new Set();
 const controls={utility:value=>{utility=value;},standbyAvailable:value=>{standbyAvailable=value;},
  coolingEnabled:value=>{coolingEnabled=value;},feedB:value=>{feedB=value;},uplink:value=>{uplink=value;}};
 const append=(type,text)=>{events=[{at:Math.floor(now),type,text},...events].slice(0,24);};
 function update(dt=0,force=false){
  now+=dt;
  outage=utility?0:outage+dt;
  const running=standbyAvailable&&!utility&&outage>=standbyDelay;
  battery=Math.max(0,Math.min(batteryRuntime,battery+(utility||running?dt*.5:-dt)));
  const nextSource=utility?"Utility":running?"Standby generator":battery>0?"UPS battery":"Offline";
  if(source!==nextSource){source=nextSource;append("Source",source);}
  const energized=source!=="Offline",a=energized,b=energized&&feedB;
  const cooling=coolingEnabled&&(utility||running);
  const racks=stations.map((station,index)=>{
   const rackInlet=round(inlet+.3*(index%5-2));
   const modules=station.parts.filter(server).map(part=>{
    const on=energized&&part.value.power!==false;
    return {name:part.label,on,status:!energized?"No supply":!on?"Powered off":rackInlet>=36?"Thermal risk":"Online"};
   });
   const online=modules.filter(part=>part.on).length;
   return {id:station.id,modules,online,inlet:rackInlet,load:round(online*1.35)};
  });
  const total=racks.reduce((sum,rack)=>sum+rack.modules.length,0);
  const online=racks.reduce((sum,rack)=>sum+rack.online,0);
  const link=energized&&uplink;
  const itKW=round(energized?online*1.35+3.5:0);
  const target=cooling?24:itKW>0?40:27;
  inlet+=(target-inlet)*(1-Math.exp(-dt/(cooling?22:34)));
  const facilityKW=round(itKW+(utility||running?3.5:0)+(cooling?9+itKW*.18:0));
  const alarms=new Map();
  if(!utility)alarms.set("utility","Utility supply lost");
  if(!energized)alarms.set("supply","Critical bus offline · verify service impact");
  else if(!b)alarms.set("feedB","Rack B feed unavailable · redundancy degraded");
  if(!utility&&!running&&battery<=10&&energized)alarms.set("battery","UPS battery runtime low");
  if(!cooling)alarms.set("cooling","Cooling flow unavailable");
  if(inlet>=30)alarms.set("thermal","Training inlet threshold exceeded");
  if(energized&&online<total)alarms.set("server",`${total-online} server(s) powered off`);
  if(energized&&!link)alarms.set("network","Simulated upstream link unavailable · verify service reachability");
  for(const [id,text] of alarms)if(!lastAlarms.has(id))append("Alarm",text);
  for(const [id,text] of lastAlarms)if(!alarms.has(id)){acknowledged.delete(id);append("Clear",text);}
  lastAlarms=alarms;
  if(force||now-lastSample>=1){
   lastSample=now;
   trend=[...trend,{second:Math.floor(now),inlet:round(inlet),itKW}].slice(-60);
  }
  snapshot={second:Math.floor(now),utility,standbyAvailable,coolingEnabled,feedB,uplink,link,source,a,b,cooling,
   battery:Math.ceil(battery),batteryPercent:Math.round(battery/batteryRuntime*100),inlet:round(inlet),
   supply:cooling?18:null,returnTemp:cooling?round(18+Math.max(2,itKW/19)):null,
   flow:cooling?round(58+itKW*.15):0,pressure:cooling?120:0,
   itKW,facilityKW,pue:itKW>0&&cooling?round(facilityKW/itKW):null,
   standby:utility?(standbyAvailable?"Available":"Unavailable"):running?"Running":standbyAvailable?"Starting":"Unavailable",
   racks,online,total,alarms:[...alarms.values()],
   activeAlarms:[...alarms].map(([id,text])=>({id,text,acknowledged:acknowledged.has(id)})),events,trend};
  return snapshot;
 }
 update(0,true);
 return {get snapshot(){return snapshot;},update,acknowledge(id){
  if(!lastAlarms.has(id)||acknowledged.has(id))return false;
  acknowledged.add(id);append("Acknowledged",lastAlarms.get(id));update();return true;
 },change(input,value){
  if(!Object.hasOwn(controls,input)||typeof value!=="boolean"||snapshot[input]===value)return false;
  controls[input](value);
  return Boolean(update(0,true));
 }};
}
