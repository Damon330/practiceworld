import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {widenRackAisles,widenedRackBounds} from '../dist/advanced-rack-layout.js';
import {entry,facilityStops} from '../dist/advanced-facility.js';
import * as T from '../dist/assets/three.module.min.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const assets=path.join(root,'dist/assets');
const output=path.join(root,'Unity/PracticeWorld/Assets/Generated');
const read=name=>fs.readFileSync(path.join(assets,name));
const files=new Map();
function parse(b){
 assert.equal(b.readUInt32LE(0),0x46546c67);
 assert.equal(b.readUInt32LE(4),2);
 assert.equal(b.readUInt32LE(8),b.length);
 const end=20+b.readUInt32LE(12);
 return {j:JSON.parse(b.subarray(20,end)),tail:b.subarray(end),bin:b.subarray(end+8)};
}
function encode(j,tail){
 const data=Buffer.from(JSON.stringify(j)),size=(data.length+3)&~3;
 const h=Buffer.alloc(20+size,32);
 [0x46546c67,2,h.length+tail.length,size,0x4e4f534a].forEach((n,i)=>h.writeUInt32LE(n,i*4));
 data.copy(h,20);return Buffer.concat([h,tail]);
}
const {j,tail,bin}=parse(read('wolfia-data-centre-interior.glb'));
const nodes=j.nodes;
const key=i=>'PW_'+i;
const part=n=>n.extras?.['Runtime Source Name']??n.name;
const racks=[],controls=[],bounds=[];
function descendants(i){return [i,...(nodes[i].children??[]).flatMap(descendants)]}
function offset(z){
 const model=new T.Group(),rack=new T.Group();
 rack.position.z=z;rack.userData['Runtime LOD Mesh']=0;model.add(rack);
 widenRackAisles(model);return rack.position.z;
}
function unpack(index,i){
 const a=j.accessors[index],v=j.bufferViews[a.bufferView],count={VEC3:3,VEC4:4}[a.type];
 assert(a.componentType===5126&&count&&i<a.count&&!a.sparse);
 const start=(v.byteOffset??0)+(a.byteOffset??0)+i*(v.byteStride??count*4);
 return Array.from({length:count},(_,k)=>bin.readFloatLE(start+k*4));
}
let instances=0;
for(const i of nodes.map((_,i)=>i)){
 const n=nodes[i],x=n.extras??{};
 const attrs=n.extensions?.EXT_mesh_gpu_instancing?.attributes;
 if(attrs){
  const mesh=n.mesh;delete n.mesh;delete n.extensions.EXT_mesh_gpu_instancing;
  for(let k=0;k<j.accessors[attrs.TRANSLATION].count;k++){
   const translation=unpack(attrs.TRANSLATION,k);
   if(n.name?.includes('Linked Cabinet'))translation[2]=offset(translation[2]);
   (n.children??=[]).push(nodes.length);
   nodes.push({mesh,name:'Instance_'+instances++,translation,rotation:unpack(attrs.ROTATION,k),scale:unpack(attrs.SCALE,k)});
  }
 }
 if(x['Runtime LOD Mesh']==null)continue;
 const rack=x['Runtime ID'];
 assert(!racks.some(r=>r.id===rack),'Duplicate interactive rack '+rack);
 n.translation[2]=offset(n.translation[2]);
 racks.push({id:rack,node:key(i),lod:x['Runtime LOD Mesh']});
 const ids=descendants(i);
 for(const id of ids){
  const obj=nodes[id],e=obj.extras??{};
  const kind=e['Runtime Target']?'button':e['Runtime Open Radians']!=null?'door':e['Runtime Extend Metres']!=null?'slide':null;
  if(!kind)continue;
  const target=kind==='button'?ids.find(k=>part(nodes[k])===e['Runtime Target']):id;
  assert(target!=null,'Unresolved cap '+obj.name);
  const distance=kind==='button'?nodes[target].extras['Runtime Press Metres']:kind==='door'?-e['Runtime Open Radians']*180/Math.PI:e['Runtime Extend Metres'];
  assert(Number.isFinite(distance)&&distance!==0);
  const owner=ids.find(k=>nodes[k].extras?.['Runtime Emission Materials']&&
   (k===id||part(obj).startsWith(part(nodes[k])+' Power')||part(obj).startsWith(part(nodes[k])+' Rocker')));
  controls.push({rack,kind,label:part(obj),node:key(target),distance,lights:(nodes[owner]?.extras?.['Runtime Emission Materials']??'').split('; ').filter(Boolean)});
 }
}
const raw=widenedRackBounds(nodes.find(n=>n.extras?.['Collision Bounds Y Up']).extras['Collision Bounds Y Up']);
for(let i=0;i<raw.length;i+=6){
 const [l,b,n,r,t,f]=raw.slice(i,i+6);
 bounds.push({x:-(l+r)/2,y:(b+t)/2,z:(n+f)/2,w:r-l,h:t-b,d:f-n});
}
const names=nodes.map((n,i)=>({node:key(i),label:n.name,extras:n.extras}));
nodes.forEach((n,i)=>n.name=key(i));
for(const field of ['extensionsUsed','extensionsRequired'])if(j[field])j[field]=j[field].filter(e=>e!=='EXT_mesh_gpu_instancing');
const interior=encode(j,tail);
assert(parse(interior).tail.equals(tail));
assert(!nodes.some(n=>n.extensions?.EXT_mesh_gpu_instancing));
assert.equal(new Set(controls.map(c=>c.node)).size,controls.length);
const inventory=[];
for(const name of ['wolfia-data-centre-exterior','wolfia-operations','wolfia-service-kit','quinn-jide','quinn-worker','quinn-face','courtroom','eric-clerk']){
 const b=read(name+'.glb'),{j:g}=parse(b);
 inventory.push({name,meshes:g.meshes.length,animations:g.animations?.map(a=>a.name)??[],skins:g.skins?.length??0});
 files.set(name+'.glb',b);
}
files.set('Interior.glb',interior);
files.set('courtroom-collision.json',read('courtroom-collision.json'));
files.set('World.json',Buffer.from(JSON.stringify({version:1,racks,controls,bounds,instances,entry,stops:facilityStops.map(({topic,...s})=>s),names,inventory},null,2)));
if(process.argv.includes('--check')){
 for(const [name,b] of files)assert(fs.readFileSync(path.join(output,name)).equals(b),name+' is stale');
 const world=JSON.parse(files.get('World.json'));
 assert.equal(world.racks.length,13);
 assert(world.bounds.length && world.instances);
 const model=parse(files.get('Interior.glb')).j;
 const lookup=new Map(model.nodes.map((node,i)=>[node.name,i]));
 const materials=new Set(model.materials.map(m=>m.name));
 for(const rack of world.racks){
  const family=new Set(descendants(lookup.get(rack.node)));
  for(const c of world.controls.filter(c=>c.rack===rack.id)){
   assert(family.has(lookup.get(c.node)),c.label);
   if(c.kind==='button')assert(c.lights.length,c.label);
   for(const name of c.lights)assert(materials.has(name),name);
  }
  for(const [kind,count] of Object.entries({door:2,slide:9,button:14}))
   assert.equal(world.controls.filter(c=>c.rack===rack.id&&c.kind===kind).length,count,rack.id+' '+kind);
 }
}else{
 fs.mkdirSync(output,{recursive:true});
 for(const [name,b] of files){
  const file=path.join(output,name);
  if(!fs.existsSync(file)||!fs.readFileSync(file).equals(b))fs.writeFileSync(file,b);
 }
}
console.log({output,racks:racks.length,controls:controls.length,instances,bounds:bounds.length,assets:files.size});


