import * as T from "./assets/three.module.min.js";

const windowRows=[2.14,5.54,8.94,12.34,15.74];

export function lightCourt(scene,ambient){
 const compact=window.matchMedia("(pointer: coarse)").matches;
 scene.background.set("#4d453e");
 scene.fog.density=.012;
 ambient.color.set("#e8e9f5");
 ambient.groundColor.set("#867263");
 ambient.intensity=1.17;

 const wash=new T.DirectionalLight("#ffe6cb",.58);
 wash.position.set(-2,4,5);scene.add(wash);
 const daylight=new T.DirectionalLight("#d2eaff",.92);
 daylight.position.set(-5,3.4,1.5);scene.add(daylight);
 const pool=(color,intensity,x,y,z,range)=>{
  const light=new T.PointLight(color,intensity,range,2);
  light.position.set(x,y,z);scene.add(light);
 };
 for(const z of [-5.8,-2.8,.35,3.75,5.7])pool("#ffdfb9",9,0,3.12,z,8.4);
 pool("#ffc478",6,-1.9,3.25,-6.1,4.5);
 pool("#ffc478",6,1.9,3.25,-6.1,4.5);
 pool("#fff0df",4.5,0,2.48,4.22,4.6);

 const coveMaterial=new T.MeshBasicMaterial({color:new T.Color("#ff8d32").multiplyScalar(3)});
 const coveGeometry=new T.BoxGeometry(.021,.017,14);
 for(const side of [-1,1]){
  const cove=new T.Mesh(coveGeometry,coveMaterial);
  cove.position.set(side*4.19,4.017,-.125);scene.add(cove);
  for(const row of compact?[10.54]:[3.74,10.54,17.34])pool("#ffbc78",1.5,side*3.94,2.25,7-row*.75,3.15);
 }

 // Window shafts are fixed to the modeled glazing and depth-tested against the room.
 const beamMaterial=new T.ShaderMaterial({
  uniforms:{tint:{value:new T.Color("#cfe7fe")}},
  vertexShader:`varying vec2 beamUV; void main(){beamUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
   uniform vec3 tint;
   varying vec2 beamUV;
   void main(){
    float edges=smoothstep(0.,.32,beamUV.y)*(1.-smoothstep(.68,1.,beamUV.y));
    float reach=smoothstep(0.,.11,beamUV.x)*(1.-smoothstep(.46,1.,beamUV.x));
    gl_FragColor=vec4(tint,edges*reach*.072);
    #include <colorspace_fragment>
   }`,
  side:T.DoubleSide,transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false
 });
 const positions=[],uv=[];
 for(const row of windowRows){
  const z=7-row*.75;
  for(let slat=0;slat<5;slat++){
   const y=2.55+slat*.19;
   const quad=[[-4.45,y,z-.44],[-4.45,y,z+.44],[.55,y-1.81,z-.02],[.55,y-1.81,z-1.09]];
   for(const index of [0,1,2,0,2,3]){
    positions.push(...quad[index]);uv.push(...[[0,0],[0,1],[1,1],[1,0]][index]);
   }
  }
 }
 const shaftGeometry=new T.BufferGeometry();
 shaftGeometry.setAttribute("position",new T.Float32BufferAttribute(positions,3));
 shaftGeometry.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
 scene.add(new T.Mesh(shaftGeometry,beamMaterial));
}

export function finishCourtMaterials(model){
 const done=new Set();
 model.traverse(object=>{
  for(const material of [].concat(object.material??[])){
   if(done.has(material))continue;
   done.add(material);
   if(material.name==="Warm frosted diffuser"){material.emissiveIntensity=3.1;}
   if(material.name==="Recessed panel diffuser"){material.emissiveIntensity=2.35;}
   if(material.name==="Cool daylight behind blinds"){material.emissiveIntensity=.52;}
  }
 });
}

const vertexShader=`varying vec2 screenUV;void main(){screenUV=uv;gl_Position=vec4(position.xy,0.,1.);}`;

export function createCourtPost(renderer){
 if(!renderer.extensions.has("EXT_color_buffer_float"))return null;
 const gl=renderer.getContext();
 const sampleCounts=gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES);
 const samples=window.matchMedia("(pointer: coarse)").matches?0:Array.from(sampleCounts??[]).find(value=>value<=4)??0;
 const hdr=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,samples});
 const blurX=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
 const blurY=blurX.clone(),size=new T.Vector2();
 const blur=new T.ShaderMaterial({
  uniforms:{inputMap:{value:null},stepUV:{value:new T.Vector2()},extract:{value:1}},
  vertexShader,
  fragmentShader:`
   uniform sampler2D inputMap;
   uniform vec2 stepUV;
   uniform float extract;
   varying vec2 screenUV;
   vec3 sampleLight(vec2 at){
    vec3 pixel=texture2D(inputMap,at).rgb;
    float peak=max(pixel.r,max(pixel.g,pixel.b));
    return pixel*mix(1.,smoothstep(1.28,2.75,peak),extract);
   }
   void main(){
    vec3 glow=sampleLight(screenUV)*.227027;
    glow+=(sampleLight(screenUV+stepUV*1.384615)+sampleLight(screenUV-stepUV*1.384615))*.316216;
    glow+=(sampleLight(screenUV+stepUV*3.230769)+sampleLight(screenUV-stepUV*3.230769))*.070270;
    gl_FragColor=vec4(glow,1.);
   }`,
  toneMapped:false,depthTest:false,depthWrite:false
 });
 const composite=new T.ShaderMaterial({
  uniforms:{sceneMap:{value:hdr.texture},glowMap:{value:blurY.texture}},
  vertexShader,
  fragmentShader:`
   uniform sampler2D sceneMap;
   uniform sampler2D glowMap;
   varying vec2 screenUV;
   void main(){
    vec3 color=texture2D(sceneMap,screenUV).rgb;
    color+=texture2D(glowMap,screenUV).rgb*.18;
    float corner=dot(screenUV-.5,screenUV-.5);
    color*=1.-.16*smoothstep(.13,.5,corner);
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
  depthTest:false,depthWrite:false
 });
 const pass=new T.Scene(),camera=new T.Camera();
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),blur);
 quad.frustumCulled=false;pass.add(quad);
 return {
  render(scene,view){
   renderer.getDrawingBufferSize(size);
   const w=Math.max(1,Math.floor(size.x/4)),h=Math.max(1,Math.floor(size.y/4));
   hdr.setSize(size.x,size.y);blurX.setSize(w,h);blurY.setSize(w,h);
   const previous=renderer.getRenderTarget();
   try{
    renderer.setRenderTarget(hdr);renderer.render(scene,view);
    quad.material=blur;blur.uniforms.inputMap.value=hdr.texture;
    blur.uniforms.stepUV.value.set(1/w,0);blur.uniforms.extract.value=1;
    renderer.setRenderTarget(blurX);renderer.render(pass,camera);
    blur.uniforms.inputMap.value=blurX.texture;
    blur.uniforms.stepUV.value.set(0,1/h);blur.uniforms.extract.value=0;
    renderer.setRenderTarget(blurY);renderer.render(pass,camera);
    quad.material=composite;
    renderer.setRenderTarget(previous);renderer.render(pass,camera);
   }finally{renderer.setRenderTarget(previous);}
  },
  dispose(){
   hdr.dispose();blurX.dispose();blurY.dispose();quad.geometry.dispose();blur.dispose();composite.dispose();
  }
 };
}
