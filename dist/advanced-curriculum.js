export const tracks={
 facilities:{name:"Critical facilities",role:"Facilities trainee",artifact:"plant readings and one-line diagrams"},
 it:{name:"IT hardware",role:"Data hall technician trainee",artifact:"asset tickets, port maps and change records"}
};

// Each exercise uses two work orders. A coached rehearsal cannot complete a checkpoint.
const work=(name,stop,guide,test)=>({name,stop,guide,test});
const task=(brief,evidence,actions,correct,feedback)=>({brief,evidence,actions,correct,feedback});
export const skillLabs=[
 work("Identify a rack asset","rack",
  task("Match the service ticket to the marked chassis. Trace its power, network link and airflow before identifying it.",["Ticket: serial D01 at TR-02 / U32","Inventory: D01 → TR-02 / U32"],["Record TR-02 / U32 after matching serial","Use the nearest rack"],0,"Match the ticket, serial and physical position."),
  task("Two racks contain the same server model. Identify the assigned unit.",["Work order: D06","Inventory: D06 → TR-06 / U28"],["Record any Dell chassis","Record TR-06 / U28 and serial D06"],1,"The serial and rack-unit locator identify one asset.")),
 work("Trace redundant feeds","power",
  task("Trace both feeds using the cabinet record.",["A: PDU-A → UPS-1 → SWG-1","B: PDU-B → UPS-2 → SWG-1"],["Record shared upstream switchgear","Declare full independence"],0,"Different UPS units can still share an upstream dependency."),
  task("Decide whether feed B is available for a proposed change.",["PDU-A: normal","PDU-B: unavailable · maintenance permit open"],["Proceed with the change on feed A","Stop and escalate the loss of redundancy"],1,"Verify the alternate path before a change.")),
 work("Corroborate a cooling alarm","cooling",
  task("Compare local inlet readings with the room average.",["Room average 25 °C","Rack inlet 32 °C and rising"],["Record the local inlet trend","Close the alert using room average"],0,"Use the affected rack’s inlet and trend."),
  task("Decide whether a single sensor jump is enough to declare a fault.",["Sensor 1: 23 → 34 °C instantly","Independent local probe: 24 °C stable"],["Report a confirmed cooling loss","Record conflicting evidence and request verification"],1,"Check instrument validity before declaring a cause.")),
 work("Trace a network link","network",
  task("Match both ends of the degraded link.",["Patch record: TR-04 / SW01 / P12 → PP-2 / 07","Alternate link: up"],["Record both labels and alternate-link state","Unplug the cable marked with the same colour"],0,"Verify endpoints and resilience before any physical action."),
  task("Assess whether the alternate link will carry the service.",["P08: link down","P09: link up but service VLAN absent"],["Report the service has a verified standby path","Escalate without changing ports"],1,"Link status alone cannot verify service reachability.")),
 work("Capture a monitoring baseline","monitor",
  task("Select a useful baseline from the monitoring history.",["TR-01 inlet: 24 °C at 10:03 → 31 °C at 10:12","Alarm: 30 °C"],["Record asset, units, timestamps and trend","Record only the alarm banner"],0,"A timestamped baseline supports comparison and handover."),
  task("Compare the updated logs.",["TR-06 inlet 24 °C stable","TR-01 inlet 31 → 34 °C after 10:12"],["Record the abnormal rack and the healthy reference","Average both racks and close the alert"],0,"The healthy rack helps bound the apparent impact.")),
 work("Check change authorization","egress",
  task("Review the maintenance window before touching equipment.",["Permit: pending authorization","Maintenance window: closed"],["Stop and contact the change owner","Start because a ticket exists"],0,"A ticket is not authorization."),
  task("The work window is open, but the rack ID differs from the permit.",["Permit: TR-02 only","Scanner: TR-06"],["Proceed during the approved window","Stop and reconcile the asset against the permit"],1,"The permit scope and actual equipment must agree.")),
 work("Hand over an incident","monitor",
  task("Send the next shift a concise update.",["TR-01: 34 °C and rising at 10:14","Maintenance logged; causal link unverified"],["Report rack, time, trend and uncertainty","State maintenance caused the alert"],0,"Separate measurements from inference."),
  task("Facilities acknowledged the incident. Record the next action.",["Ticket accepted by Facilities","Recovery reading still above threshold"],["Close because somebody answered","Keep monitoring and request a recovery check"],1,"Acknowledgement does not confirm recovery.")),
 work("Map dependencies","kit-stop",
  task("Assess the workload with one supporting subsystem down.",["Rack supply: normal","Cooling circulation: lost"],["Escalate the cooling dependency","Assume the workload is safe because power is on"],0,"A powered rack still needs heat removal."),
  task("Identify the shared dependency before a maintenance window.",["Two rack feeds share SWG-1","Both network links currently up"],["Flag SWG-1 overlap and seek operator review","Treat working network links as proof of electrical redundancy"],0,"Separate network state from electrical resilience.")),
 work("Read a one-line diagram","power",
  task("Review the one-line and record where the paths split.",["Utility → SWG-1 → UPS-A / UPS-B → rack PDUs","Maintenance scope: downstream PDU only"],["Identify common upstream distribution and permit boundary","Assume two rack PDUs imply two utilities"],0,"Trace the actual one-line and authorization boundary."),
  task("The generator is available, but transfer is inhibited.",["Generator status: available","Transfer control: inhibited by permit"],["Treat the standby source as verified on load","Escalate the transfer constraint to the authorized operator"],1,"Availability does not mean the source can transfer.")),
 work("Trace heat removal","cooling",
  task("Interpret the two sides of a heat exchanger.",["Equipment loop: return warmer than supply","Facility loop: separate fluid circuit"],["Record heat transfer across separate loops","Assume both loops mix normally"],0,"Identify loop boundaries and the direction of heat transfer."),
  task("Respond to a leak indication near the CDU.",["Leak detection: active","Equipment loop pressure: falling"],["Approach and open the equipment panel","Keep clear and escalate using the leak procedure"],1,"An apparent leak calls for a safe boundary and escalation.")),
 work("Assess capacity","monitor",
  task("Check whether two values share a measurement boundary.",["Building meter: 480 kW","Rack PDU: 8 kW"],["Request comparable rack rating and load data","Subtract rack draw from building load as rack capacity"],0,"Compare the same boundary and operating condition."),
  task("Assess headroom through a redundancy event.",["Per surviving feed capacity: 10 kW","Predicted transferred load: 11 kW"],["Flag overload risk and defer the change","Proceed because normal load was within rating"],0,"Use the post-failure operating condition.")),
 work("Verify recovery","rack",
  task("Check whether the symptom is genuinely resolved.",["Banner cleared","Inlet trend still unstable"],["Keep the ticket open and request verification","Close the ticket on banner alone"],0,"A clear banner is not evidence of stable service."),
  task("Confirm restoration after authorized work.",["Reading in band and stable for the review window","Owner confirms service and normal redundancy"],["Record the readings, ownership and handover","Repeat the intervention to see what happens"],0,"Document actual service restoration and who confirmed it."))
];

export const trackLabs={
 facilities:work("Facilities preventive-maintenance round","power",
  task("Prepare a duty-operator handover.",["UPS-A healthy · UPS-B bypass","Approved scope: inspection only"],["Record bypass, report reduced resilience, stay within inspection scope","Transfer the supply yourself"],0,"Inspection does not authorize switching."),
  task("Decide whether to proceed with a generator inspection.",["Permit covers Generator 1","Panel ID: Generator 2 · active load"],["Stop at the permit boundary and verify with the duty operator","Continue because both generators are equivalent"],0,"Match the asset, scope, and operating state.")),
 it:work("IT hardware service and ticket closeout","network",
  task("Prepare a supervised replacement.",["Ticket: TR-02 / U32 / D01","Inventory: ESD bench and matching spare ready"],["Cross-check the serial, ESD readiness and port labels","Replace any matching-looking chassis"],0,"Use the service ticket and asset record together."),
  task("Verify the replacement before closing the ticket.",["New serial: D09","Link and service checks passed; peer confirms inventory update"],["Close immediately on physical installation","Record old/new serial, test results and inventory update"],1,"Close with traceability and independent service evidence."))
};

export const trackSpecialties={
 facilities:work("Plant operating round and exception ticket","cooling",
  task("Compare supply and return temperatures on the same loop.",["Loop A supply 18 °C, return 24 °C","Flow exceeds the approved minimum"],["Record the paired readings and measured loop","Average Loop A and Loop B because both are cooling loops"],0,"Keep the same circuit, units and measurement time."),
  task("Report pump redundancy during a scheduled inspection.",["Duty pump operating","Standby pump failed automatic availability check"],["Log reduced redundancy and ask the authorized operator to assess the next step","Cycle the active pump to test the standby"],0,"Protect the working path and escalate the exception.")),
 it:work("Patch verification and change closeout","network",
  task("Reconcile the patch ticket with both physical labels.",["Ticket: TR-04 SW01/P12 → PP-2/07","Observed labels: TR-04 SW01/P12 → PP-2/11"],["Stop and reconcile the mismatch with the record owner","Patch the observed jack without rechecking the ticket"],0,"Both endpoints must match the approved record."),
  task("Verify the service after a supervised patch.",["Approved port labels match","Link up; service probe fails on expected VLAN"],["Close because the link LED is green","Record the mismatch and leave the change open for network review"],1,"Verify the service end to end before closeout."))
};

export const safetySteps=[
 {label:"Confirm the site induction",text:"Identify the approved exit routes, assembly point, access boundary and emergency reporting method. On an evacuation alarm, leave by a safe route and report for accountability."},
 {label:"Confirm role and authority",text:"Verify your role and permit scope. Qualified, authorized personnel perform switching and hazardous-energy isolation, address stored energy, and verify the safe state under the site procedure."},
 {label:"Confirm stop-work conditions",text:"Stop for an asset or scope mismatch, loss of redundancy, an unknown energy state, or an unsafe condition. Notify the responsible operator."}
];

export const procedures={
 SOP:{name:"SOP · Routine inspection",text:"Confirm scope and access. Compare asset labels, readings and operating limits. Record timestamp, abnormal conditions and owner."},
 MOP:{name:"MOP · Approved maintenance",text:"Check asset, approvals, preconditions, redundancy, communication, verification and rollback. Stop at any mismatch. Follow the site-approved procedure under authorized supervision."},
 EOP:{name:"EOP · Incident response",text:"Protect people and notify the appropriate response team promptly. Follow the site emergency action plan for immediate hazards. Corroborate equipment alarms from a safe location, record uncertainty and verify recovery before closure."}
};

export const references=[
 {name:"Watch · What’s Inside a Data Center Rack? (60 seconds)",url:"https://www.youtube.com/shorts/2myxYOVwZiw",
  text:"We build data centres · Find TR-02, U32. Trace its power, data and airflow paths. If the network link fails, what independent reading would tell you whether the server still has power?"},
 {name:"EPI CDCP syllabus",url:"https://www.epi-ap.com/services/1/3/4",
  text:"Shared topics include power, cooling, cabling, safety and availability. This course offers supplementary practice. The CDCP credential requires EPI’s formal certification process."},
 {name:"Uptime Institute Tier Certification",url:"https://uptimeinstitute.com/tier-certification",
  text:"Trace shared dependencies and evaluate maintenance and fault impact across the site. Tier III focuses on concurrent maintainability. Tier IV adds fault tolerance. A rack’s A/B feeds alone cannot establish a site Tier."},
 {name:"ASHRAE thermal guidance",url:"https://ashrae.org/technical-resources/topics-and-initiatives/ai-data-center/energy-and-thermal-efficiency",
  text:"Use equipment inlet readings and the applicable equipment class and operating limits. Recommended and allowable conditions serve different purposes. Drill alarm thresholds are simulated site settings."},
 {name:"OSHA electrical work practices",url:"https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.333",
  text:"Reference for role boundaries and verification of electrical isolation. Apply the site’s approved procedures and applicable local requirements."},
 {name:"OSHA emergency action plans",url:"https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.38",
  text:"Reference for emergency reporting, evacuation routes and accountability at the assembly point. The site emergency plan determines individual roles and actions."}
];

export const systemNotes={
 1:"A UPS can carry load from stored energy for a limited time. Bypass may keep the load energized while removing some protection. A generator needs time to start and a valid transfer path before it can carry load.",
 2:"Use the affected equipment’s inlet sensor and trend. Compare with a nearby reference and the site limit for the equipment class. A room average can hide a hot rack.",
 8:"A spare component and a redundant distribution path are separate design features. Identify shared switchgear and ask whether each required path can be maintained without interrupting the workload.",
 9:"A CDU alarm can indicate loss of flow, a leak or an instrument problem. Use independent indications from a safe location and apply the site response procedure before any intervention."
};

const decisions={
 cooling:["Check the affected inlet and escalate the rising trend","Close using the normal room average","The room average can hide a local hot spot. Keep the alarm open and use the affected rack trend."],
 power:["Defer maintenance and report degraded redundancy","Continue the change because the remaining feed is healthy","The remaining feed is carrying the load. Defer the change and escalate lost redundancy."],
 network:["Confirm service impact and escalate with both endpoint labels","Unplug the primary cable to test failover","The standby path is unverified. A forced disconnect could extend the outage."],
 battery:["Escalate low runtime and unconfirmed transfer to the duty operator","Assume generator availability means the load has transferred","Availability and carrying load are different. Use transfer status, runtime trend and operator confirmation."],
 leak:["Keep the area clear and report the leak and pressure trend","Enter the affected area and open the CDU panel","A suspected live leak calls for a safe boundary. The authorized team owns isolation and cleanup."]
};

export const scenarios=[
 {id:"cooling",name:"Rack inlet rise",rack:"TR-01",reference:"TR-06",signal:["31.8 °C inlet at 10:12 · rising","Independent inlet probe: 32.1 °C","TR-06 inlet: 24.0 °C stable"],recovery:["Inlet 24.8 °C, stable over the review window","Duty operator confirms cooling restored and service stable"],recipient:"Facilities duty operator",falseClear:"Alarm banner clear, but the inlet is still rising."},
 {id:"power",name:"Loss of power redundancy",rack:"TR-02",reference:"TR-04",signal:["Feed B unavailable at 11:05","UPS-B bypass confirmed by independent status","TR-04 reference feeds normal"],recovery:["Both protected feed paths verified by the authorized operator","Facilities confirms restored redundancy and stable load"],recipient:"Facilities duty operator",falseClear:"UPS banner clear, but the second protected feed is still unavailable."},
 {id:"network",name:"Redundant network path unavailable",rack:"TR-06",reference:"TR-08",signal:["Primary link alarm at 12:18","Service probe confirms intermittent loss","TR-08 reference path stable"],recovery:["Service probe stable during the review window","Network operations confirms both paths and service restored"],recipient:"Network operations",falseClear:"Port light is green, but the service probe still shows loss."},
 {id:"battery",name:"UPS on battery with low runtime",rack:"Power room UPS-A",reference:"Standby supply",signal:["Utility interruption. UPS-A is on battery with estimated runtime falling from six to three minutes.","Standby generator reports available. Load-side status shows transfer has not occurred.","UPS output is energized and protected-load readings remain stable for now."],recovery:["Authorized operator confirms transfer completed. Standby supply is carrying the protected load.","UPS input and output stable, battery recharging, and the operations team confirms continuity."],recipient:"Facilities duty operator",falseClear:"The generator is available, but transfer status still shows the protected load on battery."},
 {id:"leak",name:"CDU leak alarm and falling loop pressure",rack:"Cooling plant CDU",reference:"Independent loop monitor",signal:["Leak detector active at the CDU. The affected area is restricted.","Remote telemetry shows falling pressure in the equipment loop.","Independent flow indication is declining while the facility loop remains stable."],recovery:["Authorized responders confirm the leak is controlled and the affected area is safe.","Pressure and flow are stable and affected rack inlet trends are back within site limits."],recipient:"Facilities duty operator",falseClear:"The leak acknowledgement cleared the banner. Loop pressure is still falling."},
 {id:"smoke",name:"Smoke alarm and evacuation",emergency:true,recipient:"Site emergency response"}

].map(scenario=>({...scenario,decision:decisions[scenario.id]}));

export function trainingState(data){
 return data.practice??={safety:[],labs:{},attempts:[],track:""};
}
export function record(state,event,detail,now=Date.now()){
 state.log??=[];
 state.log.push({event,detail,at:now});
 if(state.log.length>60)state.log.shift();
}
export function evaluateStep(work,workState,phase,answer){
 const item=work[phase];
 if(!item||!workState[phase+"Evidence"]||phase==="test"&&!workState.guideDone)return "Read and record the work-order evidence first.";
 if(answer!==item.correct){workState[phase+"Retries"]=(workState[phase+"Retries"]??0)+1;return phase==="guide"?item.feedback:"Review the work-order evidence and try again. "+item.feedback;}
 workState[phase+"Done"]=true;
 return null;
}
export function beginIncident(state,scenario){
 const variations={
  cooling:{rack:"TR-04",reference:"TR-08",signal:["33.4 °C inlet at 14:21 · rising","Independent inlet probe: 33.0 °C","TR-08 inlet: 23.7 °C stable"]},
  power:{rack:"TR-05",reference:"TR-09",signal:["Feed A unavailable at 14:42","UPS-A bypass confirmed by independent status","TR-09 reference feeds normal"]},
  network:{rack:"TR-07",reference:"TR-10",signal:["Standby link alert at 15:09","Independent service probe confirms packet loss during failover","TR-10 reference path stable"]}
 };
 const replay=state.attempts.filter(item=>item.scenario===scenario.id).length%2===1;
 const variant=replay?(variations[scenario.id]??null):null;
 state.incident={scenario:scenario.id,variant,seen:[],errors:0};
 record(state.incident,"Alarm received",scenario.name);
 return state.incident;
}
export function incidentScore(attempt){
 return Math.max(0,(attempt.seen.length===3?30:attempt.seen.length*10)+(attempt.dispatched?25:0)+(attempt.verified?25:0)+(attempt.complete?20:0)-attempt.errors*10);
}
