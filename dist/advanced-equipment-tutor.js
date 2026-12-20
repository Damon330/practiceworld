const functionsByPart=[
 [/firewall/i,"A firewall enforces security policy between networks. It inspects traffic and allows or blocks connections according to rules, such as the source, destination, protocol and port. Operators use its logs to investigate denied connections."],
 [/patch panel/i,"A patch panel terminates permanent cabling at numbered ports. Short patch leads connect those ports to equipment. The panel is passive. Trace both labels and check the patch record before changing a connection."],
 [/\b(?:breaker|switchgear|transfer switch)\b/i,"This sits in the electrical path feeding equipment. A transfer switch selects an available supply and a breaker provides circuit protection. In an actual facility, verify indications from a safe location and leave switching to the authorized electrical team."],
 [/switch/i,"A network switch forwards traffic between connected devices. A green link light tells you the physical link is up. Confirm the service passes traffic, too. If it does not, compare the expected port, VLAN or redundant path before changing anything."],
 [/router/i,"A router forwards packets between networks. It uses a routing table to decide the next hop. Compare a route or reachability check with the expected path when troubleshooting."],
 [/\bups\b/i,"A UPS supplies protected loads through brief interruptions and can bridge the time until standby power transfers. Check the source, output and estimated runtime together. Runtime depends on load and battery condition."],
 [/\bpdu\b/i,"A rack PDU distributes power to equipment outlets. A metered PDU may also report load. Trace each server cord to its feed. A and B indicate two paths, and their upstream sources determine how independent they are."],
 [/\b(?:cdu|coolant distribution unit)\b/i,"A coolant distribution unit circulates coolant through the equipment loop and transfers heat to the facility loop. Compare supply and return temperature, flow and pressure on the same loop. Use the site's limits for those readings."],
 [/temperature|inlet sensor/i,"An inlet sensor measures the air reaching equipment. Compare its trend with a nearby rack and the site's limits. A single high value may reflect a sensor issue, recirculation or a broader cooling fault."],
 [/\bnas\b/i,"Network-attached storage provides shared files over the network. Clients access the files through a file-sharing protocol, and the storage platform manages access and disks."],
 [/server backup/i,"A backup server manages copies or restore workflows. Operators verify that a job completed and test restoration to confirm the copy is usable."],
 [/server/i,"A server runs workloads. Its rack and unit labels identify its physical location. To tell whether it is off, compare the power indication with out-of-band management or a trusted power reading when available. A failed network check alone does not prove the server lost power."],
 [/door/i,"The rack door controls access to the equipment and helps maintain the intended airflow. Open the appropriate door for authorized inspection, and reseat any extended chassis before closing it."]
];

export function explainEquipment(name){
 return functionsByPart.find(([pattern])=>pattern.test(name))?.[1]??"Use the equipment label and rack ID to identify the component in the asset record and confirm its role before servicing it.";
}

export function asksForCourseHelp(message){
 const text=message.toLowerCase();
 if(!/\b(?:course|training|module|role|track)\b/.test(text))return false;
 return /\b(?:problem|stuck|confus\w*|having trouble)\b/.test(text)||
  /\b(?:choose|select|pick|start|begin|continue|resume|next|find|open|return)\b/.test(text)&&
  /\b(?:how|where|help|which|what|can't|cannot|don't know)\b/.test(text);
}

export function equipmentReference(message){
 const text=message.toLowerCase().replace(/’/g,"'").replace(/[.!?,]+$/,"").trim();
 if(/\b(?:don't|do not|never|without moving|stay here)\b/.test(text))return null;
 if(/^(?:please )?(?:(?:can|could|would) you )?(?:show(?: me)?|take me to|walk me to|explain)\s+(?:the\s+)?(?:it|this|that|selected equipment|selected component)(?:\s+to me)?(?: please)?$/.test(text))return "guide";
 if(/^(?:what does (?:it|this|that) do|what is (?:it|this|that) for|how does (?:it|this|that) work)$/.test(text))return "explain";
 return null;
}
