import {caseText} from "./case-reader.js";
const cases={
 Civil:["Damaged delivery","Claimant","Defendant","Rowan v Bello · Abuja. A courier delivered a crate with a crushed corner. Nwosu saw it on arrival but did not see it loaded. A delivery photograph is available. The courier disputes when damage occurred."],
 Criminal:["Disputed identification","Prosecution","Defence","Fictional Abuja hearing after a plea of not guilty. A phone was allegedly stolen at dusk. Ada saw a person from across the road for three seconds. The accused denies involvement. No phone was recovered. Identity is disputed. The prosecution must prove guilt beyond reasonable doubt."],
 Historical:["Jurisdiction challenge","Challenger","Responding counsel","Teaching hypothetical inspired by Madukolu v Nkemdilim (1962). This is not the original record. A party alleges a required preliminary notice was never served. The opponent disputes that notice was required. Neither has supplied the enabling law. Address composition, subject matter, due process and conditions precedent without assuming the result."]
};
function plan(type,side){
 const civil=type==="Civil",history=type==="Historical";
 const steps=[
 ["Case analysis","Ahmed","Identify the forum, the disputed issue and a missing fact. Distinguish allegations from evidence."],
 ["Appearance","Judge","The matter has been called. Address the bench and announce your name and side."],
 ["Opening","Opposing counsel","Present your case theory and identify what evidence or argument supports it. This is a rehearsal of your position."],
 ["Evidence","Judge","Identify a document or other item, explain its relevance and what foundation is missing. Do not assume it has been admitted."],
 ["Examination-in-chief","Witness",civil?"Practise with your own witness. Ask them to adopt their identified written statement, subject to the court’s directions.":"Ask your own witness an open question about a fact within personal knowledge. If the record supplies no witness for your side, explain the gap."],
 ["Cross-examination","Witness","Question an opposing witness about a limitation in their knowledge. Put one relevant proposition at a time."],
 ["Objection","Judge","Opposing counsel asks their own witness in chief, “The other side deliberately lied, correct?” Object on a specific ground and request a ruling."],
 ["Re-examination","Witness","Assume opposing counsel has finished cross. With your own witness, clarify an ambiguity raised in cross without suggesting the answer. Explain if no clarification is needed."],
 ["Final address","Opposing counsel","Connect the record to the applicable burden, address the strongest counterargument and state the order sought."],
 ["Decision and review","Judge","What should the court decide on this record? Acknowledge uncertainty and identify one point to improve."]];
 if(history)steps.splice(3,5,["Preliminary objection","Judge","Identify the jurisdictional objection and the authority or document needed to decide it."],["Reply","Opposing counsel","Respond to the other side’s strongest point without assuming the missing facts."]);
 if(type==="Criminal")steps.splice(8,0,["No-case submission","Judge","At the close of the prosecution case, argue whether there was evidence calling for a defence. Distinguish this from ultimate proof of guilt."]);
 if(!history){
  const cross=steps.splice(5,1)[0];
  const second=side==="Defendant"||side==="Defence";
  steps.splice(second?4:7,0,cross);
  if(type==="Criminal"){
   const noCase=steps.splice(8,1)[0];
   steps.splice(second?5:7,0,noCase);
  }
 }
 return steps;
}
export function mountPractice(root,stage,prepare){
 root.innerHTML=`<div class="trial-setup"><h3>Set up your trial</h3><div class="case-options">
 <label>Case type<select id="case-kind"><option>Civil</option><option>Criminal</option><option>Historical</option></select></label>
 <label>Your role<select id="case-side"></select></label></div>
 <strong id="case-title"></strong>
 <details class="case-upload"><summary>Use your own case file</summary><label>Choose a document<input type="file" accept=".pdf,.docx,.txt,.md"></label>
 <small>Text PDF, DOCX or TXT · 8 MB max. Review the extract and remove identifying or confidential information. Nothing is sent when you choose a file.</small></details>
 <label>Case record<textarea rows="4" id="case-facts" maxlength="4400"></textarea></label>
 <small id="case-info"></small>
 <label>Practice mode<select id="case-mode"><option>Full hearing</option><option>Opening</option><option>Objection</option><option>Cross-examination</option></select></label>
 <label class="trial-check"><input type="checkbox" id="case-consent"> Send the reviewed record and my answers to OpenAI for simulated feedback and spoken replies. I have permission to share them.</label>
 <label class="trial-check"><input type="checkbox" id="trial-voice"> Read responses aloud</label><button class="trial-main" id="case-begin">Start mock trial</button></div>
 <section hidden class="trial-run"><small id="case-position"></small><progress></progress><h3></h3>
 <details><summary>Review case record</summary><p></p></details><div id="case-log" role="log"></div>
 <p id="case-prompt"></p><textarea rows="4" maxlength="900" aria-label="Your submission" placeholder="Address the court…"></textarea>
 <button class="trial-main" id="case-send">Submit to court</button><button id="case-next" hidden>Next stage →</button>
 <button id="case-back">Previous stage</button><button id="case-end">End practice</button></section>
 <small role="status"></small><button id="case-clear">Clear case and responses</button>`;
 const $=s=>root.querySelector(s),kind=$("#case-kind"),side=$("#case-side"),facts=$("#case-facts"),file=$('[type=file]'),mode=$("#case-mode"),consent=$("#case-consent"),begin=$("#case-begin"),run=$(".trial-run"),entry=$(".trial-setup"),answer=$(".trial-run textarea"),send=$("#case-send"),next=$("#case-next"),log=$("#case-log"),back=$("#case-back");
 const status=text=>$('[role=status]').textContent=text;
 let index=0,steps=[],record="",role="",turn,readId=0,history=[],liveStage;
 function stop(){
  turn?.abort();turn=null;liveStage?.actors.stop();liveStage?.setHearing(null);liveStage=null;
  entry.hidden=false;run.hidden=true;answer.value="";log.replaceChildren();$(".trial-run details p").textContent="";history=[];record="";status("");
 }
 function reset(){
  stop();readId++;file.value="";begin.disabled=false;consent.checked=false;
  const [title,a,b,brief]=cases[kind.value];
  $("#case-title").textContent=title;side.replaceChildren(new Option(a),new Option(b));facts.value=brief;
  $("#case-info").textContent="Sample case · Edit to practise another dispute.";
  mode.value="Full hearing";
  for(const option of mode.options)option.disabled=kind.value==="Historical"&&["Objection","Cross-examination"].includes(option.value);
 }
 kind.onchange=reset;reset();
 facts.oninput=()=>{consent.checked=false;$("#case-info").textContent="Edited record · "+facts.value.length+"/4400 characters";};
 file.onchange=async()=>{
  const chosen=file.files[0];if(!chosen)return;
  const id=++readId;consent.checked=false;begin.disabled=true;facts.value="";status("Reading on this device…");
  $("#case-title").textContent="Your case";$("#case-info").textContent="";
  try{
   const text=await caseText(chosen);if(id!==readId)return;
   facts.value=text.slice(0,4400);
   $("#case-info").textContent=text.length>4400?"Only the first 4,400 characters are included. Replace with a concise summary covering all relevant pages.":"Review extracted text. Check for omissions, especially in scans and tables.";
   status("");
  }catch(e){if(id===readId)status(e.message||"Could not read the file. Paste a redacted summary.")}
  finally{if(id===readId)begin.disabled=false}
 };
 function line(who,text){
  const p=document.createElement("p"),title=document.createElement("strong");title.textContent=who+" · ";p.append(title,text);log.append(p);log.scrollTop=log.scrollHeight;
 }
 function show(){
  turn?.abort();turn=null;liveStage.actors.stop();
  const [label,who,prompt]=steps[index];
  liveStage.setHearing({label,witness:who==="Witness"});
  $("#case-position").textContent=role+" · "+(index+1)+" / "+steps.length;
  $("progress").max=steps.length;$("progress").value=index;
  $("h3.trial-title,.trial-run h3").textContent=label;
  $("#case-prompt").textContent=prompt;answer.value="";send.disabled=false;next.hidden=true;back.disabled=!index;status("");
 }
 begin.onclick=()=>{
  if(!facts.value.trim()||!consent.checked)return status("Review the facts and confirm permission before continuing.");
  const scene=stage();if(!scene?.environmentReady||!prepare())return status("Wait for the courtroom and leave any other simulation.");
  liveStage=scene;role=side.value;record=facts.value.trim();
  steps=plan(kind.value,role).filter(([label])=>mode.value==="Full hearing"||mode.value===label);
  root.closest(".dc-sidebar")?.scrollTo(0,0);
  index=0;history=[];entry.hidden=true;run.hidden=false;$(".trial-run details p").textContent=record;
  if(liveStage.beginEntry){
   show();send.disabled=true;status("Court opening · Wait for the judge to sit.");
   liveStage.beginEntry(()=>{send.disabled=false;status("Court is in session.")});
   return;
  }
  show();
 };
 send.onclick=async()=>{
  const text=answer.value.trim();if(!text||turn)return status("Enter a submission first.");
  const [label,who,prompt]=steps[index],request=turn=new AbortController();
  send.disabled=true;status(who+" is responding…");
  try{
   const res=await fetch("./api/tutor",{method:"POST",headers:{"Content-Type":"application/json"},signal:AbortSignal.any([request.signal,AbortSignal.timeout(29000)]),
    body:JSON.stringify({world:"law",mode:"hearing",kind:kind.value,side:role,stage:label,speaker:who,message:text,scene:record,history:history.slice(-6).map(h=>({...h,content:h.content.slice(0,350)}))})});
   const result=await res.json();if(turn!==request)return;
   if(!res.ok||!result.reply)throw Error(result.error||"Please retry this stage.");
   line("You",text);line(who,result.reply);
   history.push({role:"user",content:label+" · "+text},{role:"assistant",content:result.reply});
   const speaker=who==="Witness"?"witness":who==="Judge"?"judge":who==="Ahmed"?"ahmed":side.selectedIndex?"counsel":"respondent";
   const actor=liveStage.actors.members.get(speaker)??liveStage.partner(speaker);
   if(actor&&globalThis.document.querySelector("#trial-voice").checked)actor.speak(result.reply);
   answer.value="";next.hidden=false;next.textContent=index===steps.length-1?"Finish and review":"Next stage →";
   $("progress").value=index+1;status("Try another answer or continue. Feedback is simulated.");
  }catch(e){if(turn===request)status(e.message||"Please retry.")}
  finally{if(turn===request){turn=null;send.disabled=false}}
 };
 next.onclick=()=>{
  if(index+1<steps.length){index++;show();return}
  next.hidden=true;send.disabled=true;$("#case-prompt").textContent="Practice complete. Review the exchanges above or revisit a stage.";status("Simulation only. No legal outcome has been determined.");
 };
 back.onclick=()=>{if(index>0){index--;show()}};
 $("#case-end").onclick=stop;
 $("#case-clear").onclick=()=>{reset();facts.value="";$("#case-title").textContent="Case cleared";$("#case-info").textContent="Choose a file or paste a case."};
 const observer=new MutationObserver(()=>{if(!root.isConnected){readId++;stop();observer.disconnect()}});
 observer.observe(document.body,{childList:true,subtree:true});
 return stop;
}
