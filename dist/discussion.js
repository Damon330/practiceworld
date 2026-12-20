export function discussionPanel(root,world,getCast){
 const profile=globalThis.practiceWorlds[world],history=[];
 root.innerHTML='<div style="display:grid;gap:10px;padding:14px"><p></p><div role="log" style="max-height:220px;overflow:auto;overflow-wrap:anywhere"></div><textarea rows="3" maxlength="400" placeholder="Ask the group a question…" aria-label="Your contribution"></textarea><label><input type="checkbox" checked> Read responses aloud</label><div class="row"><button type="button">Start discussion</button><button type="button">Stop</button><button type="button">Clear</button></div><small role="status">AI practice · Each round uses API credits.</small></div>';
 const [start,stop,reset]=root.querySelectorAll("button"),input=root.querySelector("textarea"),log=root.querySelector('[role="log"]');
 root.querySelector("p").textContent=profile.scenario;
 const status=text=>root.querySelector("small").textContent=text;
 let active;
 start.onclick=()=>{
  const context=getCast();
  if(!context)return status("Wait for the scene to load and exit any assessment.");
  active=context.cast;
  const message=input.value.trim()||(history.length?"Continue the discussion.":"Introduce the scenario and invite each side to respond.");
  input.value="";start.textContent="Speak up / continue";
  void active.discuss({world,message,history,places:context.places,status,voice:root.querySelector("input").checked,onLine(name,text){
   const line=document.createElement("p"),title=document.createElement("strong");
   title.textContent=name+" · ";line.append(title,text);log.append(line);
   while(log.childElementCount>24)log.firstChild.remove();
   log.scrollTop=log.scrollHeight;
  }});
 };
 stop.onclick=()=>{active?.stop();status("Stopped. Send a new question when ready.")};
 reset.onclick=()=>{stop.onclick();history.length=0;log.replaceChildren();start.textContent="Start discussion";status("Discussion cleared.")};
}
