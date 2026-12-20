export function addFacilities(T,scene,surfaces){
 const solid=(color,roughness=.58)=>new T.MeshStandardMaterial({color,roughness,metalness:.28,bumpMap:surfaces.brushed,bumpScale:.009});
 const steel=solid("#596673"), shell=solid("#202b36"), dark=solid("#0f1923"), rubber=solid("#191b22",.88), yellow=solid("#dfaa3d"), white=solid("#c9d6da");
 const lamp=new T.MeshStandardMaterial({color:"#79f0d1",emissive:"#49d9b8",emissiveIntensity:1.25});
 const exitLamp=new T.MeshBasicMaterial({color:"#81ffd2"});
 const cube=new T.BoxGeometry(1,1,1);
 function box(parent,mat,w,h,d,x,y,z){
  const m=new T.Mesh(cube,mat);m.scale.set(w,h,d);m.position.set(x,y,z);parent.add(m);return m;
 }
 function panel(parent,w,h,x,y,z){
  const canvas=document.createElement("canvas");canvas.width=384;canvas.height=224;
  const ctx=canvas.getContext("2d"), texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
  const mat=new T.MeshBasicMaterial({map:texture});mat.userData.ownedTexture=texture;
  const m=new T.Mesh(new T.PlaneGeometry(w,h),mat);m.position.set(x,y,z);parent.add(m);
  return {ctx,texture};
 }
 function placard(parent,headline,sub,x,y,z,w=.5){
  const {ctx,texture}=panel(parent,w,w*.38,x,y,z);
  ctx.fillStyle="#10202a";ctx.fillRect(0,0,384,224);ctx.fillStyle="#a3f1e0";ctx.font="bold 47px monospace";ctx.fillText(headline,18,72,348);
  ctx.fillStyle="#def5fa";ctx.font="34px monospace";ctx.fillText(sub,18,153,348);texture.needsUpdate=true;
 }
 const console=new T.Group();console.position.set(0,0,-5.3);scene.add(console);
 box(console,shell,1.34,.12,.88,0,1.06,0);
 for(const x of [-.57,.57]){
  box(console,steel,.09,.98,.58,x,.52,0);box(console,rubber,.16,.055,.66,x,.028,0);
 }
 box(console,shell,1.04,.47,.11,0,1.51,-.13);
 box(console,steel,.075,.21,.07,0,1.19,-.15);box(console,dark,.42,.03,.20,0,1.122,-.15);
 const display=panel(console,.974,.404,0,1.51,-.069);
 box(console,dark,.63,.028,.21,-.05,1.139,.23);
 for(let i=0;i<13;i++)box(console,steel,.027,.006,.135,-.31+i*.043,1.155,.23);
 box(console,rubber,.08,.024,.11,.42,1.137,.25);
 box(console,lamp,.046,.021,.012,.45,1.326,-.067);
 placard(console,"OPS CONSOLE","BMS  /  READ ONLY",0,.91,.45,.62);
 const wallSwitch=new T.Group();wallSwitch.position.set(2.45,0,4.72);scene.add(wallSwitch);
 box(wallSwitch,shell,.48,2.26,.26,0,1.13,0);
 box(wallSwitch,white,.205,.25,.055,0,1.36,.157);
 const rocker=box(wallSwitch,steel,.095,.139,.032,0,1.364,.197);
 const switchLed=box(wallSwitch,lamp,.041,.023,.019,0,1.45,.194);
 placard(wallSwitch,"AISLE LIGHTS","ROOM LIGHTING ONLY",0,1.69,.135,.43);
 const nearExit=new T.Group();nearExit.position.set(0,2.76,-7.81);scene.add(nearExit);
 box(nearExit,exitLamp,.8,.17,.05,0,0,0);placard(nearExit,"EXIT","EGRESS",0,0,.029,.76);
 const cooler=new T.Group();cooler.position.set(-5,0,-6.725);scene.add(cooler);
 placard(cooler,"CRAC-01","AIR HANDLER",-0.35,2.38,.055,.64);
 for(const x of [-.91,-.74,-.57,-.4,.36,.53,.7,.87])box(cooler,steel,.022,1.2,.028,x,1.22,.026);
 const pipeGeometry=new T.CylinderGeometry(1,1,1,10);
 const coolantSupply=solid("#2785b8"), coolantReturn=solid("#b27037");
 for(const [name,x,material] of [["SUPPLY",-.78,coolantSupply],["RETURN",.78,coolantReturn]]){
  const pipe=new T.Mesh(pipeGeometry,material);
  pipe.position.set(x,2.7,.12);pipe.scale.set(.052,1.05,.052);cooler.add(pipe);
  for(const y of [2.47,2.77,3.08])box(cooler,steel,.148,.041,.149,x,y,.12);
  placard(cooler,name,"DEMO LOOP",x,2.83,.184,.4);
 }
 const cdu=new T.Group();cdu.position.set(-2.75,0,-6.65);scene.add(cdu);
 box(cdu,shell,1.15,1.62,.64,0,.84,0);
 box(cdu,steel,1.12,.085,.65,0,1.68,0);
 box(cdu,dark,1.03,1.02,.042,0,.65,.33);
 for(let row=0;row<9;row++)box(cdu,steel,.91,.022,.024,0,.25+row*.085,.357);
 placard(cdu,"CDU-01","LIQUID COOLING",0,1.52,.355,.82);
 placard(cdu,"SUPPLY 22 C","RETURN 29 C  |  SIM",0,1.26,.358,.70);
 box(cdu,lamp,.047,.036,.026,-.45,1.29,.367);
 for(const [label,x,material] of [["SUPPLY",-.4,coolantSupply],["RETURN",.4,coolantReturn]]){
  const route=new T.CatmullRomCurve3([
   new T.Vector3(x,1.70,.07),new T.Vector3(x,2.02,.07),
   new T.Vector3(x,2.22,.07),new T.Vector3(x,2.39,-.08),
   new T.Vector3(x,2.41,-.39),new T.Vector3(x,2.41,-.65)
  ]);
  cdu.add(new T.Mesh(new T.TubeGeometry(route,14,.055,8,false),material));
  for(const y of [1.78,2.12])box(cdu,steel,.158,.052,.155,x,y,.07);
  placard(cdu,label,"RACK LOOP",x,2.12,.167,.31);
 }
 const aisleSigns=new T.Group();scene.add(aisleSigns);
 for(const [x,label] of [[-3.05,"ROW A"],[3.05,"ROW B"]]){
  box(aisleSigns,shell,1.27,.28,.09,x,2.66,1.28);
  placard(aisleSigns,label,"RACK SERVICE ROW",x,2.66,1.33,.86);
  for(const offset of [-.44,.44])box(aisleSigns,steel,.031,.62,.031,x+offset,3.08,1.28);
 }
 const power=new T.Group();power.position.set(5.04,0,-6.737);scene.add(power);
 placard(power,"POWER A / B","DISTRIBUTION",0,2.35,.055,.72);
 for(const [x,color] of [[-.24,solid("#c74c44")],[.24,solid("#4a8bd1")]]){
  box(power,color,.18,.11,.038,x,1.95,.059);box(power,lamp,.04,.024,.038,x,1.95,.085);
 }
 for(const [feed,x] of [["A",-.24],["B",.24]]){
  box(power,dark,.173,.114,.03,x,1.7,.064);
  placard(power,"FEED "+feed,"STATUS ONLY",x,1.7,.084,.171);
  box(power,steel,.035,.28,.055,x+.075,1.36,.06);
  for(let row=0;row<6;row++)box(power,dark,.29,.017,.026,x,.56+row*.043,.06);
 }
 const kit=new T.Group();scene.add(kit);
 box(kit,rubber,.54,.21,.35,0,.105,0);box(kit,shell,.52,.045,.34,0,.218,0);
 for(const x of [-.236,.236]){
  box(kit,yellow,.049,.19,.356,x,.109,0);box(kit,steel,.065,.073,.046,x*.78,.168,.187);
 }
 for(const x of [-.11,.11])box(kit,steel,.044,.061,.053,x,.262,0);
 box(kit,rubber,.23,.043,.065,0,.294,0);placard(kit,"FIELD KIT","INSPECTION",0,.135,.179,.24);
 const mat=new T.Group();mat.position.set(.95,.019,-4.1);scene.add(mat);
 box(mat,dark,1.24,.023,.82,0,0,0);
 for(const x of [-.6,.6])box(mat,yellow,.038,.026,.82,x,0,0);
 for(const z of [-.39,.39])box(mat,yellow,1.24,.026,.045,0,0,z);
 let last="";
 return {update(state,camera){
  if(!state)return;
  rocker.rotation.x=state.lights===false?-.21:.21;switchLed.visible=state.lights!==false;
  kit.visible=Boolean(state.kit);
  if(state.kitFall){
   const {x,y,z}=state.kitFall;
   kit.position.set(x,y,z);kit.rotation.set(0,.21,0);
  }else if(state.kit?.carrying&&state.kitGrip){
   const {x,y,z}=state.kitGrip;
   kit.position.set(x,Math.max(.012,y-.24),z);kit.rotation.set(0,camera.rotation.y,0);
  }else if(state.kit?.carrying){
   const offset=new T.Vector3(.42,-.54,-.94).applyQuaternion(camera.quaternion);
   kit.position.copy(camera.position).add(offset);kit.rotation.set(0,camera.rotation.y,0);
  }else if(state.kit){
   kit.position.set(state.kit.kit[0],.012,state.kit.kit[1]);kit.rotation.set(0,.21,0);
  }
  const reading=state.hall, line=reading?reading.reading.toFixed(1):"26.0", label=reading?.event??"Monitoring normal";
  const key=line+"|"+label;
  if(key!==last){
   last=key;
   const {ctx,texture}=display;ctx.fillStyle="#081a24";ctx.fillRect(0,0,384,224);
   ctx.fillStyle="#183747";ctx.fillRect(0,0,384,39);
   ctx.fillStyle="#b2f6e9";ctx.font="bold 22px monospace";ctx.fillText("BMS / INLET MONITOR",17,27);
   ctx.fillStyle="#f2f8ff";ctx.font="bold 53px monospace";ctx.fillText(line+" °C",17,103);
   ctx.fillStyle=reading?.phase==="alarm"?"#ff9d82":"#9ce6d2";ctx.font="21px monospace";ctx.fillText(label,17,140,350);
   ctx.fillStyle="#6ca3ae";ctx.font="18px monospace";ctx.fillText("FACILITY TELEMETRY",17,192);texture.needsUpdate=true;
  }
 }};
}
