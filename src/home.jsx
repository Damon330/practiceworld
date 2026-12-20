import React,{useEffect,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import {ArrowUpRight,Pause,Play,Box,BookOpen,MessagesSquare,MonitorSmartphone,GraduationCap,Users,Server,Scale} from "lucide-react";
import "./home.css";

const portal="./worlds.html";
const worlds=[[Server,"Data Centre Advance","Follow Mr Jide through a working simulation. Inspect racks, check cooling and practise responding to faults."],[Scale,"Law & Advocacy","Tour the Abuja courtroom with Ahmed, learn where everyone sits and practise announcing an appearance."],[BookOpen,"Virtual Bible World","Explore the Upper Room with Ruth and examine the events of the Last Supper."]];
function Brand(){return <a className="brand" href="./"><svg width="38" height="38" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="2.6"><circle cx="20" cy="20" r="17"/><ellipse cx="20" cy="20" rx="8" ry="17" transform="rotate(35 20 20)"/><path d="M6 10Q17 17 34 30M3 21Q14 22 25 36M14 4Q25 9 37 19"/></svg>PracticeWorld</a>}
function Access({children="Access 3D"}){return <a className="btn violet" href={portal}><Box size={20}/>{children}<ArrowUpRight size={17}/></a>}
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
function Waitlist(){
 return <button className="btn waiting" disabled title="Registration is not open yet">Join waitlist</button>
}
function App(){
 return <div id="home">
 <header className="wrap"><Brand/><nav><a href="#live">2D video learning</a><a href="#worlds">3D training</a></nav><Access/></header>
 <main>
 <div className="wash"><section className="hero wrap">
 <div><div className="eyebrow"><GraduationCap size={18}/>PracticeWorld Live · 2D coming soon</div>
 <h1>Your videos.<br/>A personal<br/><em>AI tutor.</em></h1>
 <p>Teachers will be able to upload a video lesson and assign an AI tutor. Each student can pause, ask a question and get an explanation at their own pace.</p>
 <div className="line"><Waitlist/><a className="btn outline" href={portal}><Box/>Explore 3D <ArrowUpRight/></a></div>
 <small className="hint">2D is in development <span/> 3D is available now</small></div>
 <Portrait/></section></div>
 <section className="wrap block" id="live"><div className="kicker">2D · How it will work</div>
 <h2>One lesson, personal support for every student.</h2>
 <div className="steps">{[[MonitorSmartphone,"Upload your video","Bring a lesson you’ve already recorded. You choose the material and teach it in your own voice."],[Users,"Assign an AI tutor","Pair the video with a tutor to guide students through the ideas you cover."],[MessagesSquare,"Help at the tricky parts","Students can pause at a specific moment, ask for another example and continue when they’re ready."]].map(([Icon,title,description])=><div key={title}><Icon size={30}/><h3>{title}</h3><p>{description}</p></div>)}</div>
 </section>
 <section className="wrap worlds" id="worlds"><div><div className="kicker">PracticeWorld 3D · Available now</div><h2>Learn by doing.</h2>
 <p>Walk through a data centre, practise in a courtroom or explore a historical setting. Enter Wolfia VR in your browser or use a compatible headset.</p><Access>Enter 3D training</Access></div>
 <div>{worlds.map(([Icon,name,desc])=><a href={portal} key={name}><Icon/><div><h3>{name}</h3><p>{desc}</p></div><ArrowUpRight/></a>)}</div></section>
 </main><footer className="wrap"><Brand/><a href="#live">2D · Coming soon</a><a href={portal}>Learn by doing · 3D</a></footer></div>
}
createRoot(document.getElementById("root")).render(<App/>);

