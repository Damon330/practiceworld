// The microphone and tutor playback can be active together. The short delay
// keeps the start of a word while we distinguish speech from a single impact.
const interval=40;
export function speechDetector(){
 let floor=.006,run=0,started=0,lastVoice=0,level=0;
 const state={heard:false,level:0,start:false,end:false};
 return (rms,now,playback)=>{
  const competing=playback&&!started;
  const threshold=Math.max(competing ? .034 : .011,floor*(competing ? 3.4 : 2.1));
  const voiced=rms>threshold;
  if(!started&&!voiced)floor+=(rms-floor)*(rms<floor ? .1 : .018);
  level+=(Math.min(1,Math.max(0,(rms-floor)*9))-level)*(voiced ? .52 : .25);
  state.start=state.end=false;
  if(voiced){
   run++;
   lastVoice=now;
   if(!started&&run>=(playback?5:3)){
    state.start=true;
    started=now;
   }
  }else run=Math.max(0,run-2);
  if(started&&(now-lastVoice>=950||now-started>=44_000)){
   state.end=true;
   started=run=0;
  }
  state.heard=Boolean(started&&now-lastVoice<250);
  state.level=state.heard?level:0;
  return state;
 };
}

export function microphoneLevel(analyser,samples){
 analyser.getFloatTimeDomainData(samples);
 let energy=0;
 for(let i=0;i<samples.length;i++)energy+=samples[i]*samples[i];
 return Math.sqrt(energy/samples.length);
}

export function recorderOptions(){
 const mimeType=["audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus"].find(type=>MediaRecorder.isTypeSupported(type));
 return {...(mimeType?{mimeType}:{}),audioBitsPerSecond:32_000};
}

function repeatedAudio(text,spoken){
 const words=s=>s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
 const phrase=words(text);
 return phrase.split(" ").length>=3&&(" "+words(spoken)+" ").includes(" "+phrase+" ");
}

export function createHandsFree({playback,interrupt,transcribe,submit,status,failed}){
 let context,stream,destination,monitor,turn,pending,timeout,idle,closed=false;
 let detect=speechDetector();
 const lifetime=new AbortController();
 const reaction={level:0,heard:false};
 function discard(){
  const previous=turn;
  turn=null;
  if(previous?.recorder.state==="recording")previous.recorder.stop();
  pending?.abort();pending=null;
  clearTimeout(timeout);
  detect=speechDetector();
  reaction.heard=false;reaction.level=0;
 }
 function stop(){
  closed=true;lifetime.abort();clearInterval(monitor);clearTimeout(idle);discard();
  for(const source of [stream,destination?.stream])source?.getTracks().forEach(t=>t.stop());
  if(context&&context.state!=="closed")void context.close().catch(()=>{});
 }
 function fail(message){
  if(closed)return;
  stop();failed(message);
 }
 function armTimeout(){
  clearTimeout(idle);
  idle=setTimeout(()=>fail("Hands-free paused after two minutes without input. Turn it on to continue."),120_000);
 }
 function begin(spoken){
  pending?.abort();pending=null;clearTimeout(timeout);armTimeout();
  const recorder=new MediaRecorder(destination.stream,recorderOptions());
  const current={recorder,chunks:[],spoken};
  turn=current;
  recorder.ondataavailable=event=>{if(event.data.size&&current===turn)current.chunks.push(event.data);};
  recorder.onerror=()=>{if(current===turn)fail("The microphone stopped. Use Speak or type your message.");};
  recorder.onstop=async()=>{
   if(closed||turn!==current)return;
   turn=null;
   const blob=new Blob(current.chunks,{type:recorder.mimeType||current.chunks[0]?.type||"audio/webm"});
   if(!blob.size){status("Listening");return;}
   const request=new AbortController();
   pending=request;
   status("Transcribing");
   timeout=setTimeout(()=>{
    if(pending===request)fail("Transcription timed out. Use Speak to retry.");
   },15000);
   let text;
   try{
    text=(await transcribe(blob,request.signal)).trim();
   }catch(error){
    if(pending===request)fail(error.message||"Couldn’t transcribe. Use Speak to retry.");
    return;
   }
   if(closed||pending!==request)return;
   pending=null;clearTimeout(timeout);
   status("Listening");
   if(text&&!repeatedAudio(text,current.spoken))submit(text);
  };
  recorder.start();
  interrupt();
  status("Hearing you");
 }
 async function start(){
  try{
   status("Starting mic");
   context=new AudioContext();
   const resume=context.resume().catch(()=>{});
   stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1}});
   if(closed){stream.getTracks().forEach(t=>t.stop());return;}
   timeout=setTimeout(()=>fail("The microphone didn’t start. Try Speak or type your message."),5000);
   await resume;
   clearTimeout(timeout);
   if(closed)return;
   if(context.state!=="running"){fail("Microphone audio is paused. Select Hands-free again or use Speak.");return;}
   const mic=context.createMediaStreamSource(stream),analyser=context.createAnalyser();
   analyser.fftSize=2048;
   const samples=new Float32Array(analyser.fftSize);
   // MediaStreamDestination feeds only the recorder. Never monitor the mic on speakers.
   const delay=context.createDelay(.6);
   delay.delayTime.value=.36;
   destination=context.createMediaStreamDestination();
   mic.connect(analyser);mic.connect(delay);delay.connect(destination);
   stream.getAudioTracks()[0].addEventListener("ended",()=>fail("Microphone disconnected."),{signal:lifetime.signal});
   armTimeout();
   monitor=setInterval(()=>{
    if(closed)return;
    const spoken=playback();
    const frame=detect(microphoneLevel(analyser,samples),performance.now(),Boolean(spoken));
    reaction.heard=frame.heard;reaction.level=frame.level;
    try{
     if(frame.start&&!turn)begin(spoken);
     if(frame.end&&turn?.recorder.state==="recording")turn.recorder.stop();
    }catch{fail("Hands-free recording failed. Use Speak to retry.");}
   },interval);
   status("Listening");
  }catch(error){
   fail(error.name==="NotAllowedError"?"Allow microphone access for hands-free conversation.":"Hands-free is unavailable. Use Speak or type your message.");
  }
 }
 function leave(){fail("Hands-free stopped when you left the session.");}
 window.addEventListener("pagehide",leave,{signal:lifetime.signal});
 document.addEventListener("visibilitychange",()=>{if(document.hidden)leave();},{signal:lifetime.signal});
 return {start,stop,discard,reaction};
}
