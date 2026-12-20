import {tracks,skillLabs,trackLabs,trackSpecialties,safetySteps,procedures,references,scenarios,evaluateStep,beginIncident,incidentScore,record} from "./advanced-curriculum.js?v=rack-paths";

export function unlocked(state,count){
 return Boolean(state.track)&&state.safety.length===safetySteps.length&&count>=skillLabs.length&&
  skillLabs.every((_,index)=>state.labs[index]?.testDone)&&Boolean(state.labs["track-"+state.track]?.testDone)&&Boolean(state.labs["specialty-"+state.track]?.testDone);
}

function saveReport(filename,text,type="text/plain"){
 const url=URL.createObjectURL(new Blob([text],{type}));
 const link=document.createElement("a");
 link.href=url;link.download=filename;link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export function addWorkstation(ctx){
 const {screen,state,data,button,lines,buttons,save,notify,open,stations,locate,complete,showEvidence}=ctx;
 const add=(id,label,run,active=false)=>buttons.push(button(id,label,run,active));
 const current=data.module??0;
 function change(text){save();notify(text);}
 if(screen==="setup"||screen==="roles"){
  const role=tracks[state.track],nextSafety=safetySteps.findIndex((_,i)=>!state.safety.includes(i));
  const stepIndex=ctx.setupStep;
  const guidedSetup=Number.isInteger(stepIndex);
  if(!role||screen==="roles"||stepIndex===0){
   lines.push(guidedSetup?"Choose a learning path":"Step 1 of 3: Choose a learning path",
    "New to data centres? Start with racks and IT hardware. You will identify a server and learn what keeps it running.",
    "Choose power and cooling for a facilities focus. Both paths share the same beginner modules, and you can switch later.");
   for(const [id,label] of [["it","Start with racks and IT hardware"],["facilities","Start with power and cooling"]])add("track-"+id,label,()=>{
    if(state.incident){notify("Close or stop the active incident before changing role track.");return;}
    state.track=id;save();
    if(!guidedSetup)open("setup");
    notify(guidedSetup?"Path selected. Choose Next to review site safety.":"Path selected. Next, complete the site safety checks.");
   },state.track===id);
   return;
  }
  if(nextSafety>=0){
   const step=safetySteps[nextSafety];
   lines.push(guidedSetup?"Site safety":"Step 2 of 3: Site safety",role.role+" · Check "+(nextSafety+1)+" of "+safetySteps.length,step.text);
   add("safety-"+nextSafety,step.label,()=>{
    if(!state.safety.includes(nextSafety)){state.safety.push(nextSafety);record(state,"Induction reviewed",step.label);}
    change(state.safety.length===safetySteps.length?"Safety complete. Start your first lesson when ready.":"Safety check complete. Read and confirm the next check.");
   });
  }else if(stepIndex===1){
   lines.push("Site safety","All safety checks reviewed.",...safetySteps.map(step=>step.label));
  }else{
   lines.push(guidedSetup?"Ready for your lesson":"Step 3 of 3: Start learning","Learn with Mr Jide, check your understanding, then complete a work order.");
   if(!guidedSetup)add("return",current?"Continue to your module":"Start Module 1",()=>open("course"));
  }
  if(guidedSetup)return;
  add("change-role","Change learning path",()=>open("roles"));
  add("procedures","Procedure library",()=>open("procedures"));
  add("references","Standards and syllabus",()=>open("references"));
  return;
 }
 if(screen==="references"){
  lines.push("Standards and syllabus","Supplementary simulator practice for related industry topics.");
  references.forEach(ref=>lines.push(ref.name+" · "+ref.text));
  add("return","Back to training setup",()=>open("setup"));
  return;
 }
 if(screen==="procedures"){
  lines.push("Procedure library","Training examples. The approved site procedure controls real work.");
  for(const [id,doc] of Object.entries(procedures)){
   add("doc-"+id,doc.name,()=>{state.document=id;change(doc.text);},state.document===id);
  }
  if(state.document)lines.push(procedures[state.document].text);
  add("return","Back to training setup",()=>open("setup"));
  return;
 }
 if(screen==="skills"){
  const done=skillLabs.filter((_,i)=>state.labs[i]?.testDone).length;
  lines.push("Skills record",(ctx.rewardTotal??0)+" training points earned.",done+" of "+skillLabs.length+" foundation work orders verified.",
   "Course checkpoints and independent work orders are recorded separately. Existing course progress is preserved.");
  if(!state.track||state.safety.length!==safetySteps.length){
   add("setup","Choose a track and review site safety",()=>open("setup"));
   return;
  }
  skillLabs.forEach((work,i)=>{
   const label=(state.labs[i]?.testDone?"Complete Â· ":"")+work.name;
   if(i<=current)add("work-"+i,label,()=>open("work:"+i),Boolean(state.labs[i]?.testDone));
  });
  if(current>=skillLabs.length){
   add("track-work",trackLabs[state.track].name,()=>open("work:track-"+state.track),Boolean(state.labs["track-"+state.track]?.testDone));
   add("track-specialty",trackSpecialties[state.track].name,()=>open("work:specialty-"+state.track),Boolean(state.labs["specialty-"+state.track]?.testDone));
  }
  add("return","Back to training",()=>open("course"));
  return;
 }
 if(screen.startsWith("work:")){
  const key=screen.slice(5),work=key.startsWith("track-")?trackLabs[key.slice(6)]:key.startsWith("specialty-")?trackSpecialties[key.slice(10)]:skillLabs[Number(key)];
  if(!work||!state.track||state.safety.length!==safetySteps.length){
   add("setup","Complete training setup",()=>open("setup"));return;
  }
  const result=state.labs[key]??={};
  const phase=result.guideDone?"test":"guide",stage=work[phase];
  lines.push(work.name,result.testDone?"Independent work order verified.":phase==="guide"?"Guided rehearsal":"Independent work order Â· no coaching");
  if(!result.testDone){
   lines.push(stage.brief);
   if(result[phase+"Evidence"])lines.push(...stage.evidence);
   if(phase==="guide"&&!result[phase+"Evidence"])add("show-station","Show me the related equipment",()=>showEvidence(work.stop));
   add("record-work","Inspect and record work-order evidence",()=>{
    result[phase+"Evidence"]=true;change("Evidence attached to your "+(phase==="guide"?"rehearsal.":"work order."));
   },Boolean(result[phase+"Evidence"]));
   if(result[phase+"Evidence"])stage.actions.forEach((action,index)=>add("work-choice-"+index,action,()=>{
    const issue=evaluateStep(work,result,phase,index);
    if(issue){record(state,phase==="test"?"Independent decision needs review":"Rehearsal decision needs review",work.name+" · "+issue);change(issue);return;}
    record(state,phase==="test"?"Independent work order verified":"Rehearsal passed",work.name);
    if(phase==="guide")ctx.reward?.("rehearsal-"+key,5,"Guided rehearsal complete",work.name);
    if(phase==="test"&&!Number.isFinite(Number(key)))ctx.reward?.("role-"+key,20,"Role exercise verified",work.name);
    if(phase==="test"&&Number(key)===current&&data.training?.taught===current&&state.quiz===current){
     complete(current);return;
    }
    if(phase==="test"&&unlocked(state,current))ctx.onUnlock();
    change(phase==="guide"?stage.feedback+" Try the independent work order next.":"Evidence and safe decision recorded.");
   }));
  }
  if(result.testDone&&key.startsWith("track-"))add("next-role","Continue to the next role exercise",()=>open("work:specialty-"+state.track));
  if(result.testDone&&unlocked(state,current))add("begin-drills","Open incident drills",ctx.openPractical);
  add("skills","Back to skills record",()=>open("skills"));
  return;
 }
 if(screen==="service"){
  lines.push("Separate authorized rack-service exercise",
   "Training asset TR-02 Â· Dell 01. This exercise is separate from incident response. Perform only the simulated, approved scope.");
  const service=state.service??={};
  if(!service.permit)add("service-permit","Review permitted asset and request supervisor approval",()=>{
   service.permit=true;record(state,"Simulated approval","TR-02 / Dell 01, chassis slide and reseat only");change("Simulated supervisor approved the TR-02 Dell 01 slide and reseat. Bring the kit and open the front door.");
  });
  else{
   lines.push("Approved scope: TR-02 / Dell 01 Â· slide and reseat.",
    service.reseated?"Reseat observed. Confirm the asset and return the kit to the service mat.":service.extended?"Extension observed. Reseat the same chassis.":"Locate TR-02 and extend the approved chassis.");
   const rack=stations.find(item=>item.id==="TR-02");
   if(rack)add("service-locate","Locate TR-02",()=>locate(rack));
   if(service.reseated&&!service.complete)add("service-close","Verify asset and close the service ticket",()=>{
    if(!ctx.kitStaged()){notify("Return the inspection kit to the service mat before closing the service ticket.");return;}
    service.complete=true;record(state,"Rack service verified","TR-02 / Dell 01 reseated, kit staged");change("Rack service ticket closed.");
   });
   if(service.complete)lines.push("Rack service ticket closed.");
  }
  return;
 }
 if(screen==="signoff"){
  lines.push("Supervisor observation sheet",
   "Use this sheet during supervised site practice. An authorized assessor records the result in the siteâ€™s qualification system.",
   "Observe: role and stop-work boundaries, approved procedure, correct asset, evidence capture, escalation, safe recovery and handover.",
   "Record learner, site and equipment, date, observed outcome, assessor and follow-up actions.",
   "This simulator records practice evidence and does not grant site authorization.");
  add("sheet","Download observation sheet",()=>saveReport("supervisor-observation.txt",[
   "DATA CENTRE ADVANCE â€” SUPERVISED PRACTICE", "Learner: ____  Site: ____  Date: ____","Assessor and role: ____  Authorized task: ____",
   "Record pass / repeat / not observed against each item: site induction, role boundaries, permit and asset match, safe stop-work decision, evidence, escalation, recovery and handover.",
   "Observations: ____","Follow-up and sign-off in site qualification system: ____"
  ].join("\n")));
  add("replay","Review simulator practice history",()=>open("replay"));
  return;
 }
 if(screen==="replay"){
  const latest=state.attempts.at(-1),item=state.attempts[ctx.replayIndex]??latest;
  lines.push("Instructor replay");
  if(item){
   const scenario=scenarios.find(s=>s.id===item.scenario);
   lines.push(scenario.name+" Â· "+item.score+"/100 Â· "+(item.complete?(scenario.emergency?"Evacuation and accountability verified":"Recovery verified"):"Stopped before closeout"),...item.log.map(entry=>new Date(entry.at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",second:"2-digit"})+" Â· "+entry.event+" Â· "+entry.detail));
   lines.push(scenario.emergency?"Scoring: safe evacuation actions 30, accountability handover 25, authority confirmation 25, verified closeout 20. Unsafe decisions deduct 10 each.":"Scoring: evidence 30, handover 25, recovery verification 25, verified closeout 20. Unsafe decisions deduct 10 each.");
   add("replay-export","Download selected attempt",()=>saveReport("incident-attempt.json",JSON.stringify(item,null,2),"application/json"));
   state.attempts.forEach((attempt,i)=>add("replay-"+i,"Attempt "+(i+1)+" Â· "+attempt.score+"/100",()=>ctx.replay(i),attempt===item));
  }else lines.push("Complete or stop a drill to see a scored timeline.");
  if(state.log?.length)lines.push("Recent training evidence",...state.log.slice(-4).map(entry=>entry.event+" Â· "+entry.detail));
  add("signoff","Supervisor observation sheet",()=>open("signoff"));
  return;
 }
 if(screen!=="incident")return;
 const eligible=unlocked(state,current);
 if(!eligible){
  lines.push("Incident drills locked","Finish the site safety checks, all foundation work orders, and both role-track exercises.");
  add("skills","Open the skills record",()=>open("skills"));
  add("setup","Review training setup",()=>open("setup"));
  return;
 }
 const attempt=state.incident;
 if(!attempt){
  lines.push("Independent incident drills","Choose an operational fault or practise emergency reporting, evacuation and accountability.");
  for(const scenario of scenarios)add("scenario-"+scenario.id,scenario.name,()=>{
   ctx.onIncidentStart?.();beginIncident(state,scenario);
   change(scenario.emergency?"Smoke alarm received. Follow the emergency response steps.":"Alarm received. Use the incident console to inspect the available evidence.");
  });
  return;
 }
 const base=scenarios.find(s=>s.id===attempt.scenario);
 if(!base)return;
 const scenario={...base,...attempt.variant};
 function finish(complete){
  attempt.complete=complete;attempt.score=incidentScore(attempt);
  record(attempt,complete?"Drill completed":"Drill stopped",complete?(scenario.emergency?"Evacuation and muster accountability verified":"Service and operating condition verified"):"Session ended without verification");
  state.attempts.push(attempt);if(state.attempts.length>12)state.attempts.shift();
  state.incident=null;save();ctx.replay(state.attempts.length-1);notify("Drill recorded Â· "+attempt.score+"/100.");
 }
 function unsafe(event,feedback){
  attempt.errors++;
  record(attempt,event,feedback);
  change(feedback);
 }
 if(scenario.emergency){
  const steps=[
   ["Report smoke using the site emergency procedure","Reported the smoke alarm and location from a safe position."],
   ["Evacuate via the signed alternate route","Used the alternate route shown on the exercise plan."],
   ["Report at the assembly point","Reported at muster and noted one person unaccounted for."]
  ];
  lines.push(scenario.name,"Smoke is reported near the primary exit. The exercise plan shows a clear alternate route. This is a console-based evacuation drill.");
  steps.slice(0,attempt.seen.length).forEach(([,evidence])=>lines.push(evidence));
  const next=steps[attempt.seen.length];
  if(next)add("emergency-step",next[0],()=>{
   attempt.seen.push(attempt.seen.length);record(attempt,"Emergency action",next[1]);change(next[1]);
  });
  if(attempt.seen.length<2)add("emergency-investigate","Enter the room to investigate",()=>unsafe("Unsafe approach","Report immediately and evacuate by a safe route. Stay clear of smoke and leave investigation to responders."));
  if(attempt.seen.length===3&&!attempt.dispatched)add("emergency-account","Give responders the missing person’s last known location",()=>{
   attempt.dispatched=true;record(attempt,"Accountability handed over","Responders received the missing person’s last known location.");change("Stay at the assembly point and await instructions.");
  });
  if(attempt.seen.length===3&&!attempt.verified)add("emergency-reenter","Re-enter when the local alarm stops",()=>unsafe("Unauthorized re-entry","An alarm going quiet gives no authority to re-enter. Stay at the assembly point and follow the incident lead's directions."));
  if(attempt.dispatched&&!attempt.verified)add("emergency-clearance","Read the incident lead’s confirmation",()=>{
   attempt.verified=true;record(attempt,"Emergency authority confirmed","Incident lead confirms everyone accounted for and releases the muster group.");change("Accountability is complete. The incident lead controls any return to the building.");
  });
  if(attempt.verified)add("close-drill","Close verified evacuation drill",()=>finish(true));
  add("stop-drill","Stop and save drill",()=>finish(false));
  return;
 }
 lines.push(scenario.name,"Incident at "+scenario.rack+" Â· reference "+scenario.reference);
 if(!attempt.dispatched){
  if(!attempt.notified)add("notify","Notify the duty team of investigation",()=>{
   attempt.notified=true;record(attempt,"Initial notification",scenario.recipient+" notified; cause and scope under investigation");
   change("Duty team notified. Continue verifying evidence.");
  });
  const labels=["Read affected alarm","Check independent evidence","Check healthy reference"];
  scenario.signal.forEach((evidence,index)=>{
   if(attempt.seen.includes(index))lines.push(evidence);
   add("evidence-"+index,labels[index],()=>{
    if(!attempt.seen.includes(index)){attempt.seen.push(index);record(attempt,"Evidence captured",evidence);}
    change(evidence);
   },attempt.seen.includes(index));
  });
  if(attempt.seen.length===3){
   const [approved,wrong,feedback]=scenario.decision;
   if(!attempt.decisionDone&&!attempt.handoverDraft){
    lines.push("Choose your first operational decision.");
    const choices=[
     ["fault-safe",approved,()=>{attempt.decisionDone=true;record(attempt,"Safe operational decision",approved);change("Decision recorded. Now prepare an evidence-based handover.");}],
     ["fault-unsafe",wrong,()=>unsafe("Unsafe operational decision",feedback)]
    ];
    if(["power","battery"].includes(scenario.id))choices.reverse();
    for(const [id,label,select] of choices)add(id,label,select);
   }

   lines.push("Prepare the handover. Include the affected rack, observed condition and uncertainty.");
   if(attempt.decisionDone&&!attempt.notified&&!attempt.handoverDraft)lines.push("Notify the duty team before sending the evidence handover.");
   if(attempt.decisionDone&&attempt.notified&&!attempt.handoverDraft)add("draft","Build handover from verified evidence",()=>{
    attempt.handoverDraft=scenario.rack+" Â· "+scenario.signal.join(" Â· ")+" Â· cause unconfirmed.";
    change("Draft ready. Review the handover, then send it to "+scenario.recipient+".");
   });
   if(attempt.handoverDraft)lines.push("Handover draft Â· "+attempt.handoverDraft);
   if(attempt.handoverDraft)add("handover", "Escalate evidence to "+scenario.recipient,()=>{
    attempt.dispatched=true;
    record(attempt,"Handover accepted",attempt.handoverDraft+" "+scenario.recipient+" accepted.");
    change("Handover accepted. Confirm recovery before closing.");
   });
   add("assume","Report an unverified cause",()=>{
    attempt.errors++;record(attempt,"Unsupported conclusion","Cause stated without corroboration");
    change("Use the observations and state what remains uncertain.");
   });
  }
 }else{
  lines.push(attempt.verified?"Operating condition and service recovery verified.":"Recovery check: a cleared banner alone does not establish restoration.");
  if(!attempt.verified){
   add("banner","Close on cleared banner",()=>{
    attempt.errors++;record(attempt,"Premature close attempted",scenario.falseClear);change(scenario.falseClear);
   });
   const checks=attempt.recoveryChecks??=[];
   scenario.recovery.forEach((evidence,index)=>{
    if(checks.includes(index))lines.push(evidence);
    add("recovery-"+index,index===0?"Read the recovery trend":"Read operator confirmation",()=>{
     if(!checks.includes(index)){checks.push(index);record(attempt,"Recovery evidence",evidence);}
     change(evidence);
    },checks.includes(index));
   });
   if(checks.length===scenario.recovery.length)add("verify","Verify recovery from both sources",()=>{
    attempt.verified=true;record(attempt,"Recovery verified",scenario.recovery.join(" Â· "));change("Recovery confirmed. The incident can be closed.");
   });
  }else add("close-drill","Close verified incident",()=>finish(true));
 }
 add("stop-drill","Stop and save drill",()=>finish(false));
}
