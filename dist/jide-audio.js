const speechRequestTimeout=20_000;
const playbackStallTimeout=8_000;
const speechMime="audio/mpeg";

function mediaEvent(target,type,signal,start){
 return new Promise((resolve,reject)=>{
  const done=()=>finish(resolve);
  const error=()=>finish(reject,Error("Audio stream failed"));
  const abort=()=>finish(reject,signal.reason);
  function finish(callback,value){
   target.removeEventListener(type,done);
   target.removeEventListener("error",error);
   signal.removeEventListener("abort",abort);
   callback(value);
  }
  if(signal.aborted){abort();return;}
  target.addEventListener(type,done);
  target.addEventListener("error",error);
  signal.addEventListener("abort",abort);
  try{start();}catch(error){finish(reject,error);}
 });
}

export function createJideAudio({player, status, previousReply="", speaker="Mr Jide", world, profile, actor, createSpeechTrack}){
 const clips=new Map();
 let active=null,objectUrl=null,lastText=previousReply;
 function clearPlayer(){
  player.onended=player.onerror=player.onplaying=player.onpause=player.onwaiting=player.ontimeupdate=null;
  player.pause();
  player.hidden=true;
  player.removeAttribute("src");
  if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null;}
 }
 function cancel(){
  const current=active;
  active=null;
  if(current){
   current.active=current.speaking=false;
   clearTimeout(current.timer);
   current.controller.abort();
  }
  clearPlayer();
  status("");
 }
 function play(text,{remember=true}={}){
  cancel();
  if(remember)lastText=text;
  const current=new EventTarget();
  Object.assign(current,{active:true,speaking:false,text,controller:new AbortController(),timer:null});
  current.face=createSpeechTrack?.(text.slice(0,1600),current.controller.signal);
  active=current;
  const isCurrent=()=>active===current;
  function finish(type,message=""){
   if(!isCurrent())return;
   cancel();
   status(message);
   current.dispatchEvent(new Event(type));
  }
  function wait(ms,message){
   clearTimeout(current.timer);
   current.timer=setTimeout(()=>finish("error",message),ms);
  }
  function rememberClip(audio){
   if(clips.size>=8)clips.delete(clips.keys().next().value);
   clips.set(text,audio);
  }
  async function streamAudio(body){
   const source=new MediaSource(),signal=current.controller.signal;
   await mediaEvent(source,"sourceopen",signal,()=>setSource(source));
   const buffer=source.addSourceBuffer(speechMime);
   const reader=body.getReader(),chunks=[];
   try{
    for(;;){
     const {value,done}=await reader.read();
     if(done)break;
     if(!value.length)continue;
     await mediaEvent(buffer,"updateend",signal,()=>buffer.appendBuffer(value));
     chunks.push(value);
     if(chunks.length===1)void startPlayback();
     if(current.face&&buffer.buffered.length)current.face.prefix(chunks,buffer.buffered.end(0),player.currentTime);
    }
    if(!chunks.length)throw Error("Empty audio");
    signal.throwIfAborted();
    source.endOfStream();
    const clip=new Blob(chunks,{type:speechMime});
    rememberClip(clip);
    current.face?.finish(clip);
   }finally{
    void reader.cancel().catch(()=>{});
    reader.releaseLock();
   }
  }
  async function prepare(){
   try{
    let audio=clips.get(text);
    if(!audio){
     status("Preparing "+speaker+"’s voice…");
     wait(speechRequestTimeout,"Voice is taking too long. Read the reply in AI Guide or retry playback.");
     const response=await fetch("./api/voice",{method:"POST",signal:current.controller.signal,
      headers:{"Content-Type":"application/json"},body:JSON.stringify({mode:"speech",text:text.slice(0,1600),world,profile,actor})});
     if(response.status===429){
      finish("error","The voice service is busy. Read the reply in AI Guide or try again in a minute.");
      return;
     }
     if(!response.ok||!response.headers.get("content-type")?.startsWith("audio/"))throw Error("Voice unavailable");
     if(!isCurrent())return;
     if(response.body&&globalThis.MediaSource?.isTypeSupported(speechMime)&&response.headers.get("content-type").split(";")[0]===speechMime){
      await streamAudio(response.body);
      return;
     }
     audio=await response.blob();
     if(!isCurrent())return;
     if(!audio.size)throw Error("Empty audio");
     rememberClip(audio);
    }
    setSource(audio);
    current.face?.finish(audio);
    await startPlayback();
   }catch{
    finish("error","Voice is unavailable. Read the reply in AI Guide or retry playback.");
   }
  }
  function setSource(source){
    objectUrl=URL.createObjectURL(source);
    player.src=objectUrl;
  }
  async function startPlayback(){
    const retry="Playback stopped. Read the reply in AI Guide or retry playback.";
    let position=-1;
    player.ontimeupdate=()=>{
     if(!isCurrent()||player.paused||!current.speaking||player.currentTime===position)return;
     position=player.currentTime;
     wait(playbackStallTimeout,retry);
    };
    player.onplaying=()=>{
     if(!isCurrent())return;
     wait(playbackStallTimeout,retry);
     current.needsPlay=false;
     current.speaking=true;
     player.hidden=true;
     status("Speaking…");
    };
    player.onwaiting=player.onpause=()=>{
     if(!isCurrent()||player.ended)return;
     current.speaking=false;
     if(current.needsPlay)return;
     player.hidden=false;
     status("Playback paused or buffering. Press Play to continue if it stays paused.");
     wait(playbackStallTimeout,retry);
    };
    player.onended=()=>finish("end");
    player.onerror=()=>{
     clips.delete(text);
     finish("error",retry);
    };
    wait(playbackStallTimeout,retry);
    try{await player.play();}
    catch{
     if(!isCurrent())return;
     current.needsPlay=true;
     player.hidden=false;
     status("Audio is ready. Press Play to hear "+speaker+".");
     wait(30_000,"Select Play last reply when you’re ready to listen.");
    }
  }
  void prepare();
  return current;
 }
 function replay(){
  if(active&&objectUrl&&player.paused){
   const current=active;
   player.play().catch(()=>{
    if(active!==current)return;
    player.hidden=false;
    status("Press Play on the audio player to hear the reply.");
   });
  }else if(!active&&lastText)play(lastText);
 }
 return {play,replay,cancel,
  remember(text){lastText=text;},
  get active(){return Boolean(active?.active);},
  get speaking(){return Boolean(active?.speaking&&!player.paused);},
  get spokenText(){return this.speaking?active.text:"";},
  get face(){return this.speaking?active.face?.sample(player.currentTime,player.duration):null;},
  get hasReply(){return Boolean(lastText);}
 };
}

export async function transcribeRecording(blob,signal){
 const data=await new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result).split(",")[1]);
  reader.onerror=()=>reject(Error("This recording could not be read."));
  reader.readAsDataURL(blob);
 });
 const response=await fetch("./api/voice",{method:"POST",signal,
  headers:{"Content-Type":"application/json"},body:JSON.stringify({mode:"transcribe",mime:blob.type,audio:data})});
 const body=await response.json().catch(()=>null);
 if(!response.ok)throw Error(body?.error??"Transcription is unavailable. Type your message to continue.");
 return body?.text??"";
}
