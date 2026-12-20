import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Group,Vector3} from "../dist/assets/three.module.min.js";
import {addTrainer} from "../dist/trainer-model.js";

test("court gait keeps separate tracks and alternates support across frame rates",async t=>{
 globalThis.self=globalThis;
 globalThis.createImageBitmap=async()=>({width:1,height:1});
 globalThis.ProgressEvent??=class{};
 const fetchOriginal=globalThis.fetch;
 t.mock.method(globalThis,"fetch",async(req,...args)=>{
  const url=new URL(req.url??req);
  return url.protocol==="file:"?new Response(readFileSync(url)):fetchOriginal(req,...args);
 });
 for(const fps of [30,60,72]){
  const scene=new Group(),actor=addTrainer(scene,{shared:false,softLighting:true,asset:new URL("../dist/assets/eric-clerk.glb",import.meta.url).href});
  await actor.whenReady();
  const pos=n=>scene.getObjectByName(n).getWorldPosition(new Vector3());
  let left=0,right=0;
  for(let i=0;i<fps*3;i++){
   actor.update(1/fps,{x:0,z:i*1.36/fps,viewer:{x:0,z:10}});
   if(i<fps)continue;
   const l=pos("foot_l"),r=pos("foot_r");
   assert.ok(l.x-r.x>.15);
   assert.ok(Math.min(l.y,r.y)<.16,Math.min(l.y,r.y));
   if(l.y>.2)left++;
   if(r.y>.2)right++;
  }
  assert.ok(left>0&&right>0);
  for(let i=0;i<fps*2;i++)actor.update(1/fps,{x:0,z:4.08,viewer:{x:0,z:10}});
  assert.ok(Math.abs(pos("hip").y-.969)<.01);
  actor.dispose();
 }
});
