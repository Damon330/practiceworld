// Each destination is a real simulator anchor. Never treat a teaching proxy as installed equipment.
export const visits=[
 ["fire","Fire alarm and evacuation","egress",/fire|suppression|fm.?200|novec|sprinkler|abort button|where.*exit|evacuat/,
 "At a pre-discharge alarm, leave immediately by a safe marked exit, report to the assembly point and follow the emergency plan. Do not stop to operate an abort control or re-enter without clearance. FM-200 and Novec 1230 are clean-agent examples. Engineered sprinklers or water mist can also protect data centres. This model shows the exit area, not an installed suppression system or verified abort location."],
 ["grid","Grid loss and UPS runtime","power",/nepa|grid|utility (?:loss|fail)|generator|\bats\b|ups (?:room|backup|runtime)|how long.*ups/,
 "Protected loads draw on UPS batteries during a grid failure. A standby generator starts, then an automatic transfer switch transfers to a stable source. This exercise combines startup and transfer into 8 seconds. A full battery gives 35 simulated seconds. If standby fails, protected loads drop when the battery runs out. Cooling here needs utility or generator power. This is the power station, not a separate generator panel."],
 ["heat","Cooling and hot aisles","monitor",/overheat|hot aisle|cold aisle|crac|in.row cooling|target temp|temperature sensor|30\s*°?\s*c|rack.*hot/,
 "Compare rack inlet trends and adjacent sensors. Cold aisles supply server fronts. Hot aisles collect rear exhaust. A CRAC conditions room air, while in-row units cool near the racks. For many A1 to A4 systems the recommended inlet range is 18 to 27 degrees Celsius. Our target is 24. At 30 the simulated hall inlet raises an alarm, not an automatic shutdown. Check equipment limits. Use sensors rather than touch."],
 ["network","Internet and carrier routes","network",/internet|isp\b|isps|carriers?|mmr\b|meet.me|fib(?:er|re) (?:entr|tray)|single point of failure/,
 "Start at the patch station. Trace the service record back through the edge router, carrier handoff and meet-me room to the fibre entrance. Two carriers may share a duct. Compare route drawings, entrances and upstream dependencies. This simulation has one logical uplink. It does not identify carriers, physical entry counts or a separate meet-me room."],
 ["redundancy","N+1 and common failures","power",/n\s*(?:\+|plus)\s*(?:1|one)|redundan|one (?:ups|switch|ac) fails/,
 "N is the capacity needed at peak design load. If two cooling units are needed, three equivalent units provide N plus one capacity only if the remaining two can carry the load. Check shared controls and supplies too. Here losing feed B leaves A, but loss of the common source can affect both. A switch failure needs a working alternate network path. We cannot certify this site from the rack labels."],
 ["monitor","Alarms, BMS, DCIM and PUE","monitor",/first alert|first alarm|pue\b|noc\b|bms\b|dcim\b|dashboard|being monitored|monitoring station/,
 "The BMS tracks building systems. DCIM relates infrastructure readings to IT assets. The NOC investigates service impact. For grid loss look for Utility supply lost, then verify the source, battery and cooling. PUE divides facility energy by IT energy over the same period. The dashboard estimates it from power. Humidity, smoke and underfloor leak readings are not live sensors here."],
 ["cable","Trace a cable end to end","network",/trac.*(?:cable|patch|fibre|fiber)|cabling|patch panel|colou?r code|unplug/,
 "Keep both ends connected. In this example read TR-02, U32, NIC 1. Match its cable ID C17 at patch panel PP1 port 12. Follow the patch record to switch SW1 port 24. Compare the port description and link record with the ticket. These are practice labels. Colour is site-specific. Stop on a mismatch. Which two endpoint labels would you record?"],
 ["access","Visitors and rack access","egress",/who (?:can enter|was here)|biometric|mantrap|cctv|visitor|rack lock|client.*rack|access (?:policy|procedure|security)/,
 "A client requests an approved visit to a specific rack. Verify identity, authorization, time window and escort requirements before access. Record entry and exit, badge issue and return, and rack access. Correlate access logs with authorized CCTV review. Retention follows site policy. This reader is a teaching landmark. Biometrics, interlocking doors and CCTV retention are not verified here."],
 ["maintenance","Daily and weekly inspection","monitor",/checklist|daily|weekly|maintenance|filter cleaning|battery test|generator test/,
 "Sample daily round. Review handover and outstanding alarms. Record UPS status, standby readiness, rack inlet trends, cooling flow and leak indications. Assign exceptions and sign off. Weekly, review trends, overdue work, filter inspections and test records. Generator runs and battery tests follow authorized schedules and manufacturer procedures. This is a practice checklist, not a completed site log."],
 ["incident","Incident review and lessons","monitor",/last.*(?:incident|outage)|major outage|incident history|post.?mortem|changed.*sop/,
 "There is no real outage log here. Practice case: the grid failed, standby did not start and UPS runtime fell. Review the alarm timeline and service impact. A proposed SOP change is to verify standby readiness at handover, assign an escalation owner and review test evidence. Check the event list for this simulation separately."],
 ["label","Read a rack label","rack",/rack label|server name|u.number|power draw.*owner/,
 "Practice ticket: Dell 01, serial D01, rack TR-02, starting unit U32. The model assigns 1.35 kilowatts to an energized online server. That is an estimate, not a meter reading. The owner is unrecorded. Confirm it in the asset register. Read back the rack, unit and serial before service."],
 ["epo","Emergency power off","egress",/\bepo\b|emergency power off/,
 "Emergency power off can interrupt critical loads. Never press it during a tour. The simulator has no verified EPO location. I can show the exit area only. The badge reader is not an EPO. Ask the site lead to identify the actual device on the approved safety plan."],
 ["diagram","Single-line power diagram","power",/single.line|one.line|power diagram|power path/,
 "Read this simplified single-line diagram from source to load. Grid or standby generator feeds the automatic transfer switch, then the UPS, distribution, rack PDU and server. Batteries support the UPS during transfer. Trace the second feed separately and look for shared equipment. A real site may use a different topology."]
];

export function fieldRequest(message){
 const s=message.toLowerCase().replace(/[’]/g,"'").trim();
 if(/^(?:["“']|.*\b(?:never|don't|do not|without|stay here|stop talking)\b)/.test(s))return null;
 const walk=/\b(?:show me|take me|walk me|lead me|guide me|let me see|can i see|can i trace|find the|where (?:is|are))\b/.test(s);
 if(!walk&&!/^(?:(?:mr\.? jide|please|hey)[, ]+)*(?:what|who|how|why|where|when|which|is |are |does|do |if |explain|tell me|read |can |could |would )/.test(s))return null;
 if(!walk&&/\b(?:switch|turn|shut|power|put) (?:on|off|down)|\b(?:enable|disable|restore|start|stop) the\b/.test(s)&&!/^what|^if /.test(s))return null;
 // Pass technical follow-ups, comparisons and calculations to the conversational tutor.
 if(!walk&&/\b(?:compare|versus|vs|calculate|why|difference|formula|design|sizing|efficiency|cost|harmonics|breaker|selectivity|kw|kwh|kva|latency|protocol|again|simpler|another way|in detail)\b/.test(s))return null;
 const topic=visits.find(v=>v[3].test(s));
 return topic?{action:"field_visit",target:topic[0],walk:walk&&!/show me how/.test(s)}:null;
}

export function fieldText(topic,state){
 const id=topic[0];
 let extra="";
 if(id==="grid")extra=" Current source: "+state.source+". Battery remaining: "+state.battery+" simulated seconds. Standby: "+state.standby+".";
 if(id==="heat")extra=" Hall inlet: "+state.inlet+" degrees Celsius. Cooling flow: "+state.flow+" litres per minute.";
 if(id==="monitor")extra=" PUE estimate: "+(state.pue??"unavailable")+". "+(state.alarms[0]??"No active alarm")+".";
 if(id==="incident"){
  const event=state.events.find(e=>e.type==="Alarm");
  extra=event?" Latest simulated alarm at "+event.at+" seconds: "+event.text+".":" No alarm recorded in this session.";
 }
 if(id==="network")extra=" Simulated link: "+(state.link?"up.":"down.");
 return topic[4]+extra;
}
