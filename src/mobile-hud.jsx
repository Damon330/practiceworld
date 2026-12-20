import React, {useEffect, useState} from "react";
import {createRoot} from "react-dom/client";

function usePortrait() {
 const query = window.matchMedia("(orientation: portrait)");
 const [portrait, setPortrait] = useState(query.matches);
 useEffect(() => {
  const update = event => setPortrait(event.matches);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
 }, []);
 return portrait;
}

function MoveButton({label, symbol, code, controls}) {
 const release = () => controls.hold(code, false);
 return <button type="button" aria-label={label} className={`pad-${code}`}
   onPointerDown={event => {
    if(event.button!==0)return;
    event.currentTarget.setPointerCapture(event.pointerId);
    controls.hold(code,true);
   }}
   onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}
   onKeyDown={event => {
    if(event.key===" "||event.key==="Enter"){event.preventDefault();controls.hold(code,true);}
   }}
   onKeyUp={release} onBlur={release} onContextMenu={event => event.preventDefault()}>
   {symbol}
 </button>;
}

function MobileHud({controls}) {
 const portrait=usePortrait();
 const [dismissed,setDismissed]=useState(false);
 return <div className="touch-hud">
  {!controls.clean&&!controls.fullscreen&&portrait&&!dismissed&&<section className="rotate-hint" aria-label="Landscape suggestion">
   <div><strong>Rotate for a wider view</strong><small>You can also play in portrait.</small></div>
   <button type="button" onClick={()=>setDismissed(true)} aria-label="Dismiss landscape suggestion">×</button>
  </section>}
  <div className="touch-actions" hidden={controls.covered}>
   <div className="move-pad" role="group" aria-label="Movement">
    <MoveButton controls={controls} label="Move forward" symbol="↑" code="w"/>
    <MoveButton controls={controls} label="Step left" symbol="←" code="a"/>
    <MoveButton controls={controls} label="Move back" symbol="↓" code="s"/>
    <MoveButton controls={controls} label="Step right" symbol="→" code="d"/>
   </div>
   <div className="touch-interact" role="group" aria-label="Game actions" hidden={controls.clean}>
    {controls.data&&<><button type="button" onClick={controls.torch} aria-label="Toggle flashlight">Light</button><button type="button" onClick={controls.drop}>Drop kit</button></>}
    <button type="button" className="primary" onClick={controls.use}>Interact</button>
   </div>
  </div>
  {!controls.clean&&!controls.covered&&<small className="touch-look">Drag the scene to look</small>}
 </div>;
}

const host=document.createElement("div");
host.className="touch-hud-host";
let root;
window.practiceTouchUI={
 mount(container,controls){
  if(host.parentNode!==container)container.append(host);
  root??=createRoot(host);
  root.render(<MobileHud controls={controls}/>);
 },
 hide(){if(root)root.render(null);host.remove();}
};
window.dispatchEvent(new Event("practice-touch-ready"));

