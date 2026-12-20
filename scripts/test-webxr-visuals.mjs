import {test} from "node:test";
import assert from "node:assert/strict";
import {createTrainingRackControls} from "../dist/training-rack-controls.js";

test("XR racks keep stable detail during headset bob and retain a distant proxy",async()=>{
 const vector=()=>({x:0,y:0,z:0,isVector3:true,clone:vector});
 const detail={visible:true};
 const root={
  visible:true,children:[detail],
  add(object){this.children.push(object);},
  getWorldPosition(target){Object.assign(target,{x:0,y:0,z:0});}
 };
 const proxy={visible:true,traverse(){}};
 const gltf={scene:{position:vector()},parser:{
  json:{nodes:[{name:"TR-01",extras:{"Runtime ID":"TR-01","Runtime LOD Mesh":0}}]},
  async getDependency(kind){return kind==="node"?root:{clone:()=>proxy};}
 }};
 const controls=await createTrainingRackControls(gltf);
 const eye=vector();
 const move=(x,y)=>{
  Object.assign(eye,{x,y});
  controls.update(eye,true);
 };
 move(10,1.6);
 assert.equal(detail.visible,true);
 for(const x of [11.1,11.8,11.25,11.95]){
  move(x,2.45);
  assert.equal(detail.visible,true);
 }
 move(12.5,1.65);
 assert.equal(detail.visible,false);
 for(const x of [11.9,10.1,11,32]){
  move(x,.6);
  assert.equal(detail.visible,false);
  assert.equal(proxy.visible,true);
  assert.equal(root.visible,true);
 }
 move(9.6,1.6);
 assert.equal(detail.visible,true);
 assert.equal(proxy.visible,false);
});

