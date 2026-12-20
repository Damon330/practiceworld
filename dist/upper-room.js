export function buildUpperRoom(T,scene){
 const texture=(type)=>{
  const canvas=document.createElement("canvas");canvas.width=canvas.height=128;
  const ctx=canvas.getContext("2d"),pixels=ctx.createImageData(128,128);
  let seed=719;
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const grain=(seed>>>24)/255,band=type==="wood"?Math.sin(y*.44+2*Math.sin(x/31))*27:Math.sin(x*.18+y*.24)*12;
   const value=Math.round(179+grain*52+band);
   pixels.data.set([value,value,value,255],4*(y*128+x));
  }
  ctx.putImageData(pixels,0,0);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;return map;
 };
 const stoneMap=texture("stone"),woodMap=texture("wood");
 const material=(color,map=null,roughness=.88)=>new T.MeshStandardMaterial({color,map,bumpMap:map,bumpScale:.025,roughness});
 const stone=material("#b18e68",stoneMap), mortar=material("#8b704f"), wood=material("#754622",woodMap), linen=material("#e3c8a0",stoneMap);
 stone.userData.ownedTexture=stoneMap;wood.userData.ownedTexture=woodMap;
 const clay=material("#aa5836",stoneMap,.64), leather=material("#633e33",stoneMap), bread=material("#d4a056",stoneMap);
 const dark=material("#2c1b14"), eye=material("#18120e"), lamp=new T.MeshBasicMaterial({color:"#ffbc58"});
 const box=new T.BoxGeometry(), sphere=new T.SphereGeometry(1,12,9), vessel=new T.LatheGeometry([[0,0],[.46,0],[.64,.17],[.78,.40],[.72,.63],[.42,.81],[.4,.96],[.51,1],[.39,1],[.31,.82],[.17,.2],[0,.18]].map(([x,y])=>new T.Vector2(x,y)),16);
 const batches=new Map(),dummy=new T.Object3D();
 function set(object,x,y,z,w,h,d){
  object.position.set(x,y,z);object.scale.set(w,h,d);
 }
 function fixture(g,m,x,y,z,w,h,d){
  const key=g.id+":"+m.id;if(!batches.has(key))batches.set(key,{g,m,transforms:[]});
  set(dummy,x,y,z,w,h,d);dummy.updateMatrix();batches.get(key).transforms.push(dummy.matrix.clone());
 }
 function part(parent,g,m,x,y,z,w,h,d){
  const object=new T.Mesh(g,m);set(object,x,y,z,w,h,d);parent.add(object);return object;
 }
 const block=(m,...args)=>fixture(box,m,...args);
 for(let z=-8;z<8;z++)for(let x=-7;x<7;x++)block(stone,x+.5,.005,z+.5,.982,.01,.98);
 for(const z of [-6,-3,0,3,6])block(wood,0,3.79,z,14,.28,.25);
 for(let x=-6.8;x<7;x+=.4)block(wood,x,3.98,0,.392,.13,16);
 for(const z of [-7.79,7.83])for(let i=0;i<10;i++)for(let x=-6.8;x<=7;x+=1.04)block(i%4===0?mortar:stone,x+(i%2)*.18,.2+i*.395,z,.99,.376,.25);
 for(let z=-7.5;z<8;z+=.83)for(let i=0;i<10;i++)block(stone,6.87,.2+i*.395,z+(i%2)*.12,.28,.378,.79);
 const dusk=new T.MeshBasicMaterial({color:"#62708d"});
 block(dusk,-8.6,2.5,0,.04,6,16);
 const city=[material("#6a6266"),material("#8c7776"),material("#aa8e87")];
 for(let i=0;i<42;i++){
  const z=-7.8+(i%21)*.77,x=-8.05-Math.floor(i/21)*.42,h=.3+(i*13%23)/14;
  block(city[i%3],x,h/2,z,.34,h,.56);
 }
 // The west wall uses cut stone arches rather than flat window images.
 const wall=new T.Shape();wall.moveTo(-8,0);wall.lineTo(8,0);wall.lineTo(8,4);wall.lineTo(-8,4);wall.closePath();
 for(const centre of [-4.8,0,4.8]){
  const opening=new T.Path();opening.moveTo(centre-.99,.76);opening.lineTo(centre-.99,2.4);
  opening.absarc(centre,2.4,.99,Math.PI,0,true);opening.lineTo(centre+.99,.76);opening.closePath();
  wall.holes.push(opening);
  const arc=new T.Shape();arc.absarc(centre,2.4,1.16,0,Math.PI,false);arc.absarc(centre,2.4,1.0,Math.PI,0,true);arc.closePath();
  const mould=new T.Mesh(new T.ExtrudeGeometry(arc,{depth:.18,bevelEnabled:false}),mortar);
  mould.rotation.y=Math.PI/2;mould.position.x=-6.97;scene.add(mould);
  for(const offset of [-1.08,1.08])block(mortar,-6.86,1.57,-centre+offset,.26,1.64,.23);
  block(mortar,-6.83,.75,-centre,.39,.10,2.33);
 }
 const west=new T.Mesh(new T.ExtrudeGeometry(wall,{depth:.16,bevelEnabled:false}),stone);
 west.rotation.y=Math.PI/2;west.position.x=-7;scene.add(west);
 const rug=material("#6c372c",stoneMap);
 block(rug,0,.021,-2.15,10.4,.025,6.35);
 for(const x of [-5.03,5.03])block(linen,x,.037,-2.15,.052,.009,6.09);
 for(const z of [-5.18,.88])block(linen,0,.037,z,10.1,.009,.052);
 for(let i=-5;i<=5;i++)for(const z of [-4.89,.59])block(clay,i*.82,.038,z,.30,.009,.19);
 for(let i=0;i<5;i++)block(wood,0,.69,-3.10+i*.31,7.32,.115,.302);
 for(const x of [-3.35,0,3.35])for(const z of [-3,-1.96])block(wood,x,.35,z,.18,.64,.17);
 for(const x of [-2.15,2.15]){
  block(linen,x,.755,-2.48,.54,.014,1.57);block(linen,x,.52,-1.694,.54,.47,.018);
 }
 const loaves=[-2.5,-1.32,0,1.4,2.6];
 for(const x of loaves){fixture(sphere,clay,x,.764,-2.45,.28,.035,.21);fixture(sphere,bread,x,.81,-2.45,.22,.067,.15);}
 for(let i=-5;i<=5;i++)fixture(vessel,clay,i*.61,.75,-2.83,.16,.20,.16);
 fixture(vessel,clay,1.05,.75,-2.19,.31,.49,.31);
 fixture(vessel,clay,4.6,.18,.9,.61,.24,.61);
 fixture(sphere,material("#59788a",null,.3),4.6,.357,.9,.39,.017,.39);
 const towel=part(scene,box,linen,4.6,.095,1.52,.64,.11,.35);
 const water=new T.MeshStandardMaterial({color:"#5d9caa",roughness:.22,metalness:.15});
 const pourJug=part(scene,vessel,clay,4.27,.32,.89,.24,.34,.24),stream=part(scene,sphere,water,4.60,.52,.89,.035,.15,.035);
 stream.visible=false;
 const washWater=part(scene,sphere,water,4.6,.372,.9,.36,.021,.35);
 washWater.visible=false;
 for(const x of [-5.7,5.7])for(const z of [-5.35,3.9]){
  block(wood,x,1.05,z,1.31,.078,.64);
  block(wood,x-.55,.74,z,.08,.62,.53);block(wood,x+.55,.74,z,.08,.62,.53);
  fixture(vessel,clay,x+.35,1.088,z,.18,.33,.18);
  block(wood,x,.47,z,1.25,.12,.56);for(const dx of [-.50,.50])block(wood,x+dx,.24,z,.11,.48,.48);
  fixture(vessel,clay,x-.31,.53,z,.31,.56,.31);fixture(vessel,clay,x+.33,.53,z,.24,.37,.24);
 }
 for(let i=0;i<6;i++)block(mortar,5.85,(i+1)*.10,-5.85-i*.31,1.58,(i+1)*.20,.31);
 const forLights=[[-4.7,2.6,-4.85],[0,2.9,-2.4],[4.8,2.62,-4.6]];
 for(const [x,y,z] of forLights){
  fixture(sphere,clay,x,y-.07,z,.28,.09,.28);
  fixture(sphere,lamp,x,y+.035,z,.058,.145,.055);
  block(dark,x,(y+3.98)/2,z,.02,3.98-y,.02);
 }
 for(const [x,y,z] of [forLights[0],forLights[2]]){
  const light=new T.PointLight("#ffc37d",26,11,2);light.position.set(x,y+.12,z);scene.add(light);
 }
 const robes=["#8a6047","#6d7162","#af8f64","#78503c","#5c635e","#92755a"].map(color=>material(color,stoneMap));
 const skin=["#af7859","#986244","#c08d67"].map(color=>material(color,stoneMap));
 const sash=material("#8e493b",stoneMap);
 function figure(x,z,yaw,i){
  const main=new T.Group();main.position.set(x,.08,z);main.rotation.y=yaw;scene.add(main);
  const robe=i===0?linen:robes[i%robes.length],tone=skin[i%skin.length],height=1+(i%4)*.035;
  fixture(sphere,leather,x,.14,z,.45,.11,.35);
  part(main,sphere,robe,0,.30,0,.39,.25,.33);
  part(main,sphere,robe,0,.70,.015,.31,.45,.21);
  part(main,sphere,i===0?sash:robe,-.17,.71,.14,.15,.39,.13).rotation.z=.27;
  const head=new T.Group();head.position.set(0,1.23*height,.03);main.add(head);
  part(head,sphere,dark,0,.018,-.055,.174,.221,.152);
  part(head,sphere,tone,0,0,.025,.142,.185,.132);
  part(head,sphere,tone,0,-.027,.149,.035,.055,.036);
  for(const side of [-1,1]){
   part(head,sphere,tone,side*.142,-.016,.019,.026,.047,.029);
   part(head,sphere,eye,side*.053,.028,.139,.018,.011,.012);
  }
  if(i%5!==2)part(head,sphere,dark,0,-.103,.097,.104,.093,.068);
  if(i%4===3)part(head,sphere,linen,0,.10,-.014,.175,.083,.142);
  const arms=[];
  for(const side of [-1,1]){
   const arm=new T.Group();arm.position.set(side*.255,.86,.04);main.add(arm);
   arm.rotation.x=-.48;arm.rotation.z=side*.22;
   part(arm,sphere,robe,0,-.155,0,.113,.212,.109);
   part(arm,sphere,tone,0,-.309,.10,.070,.141,.066).rotation.x=-.87;
   arms.push({arm,side});
  }
  if(i!==0){
   main.updateMatrixWorld(true);
   main.traverse(object=>{
    if(!object.isMesh)return;
    const g=object.geometry,m=object.material,key=g.id+":"+m.id;
    if(!batches.has(key))batches.set(key,{g,m,transforms:[]});
    batches.get(key).transforms.push(object.matrixWorld.clone());
   });
   scene.remove(main);
  }
  return {head,arms};
 }
 const central=figure(0,-3.94,0,0);
 let n=1;
 for(const x of [-3.18,-2.27,-1.37,-.72,.82,1.69,2.54,3.30])figure(x,-3.91,-x*.12,n++);
 for(const [x,z,yaw] of [[-3.80,-2.33,1.48],[3.80,-2.33,-1.48],[-2.62,-1.17,2.69],[2.65,-1.15,-2.69]])figure(x,z,yaw,n++);
 const torsoCloth=part(central.arms[1].arm,sphere,linen,0,-.23,.012,.105,.203,.114);
 torsoCloth.visible=true;
 for(let i=0;i<17;i++){
  const x=(i%9-4)*.036,y=.755+Math.sin(i)*.008;
  fixture(sphere,i%2?bread:clay,-1.65+x,y,-2.18+(i%5)*.039,.038,.034,.036);
 }
 const gestureBread=part(central.arms[0].arm,sphere,bread,0,-.374,.18,.075,.033,.059);
 const gestureCup=part(central.arms[1].arm,vessel,clay,0,-.40,.18,.103,.15,.103);
 gestureBread.visible=false;gestureCup.visible=false;
 for(const {g,m,transforms} of batches.values()){
  const mesh=new T.InstancedMesh(g,m,transforms.length);
  transforms.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));mesh.instanceMatrix.needsUpdate=true;scene.add(mesh);
 }
 let progress=0, wash=0, lastStep="", time=0, secondsInCue=0;
 return {update(cue,dt){
  const key=cue?.station+":"+cue?.step;
  if(key!==lastStep){lastStep=key;secondsInCue=0;}
  time+=dt;secondsInCue+=dt;
  const raises=cue?.station===0&&cue.step>0, pouring=cue?.station===1&&cue.step===1&&secondsInCue<2.1;
  progress+=(Number(raises)-progress)*(1-Math.exp(-5*dt));
  wash+=(Number(pouring)-wash)*(1-Math.exp(-5*dt));
  gestureBread.visible=progress>.14;gestureCup.visible=gestureBread.visible&&cue?.step>=2;
  stream.visible=wash>.57;washWater.visible=cue?.station===1&&cue.step>0;
  pourJug.position.y=.32+wash*.34;pourJug.rotation.z=-wash*.93;
  towel.scale.z=cue?.station===1&&cue.step>1?.62:.35;
  central.head.rotation.x=.055*Math.sin(time*1.42)-progress*.14;
  central.head.rotation.y=cue?.station===2?.16*Math.sin(time*.8):.04*Math.sin(time);
  central.arms.forEach(({arm,side})=>{
   const lift=side<0||cue?.step>=2?progress:0;
   const gesture=cue?.station===2&&cue.step>=2?.22*Math.sin(time*1.75):0;
   arm.rotation.x=-.48-lift*1.12+gesture;arm.rotation.z=side*(.22+.17*lift);
  });
 }};
}
