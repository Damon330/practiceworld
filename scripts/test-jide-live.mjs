// These protocol tests use synthetic events only. No API key, network or audio device.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createLiveVoice} from "../dist/jide-live.js";
import realtime from "../api/realtime.js";
import voice from "../api/voice.js";
import {Writable} from "node:stream";
import {destination,lightingCommand,rackCommand,rackComponent,spokenCommand} from "../dist/advanced-tutor-commands.js";
import {facilityStops} from "../dist/advanced-facility.js";

test("walking requests resolve scene names without calling a language model",()=>{
 const eq={facilityStops,stations:[]};
 for(const [message,target] of [
  ["Mr. Jide, please take me to the UPS","power"],["lead us into the cooling plant","cooling"],
  ["Walk me over to the service mat","service-mat"],["show me the monitoring station","monitor"],
  ["take me to rack 2","TR-02"],["go to the access gate","egress"],["bring me to the kit","kit-stop"]
 ])assert.equal(destination(message,eq)?.target,target,message);
 for(const message of ["Don't take me to the UPS","Show me how to switch off the lights","take me to TR-55","How do I find cooling?"])
  assert.equal(destination(message,eq),null,message);
 assert.equal(destination("take me to the rear of rack 3",eq).component,"Rear Door");
 assert.equal(destination("Take me to rack number two",eq).target,"TR-02");
 assert.equal(spokenCommand("Pick up the inspection kit"),"kit_pickup");
 assert.equal(spokenCommand("Put the inspection kit on the service mat"),"kit_stage");
 assert.equal(spokenCommand("Don't pick up the inspection kit"),null);
 assert.equal(rackCommand("open the front door on TR-02").action,"rack_door_open");
 const lights=["GPU Hall","Power room"];
 assert.equal(lightingCommand("go to the switch and turn off the lights",lights).action,"lighting_off");
 assert.equal(lightingCommand("please turn the power room lights on",lights).target,"Power room");
 assert.equal(lightingCommand("don't turn the lights off",lights),null);
});

test("every rack resolves both Dell servers and the backup independently",()=>{
 const scene=JSON.parse(readFileSync(new URL("../Unity/PracticeWorld/Assets/Generated/World.json",import.meta.url),"utf8"));
 const eq={facilityStops,stations:[]};
 for(const {id} of scene.racks){
  const parts=scene.controls.filter(c=>c.rack===id&&c.kind==="slide")
   .map(c=>({name:c.label,label:c.label,slide:true,power:c.lights.length>0}));
  for(const [request,expected] of [["Dell server one","Servers | Dell 01"],["server two","Servers | Dell 02"],["backup server","Server Backup"]]){
   const [power,slide,guide]=[
    rackCommand("power off "+id+" "+request),
    rackCommand("pull "+request+" out of "+id),
    destination("show me "+request+" in "+id,eq)
   ];
   assert.equal(power?.action,"rack_power_off");
   assert.equal(slide?.action,"rack_slide_out");
   assert.equal(guide?.action,"guide_rack");
   for(const command of [power,slide,guide]){
    assert.equal(command.target,id);
    assert.equal(rackComponent(parts,command.component)?.name,expected,JSON.stringify(command));
   }
  }
  assert.equal(rackComponent(parts,"server"),null,"An unspecified server is ambiguous");
 }
});

test("captions, interrupted turns and transcription failure choose only one response path",async t=>{
 const routed=[];
 const {live,emit,sent}=rig(t,text=>{routed.push(text);return text==="take me to the UPS";});
 await live.connect();
 function commit(item_id){
  for(const event of ["speech_started","speech_stopped","committed"])emit("input_audio_buffer."+event,{item_id});
 }
 const caption=(item_id,transcript)=>emit("conversation.item.input_audio_transcription.completed",{item_id,transcript});
 commit("a");commit("b");caption("a","turn off lights");caption("b","take me to the UPS");caption("b","take me to the UPS");
 assert.deepEqual(routed,["take me to the UPS"]);
 assert.equal(sent.length,0);
 commit("c");caption("c","Explain a UPS");assert.equal(sent.length,1);
 commit("d");emit("conversation.item.input_audio_transcription.failed",{item_id:"d"});caption("d","turn off lights");
 assert.deepEqual(sent.map(e=>e.type),["response.create","response.create"]);
 assert.equal(routed.length,2);
});

function mock(t,name,value){
 const old=Object.getOwnPropertyDescriptor(globalThis,name);
 Object.defineProperty(globalThis,name,{configurable:true,value});
 t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name]);
}
function api(body,headers={},method="POST"){
 const req={method,headers:{origin:"https://example.test",host:"example.test","content-type":"application/json",...headers},body};
 const res={setHeader(){},status(n){this.code=n;return this;},json(body){return [this.code,body];},send(body){return [this.code,body];}};
 return realtime(req,res);
}
test("only audio offers from the site can reach the Realtime API",async t=>{
 let requests=0;
 const sdp="v=0\r\nm=audio 9 test";
 mock(t,"fetch",async(url,{body})=>{
  requests++;assert.equal(body.get("sdp"),sdp);
  const settings=JSON.parse(body.get("session"));
  assert.equal(settings.audio.input.turn_detection.interrupt_response,true);
  assert.equal(settings.audio.input.turn_detection.create_response,requests===1);
  assert.equal(settings.audio.output.voice,"cedar");
  const values=settings.tools.find(tool=>tool.name==="operate_scene").parameters.properties.action.enum;
  assert.ok(values.includes("guide_rack")&&!values.includes("use_control"));
  return new Response("v=0\r\nanswer");
 });
 const previous=process.env.OPENAI_API_KEY;
 process.env.OPENAI_API_KEY="test-only";
 t.after(()=>{if(previous===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=previous;});
 assert.equal((await api({sdp},{},"GET"))[0],405);
 assert.equal((await api({sdp},{origin:"https://other.test"}))[0],403);
 assert.equal((await api({sdp:sdp+"\r\nm=video 9"}))[0],400);
 assert.equal((await api({sdp:"0"}))[0],400);
 assert.equal((await api({sdp},{"content-length":"41000"}))[0],413);
 assert.deepEqual(await api({sdp}),[200,"v=0\r\nanswer"]);
 assert.deepEqual(await api({sdp,localRouting:true}),[200,"v=0\r\nanswer"]);
 assert.equal(requests,2);
});

test("welcome and module narration use Cedar while the courtroom keeps its voice",async t=>{
 const previous=process.env.OPENAI_API_KEY;
 process.env.OPENAI_API_KEY="test-only";
 t.after(()=>{if(previous===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=previous;});
 const voices=[];
 mock(t,"fetch",async(url,{body})=>{
  voices.push(JSON.parse(body).voice);
  return new Response("mock");
 });
 for(const world of [undefined,"data-advance","law"]){
  const res=Object.assign(new Writable({write(chunk,encoding,next){next();}}),{setHeader(){},status(){return this;}});
  await voice({method:"POST",headers:{"content-type":"application/json"},body:{mode:"speech",text:"Welcome",world}},res);
 }
 assert.deepEqual(voices,["cedar","cedar","onyx"]);
});

function rig(t,routeCommand,modern=false){
 const sent=[],spoken=[],tools=[],phases=[];
 const channel={readyState:"open",send:s=>sent.push(JSON.parse(s)),close(){this.readyState="closed";}};
 const mic={stop(){this.stopped=true;}};
 const doc=new EventTarget();
 mock(t,"document",doc);
 mock(t,"window",new EventTarget());
 mock(t,"Audio",class{pause(){}});
 mock(t,"AudioContext",class{
  async resume(){} async close(){} createMediaStreamSource(){return {connect(){}};}
  createAnalyser(){return {getFloatTimeDomainData(wave){wave.fill(.07);}};}
 });
 mock(t,"navigator",{mediaDevices:{getUserMedia:async()=>({getAudioTracks:()=>[mic],getTracks:()=>[mic]})}});
 mock(t,"RTCPeerConnection",class{
  addTrack(){} createDataChannel(){return channel;}
  async createOffer(){return {sdp:"v=0"};}
  async setLocalDescription(desc){this.localDescription=desc;}
  async setRemoteDescription(){channel.onopen();}
  close(){}
 });
 mock(t,"fetch",async()=>new Response("v=0",{headers:modern?{"X-Voice-Protocol":"live-1.2"}:{}}));
 const live=createLiveVoice({routeCommand,phase:p=>phases.push(p),interrupt(){},transcript:(...s)=>spoken.push(s),
  tool:(...s)=>{tools.push(s);return "ok";},ended:p=>phases.push(p)});
 t.after(()=>live.stop());
 const emit=(type,e={})=>channel.onmessage({data:JSON.stringify({type,...e})});
 const start=id=>{
  emit("input_audio_buffer.speech_started",{item_id:id});
  emit("input_audio_buffer.speech_stopped",{item_id:id});
  emit("response.created",{response:{id}});
 };
 const done=id=>emit("response.done",{response:{id,status:"completed",output:[
  {type:"function_call",name:"operate_scene",arguments:'{"action":"flashlight_on"}',call_id:id}]}});
 return {doc,mic,live,emit,start,done,sent,spoken,tools,phases};
}

test("late calls cannot perform actions after interruption or manual cancellation",async t=>{
 const {live,start,done,emit,tools,sent,doc,mic}=rig(t);
 await live.connect();
 start("previous");start("current");done("previous");
 assert.equal(tools.length,0);
 done("current");done("current");
 assert.deepEqual(tools,[["operate_scene",{action:"flashlight_on"}]]);
 assert.equal(sent.at(-1).type,"response.create");
 start("cancelled");live.cancel();done("cancelled");
 assert.equal(tools.length,1);
 doc.hidden=true;doc.dispatchEvent(new Event("visibilitychange"));
 assert.ok(mic.stopped);
 emit("input_audio_buffer.speech_started");
 assert.equal(live.sample(),null);
});

test("one continuous playback buffer spanning tool and confirmation returns to listening",async t=>{
 const {live,start,done,emit,phases,spoken}=rig(t);
 await live.connect();
 start("a");emit("output_audio_buffer.started",{response_id:"a"});done("a");
 emit("response.created",{response:{id:"b"}});
 emit("response.output_audio_transcript.done",{response_id:"b",transcript:"The flashlight is on."});
 emit("conversation.item.input_audio_transcription.completed",{item_id:"a",transcript:"Switch it on."});
 emit("output_audio_buffer.stopped",{response_id:"b"});
 assert.equal(phases.at(-1),"Listening");
 assert.equal(spoken[0][2],spoken[1][2]);
});

test("ending Live during the permission prompt stops a late microphone stream",async t=>{
 const {live,mic,phases}=rig(t);
 let deliver;
 navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{deliver=resolve;});
 const connecting=live.connect();
 live.stop();
 deliver({getTracks:()=>[mic]});
 await connecting;
 assert.equal(mic.stopped,true);
 assert.ok(!phases.includes("Listening"));
});

test("microphone denial ends the connection without starting a call",async t=>{
 const {live,phases}=rig(t);
 navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException("Denied","NotAllowedError");};
 await live.connect();
 assert.match(phases.at(-1),/microphone access/);
 assert.equal(live.listener,null);
});

test("a spoken end_live request releases the mic without sending a new response",async t=>{
 const {live,mic,sent,emit,start}=rig(t);
 await live.connect();start("a");
 emit("response.done",{response:{id:"a",status:"completed",output:[
  {type:"function_call",name:"end_live",arguments:"{}",call_id:"stop"}
 ]}});
 assert.ok(mic.stopped);
 assert.equal(sent.length,0);
});


test("Live 1.2 exchanges audio SDP and delegates only simulator tools",async t=>{
 const previous=process.env.OPENAI_API_KEY;
 process.env.OPENAI_API_KEY="test-only";
 t.after(()=>{if(previous===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=previous;});
 let request;
 mock(t,"fetch",async(url,{body})=>{
  request={url,...JSON.parse(body)};
  return Response.json({transport:{sdp:"v=0 answer"}},{status:201});
 });
 const sdp="v=0\r\nm=audio 9 test";
 assert.deepEqual(await api({sdp,protocol:"live-1.2"}),[200,"v=0 answer"]);
 assert.equal(request.url,"https://api.openai.com/v1/live/sessions");
 assert.equal(request.session.model,"gpt-live-1.2");
 assert.equal(request.session.audio.output.voice,"cedar");
 assert.deepEqual(request.transport,{type:"webrtc",sdp});
 assert.deepEqual(request.session.delegation.responses.tools.map(t=>t.name),["inspect_scene","operate_scene","end_live"]);
});

test("Live 1.2 waits for startup, merges captions and suppresses duplicate and stale operations",async t=>{
 const {live,mic,emit,tools,spoken,sent}=rig(t,()=>assert.fail("second route"),true);
 await live.connect();
 assert.equal(mic.enabled,false);
 emit("session.started");
 assert.equal(mic.enabled,true);
 const say=delta=>emit("session.input_transcript.delta",{delta});
 const delegate=id=>emit("session.delegation.created",{delegation:{id,target:"responses"}});
 const call=(id,call_id,name="operate_scene")=>emit("response.event",{delegation_id:id,event:{
  type:"response.output_item.done",item:{type:"function_call",call_id,name,arguments:'{"action":"rack_door_open","target":"TR-03"}'}
 }});
 say("Open");say(" rack 3");delegate("d");call("d","1");call("d","1");call("d","2");
 assert.equal(tools.length,1);
 assert.equal(tools[0][1].target,"TR-03");
 assert.deepEqual(sent.map(x=>x.type),["response.item.create","response.create","response.item.create","response.create"]);
 live.cancel();call("d","3");call("d","4","end_live");
 assert.equal(tools.length,1);
 assert.equal(mic.enabled,true);
 emit("session.input_transcript.delta",{delta:"Stop listening",start_ms:3000,end_ms:3500});
 live.stop();
 assert.equal(mic.stopped,true);
 assert.ok(spoken[0][1].startsWith("Open rack 3"));
});

test("Live 1.2 a new request invalidates outstanding actions and can disconnect",async t=>{
 const {live,mic,emit,tools}=rig(t,null,true);
 await live.connect();emit("session.started");
 for(const id of [1,2]){
  emit("session.input_transcript.delta",{delta:id===1?"Open the rack":"Stop listening",start_ms:id*1000,end_ms:id*1000+500});
  emit("session.delegation.created",{offset_ms:id*1000+510,delegation:{id,target:"responses"}});
 }
 for(const id of [1,2])emit("response.event",{delegation_id:id,event:{type:"response.output_item.done",
  item:{type:"function_call",call_id:String(id),name:id===1?"operate_scene":"end_live",arguments:"{}"}}});
 assert.equal(tools.length,0);
 assert.equal(mic.stopped,true);
});
