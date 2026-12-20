// Coordinates follow the original portrait in pixels, with the origin at top left.
const vertexShader = `
varying vec2 pixel;
uniform float phase, soft, inhale, yawn, blink;
float area(vec2 d, vec2 radius) {
  return 1.-smoothstep(.4,1.,length(d/radius));
}
void main(){
  pixel=uv*vec2(1402.,1122.);
  vec2 d=pixel-vec2(735.,493.);
  float head=area(d,vec2(440.,560.));
  float depth=205.*sqrt(max(0.,1.-dot(d/vec2(275.,369.),d/vec2(275.,369.))))
    +54.*area(d-vec2(9.,77.),vec2(70.,95.));
  vec3 face=vec3(d,depth);
  vec2 lip=pixel-vec2(755.,675.);
  float open=.34*inhale+.66*yawn;
  float jaw=area(lip-vec2(0.,44.),vec2(219.,231.));
  face.y+=jaw*(open*(34.+clamp(lip.y,-50.,48.)*.66)+soft*5.);
  face.x-=lip.x*area(lip,vec2(184.,133.))*(.09*soft+.25*open);
  float brow=area(vec2(abs(d.x)-96.,d.y+56.+d.x*.11),vec2(121.,64.));
  face.y+=brow*(blink*3.-5.*sin(phase*4.)-6.*inhale);
  float pitch=.032*sin(phase*3.)+.018*sin(phase*7.)+.10*open;
  float turn=.052*sin(phase*2.)+.019*sin(phase*5.);
  float tilt=.038*sin(phase)+.016*sin(phase*3.);
  face.yz=mat2(cos(pitch),sin(pitch),-sin(pitch),cos(pitch))*face.yz;
  face.xz=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*face.xz;
  face.xy=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*face.xy;
  vec2 q=pixel+head*(face.xy-d+vec2(11.*sin(phase),3.*sin(phase*2.)));
  q.y-=4.*sin(phase*3.)*area(d-vec2(0.,400.),vec2(650.,450.));
  gl_Position=vec4(q.x/701.-1.,1.-q.y/561.,0.,1.);
}`;
const fragmentShader = `
varying vec2 pixel;
uniform sampler2D portrait, expressions;
uniform float soft, inhale, yawn, blink;
vec3 patchAt(vec2 p, vec2 tile){
  return texture2D(expressions,(clamp(p,vec2(1.),vec2(626.))/627.+tile)*.5).rgb;
}
void main(){
  vec3 color=texture2D(portrait,pixel/vec2(1402.,1122.)).rgb;
  vec2 p=(pixel-vec2(742.,505.))/.91+vec2(325.,228.);
  float eyes=1.-smoothstep(.59,1.,length(vec2(abs(p.x-326.)-101.,p.y-231.+.11*(p.x-326.))/vec2(109.,77.)));
  if(eyes>0.){
    vec3 shut=patchAt(p,vec2(0.));
    vec3 sleepy=patchAt(p,vec2(0.,1.));
    color=mix(color,mix(mix(color,shut,blink),mix(sleepy,patchAt(p,vec2(1.)),yawn),inhale),eyes);
  }
  vec2 lip=pixel-vec2(754.,676.);
  float mask=1.-smoothstep(.69,1.,length(vec2(lip.x,lip.y+.11*lip.x)/vec2(156.,81.)));
  if(mask>0. && soft>0.){
    vec3 relaxed=patchAt(vec2(347.,410.)+lip*1.1,vec2(1.,0.));
    vec3 breath=patchAt(vec2(351.,445.)+lip*vec2(.82,1.30),vec2(0.,1.));
    vec3 wide=patchAt(vec2(356.,460.)+lip*vec2(.78,1.89),vec2(1.));
    color=mix(color,mix(relaxed,mix(breath,wide,yawn),inhale),mask*soft);
  }
  gl_FragColor=vec4(color,1.);
}`;

export async function animatePortrait(canvas,signal){
  if(!canvas.getContext("webgl2"))return;
  const lib="./assets/three.module.min.js";
  const T=await import(lib);
  const loader=new T.TextureLoader();
  const maps=await Promise.all(["amara","expressions"].map(name=>loader.loadAsync("./assets/"+name+".png")));
  if(signal.aborted)return;
  for(const map of maps)map.flipY=false;
  const renderer=new T.WebGLRenderer({canvas});
  renderer.setSize(1000,800,false);
  const uniforms={portrait:{value:maps[0]},expressions:{value:maps[1]}};
  for(const key of ["phase","soft","inhale","yawn","blink"])uniforms[key]={value:0};
  const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,side:T.DoubleSide});
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2,160,130),material);
  mesh.frustumCulled=false;
  const camera=new T.Camera();
  let last=0,elapsed=0,frame=0;
  function draw(now){
    frame=requestAnimationFrame(draw);
    if(now-last<32)return;
    if(last)elapsed+=Math.min(now-last,80)/1000;
    last=now;
    const t=elapsed%15;
    const ramp=(a,b)=>T.MathUtils.smoothstep(t,a,b);
    const pulse=(a,b,c,d)=>ramp(a,b)-ramp(c,d);
    uniforms.phase.value=t*Math.PI*2/15;
    uniforms.soft.value=pulse(2.9,3.22,5,5.32)+pulse(8,8.3,12.6,13);
    uniforms.inhale.value=pulse(8.65,9.1,11.3,11.7);
    uniforms.yawn.value=pulse(9.1,9.76,10.74,11.3);
    uniforms.blink.value=[1.5,4.5,7.1,12.15,13.9].reduce((v,a)=>v+pulse(a,a+.075,a+.12,a+.23),0);
    renderer.render(mesh,camera);
    canvas.hidden=false;
  }
  const observer=new IntersectionObserver(([entry])=>{
    cancelAnimationFrame(frame);
    if(entry.isIntersecting&&!signal.aborted)frame=requestAnimationFrame(draw);
  });
  observer.observe(canvas.parentElement);
  signal.addEventListener("abort",()=>{
    observer.disconnect();cancelAnimationFrame(frame);
    mesh.geometry.dispose();material.dispose();maps.forEach(map=>map.dispose());renderer.dispose();
  },{once:true});
}
