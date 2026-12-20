// Run with node --test scripts/test-jide-face.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSpeechTrack } from "../dist/jide-speech.js";
import { speechDetector } from "../dist/jide-listening.js";

function model(name) {
 const bytes=readFileSync(new URL("../dist/assets/"+name+".glb",import.meta.url));
 const end=20+bytes.readUInt32LE(12);
 return {doc:JSON.parse(bytes.subarray(20,end)),bin:bytes.subarray(end+8)};
}

test("face pack preserves Quinn's body, materials, rig and nine clips",()=>{
 const base=model("quinn-worker"),face=model("quinn-face");
 assert.ok(base.bin.equals(face.bin.subarray(0,base.bin.length)));
 assert.deepEqual(face.doc.animations,base.doc.animations);
 assert.equal(face.doc.animations.length,9);
 assert.deepEqual(face.doc.skins,base.doc.skins);
 assert.deepEqual(face.doc.materials.slice(0,base.doc.materials.length),base.doc.materials);
 for(const [i,mesh] of base.doc.meshes.entries()){
  assert.deepEqual(face.doc.meshes[i].primitives[0].attributes,mesh.primitives[0].attributes);
 }
 const keys=name=>face.doc.meshes[face.doc.nodes.find(n=>n.name===name).mesh].extras.targetNames;
 for(const mesh of ["Ch17_Body","Ch17_Hair","Jide_DentalArch"])assert.ok(keys(mesh).includes("jawOpen"));
 for(const mesh of ["Ch17_Body","Ch17_Eyelashes"])assert.ok(keys(mesh).includes("blinkL"));
 assert.ok(keys("Jide_DentalArch").includes("tongueLift"));
});

test("portrait changes the rest shape and materials while retaining skinning, speech and motion data",()=>{
 const base=model("quinn-face"),portrait=model("quinn-jide");
 const {doc,bin}=portrait;
 assert.deepEqual(doc.animations,base.doc.animations);
 assert.deepEqual(doc.skins,base.doc.skins);
 assert.deepEqual(doc.meshes.slice(0,base.doc.meshes.length),base.doc.meshes);
 assert.equal(doc.nodes.find(n=>n.name==="Jide_Curls")?.skin,0);
 const bytes=({doc,bin},id)=>{
  const view=doc.bufferViews[id],offset=view.byteOffset??0;
  return bin.subarray(offset,offset+view.byteLength);
 };
 for(const [id,v] of doc.bufferViews.entries()){
  assert.equal(v.byteOffset%4,0);
  assert.ok(v.byteOffset+v.byteLength<=bin.length);
  if(id>=base.doc.bufferViews.length)continue;
  const changed=[doc.accessors[0],doc.accessors[19],doc.images[1],doc.images[3]].some(a=>a.bufferView===id);
  assert.equal(bytes(base,id).equals(bytes(portrait,id)),!changed,"buffer "+id);
 }
});

const track=text=>createSpeechTrack(text,new AbortController().signal);
test("text fallback distinguishes rounded vowels, closed lips and teeth",()=>{
 for(const [word,key] of [["moon","lipPress"],["pool","lipPress"],["oo","mouthFunnel"],["fee","lipBite"],["see","upperLift"]]){
  const t=track(word);
  assert.ok(t.sample(0,Infinity)[key]>.5);
  t.sample(1.9,2);
  assert.ok(t.sample(0,2)[key]>.5,"seek to start");
 }
 assert.equal(track("Warning, stop").sample(.2,1).serious,true);
 const greeting=track("Hello. Can you see it?");
 assert.equal(greeting.sample(.04,1).warm,true);
 assert.equal(greeting.sample(.04,1).question,false);
 assert.equal(greeting.sample(.86,1).question,true);
 assert.equal(greeting.sample(.86,1).warm,false);
});

test("actual audio silence overrides estimated words and a seek reuses the right frame",async t=>{
 // Feed measured windows without a microphone, speakers, network, or credentials.
 const pcm=new Float32Array(16000*2);
 for(let i=0;i<pcm.length;i++)if(i<6500||i>20000)pcm[i]=.12*(1-2*(i%90)/89);
 t.after(()=>delete globalThis.OfflineAudioContext);
 globalThis.OfflineAudioContext=class {
  async decodeAudioData(){return {sampleRate:16000,getChannelData:()=>pcm};}
 };
 const speech=track("Hello, can you see the UPS?");
 speech.finish(new Blob([new Uint8Array(1)]));
 await new Promise(resolve=>setImmediate(resolve));
 let open=0;
 for(let i=0;i<95;i++){
  const pose=speech.sample(i/50,2);
  assert.ok(Object.values(pose).every(x=>typeof x==="boolean"||Number.isFinite(x)));
  if(i>23&&i<56)assert.equal(pose.jawOpen,0);
  else open=Math.max(open,pose.jawOpen);
 }
 assert.ok(open>.28);
 assert.equal(speech.sample(.85,2).jawOpen,0);
});

test("an alert and a supportive follow-up get separate expressions",()=>{
 const reply=track("Well done! Warning, there is an alarm. Let me explain another way. Ready?");
 const changes=[];
 for(let i=0;i<400;i++){
  const f=reply.sample(i/50,8);
  const mood=f.serious?"alert":f.warm?"praise":f.question?"question":f.supportive?"support":"neutral";
  if(changes.at(-1)!==mood)changes.push(mood);
 }
 assert.deepEqual(changes,["praise","alert","support","question"]);
 assert.equal(track("That is not correct.").sample(0,1).warm,false);
});

test("hands-free rejects a tap and low playback leakage, keeping a pause inside a turn",()=>{
 const detect=speechDetector();
 let time=0,starts=0,ends=0;
 function feed(count,rms,playing){
  let f;
  for(let i=0;i<count;i++){
   f=detect(rms,time+=40,playing);
   starts+=Number(f.start);ends+=Number(f.end);
  }
  return f;
 }
 feed(2,.24,true);feed(30,.015,true);
 assert.equal(starts,0);
 const active=feed(7,.1,true);
 assert.ok(active.heard&&active.level>.4);
 feed(16,.002,false);
 assert.equal(ends,0);
 feed(10,.11,false);
 assert.equal(starts,1);
 assert.equal(feed(26,.001,false).heard,false);
 assert.equal(ends,1);
 feed(70,.002,false);
 assert.equal(ends,1);
 feed(6,.08,false);
 assert.equal(starts,2);
});
