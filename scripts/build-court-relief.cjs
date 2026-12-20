const fs=require("node:fs"),{chromium}=require(require.resolve("playwright-core",{paths:[process.cwd(),"../mobile-qa"]}));
(async()=>{
 const image=fs.readFileSync(process.argv[2]);
 const browser=await chromium.launch({channel:"chrome"});
 const page=await browser.newPage();
 const mask=await page.evaluate(async src=>{
  const img=new Image();img.src=src;await img.decode();
  const c=document.createElement("canvas");c.width=c.height=512;
  const ctx=c.getContext("2d");ctx.drawImage(img,0,0);
  const data=ctx.getImageData(0,0,512,512).data;
  // Trace the outer contour, retaining white features within the shield and horses.
  const inside=new Uint8Array(512*512).fill(1),queue=[0];
  inside[0]=0;
  for(let k=0;k<queue.length;k++)for(const i of [queue[k]-1,queue[k]+1,queue[k]-512,queue[k]+512]){
   if(inside[i]&&Math.min(data[i*4],data[i*4+1],data[i*4+2])>221){inside[i]=0;queue.push(i)}
  }
  return Array.from(inside);
 },"data:image/jpeg;base64,"+image.toString("base64"));
 await browser.close();
 const P=[],uv=[],ids=[],points=new Map(),step=2;
 function vertex(x,y,back=false){
  const key=x+y*512+Number(back)*512*512;
  if(points.has(key))return points.get(key);
  const mound=(cx,cy,w,h)=>Math.max(0,1-((x-cx)/w)**2-((y-cy)/h)**2);
  const depth=.044+.096*mound(256,276,57,80)+.062*mound(256,171,58,51)
   +.065*mound(256+Math.abs(x-256),345,250,39,84)+.034*mound(256,360,95,23);
  const idx=P.length/3;points.set(key,idx);
  P.push((x-256)*.0074,(256-y)*.0074,back?0:depth);
  uv.push(x/512,y/512);return idx;
 }
 const solid=(x,y)=>mask[(y+1)*512+x+1];
 for(let y=120;y<390;y+=step)for(let x=98;x<414;x+=step){
  if(!solid(x,y))continue;
  const corners=[[x,y],[x,y+step],[x+step,y+step],[x+step,y]];
  const [a,b,c,d]=corners.map(v=>vertex(...v));
  ids.push(a,b,c,a,c,d);
  const adjacent=[[x-step,y],[x,y+step],[x+step,y],[x,y-step]];
  adjacent.forEach(([xx,yy],i)=>{
   if(solid(xx,yy))return;
   const p=corners[i],q=corners[(i+1)%4],u=vertex(...p),v=vertex(...q),s=vertex(...p,true),t=vertex(...q,true);
   ids.push(v,u,s,s,t,v);
  });
 }
 const j={asset:{version:"2.0"},scene:0,scenes:[{nodes:[0]}],nodes:[{name:"Nigerian Coat of Arms",mesh:0}],buffers:[{}],bufferViews:[],accessors:[],images:[],textures:[{source:0}],materials:[{doubleSided:true,pbrMetallicRoughness:{baseColorTexture:{index:0},metallicFactor:0,roughnessFactor:.68}}]};
 const parts=[];let length=0;
 function append(b){const i=j.bufferViews.push({buffer:0,byteOffset:length,byteLength:b.length})-1;parts.push(b,Buffer.alloc((-b.length)&3));length+=(b.length+3)&~3;return i}
 function data(a,n,t=Float32Array){
  const bufferView=append(Buffer.from(new t(a).buffer));
  return j.accessors.push({bufferView,componentType:t===Float32Array?5126:5125,count:a.length/n,type:n===1?"SCALAR":"VEC"+n})-1;
 }
 j.meshes=[{primitives:[{attributes:{POSITION:data(P,3),TEXCOORD_0:data(uv,2)},indices:data(ids,1,Uint32Array),material:0}]}];
 for(const type of ["min","max"])j.accessors[0][type]=[0,1,2].map(k=>Math[type](...P.filter((_,i)=>i%3===k)));
 j.images.push({bufferView:append(image),mimeType:"image/jpeg"});j.buffers[0].byteLength=length;
 const json=Buffer.from(JSON.stringify(j)),pad=Buffer.alloc((-json.length)&3,32),size=json.length+pad.length;
 const ints=(...v)=>Buffer.from(new Uint32Array(v).buffer);
 fs.writeFileSync("dist/assets/nigeria-relief.glb",Buffer.concat([ints(0x46546c67,2,28+size+length,size,0x4e4f534a),json,pad,ints(length,0x004e4942),...parts]));
 console.log(P.length/3,ids.length/3,j.accessors[0]);
})();
