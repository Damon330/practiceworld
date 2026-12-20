import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Group,Vector3 } from "../dist/assets/three.module.min.js";
import { addTrainer } from "../dist/trainer-model.js";
import { createPoseDirector } from "../dist/jide-poses.js";

test("speech, a real listener, lesson events and interruptions select bounded gestures",()=>{
 const d=createPoseDirector();
 const tick=(dt,options={})=>d.update(dt,options);
 assert.equal(tick(.5),"idle");
 assert.equal(tick(.5,{speaking:true,text:"Welcome back"}),"welcome");
 assert.equal(tick(2.5,{speaking:true,text:"Welcome back"}),"explain");
 assert.equal(tick(.1),"idle");
 assert.equal(tick(.4,{thinking:true}),"idle");
 assert.equal(tick(.1,{thinking:true}),"think");
 assert.equal(tick(.8,{heard:true}),"crossed");
 assert.equal(tick(.1),"idle");
 d.signal("tablet",3);
 assert.equal(tick(.3),"tablet");
 d.signal("success",2.4);
 d.signal("tablet",3);
 assert.equal(tick(.3),"success","opening the next work order should not hide a reward");
 assert.equal(tick(2.3),"idle");
 d.signal("tablet",3);d.reset();assert.equal(tick(.3),"idle");
});

// Load the shipped mesh, skeleton, skinning and clips. Only image decoding is
// stubbed so the tests can exercise the actual animation mixer without WebGL.
async function load(t){
 const fetchOriginal=globalThis.fetch;
 globalThis.self=globalThis;
 globalThis.createImageBitmap=async()=>({width:1,height:1});
 globalThis.ProgressEvent??=class{};
 t.mock.method(globalThis,"fetch",async(req,...args)=>{
  const url=new URL(req.url??req);
  if(url.protocol==="file:")return new Response(readFileSync(url));
  assert.equal(url.protocol,"blob:");
  return fetchOriginal(req,...args);
 });
 const scene=new Group(),trainer=addTrainer(scene,{shared:false,facialRig:true});
 t.after(()=>trainer.dispose());
 await trainer.whenReady();
 assert.ok(scene.getObjectByName("Jide_Curls"));
 const actor={x:0,z:0,viewer:{x:0,z:2},eyeHeight:1.65,gesture:"idle"};
 const at=name=>scene.getObjectByName(name).getWorldPosition(new Vector3());
 const frame=(dt=1/60)=>{trainer.update(dt,actor);scene.updateMatrixWorld(true);};
 const advance=(n=72)=>{for(let i=0;i<n;i++)frame();};
 advance(4);
 return {scene,trainer,actor,at,frame,advance};
}
test("the full rig blends from each teaching gesture to the original idle, even mid-transition",async t=>{
 const {scene,actor,at,frame,advance}=await load(t);
 const hand=()=>at("hand_r");
 const bones=["hand_r","hand_l","lowerarm_r","lowerarm_l","upperarm_r","upperarm_l","spine_04","head"].map(n=>scene.getObjectByName(n));
 const previous=bones.map(b=>b.quaternion.clone());
 const tablet=scene.getObjectByName("Instructor tablet");
 function transition(gesture,frames){
  actor.gesture=gesture;
  for(let i=0;i<frames;i++){
   frame();
   for(const [k,bone] of bones.entries()){
    const angle=previous[k].angleTo(bone.quaternion);
    assert.ok(Number.isFinite(angle)&&angle<.33,gesture+" "+bone.name+" jump "+angle+" at "+i);
    previous[k].copy(bone.quaternion);
   }
  }
 }
 for(const pose of ["welcome","explain","crossed","think","tablet","success"]){
  transition(pose,88);
  if(pose==="tablet")assert.ok(tablet.visible);
  if(pose==="welcome")assert.ok(at("hand_l").x>.46);
  if(pose==="explain")assert.ok(hand().y>1.1&&at("hand_l").y>1.1);
  if(pose==="crossed")assert.ok(hand().x>0&&at("hand_l").x<0);
  if(pose==="think")assert.ok(hand().distanceTo(at("head"))<.25);
  if(pose==="success")assert.ok(at("thumb_03_r").y>at("thumb_01_r").y+.045);
  transition("idle",76);
  assert.ok(!tablet.visible&&hand().y<1&&at("hand_l").y<1);
 }
 for(const pose of ["tablet","success","explain","crossed","think","idle"])transition(pose,17);
 advance();
 assert.ok(hand().y<1&&at("hand_l").y<1);
});
test("the guide lowers for low targets, finishes aiming before narration and releases on movement",async t=>{
 const {scene,actor,trainer,frame,advance,at}=await load(t);
 actor.point={x:.31,y:.52,z:1.12};actor.gesture="tablet";
 advance(24);
 assert.ok(!trainer.pointReady&&trainer.drop>0);
 advance(58);
 assert.ok(trainer.pointReady&&trainer.drop>.45);
 assert.ok(at("calf_r").y<.10);
 assert.ok(!scene.getObjectByName("Instructor tablet").visible);
 const tip=at("index_03_r"),dir=tip.clone().sub(at("index_02_r")).normalize();
 assert.ok(dir.dot(new Vector3().copy(actor.point).sub(tip).normalize())>.96);
 actor.point.y=1.46;advance();
 assert.ok(trainer.pointReady&&trainer.drop===0);
 actor.point=null;actor.gesture="idle";advance();
 assert.ok(!trainer.pointReady&&at("hand_r").y<1);
 actor.gesture="tablet";advance();
 for(let i=0;i<42;i++){actor.z+=.02;frame();}
 assert.ok(!scene.getObjectByName("Instructor tablet").visible);
 actor.gesture="idle";advance(100);
 assert.ok(at("hand_r").y<1&&at("hand_l").y<1);
});

