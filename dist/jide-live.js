// Each committed utterance has one owner, either the simulator or Realtime.
export function canGoLive(){
 return Boolean(window.RTCPeerConnection && window.AudioContext && navigator.mediaDevices?.getUserMedia);
}

function meter(context,stream){
 const source=context.createMediaStreamSource(stream),analyser=context.createAnalyser();
 analyser.fftSize=1024;
 source.connect(analyser);
 const wave=new Float32Array(analyser.fftSize);
 return ()=>{
  analyser.getFloatTimeDomainData(wave);
  let sum=0;
  for(const value of wave)sum+=value*value;
  return Math.min(1,Math.sqrt(sum/wave.length)*9);
 };
}

export function createLiveVoice({world="data",speakerName="Mr Jide",phase,interrupt,transcript,tool,ended,createSpeechTrack,routeCommand}){
 const abort=new AbortController(),{signal}=abort;
 const player=new Audio();
 player.autoplay=true;
 let pc,channel,stream,context,timeout,disconnect,idle,deadline,micLevel,voiceLevel;
 let listening=false,playing=false,accept=false,active="",audioId="",turn=0,operated=false;
 let text="",track=null,startTime=0,trackAt=0;
 // GPT-Live streams continuous speech. Only delegated Responses calls own actions.
 let live12=false,started=false,lastSound=-Infinity,delegation=null;
 const captions=new Map();
 function flush(speaker){
  const part=captions.get(speaker);
  if(!part)return;
  captions.delete(speaker);clearTimeout(part.timer);
  if(part.value.trim())transcript(speaker,part.value.trim(),part.turn);
  if(speaker==="You")listening=false;
 }
 function caption(event){
  const input=event.type==="session.input_transcript.delta",speaker=input?"You":speakerName;
  if(!event.delta)return;
  let part=captions.get(speaker);
  if(part&&event.start_ms-part.end>900){flush(speaker);part=null;}
  if(input&&part&&delegation&&!delegation.stale&&event.start_ms>=delegation.offset) {flush(speaker);part=null;}
  if(!part){
   if(input){
    flush(speakerName);++turn;operated=false;listening=true;
    if(delegation&&!(event.end_ms<=delegation.offset))delegation.stale=true;
    player.muted=false;interrupt();if(!playing)phase("Hearing you");
   }
   part={value:"",turn};captions.set(speaker,part);
  }
  part.end=event.end_ms;part.value+=event.delta;
  if(!input&&!player.muted)text=part.value;
  clearTimeout(part.timer);part.timer=setTimeout(()=>flush(speaker),950);
  resetIdle();
 }
 function receiveLive(event){
  switch(event.type){
   case "session.started":
    if(started)return;
    started=true;enableMic();break;
   case "session.input_transcript.delta":
   case "session.output_transcript.delta":
    if(started)caption(event);
    break;
   case "session.delegation.created":{
    const d=event.delegation;
    if(started&&d?.target==="responses"&&d.id&&d.id!==delegation?.id)
     delegation={id:d.id,offset:event.offset_ms,stale:player.muted,response:d.response_id};
    break;
   }
   case "response.event":{
    const nested=event.event;
    if(!started||!nested||!event.delegation_id)return;
    const current=delegation?.id===event.delegation_id;
    if(nested.type==="response.created"&&current)delegation.response=nested.response?.id;
    if(nested.type==="response.output_item.done"){
     const stale=!current||delegation.stale||Boolean(nested.response_id&&delegation.response&&nested.response_id!==delegation.response);
     finishTools([nested.item],stale);
    }
    if(nested.type==="response.failed"&&current)phase("Action failed. Try again.");
    break;
   }
   case "session.ended":stop("Live ended.");break;
   case "error":stop("Live 1.2 interrupted. Reconnect or use Speak.");break;
  }
 }
 const cancelled=new Set(),answered=new Set(),inputs=new Map();
 let pending=null,routeTimer;
 function discardTurn(){
  clearTimeout(routeTimer);pending=null;
 }
 function resolveTurn(caption){
  if(!pending||!accept||listening||signal.aborted)return;
  discardTurn();
  const handled=caption&&routeCommand(caption);
  if(handled){
   // Keep the next spoken follow-up grounded even though the app voiced this turn.
   if(typeof handled==="string")send({type:"conversation.item.create",item:{
    type:"message",role:"assistant",content:[{type:"output_text",text:handled}]
   }});
   accept=false;phase("Listening");return;
  }
  send({type:"response.create"});
 }
 function send(event){
  if(signal.aborted||channel?.readyState!=="open")return false;
  channel.send(JSON.stringify(event));return true;
 }
 function clearPlayback(){
  playing=false;audioId="";track=null;text="";trackAt=0;
 }
 function stop(reason=""){
  if(signal.aborted)return;
  for(const speaker of captions.keys())flush(speaker);
  abort.abort();
  discardTurn();
  for(const timer of [timeout,disconnect,idle,deadline])clearTimeout(timer);
  stream?.getTracks().forEach(t=>t.stop());
  channel?.close();pc?.close();
  player.pause();player.srcObject=null;
  context?.close().catch(()=>{});
  if(reason)ended(reason);
 }
 function background(){if(document.hidden)stop("Live ended while the page was hidden.");}
 function resetIdle(){
  clearTimeout(idle);
  idle=setTimeout(()=>stop("Live ended after two minutes of silence."),120000);
 }
 function cancel(){
  if(signal.aborted)return;
  discardTurn();
  if(live12){
   if(delegation)delegation.stale=true;
   player.muted=true;lastSound=-Infinity;clearPlayback();flush(speakerName);
   phase("Listening");return;
  }
  accept=false;
  if(active){
   cancelled.add(active);
   send({type:"response.cancel",response_id:active});
  }
  if(playing||active)send({type:"output_audio_buffer.clear"});
  clearPlayback();active="";
  if(channel?.readyState==="open")phase("Listening");
 }
 function finishTools(items,stale=false){
  let reply=false;
  for(const item of items){
   if(item?.type!=="function_call"||!item.call_id||answered.has(item.call_id))continue;
   answered.add(item.call_id);
   if(!stale&&item.name==="end_live"){stop("Live voice off.");return;}
   let result;
   try{
    const args=JSON.parse(item.arguments||"{}");
    if(stale)result="Cancelled. The request was superseded.";
    else if(["operate_scene","visit","demonstrate"].includes(item.name)&&operated)result="Ask the learner to confirm any further action in a new turn.";
    else{
     if(["operate_scene","visit","demonstrate"].includes(item.name))operated=true;
     result=tool(item.name,args);
    }
   }catch{result="Unable to complete this request. Ask the learner to try the manual controls.";}
   reply=send({type:live12?"response.item.create":"conversation.item.create",item:{type:"function_call_output",call_id:item.call_id,output:JSON.stringify(result)}});
  }
  if(reply&&(live12||accept))send({type:"response.create"});
 }
 function receive(event){
  if(signal.aborted)return;
  if(live12)return receiveLive(event);
  const id=event.response_id||event.response?.id;
  if(id&&cancelled.has(id))return;
  switch(event.type){
   case "input_audio_buffer.speech_started":
    discardTurn();
    if(active)cancelled.add(active);
    if(audioId)cancelled.add(audioId);
    // Server VAD already interrupts the WebRTC output buffer.
    clearPlayback();active="";accept=true;listening=true;operated=false;
    inputs.set(event.item_id,++turn);
    interrupt();phase("Hearing you");resetIdle();break;
   case "input_audio_buffer.speech_stopped":
    listening=false;phase("Responding…");resetIdle();break;
   case "input_audio_buffer.committed":
    if(routeCommand&&accept&&!listening&&inputs.get(event.item_id)===turn){
     pending=event.item_id;
     // Slow or missing captions must not block normal audio or run a late action.
     routeTimer=setTimeout(()=>resolveTurn(""),750);
    }
    break;
   case "conversation.item.input_audio_transcription.failed":
    if(event.item_id===pending)resolveTurn("");
    inputs.delete(event.item_id);break;
   case "conversation.item.input_audio_transcription.completed":{
    const caption=event.transcript?.trim();
    const seq=inputs.get(event.item_id);
    inputs.delete(event.item_id);
    if(caption&&seq)transcript("You",caption,seq);
    if(event.item_id===pending&&seq===turn)resolveTurn(caption);
    break;
   }
   case "response.created":
    if(!accept||listening){
     cancelled.add(id);send({type:"response.cancel",response_id:id});return;
    }
    active=id;break;
   case "response.output_audio_transcript.delta":
    if(accept)text+=event.delta||"";
    break;
   case "response.output_audio_transcript.done":
    if(accept&&event.transcript?.trim())transcript(speakerName,event.transcript.trim(),turn);
    break;
   case "output_audio_buffer.started":
    if(!accept){send({type:"output_audio_buffer.clear"});return;}
    playing=true;audioId=id;startTime=performance.now();phase(speakerName+" speaking");resetIdle();break;
   case "output_audio_buffer.stopped":
   case "output_audio_buffer.cleared":
    // A tool preamble and its confirmation can share a continuous WebRTC buffer.
    // The stop identifies the last response, not necessarily the one that started it.
    clearPlayback();
    if(!listening)phase("Listening");
    resetIdle();break;
   case "response.done":
    if(id!==active)return;
    active="";
    if(event.response.status==="failed"){stop("Live reply failed. Try Speak or type.");return;}
    if(accept&&event.response.status==="completed")finishTools(event.response.output||[]);
    break;
   case "error":
    if(!["response_cancel_not_active","output_audio_buffer_clear_empty"].includes(event.error?.code))
     stop("Live voice was interrupted. Reconnect or use Speak.");
    break;
  }
 }
 function enableMic(){
  clearTimeout(timeout);
  deadline=setTimeout(()=>stop("Live ended after 15 minutes. Start again to continue."),900000);
  stream.getAudioTracks()[0].enabled=true;
  phase("Listening");resetIdle();
 }
 async function connect(){
  phase("Connecting…");
  document.addEventListener("visibilitychange",background,{signal});
  window.addEventListener("pagehide",()=>stop("Live ended."),{signal});
  timeout=setTimeout(()=>stop("Live connection timed out. Try Speak or type."),25000);
  try{
   context=new AudioContext();
   void context.resume().catch(()=>{});
   stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
   if(signal.aborted){stream.getTracks().forEach(t=>t.stop());return;}
   const mic=stream.getAudioTracks()[0];
   mic.enabled=false;
   mic.onended=()=>stop("Microphone disconnected. Live voice off.");
   micLevel=meter(context,stream);
   pc=new RTCPeerConnection();
   pc.onconnectionstatechange=()=>{
    if(signal.aborted)return;
    clearTimeout(disconnect);
    if(pc.connectionState==="disconnected")disconnect=setTimeout(()=>stop("Live disconnected. Reconnect or use Speak."),5000);
    if(["failed","closed"].includes(pc.connectionState))stop("Live connection lost. Try Speak or type.");
   };
   pc.ontrack=event=>{
    if(signal.aborted)return;
    const remote=event.streams[0]||new MediaStream([event.track]);
    player.srcObject=remote;voiceLevel=meter(context,remote);
    player.play().catch(()=>stop("Audio playback blocked. Start Live again or use Speak."));
   };
   pc.addTrack(mic,stream);
   channel=pc.createDataChannel("oai-events");
   channel.onmessage=({data})=>{
    let event;
    try{event=JSON.parse(data);}catch{return;}
    receive(event);
   };
   channel.onclose=()=>stop("Live connection closed.");
   channel.onopen=()=>{
    if(signal.aborted)return;
    if(!live12)enableMic();
   };
   await pc.setLocalDescription(await pc.createOffer());
   const answer=await fetch("./api/realtime",{method:"POST",signal,headers:{"Content-Type":"application/json"},
    body:JSON.stringify({protocol:"live-1.2",world,sdp:pc.localDescription.sdp,localRouting:Boolean(routeCommand)})});
   if(!answer.ok){
    const body=await answer.json().catch(()=>null);
    stop(body?.error||"Live connection failed. Try Speak or type.");return;
   }
   live12=answer.headers.get("X-Voice-Protocol")==="live-1.2";
   await pc.setRemoteDescription({type:"answer",sdp:await answer.text()});
  }catch(error){
   stop(error.name==="NotAllowedError"?"Allow microphone access to use Live.":"Could not connect Live voice. Try Speak or type.");
  }
 }
 function sample(){
  if(!voiceLevel||player.muted||signal.aborted)return null;
  const now=performance.now(),level=voiceLevel();
  if(live12&&started){
   if(level>.025){
    lastSound=now;
    if(!playing){playing=true;startTime=now;phase(speakerName+" speaking");resetIdle();}
   }else if(playing&&now-lastSound>420){
    clearPlayback();phase(listening?"Hearing you":"Listening");
   }
  }
  if(!playing)return null;
  if(text&&createSpeechTrack&&text.length!==trackAt){
   track=createSpeechTrack(text,signal);trackAt=text.length;
  }
  const face=track?.sample(Math.max(0,(now-startTime)/1000),Infinity)??{};
  const strength=Math.min(1,level*3);
  const pose={...face,stress:level,jawOpen:Math.max(level*.42,(face.jawOpen??0)*strength)};
  for(const key of ["mouthFunnel","mouthStretch","upperLift","lipBite","lipPress","tongueLift"])
   pose[key]=(pose[key]||0)*strength;
  return pose;
 }
 return {connect,stop,cancel,sample,comment(text){return live12&&started&&send({type:"session.commentary.append",delegation_id:null,content:text});},get model(){return !pc?.remoteDescription&&!started?"Live":live12?"GPT-Live 1.2":"Realtime mini";},get spokenText(){return playing?text:"";},
  get listener(){return micLevel?{heard:listening,level:micLevel()}:null;}};
}

