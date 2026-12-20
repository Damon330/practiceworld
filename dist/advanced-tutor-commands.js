export {visits,fieldText,fieldRequest} from "./field-visit.js";
const verbs="(?:turn|switch|put)";
const torch="(?:the )?(?:flash\\s?light|torch)";
const modifier=/^(?:please )?(?:(?:can|could|would|will) you(?: please)? |(?:i would like you to|i'd like you to) )?(?:help me )?/;
const normalizeWords=value=>String(value??"").toLowerCase().replace(/[‘’]/g,"'").replace(/[^\p{L}\p{N}\s'-]/gu," ").replace(/\s+/g," ").trim();
const rackNumbers="zero one two three four five six seven eight nine ten eleven twelve thirteen".split(" ");
const commandWords=value=>normalizeWords(value)
 .replace(/\b(?:t[ -]?r|(?:training )?rack(?: number)?) (?:zero |oh )?([a-z]+|\d{1,2})\b/g,(original,n)=>{
  const id=/^\d+$/.test(n)?Number(n):rackNumbers.indexOf(n);
  return id>0?"tr-"+String(id).padStart(2,"0"):original;
 })
 .replace(/^(?:(?:hey|hello|hi|please|okay|ok|mr|mister|jide|ajide|jiday)\s+)+/,"")
 .replace(modifier,"").replace(/ please$/,"")
 .replace(/^(?:go (?:over )?to (?:the )?(?:data room )?(?:light )?switch and |go (?:ahead )?and )/,"");
const negated=value=>/\b(?:don't|dont|do not|never|without|avoid|instead of)\b/.test(value);
const quoted=value=>/^\s*["'“‘]/.test(String(value??""));
const rackIdPattern=/\btr[ -]?(0?[1-9]|1[0-3])\b/;
const fixed=new Map([
 ["open equipment","open_equipment"],["show equipment list","open_equipment"],["list equipment","open_equipment"],
 ["open racks","open_racks"],["show all racks","open_racks"],["list racks","open_racks"],
 ["return to course","return_to_course"],["back to course","return_to_course"],["resume course","return_to_course"],
 ["continue training","return_to_course"],["begin training","begin_training"],["start training","begin_training"],
 ["open incident drills","open_practical"],["open practical","open_practical"],["show my progress","open_skills"],
 ["show controls","show_controls"],["keyboard shortcuts","show_controls"],["reset view","view_reset"],["return to entrance","reset_position"],["reset my position","reset_position"],
 ["raise view","view_up"],["go up","view_up"],["lower view","view_down"],["go down","view_down"],["look up","look_up"],["look down","look_down"],
 ["pick up inspection kit","kit_pickup"],["pick up the kit","kit_pickup"],["set down inspection kit","kit_drop"],
 ["set down the kit","kit_drop"],["put down the kit","kit_drop"],["locate inspection kit","kit_locate"],
 ["find the inspection kit","kit_locate"],
 ["teach this module","teach_current"],["read this briefing","read_briefing"],["read the briefing","read_briefing"],
 ["open training setup","open_setup"],["open procedure library","open_procedures"],["show standards","open_references"],
 ["open rack service","open_service"],["open instructor replay","open_replay"],["open supervisor sheet","open_signoff"],
 ["walk forward","step_forward"],["step forward","step_forward"],["walk backward","step_back"],["step back","step_back"],
 ["step left","step_left"],["step right","step_right"],["turn left","turn_left"],["turn right","turn_right"],
 ["show console","console_show"],["hide console","console_hide"],["show 2d console","view_2d"],["show 3d scene","view_3d"],
 ["fullscreen","fullscreen_on"],["enter fullscreen","fullscreen_on"],["exit fullscreen","fullscreen_off"],
 ["play last reply","replay_voice"],["repeat your last reply","replay_voice"],["interact","interact"],["stop","stop"],["stop talking","stop"],["stop walking","stop"],["cancel tour","stop"]
]);

const lightingNames=new Map([
 ["gpu hall",["data room","data hall","server room","server hall","hall","data centre","data center"]],
 ["power room",["electrical room","ups room","power house","powerhouse"]],
 ["cooling plant",["cooling room","mechanical room","plant room"]],
 ["reception",["lobby"]],
 ["controlled access",["access room","access corridor","security vestibule"]],
 ["exterior entry",["exterior entrance","outside entrance","outside entry"]]
]);

export function lightingCommand(message,circuits,pending=null){
 const text=normalizeWords(message);
 if(quoted(message)||negated(text))return null;
 const matchCircuit=value=>{
  const room=value.replace(/^(?:the |in |at |for )+/,"").replace(/ (?:lights?|lighting|lighting circuit)$/,"").replace(/'s$/,"").trim();
  return circuits.find(name=>{
   const key=name.toLowerCase();
   return room===key||lightingNames.get(key)?.includes(room);
  });
 };
 const shortName=pending?matchCircuit(text):null;
 if(shortName)return {action:pending,target:shortName};
 const command=commandWords(text);
 const first=command.match(/^(?:turn|switch|put) (on|off|of) (?:the )?(.+)$/);
 const last=command.match(/^(?:turn|switch|put) (?:the )?(.+) (on|off|of)$/);
 const direction=first?.[1]??last?.[2],object=first?.[2]??last?.[1];
 if(!object||!/\b(?:lights?|lighting)\b/.test(object))return null;
 const target=matchCircuit(object.replace(/^(?:lights?|lighting)(?: circuit)?(?: in| at| for)?(?: |$)/,""));
 if(!target&&!/^(?:room )?(?:lights?|lighting)(?: circuit)?$/.test(object))return null;
 return {action:direction==="on"?"lighting_on":"lighting_off",target};
}

export function spokenCommand(message){
 const text=normalizeWords(message);
 if(quoted(message)||negated(text))return null;
 const command=commandWords(text);
 const flame=command.match(new RegExp("^"+verbs+" (on|off) "+torch+"$"))||
  command.match(new RegExp("^"+verbs+" "+torch+" (on|off)$"))||
  command.match(/^(?:flash\s?light|torch) (on|off)$/);
 if(flame)return "flashlight_"+flame[1];
 if(/^(?:pick up|collect|get|grab|take) (?:the )?(?:inspection |service )?kit$/.test(command))return "kit_pickup";
 if(/^(?:set down|put down|drop) (?:the )?(?:inspection |service )?kit$/.test(command))return "kit_drop";
 if(/^(?:stage|put|set|place|return) (?:the )?(?:inspection |service )?kit (?:on|onto|to) (?:the )?service mat$/.test(command))return "kit_stage";
 return fixed.get(command)??null;
}

export function rackTarget(value){
 const text=normalizeWords(value);
 const match=text.match(rackIdPattern);
 if(match)return "TR-"+match[1].padStart(2,"0");
 return /\b(?:nearest|closest) rack\b|^nearest$/.test(text)?"NEAREST":null;
}

export function equipmentLabel(value){
 let text=normalizeWords(value).replace(/\bservers\b/g,"server").replace(/^(?:the|a|an)\s+/,"");
 if(/^(?:server backup|backup server)$/.test(text))return "server backup";
 const server=text.match(/^(?:(?:server|dell) ?){1,2}(?:number )?(0?[12]|one|two)$/);
 if(server)return "server dell "+(/^(?:0?1|one)$/.test(server[1])?"01":"02");
 return text;
}

export function rackComponent(parts,value,kind){
 const text=equipmentLabel(value);
 if(!text)return null;
 const available=parts.filter(part=>!kind||part[kind]);
 const identities=part=>[part.name,part.label].map(equipmentLabel);
 const exact=available.filter(part=>identities(part).includes(text));
 if(exact.length)return exact.length===1?exact[0]:null;
 const partial=available.filter(part=>identities(part).some(label=>(" "+label+" ").includes(" "+text+" ")));
 return partial.length===1?partial[0]:null;
}

export function rackCommand(message,selectedRack,selectedComponent){
 const text=commandWords(message);
 if(quoted(message)||negated(text))return null;
 const door=text.match(/^(open|close) (?:the )?(?:(front|rear|back) )?(?:rack )?door(?: (?:on|at|of) (.+))?$/);
 const startPower=text.match(/^(?:turn|switch|power) (on|off) (.+)$/);
 const endPower=text.match(/^(?:turn|switch|power) (.+) (on|off)$/);
 const slide=text.match(/^(slide|pull|extend|reseat|push|put) (out |in )?(.+?)(?: (out|in|back))?$/);
 const object=door?.[3]??startPower?.[2]??endPower?.[1]??slide?.[3]??"";
 const selected=/^(?:the )?selected (?:rack|component|equipment|part)$/.test(object);
 const target=rackTarget(object)??(selected?selectedRack:null);
 if(!target||Array.from(object.matchAll(new RegExp(rackIdPattern.source,"g"))).length>1)return null;
 if(door)return {action:"rack_door_"+door[1],target,component:door[2]&&door[2]!=="front"?"Rear Door":"Front Door"};
 const location=object.match(/\s+(?:(?:in|on|at|of|from)\s+)?(?:the\s+)?(?:rack\s+)?(?:tr[ -]?(?:0?[1-9]|1[0-3])|(?:nearest|closest) rack)$/);
 const leading=object.match(/^(?:the\s+)?(?:rack\s+)?tr[ -]?(?:0?[1-9]|1[0-3])\s+/);
 let component=(selected?selectedComponent:location?object.slice(0,location.index):leading?object.slice(leading[0].length):"")?.trim();
 if(!component)return null;
 if(startPower||endPower)return {action:"rack_power_"+(startPower?.[1]??endPower[2]),target,component};
 if(!slide)return null;
 const trailing=component.match(/ (out|in|back)$/);
 if(trailing)component=component.slice(0,trailing.index);
 const direction=(slide[2]??slide[4]??trailing?.[1]??({pull:"out",extend:"out",reseat:"in",push:"in"}[slide[1]]??"")).trim();
 return direction?{action:"rack_slide_"+(direction==="back"?"in":direction),target,component}:null;
}

export function tourRequest(message){
 const text=commandWords(message);
 if(quoted(message)||negated(text))return null;
 const target=text.match(/^(?:show me|(?:take|bring|guide|lead|escort|walk|direct) (?:me|us) (?:over )?(?:to|into)|(?:go|walk|move|head) (?:over )?(?:to|into)|find|locate|where's|where (?:is|are|can i find)|i (?:can't|cannot) (?:find|see))\s+(.+)$/)?.[1];
 if(!target||/^(?:how|why|what|whether|if)\b/.test(target))return null;
 return target.replace(/^the /,"");
}

export function destination(message,equipment){
 const raw=tourRequest(message);
 if(!raw||/\b(?:and then|instead|without|if|or|and (?:turn|switch|open|close|shut))\b/.test(raw))return null;
 const target=raw.replace(/\b(?:training )?rack (?:number )?(\d{1,2})\b/,"tr-$1");
 const id=rackTarget(target);
 if(id){
  if(Array.from(target.matchAll(new RegExp(rackIdPattern.source,"g"))).length>1)return null;
  const part=target.replace(/\b(?:rack )?tr[ -]?\d+|(?:nearest|closest) rack/,"").replace(/\b(?:the|on|in|at|of|front|rear|back|door)\b/g," ").trim();
  return {action:"guide_rack",target:id,component:part||(/\b(?:rear|back)\b/.test(target)?"Rear Door":"")};
 }
 if(/\b(?:tr[ -]?\d+|rack \d+)\b/.test(target))return null;
 if(/^(?:a |server |training )?racks?$/.test(target))return {action:"guide_rack",target:"NEAREST"};
 const aliases={"powerhouse":"power","power house":"power","distribution room":"power","server room":"hall-switch","data hall":"hall-switch","data room":"hall-switch","main entrance":"egress","badge reader":"egress","security gate":"egress","mat":"service-mat","toolbox":"kit-stop","operations desk":"monitor"};
 const stop=equipment.facilityStops.find(item=>item.id===target||item.name.toLowerCase()===target);
 const named=stop?.id??(Object.hasOwn(aliases,target)?aliases[target]:null);
 if(named)return {action:"guide_facility",target:named};
 const matches=equipment.stations.flatMap(s=>{
  const p=rackComponent(s.parts,target);
  return p?[{action:"guide_rack",target:s.id,component:p.label}]:[];
 });
 const selected=matches.find(m=>m.target===equipment.selected);
 if(selected||matches.length===1)return selected??matches[0];
 const stations=equipment.facilityStops.filter(s=>s.topic.test(target));
 return stations.length===1?{action:"guide_facility",target:stations[0].id}:null;
}

export function spokenChoice(message,choices){
 const normalize=text=>String(text).toLowerCase().replace(/[.!?,:]+/g,"").trim();
 const text=normalize(message);
 const match=text.match(/^(?:(?:i choose|select|choose|my answer is)\s+)?(?:option|answer|choice)\s+(one|two|three|four|[1-4])$/);
 if(match){
  const digits={one:1,two:2,three:3,four:4};
  return choices[(digits[match[1]]??Number(match[1]))-1]??null;
 }
 const label=text.match(/^(?:i choose|select|choose|my answer is)\s+(.+)/)?.[1];
 if(label)return choices.find(item=>normalize(item.label)===normalize(label))??null;
 return null;
}

export function spokenControl(message,controls){
 const normalize=text=>String(text).toLowerCase().replace(/^[\s"'“]+|[\s.!?,:"'”]+$/g,"").replace(/\s+/g," ");
 const text=normalize(message).replace(/^please /,"").replace(/ please$/,"");
 const label=text.match(/^(?:(?:can|could|would|will) you )?(?:press|click|select|choose) (?:the )?(.+?)$/)?.[1];
 if(!label)return null;
 const matches=controls.filter(item=>normalize(item.label)===normalize(label));
 return matches.length===1?matches[0]:null;
}
