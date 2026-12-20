import "./world-registry.js?v=litigation2";
import {addTrainer} from "./trainer-model.js?v=robes1";
import {createPoseDirector} from "./jide-poses.js?v=classroom-1";
import {createSpeechTrack} from "./jide-speech.js";
import {createJideAudio} from "./jide-audio.js?v=profiles1";
import {createLiveVoice} from "./jide-live.js?v=actors2";

// A world owns one cast. Only explicitly registered actions reach the simulator.
export class WorldActor {
 constructor(scene,{id,name,world,asset,actions={},profile,status=()=>{}}){
  this.profile=profile;
  this.config=globalThis.practiceWorlds[profile]?.actors.find(a=>a.id===id);
  if(profile&&!this.config)throw Error("Unregistered actor");
  if(this.config){
   name=this.config.name;
   const uniform=profile==="law"&&(id==="judge"?"Judge":id==="counsel"||id==="respondent"?"Barrister":null);
   asset=this.config.model==="eric"?new URL(uniform?"./assets/"+uniform+".glb?v=robes1":"./assets/eric-clerk.glb",import.meta.url).href:undefined;
  }
  Object.assign(this,{id,name,world,actions,status});
  this.director=createPoseDirector();
  this.model=addTrainer(scene,{shared:false,softLighting:true,facialRig:true,asset});
 }
 get ready(){return this.model.ready}
 get drop(){return this.model.drop}
 get pointReady(){return this.model.pointReady}
 whenReady(){return this.model.whenReady()}
 operate(name,args){
  return (!this.config||this.config.permissions.includes(name))&&Object.hasOwn(this.actions,name)?this.actions[name](args):"Unavailable in this world.";
 }
 connect(options){
  this.disconnect();
  this.live=createLiveVoice({createSpeechTrack,tool:(n,a)=>this.operate(n,a),...options,world:this.world,speakerName:this.name});
  return this.live;
 }
 disconnect(){this.live?.stop();this.live=null}
 speak(text){
  this.audio??=createJideAudio({player:new Audio(),world:this.world,speaker:this.name,profile:this.profile,actor:this.id,status:this.status,createSpeechTrack});
  return this.audio.play(text);
 }
 update(dt,state){
  if(!state)return this.model.update(dt,null);
  const liveFace=state.gesture===undefined?this.live?.sample():null;
  const face=liveFace??this.audio?.face??state.face;
  const speaking=Boolean(liveFace||this.audio?.speaking||state.speaking);
  const listener=this.live?.listener??state.listener;
  const text=this.live?.spokenText||this.audio?.spokenText||state.text||"";
  const gesture=state.gesture??this.director.update(dt,{speaking,text,heard:listener?.heard,thinking:state.thinking});
  this.model.update(dt,{...state,speaking,gesture,face,listener});
 }
 dispose(){this.disconnect();this.audio?.cancel();this.model.dispose()}
}
export class DataInstructor extends WorldActor{
 constructor(scene){super(scene,{profile:"data-advance",id:"jide",name:"Mr Jide",world:"data"})}
}
export class CourtActor extends WorldActor{
 constructor(scene,profile={}){
  super(scene,{profile:"law",id:"ahmed",name:"Ahmed",world:"law",asset:new URL("./assets/eric-clerk.glb",import.meta.url).href,...profile});
 }
}
export class WorldCast{
 constructor(scene){this.scene=scene;this.members=new Map()}
 add(Type,profile){
  const actor=new Type(this.scene,profile);
  if(this.members.has(actor.id)){actor.dispose();throw Error("Duplicate actor ID")}
  this.members.set(actor.id,actor);return actor;
 }
 stop(){
  this.pending=null;this.controller?.abort();this.controller=null;this.dialogue=null;this.speaker=this.previousSpeaker=null;
  for(const actor of this.members.values()){actor.audio?.cancel();actor.place=null;}
 }
 async discuss({world,message,places={},onLine,status,history=[],voice=true}){
  this.stop();
  const roster=globalThis.practiceWorlds[world].actors.map(role=>this.members.get(role.id)).filter(a=>a?.profile===world&&a.config.permissions.includes("discuss"));
  if(roster.length<2)throw Error("At least two actors required");
  const controller=this.controller=new AbortController(),signal=controller.signal;
  this.dialogue=[];
  const seen=new Set();
  let actor=roster[0];
  const log=(name,text)=>{history.push({name,text});if(history.length>12)history.shift();onLine(name,text)};
  log("Learner",message);
  try{
   await Promise.all(roster.map(a=>a.whenReady()));
   signal.throwIfAborted();
   for(const a of roster)a.place=places[a.id];
   for(let i=0;i<roster.length+1;i++){
    if(i===roster.length)actor=roster[0];
    this.previousSpeaker=this.speaker;this.speaker=actor.id;
    status(actor.name+" is considering the discussion…");
    const response=await fetch("./api/tutor",{method:"POST",headers:{"Content-Type":"application/json"},
     signal:AbortSignal.any([signal,AbortSignal.timeout(27000)]),
     body:JSON.stringify({mode:"discussion",world,actor:actor.id,message:i===0?message:i===roster.length?"Summarise the disagreement and ask the learner one question.":"Respond to the last speaker in character.",
      history:history.slice(-8).map(({name,text})=>({role:name==="Learner"?"user":"assistant",content:name+": "+text}))})});
    const result=await response.json();signal.throwIfAborted();
    if(!response.ok||!result.reply)throw Error(result.error||"No reply received");
    log(actor.name,result.reply);seen.add(actor.id);
    if(voice){
     const playback=actor.speak(result.reply);
     await new Promise(resolve=>{
      signal.addEventListener("abort",resolve,{once:true});
      playback.addEventListener("end",resolve,{once:true});
      playback.addEventListener("error",resolve,{once:true});
     });
     signal.throwIfAborted();
    }
    actor=roster.find(a=>a.id===result.next&&!seen.has(a.id))??roster.find(a=>!seen.has(a.id))??roster[0];
   }
   status("Your turn. Add a question or challenge a point.");
  }catch(error){if(!signal.aborted)status(error.message||"Discussion interrupted.");}
  finally{if(this.controller===controller)this.stop()}
 }
 exchange(lines,onLine,done,places={}){
  this.stop();
  for(const [id,place] of Object.entries(places))this.members.get(id).place=place;
  const queue=this.dialogue=lines.slice();
  const advance=()=>{
   if(this.dialogue!==queue)return;
   const line=queue.shift();
   if(!line){this.stop();done?.(true);return}
   const [id,text]=line,actor=this.members.get(id);
   this.previousSpeaker=this.speaker;this.speaker=id;
   const playback=actor.speak(text);
   onLine(actor,text);
   playback.addEventListener("end",advance,{once:true});
   playback.addEventListener("error",()=>{if(this.dialogue===queue){this.stop();done?.(false)}},{once:true});
  };
  advance();
 }
 dispose(){this.stop();for(const actor of this.members.values())actor.dispose();this.members.clear()}
}
