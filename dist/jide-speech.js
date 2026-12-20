// Facial animation only. Decode copies of the voice data, never reroute speaker output.
const rate=50, clamp=x=>Math.max(0,Math.min(1,x));
const phones={
 // nominal length in 20 ms frames, opening, round, spread, lift, bite, press, tongue
 rest:[8,0], seal:[4,0,0,0,0,0,.88], bite:[4,.07,0,.1,.38,.96],
 round:[6,.47,.88], oo:[6,.23,.97], wide:[5,.26,0,.72,.53],
 open:[6,.8,0,.14,.39], hiss:[4,.11,.03,.32,.72], sh:[4,.15,.53,0,.46],
 tip:[3,.23,0,.18,.46,0,0,.93], soft:[3,.32,.1,.08,.21]
};
const sounds=[
 [/^[bmp]$/,"seal"],[/^(ph|[fv])$/,"bite"],[/^(oo|ew|w|ue|ou)$/,"oo"],
 [/^(ow|oa|o|au|aw|r)$/,"round"],[/^(ee|ea|ey|ay|[eiy])$/,"wide"],
 [/^(ch|sh|j)$/,"sh"],[/^(th|[ldnt])$/,"tip"],[/^[sz]$/,"hiss"],[/^[au]$/,"open"]
];

function plan(text){
 const cues=[];
 let length=0;
 const normalize=text=>text.replace(/\bUPS\b/g,"you pee ess").replace(/\bPDU\b/g,"pee dee you")
  .replace(/\bCDU\b/g,"see dee you").replace(/\bMr\.?\s/gi,"mister ").toLowerCase()
  .replace(/['’]/g,"").replace(/([a-z]{2,}[^aeiou])e\b/g,"$1").replace(/([bcdfgklmnprst])\1/g,"$1");
 // Link expressions to the same cues as lip motion. Praise, an instruction
 // and a follow-up question often all occur within a single spoken reply.
 const lines=text.replace(/\bMr\./gi,"Mr").split(/(?<=[.!?;])\s+|\n+/);
 for(const line of lines){
  const serious=/\b(warning|danger(?:ous)?|fault|alarm|unsafe|emergency|stop|hazard|evacuate|smoke|fire|do not|never|incorrect|wrong)\b/i.test(line);
  const supportive=!serious&&/\b(try again|no problem|no worries|not quite|take your time|another way|let me explain|let.s try|step by step|don.t worry|here to help)\b/i.test(line);
  const warm=!serious&&!supportive&&/\b(welcome|hello|hi|great|correct|excellent|well done|good|congratulations|earned|nice work|exactly|you got it|thank you|perfect)\b/i.test(line)&&!/\bnot (?:quite )?correct\b/i.test(line);
  const mood={serious,supportive,warm,question:/\?["’”]?\s*$/.test(line),start:length};
  const normalized=normalize(line);
  for(const part of normalized.match(/ph|oo|ew|ue|ou|ow|oa|au|aw|ee|ea|ey|ay|ch|sh|th|[a-z0-9]|[,.?!:;]+/g)??[]){
   const name=/^[,.?!:;]/.test(part)?"rest":sounds.find(([pattern])=>pattern.test(part))?.[1]??"soft";
   const shape=phones[name];
   cues.push({name,shape,start:length,mood});
   length+=shape[0];
  }
  mood.end=length;
 }
 if(!length)return {cues:[{name:"soft",shape:phones.soft,start:0}],length:3};
 return {cues,length};
}

// Estimate acoustic landmarks from 20 ms windows. The first difference tracks
// noisy fricatives, while the low-pass energy helps separate rounded vowels.
function measure(buffer){
 const pcm=buffer.getChannelData(0),size=Math.round(buffer.sampleRate/rate);
 const frames=[];
 let peak=.035;
 for(let i=0;i+size<=pcm.length;i+=size){
  let energy=0,high=0,bass=0,sum=0;
  for(let j=i;j<i+size;j++){
   const v=pcm[j];
   energy+=v*v;
   high+=(v-(pcm[j-1]??0))**2;
   sum+=v-(j>=i+8?pcm[j-8]:0);
   bass+=sum*sum;
  }
  const rms=Math.sqrt(energy/size);
  peak=Math.max(peak,rms);
  frames.push({rms,noise:clamp((Math.sqrt(high/(energy+1e-9))-.32)*1.45),low:clamp(bass/(64*energy+1e-9))});
 }
 for(const f of frames){
  f.level=clamp((f.rms/peak-.012)*2.65)**.58;
  f.voice=clamp((f.rms/peak-.008)*26);
 }
 return frames;
}

function penalty(name,f){
 switch(name){
  case "rest":return 2*f.voice;
  case "seal":return f.level*1.4+f.noise*.4;
  case "hiss":case "sh":case "bite":return 1-f.noise+.5*(1-f.voice);
  case "oo":case "round":return 1-f.level+.5*(1-f.low)+f.noise;
  case "wide":return 1-f.level+.4*f.low+f.noise;
  case "open":return 1-f.level+f.noise;
  default:return .35+.42*(1-f.voice);
 }
}

// Bounded sequence alignment lets closures land in local energy troughs.
// Partial streams still use measured loudness, without treating a prefix as the full line.
function align(frames,{cues,length}){
 const n=frames.length;
 let first=0,last=n-1;
 while(first<n&&frames[first].voice<.15)first++;
 while(last>first&&frames[last].voice<.15)last--;
 if(last-first<cues.length)return;
 const stretch=(last-first+1)/length,band=9,width=band*2+1;
 let prev=new Float32Array(width).fill(Infinity),next=new Float32Array(width);
 let center=0,previous=0;
 const back=new Uint8Array(n*width),base=new Int32Array(n);
 prev[band]=0;
 for(let i=first;i<=last;i++){
  while(center+1<cues.length&&cues[center+1].start*stretch<=i-first)center++;
  base[i]=center;
  next.fill(Infinity);
  for(let k=0;k<width;k++){
   const j=center+k-band,cue=cues[j];
   if(!cue)continue;
   const a=k+center-previous;
   const stay=prev[a]??Infinity,step=prev[a-1]??Infinity,skip=(prev[a-2]??Infinity)+2;
   const cost=Math.min(stay,step,skip);
   back[i*width+k]=cost===stay?0:cost===step?1:2;
   const offset=(i-first-(cue.start+cue.shape[0]*.5)*stretch)/Math.max(2,stretch*4);
   next[k]=cost+penalty(cue.name,frames[i])+.038*offset*offset;
  }
  previous=center;
  const swap=prev;prev=next;next=swap;
 }
 let j=cues.length-1;
 if(!Number.isFinite(prev[j-center+band]))return;
 for(let i=last;i>=first;i--){
  frames[i].cue=cues[j];
  j-=back[i*width+j-base[i]+band];
 }
}

let decoder;
export function createSpeechTrack(text,signal){
 const script=plan(text);
 let frames=[],cursor=0,request=0,until=0,busy=false;
 const pose={};
 async function decode(blob,complete){
  const id=++request;
  busy=true;
  try{
   decoder??=new OfflineAudioContext(1,1,16000);
   const buffer=await decoder.decodeAudioData(await blob.arrayBuffer());
   if(signal.aborted||id!==request)return;
   const next=measure(buffer);
   if(complete)align(next,script);
   frames=next;
  }catch{
   // Unsupported codecs or incomplete MP3 frames can still use the text timings.
  }finally{if(id===request)busy=false;}
 }
 return {
  prefix(chunks,end,now){
   if(busy||end<until||now+.8<frames.length/rate||!globalThis.OfflineAudioContext)return;
   until=end+Math.max(.42,end*.22);
   void decode(new Blob(chunks,{type:"audio/mpeg"}),false);
  },
  finish(blob){if(globalThis.OfflineAudioContext)void decode(blob,true);},
  sample(time,duration){
   const tick=(time+.035)*rate;
   const f=frames[Math.floor(tick)];
   const known=Number.isFinite(duration)&&duration>0;
   const position=known?tick*script.length/(duration*rate):tick;
   const cues=script.cues;
   while(cursor+1<cues.length&&cues[cursor+1].start<=position)cursor++;
   while(cursor&&cues[cursor].start>position)cursor--;
   const {name,shape,start,mood}=f?.cue??cues[cursor];
   pose.warm=Boolean(mood?.warm);
   pose.serious=Boolean(mood?.serious);
   pose.supportive=Boolean(mood?.supportive);
   pose.question=Boolean(mood?.question);
   const voice=f?.voice??(known&&time>=duration-.03?0:1);
   const level=f?.level??.64;
   const hiss=(f?.noise??0)*voice;
   const opening=shape[1];
   const closure=name==="seal"&&(!f||level<.56);
   const vowel=level*(1-hiss);
   const gap=closure?0:voice*Math.max(opening*(.26+.69*vowel),vowel*.36);
   pose.jawOpen=gap;
   pose.mouthFunnel=voice*(shape[2]??0)*(1-.6*hiss);
   pose.mouthStretch=voice*(shape[3]??0);
   pose.upperLift=voice*Math.max(shape[4]??0,hiss*.55);
   pose.lipBite=voice*(shape[5]??0);
   pose.lipPress=closure?shape[6]:0;
   pose.tongueLift=voice*(shape[7]??0);
   pose.stress=vowel;
   const tail=mood?Math.min(38,(mood.end-mood.start)*.68):0;
   pose.ending=tail?clamp(1-(mood.end-(f?.cue?start+shape[0]/2:position))/tail):0;
   return pose;
  }
 };
}
