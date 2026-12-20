import React,{useEffect,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import {ArrowUpRight,Pause,Play} from "lucide-react";
import "./home.css";

const tutors=["Amara","Atika"];
function TutorFilm({name,paused=false}){
 const ref=useRef(null);
 useEffect(()=>{
  const video=ref.current;
  let visible=false;
  function sync(){
   if(visible&&!paused&&!document.hidden)video.play().catch(()=>{});
   else video.pause();
  }
  const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()});
  observer.observe(video);document.addEventListener("visibilitychange",sync);
  return ()=>{observer.disconnect();video.pause();document.removeEventListener("visibilitychange",sync)};
 },[paused]);
 const src="./assets/"+name.toLowerCase();
 return <video className="tutorFilm" ref={ref} aria-label={name+", AI tutor preview"} poster={src+".jpg"} src={src+".mp4"} muted loop playsInline disablePictureInPicture preload="metadata" />;
}
function Portrait(){
 const [index,select]=useState(0),[paused,pause]=useState(()=>matchMedia("(prefers-reduced-motion: reduce)").matches);
 useEffect(()=>{
  if(paused)return;
  const timer=setInterval(()=>{if(!document.hidden)select(1-index)},12500);
  return ()=>clearInterval(timer);
 },[index,paused]);
 return <div className="visual">
 <div className="orbit"><div className="movie">{tutors.map((name,i)=><div className="take" aria-hidden={index!==i} key={name}><TutorFilm name={name} paused={paused||i!==index}/></div>)}</div>
 <button className="motion" aria-label={paused?"Play portraits":"Pause portraits"} onClick={()=>pause(!paused)}>{paused?<Play size={17}/>:<Pause size={17}/>}</button></div>
 <div className="actorTitle">{tutors[index]} <span>AI tutor preview</span></div><div className="cast" aria-label="Meet the AI tutors">{tutors.map((name,i)=><button key={name} aria-pressed={index===i} onClick={()=>select(i)}><img alt="" src={"./assets/"+name.toLowerCase()+".jpg"}/>{name}</button>)}</div>
 </div>
}

function App(){
 return <div id="home"><section id="live" className="video-preview">
  <div><div className="kicker">Video lessons · Coming soon</div>
  <h2>Meet your AI tutors</h2>
  <p>Preview Amara and Atika. In upcoming video lessons, you’ll be able to pause, ask a question and get another example before moving on.</p>
  <a className="preview-link" href="#worlds">Explore 3D worlds <ArrowUpRight size={18}/></a></div>
  <Portrait/>
 </section><footer>PracticeWorld · Your progress is saved in this browser.</footer></div>
}
function refreshLibrary(){
 let db={};
 try{db=JSON.parse(localStorage.getItem("practice-worlds-mini-v1"))||{}}catch{}
 document.querySelector(".pw-header").innerHTML=window.practicePortal.header(db.profile,"worlds",true);
 document.querySelector("#library").innerHTML=window.practicePortal.gallery(db,true);
}
refreshLibrary();
window.addEventListener("pageshow",e=>{if(e.persisted)refreshLibrary()});
createRoot(document.getElementById("root")).render(<App/>);
