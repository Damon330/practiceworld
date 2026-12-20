export function buildRack(T,side,materials={}){
 const rack=new T.Group();
 const id=side<0?"A3":"B2";
 const componentIds=[id+"-SW-01","SRV-"+id+"-01",id+"-TEMP-01",id+"-PDU-01",id+"-BLANK-01"];
 rack.position.set(side*5.04,0,-2.26);rack.rotation.y=-side*Math.PI/2;
 const metal=(color,roughness=.38,metalness=.65)=>new T.MeshStandardMaterial({color,roughness,metalness,bumpMap:materials.brushed,bumpScale:.018});
 const frame=metal("#222830"), edge=metal("#49545d"), silver=metal("#87949b"), dark=metal("#0d1115",.68,.35);
 const blue=metal("#155465",.56), green=new T.MeshStandardMaterial({color:"#c4ffe1",emissive:"#70ffaa",emissiveIntensity:1.15});
 const amber=new T.MeshStandardMaterial({color:"#ffda8b",emissive:"#f5a445",emissiveIntensity:.65});
 const cyan=new T.MeshBasicMaterial({color:"#24c9ff",toneMapped:false});
 const unit=new T.BoxGeometry(1,1,1), disc=new T.CylinderGeometry(1,1,1,14), doorMesh=new T.Group();
 const batches=new Map(), socket=new T.Object3D();
 function part(parent,material,w,h,d,x,y,z,round=false){
  if(!batches.has(parent))batches.set(parent,new Map());
  const group=batches.get(parent),key=material.id+":"+Number(round);
  if(!group.has(key))group.set(key,{material,geometry:round?disc:unit,instances:[]});
  socket.position.set(x,y,z);socket.scale.set(w,h,d);socket.rotation.set(round?Math.PI/2:0,0,0);socket.updateMatrix();
  group.get(key).instances.push(socket.matrix.clone());
 }
 function flush(){
  for(const [parent,group] of batches)for(const {material,geometry,instances} of group.values()){
   const mesh=new T.InstancedMesh(geometry,material,instances.length);
   instances.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();parent.add(mesh);
  }
 }
 const network=metal("#14629d",.67,.08), fabric=metal("#e7b34c",.68,.06), feedA=metal("#b43741",.66,.08), feedB=metal("#2873a1",.65,.08);
 const cable=(parent,color,points,radius=.014)=>{
  const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
  parent.add(new T.Mesh(new T.TubeGeometry(curve,15,radius,5,false),color));
 };
 const locator=new T.MeshStandardMaterial({color:"#749eff",emissive:"#274dff",emissiveIntensity:.23});
 const labels=new T.Group();rack.add(labels);
 const decal=(parent,text,width,height,x,y,z)=>{
  const canvas=document.createElement("canvas");canvas.width=256;canvas.height=64;
  const ctx=canvas.getContext("2d");ctx.fillStyle="#171c24";ctx.fillRect(0,0,256,64);
  ctx.fillStyle="#edf4fa";ctx.font="bold 32px monospace";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(text,128,32);
  const image=new T.CanvasTexture(canvas);image.colorSpace=T.SRGBColorSpace;
  const material=new T.MeshBasicMaterial({map:image});material.userData.ownedTexture=image;
  const plaque=new T.Mesh(new T.PlaneGeometry(width,height),material);plaque.position.set(x,y,z);parent.add(plaque);
 };
 const vent=metal("#131b23",.72,.3);
 for(const x of [-.693,.693]){
  part(rack,frame,.086,2.76,1.2,x,1.4,0);
  part(rack,edge,.04,2.45,.057,x*.9,1.4,.62);
  part(rack,cyan,.013,2.42,.009,x,1.39,.651);
  for(let n=0;n<24;n++)part(rack,dark,.018,.019,.018,x*.9,.23+n*.10,.654);
  for(const y of [.31,1.13,1.96,2.52])part(rack,silver,.024,.012,.024,x*.9,y,.669,true);
 }
 for(const y of [.105,2.68])part(rack,frame,1.49,.1,1.23,0,y,0);
 part(rack,cyan,1.39,.012,.014,0,.135,.623);
 part(rack,dark,1.35,2.54,.07,0,1.39,-.59);
 part(rack,edge,1.36,.135,.085,0,2.54,.614);
 decal(labels,side<0?"A3  /  COMPUTE":"B2  /  COMPUTE",.65,.105,0,2.54,.670);
 for(const [label,y] of [["39",2.31],["33",2.0],["32",1.91],["26",1.58],["21",1.27],["08",.51]]){
  decal(labels,label,.065,.048,-.652,y,.675);
 }
 for(const x of [-.58,.58])for(const z of [-.42,.42]){
  part(rack,edge,.135,.043,.135,x,.027,z);
  part(rack,dark,.075,.065,.075,x,.072,z);
 }
 const flange=new T.Group();rack.add(flange);const drawers=[];
 function drawer(index,y,depth,height,face){
  const g=new T.Group();g.position.set(0,y,.005);flange.add(g);drawers[index]=g;
  part(g,silver,1.17,height,depth,0,0,0);
  part(g,face,1.25,height+.012,.06,0,0,depth/2+.019);
  for(const x of [-.598,.598])part(g,dark,.028,.016,.028,x,0,depth/2+.06);
  return g;
 }
 const sw=drawer(0,2.31,1.1,.145,edge);
 for(let i=0;i<8;i++){
  const x=-.46+i*.13;part(sw,dark,.082,.051,.034,x,0,.6);
  part(sw,i%3?green:amber,.019,.012,.02,x,.043,.627);
 }
 for(let p=0;p<5;p++){
  const x=-.46+p*.13;
  part(sw,network,.062,.041,.072,x,0,.632);
  cable(rack,p===4?fabric:network,[[x,2.31,.67],[x+.025,2.28,.76],[x+.1,2.15,.80],[.63+p*.027,2.28,.78],[.71+p*.022,2.46,.58],[.73+p*.028,2.72,.39]],.011);
 }
 const server=drawer(1,1.94,1.105,.26,frame);
 for(let i=0;i<6;i++){
  const x=-.46+i*.172;
  part(server,dark,.071,.023,.071,x,.151,.435,true);
  part(server,silver,.057,.020,.057,x,.151,.437,true);
  part(server,dark,.023,.025,.023,x,.151,.451,true);
  for(const offset of [-.014,0,.014])part(server,edge,.009,.049,.010,x+offset,.151,.450);
 }
 for(const [tag,x,material] of [["A",-.51,feedA],["B",.51,feedB]]){
  part(server,material,.092,.03,.032,x,.104,.659);
  decal(server,tag,.06,.035,x,.105,.677);
 }
 part(server,blue,1.0,.031,.74,0,.15,-.095);
 for(const x of [-.353,0,.353]){
  part(server,edge,.264,.15,.048,x,-.024,.608);
  for(let l=0;l<4;l++)part(server,dark,.034,.056,.025,x-.075+l*.052,-.01,.637);
  part(server,green,.026,.018,.017,x+.075,-.059,.64);
 }
 for(let i=0;i<4;i++){
  const x=-.36+i*.24;
  part(server,edge,.18,.036,.10,x,.152,-.22);
  for(let n=0;n<5;n++)part(server,vent,.019,.018,.065,x-.053+n*.026,.173,-.22);
  part(server,blue,.17,.021,.13,x,.152,-.42);
 }
 for(const x of [-.36,-.12,.12,.36]){
  part(server,dark,.10,.043,.10,x,.167,.235);
  part(server,silver,.068,.031,.068,x,.193,.235);
 }
 for(const x of [-.53,.53]){
  part(server,edge,.048,.22,.023,x,.0,.657);
  part(server,dark,.069,.055,.019,x,-.082,.672);
 }
 part(server,edge,.034,.012,.90,-.61,-.087,.06);part(server,edge,.034,.012,.90,.61,-.087,.06);
 part(server,green,.025,.015,.02,-.495,.075,.681,true);
 part(server,locator,.021,.014,.019,-.44,.075,.681,true);
 part(server,edge,.25,.058,.012,.09,.076,.666);
 part(server,cyan,.136,.014,.009,.09,.076,.678);
 for(let j=0;j<12;j++)part(server,dark,.019,.048,.015,.03+j*.033,.08,.65);
 decal(server,componentIds[1],.34,.049,.255,-.079,.683);
 const sensor=drawer(2,1.58,.43,.12,dark);
 part(sensor,blue,.27,.085,.04,0,0,.263);
 part(sensor,green,.17,.018,.014,0,0,.29);
 const pdu=drawer(3,.51,1.02,.143,edge);
 for(let i=0;i<7;i++){
  const x=-.43+i*.138;
  part(pdu,frame,.098,.08,.033,x,0,.557);
  part(pdu,dark,.070,.046,.035,x,0,.577);
  part(pdu,i%2?green:amber,.014,.012,.014,x,.057,.582);
 }
 part(pdu,amber,.07,.025,.024,.502,.026,.56);
 for(const [x,color] of [[-.44,feedA],[.39,feedB]]){
  part(pdu,color,.075,.054,.082,x,0,.594);
  cable(rack,color,[[x,.51,.63],[x,.36,.74],[x*.94,.25,.72],[Math.sign(x)*.69,.38,.67],[Math.sign(x)*.72,1.26,.55],[Math.sign(x)*.74,2.52,.50]],.020);
 }
 decal(pdu,"A   /   B  FEEDS",.35,.042,0,.06,.57);
 const blank=drawer(4,1.27,.24,.23,frame);
 for(let j=0;j<6;j++)part(blank,edge,.96,.008,.011,0,-.08+j*.027,.162);
 for(const y of [.83,1.06]){
  part(rack,dark,1.27,.025,.03,0,y+.12,.613);
  part(rack,frame,1.25,.181,.052,0,y,.595);
  for(let i=0;i<6;i++)part(rack,dark,.139,.075,.021,-.45+i*.18,y,.627);
 }
 const hinge=-.72;doorMesh.position.set(hinge,0,.721);rack.add(doorMesh);
 const doorMetal=metal("#30353d",.5);
 for(const x of [.035,1.375])part(doorMesh,doorMetal,.045,2.54,.048,x,1.394,0);
 for(const y of [.155,2.635])part(doorMesh,doorMetal,1.42,.055,.048,.70,y,0);
 for(let y=.26;y<2.6;y+=.08)part(doorMesh,doorMetal,1.3,.022,.009,.70,y,0);
 part(doorMesh,edge,.065,.32,.07,1.35,1.30,.03);
 part(doorMesh,cyan,.011,2.44,.01,1.391,1.394,.024);
 part(doorMesh,cyan,1.31,.010,.01,.70,.157,.026);
 flush();
 return {rack,id,componentIds,anchor(index){return drawers[index]?.localToWorld(new T.Vector3(0,0,[.64,.69,.30,.61,.17][index]));},update(open,selected,pulled,dt=1/60,identify=false,gripTravel=null){
  doorMesh.rotation.y+=(open?-1.87-doorMesh.rotation.y:-doorMesh.rotation.y)*(1-Math.exp(-10*dt));
  drawers.forEach((item,i)=>{const extension=[.70,.86,.45,.67,.32][i];
   const target=open&&i===selected?Math.max(.005,Math.min(extension,(pulled?extension:.005)+(gripTravel??0))):.005;item.position.z+=(target-item.position.z)*(1-Math.exp(-8*dt));});
  locator.emissiveIntensity=identify?2.2:.23;amber.emissiveIntensity=.57+Math.sin(performance.now()/1100+side)*.14;
 }};
}
