const stops = [
 {title:"Cooling pipes",question:"What runs through the pipes?",answer:"Pumps circulate cooling fluid. One line delivers it to the equipment and another carries it back warmer."},
 {title:"Water reservoirs",question:"Why store water on site?",answer:"A tank can store makeup water or chilled water for later use. Its role depends on the cooling system."},
 {title:"Outdoor fans",question:"Where does the heat go?",answer:"Heat-rejection equipment moves heat from the cooling system to outdoor air. Fans help move that air."},
 {title:"Data hall",question:"What keeps the racks running?",answer:"The racks depend on power, cooling, and network connections. Inside, you’ll inspect those systems with Mr Jide."}
];

window.acerFlyover = (stage, done) => {
 const title=stage.querySelector("[data-campus-stop]");
 const question=stage.querySelector("[data-campus-question]");
 const answer=stage.querySelector("[data-campus-answer]");
 const ticker=stage.querySelector(".campus-ticker-copy");
 const pause=stage.querySelector("#pause-campus-intro");
 const markers=[...stage.querySelectorAll(".campus-marker")];
 const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
 let elapsed=0,previousTime=null,stopIndex=-1,paused=reduced;

 function display(index){
  if(index===stopIndex)return;
  stopIndex=index;
  const stop=stops[index];
  stage.dataset.campusStop=String(index);
  title.textContent=stop.title;
  question.textContent=stop.question;
  answer.textContent=stop.answer;
  markers.forEach((marker,i)=>marker.toggleAttribute("data-active",i===index));
  if(!reduced&&ticker.animate)ticker.animate(
   [{transform:"translateX(8%)",opacity:0},{transform:"translateX(0)",opacity:1}],
   {duration:410,easing:"ease-out"}
  );
 }

 function syncPause(){
  pause.textContent=paused?"Play flyover":"Pause flyover";
  pause.setAttribute("aria-pressed",String(paused));
 }

 pause.addEventListener("click",()=>{
  paused=!paused;
  for(const animation of stage.getAnimations({subtree:true})){
   if(paused)animation.pause();else animation.play();
  }
  syncPause();
 });
 stage.querySelector("#next-campus-topic").addEventListener("click",()=>{
  paused=true;
  elapsed=((stopIndex+1)%stops.length)*5400;
  display(Math.floor(elapsed/5400));
  syncPause();
 });
 function frame(now){
  if(!stage.isConnected)return;
  if(previousTime!==null&&!paused)elapsed+=Math.min(80,now-previousTime);
  previousTime=now;
  if(elapsed>=22400){done();return;}
  display(Math.min(stops.length-1,Math.floor(elapsed/5400)));
  stage.classList.toggle("campus-entering",elapsed>=21600);
  requestAnimationFrame(frame);
 }
 display(0);
 syncPause();
 requestAnimationFrame(frame);
};

