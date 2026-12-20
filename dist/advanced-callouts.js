import * as T from "./assets/three.module.min.js";

function fitText(ctx,text,maxWidth,size,min=28){
 while(size>min){
  ctx.font="italic "+size+"px system-ui, sans-serif";
  if(ctx.measureText(text).width<=maxWidth)break;
  size-=2;
 }
 ctx.fillText(text,ctx.canvas.width/2,ctx.canvas.height*.49,maxWidth);
}

function paint(canvas,title,detail,active){
 const ctx=canvas.getContext("2d");
 const w=canvas.width,h=canvas.height;
 const inset=active?32:52,left=inset,right=w-inset,rule=h-17;
 ctx.clearRect(0,0,w,h);
 const backdrop=ctx.createLinearGradient(left,0,right,0);
 backdrop.addColorStop(0,"#07131b00");backdrop.addColorStop(.18,"#07131bbd");
 backdrop.addColorStop(.82,"#07131bbd");backdrop.addColorStop(1,"#07131b00");
 ctx.fillStyle=backdrop;ctx.fillRect(left,7,right-left,rule-6);
 ctx.textAlign="center";ctx.textBaseline="middle";
 if(detail)ctx.translate(0,-13);
 ctx.fillStyle="#f3fbff";
 ctx.shadowColor="#081522";ctx.shadowBlur=12;
 fitText(ctx,title,right-left-34,active?72:60);
 if(detail){
  ctx.translate(0,13);
  ctx.font="500 26px system-ui, sans-serif";
  ctx.fillStyle="#dbedf5";ctx.fillText(detail,w/2,h*.69,right-left-32);
 }
 ctx.shadowBlur=0;
 const gradient=ctx.createLinearGradient(left,0,right,0);
 gradient.addColorStop(0,"#62f6ff");gradient.addColorStop(.68,"#6fc3ff");gradient.addColorStop(1,active?"#d35bff":"#9585e7");
 ctx.strokeStyle=gradient;ctx.lineWidth=active?5:3;
 ctx.beginPath();ctx.moveTo(left+7,rule);ctx.lineTo(right-10,rule);
 if(active){ctx.lineTo(right+1,rule-12);}
 ctx.stroke();
 if(active){
  ctx.strokeStyle="#70f2ff";ctx.lineWidth=3;
  ctx.beginPath();ctx.moveTo(left+2,31);ctx.lineTo(left+2,13);ctx.lineTo(left+22,13);ctx.stroke();
  ctx.translate(right-14,25);ctx.rotate(Math.PI/4);
  ctx.strokeStyle="#d35bff";ctx.strokeRect(-6,-6,12,12);ctx.resetTransform();
 }
}

export function createCallout(parent,{title,detail="",x=0,y=0,z=0,lead=.35,width=1,active=false,theme=""}){
 const root=new T.Group();root.position.set(x,y,z);parent.add(root);
 const canvas=document.createElement("canvas");canvas.width=512;canvas.height=160;
 const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
 const plate=new T.Sprite(new T.SpriteMaterial({map:texture,depthWrite:false,toneMapped:false}));
 plate.center.set(.5,.105);root.add(plate);
 const anchor=new T.Sprite(new T.SpriteMaterial({depthWrite:false,toneMapped:false}));
 const diamond=document.createElement("canvas");diamond.width=diamond.height=64;
 const ctx=diamond.getContext("2d");ctx.translate(32,32);ctx.rotate(Math.PI/4);
 ctx.strokeStyle="#6af5ff";ctx.lineWidth=5;ctx.strokeRect(-15,-15,30,30);
 anchor.material.map=new T.CanvasTexture(diamond);anchor.material.map.colorSpace=T.SRGBColorSpace;
 const anchorSize=Math.min(.058,width*.066);
 anchor.scale.set(anchorSize,anchorSize,1);
 const geometry=new T.BufferGeometry().setFromPoints([new T.Vector3(0,.02,0),new T.Vector3(0,lead,0)]);
 const stem=new T.Line(geometry,new T.LineBasicMaterial({color:"#6af5ff",transparent:true,opacity:.88,depthWrite:false,toneMapped:false}));
 root.add(anchor,stem);
 let current,lastPlacement=0;
 function highlight(next){
  if(next===current)return;
  current=next;
  if(theme==="court"){
   const ctx=canvas.getContext("2d");
   ctx.clearRect(0,0,512,160);
   ctx.beginPath();ctx.roundRect(19,22,474,121,22);
   ctx.fillStyle="#091a23ee";ctx.fill();ctx.strokeStyle="#41cfe5";ctx.lineWidth=4;ctx.stroke();
   ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle="#f8fbff";
   ctx.font="600 46px system-ui, sans-serif";ctx.fillText(title,256,83,434);
  }else paint(canvas,title,next?detail:"",next);
  texture.needsUpdate=true;
  const size=width*(next?1.18:1);
  plate.scale.set(size,size*160/512,1);
  plate.position.y=lead;
 }
 highlight(active);
 const world=new T.Vector3(),corner=new T.Vector3();
 const right=new T.Vector3(),up=new T.Vector3(),projected=new T.Vector3();
 function place(camera,occupied,clear){
  root.visible=true;
  root.updateWorldMatrix(true,false);
  right.setFromMatrixColumn(camera.matrixWorld,0);
  up.setFromMatrixColumn(camera.matrixWorld,1);
  const candidates=[[0,0],[0,.24],[.24,.15],[-.24,.15],[0,.50],[.38,.39],[-.38,.39]];
  for(let i=0;i<candidates.length;i++){
   const index=(i+lastPlacement)%candidates.length;
   const [shift,rise]=candidates[index];
   root.getWorldPosition(world);
   world.addScaledVector(right,shift).addScaledVector(up,lead+rise+plate.scale.y*.37);
   projected.copy(world).project(camera);
   if(projected.z<=-1||projected.z>=1||!clear(world))continue;
   corner.copy(world).addScaledVector(right,plate.scale.x*.50).addScaledVector(up,plate.scale.y*.50).project(camera);
   const w=Math.abs(corner.x-projected.x)+.018,h=Math.abs(corner.y-projected.y)+.018;
   const rect={left:projected.x-w,right:projected.x+w,bottom:projected.y-h,top:projected.y+h};
   if(rect.left<-.96||rect.right>.96||rect.bottom<-.95||rect.top>.95||
    occupied.some(r=>r.left<rect.right&&r.right>rect.left&&r.bottom<rect.top&&r.top>rect.bottom))continue;
   if(!clear(corner.copy(world).addScaledVector(right,plate.scale.x*.46).addScaledVector(up,plate.scale.y*.42))||
      !clear(corner.copy(world).addScaledVector(right,-plate.scale.x*.46).addScaledVector(up,-plate.scale.y*.42)))continue;
   occupied.push(rect);lastPlacement=index;
   plate.position.copy(root.worldToLocal(world.addScaledVector(up,-plate.scale.y*.37)));
   geometry.attributes.position.setXYZ(1,plate.position.x,plate.position.y,plate.position.z);
   geometry.attributes.position.needsUpdate=true;
   geometry.computeBoundingSphere();
   return true;
  }
  root.visible=false;
  return false;
 }
 return {root,plate,highlight,place,dispose(){
  parent.remove(root);
  for(const sprite of [plate,anchor]){sprite.material.map.dispose();sprite.material.dispose();}
  geometry.dispose();stem.material.dispose();
 }};
}
