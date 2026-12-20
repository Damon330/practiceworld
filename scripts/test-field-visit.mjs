import assert from "node:assert/strict";
import {fieldRequest,fieldText,visits} from "../dist/field-visit.js";
import {facilityStops} from "../dist/advanced-facility.js";
import {createOperations} from "../dist/advanced-operations.js";
const ops=createOperations([]);
const questions=["What fire suppression is in here?","What happens if NEPA fails right now?","How do you know a rack is overheating?","Where does our internet actually come from?","What is N+1 here?","What is the first alert you get?","Can I trace one cable end-to-end with you?","Who can enter?","Can I see today's checklist?","Show me the last real incident","Read one rack label out loud","Find the EPO button","Ask for the single-line diagram".replace("Ask for","Show me")];
for(const [index,topic] of visits.entries()){
 assert.equal(fieldRequest(questions[index])?.target,topic[0],questions[index]);
 assert(topic[2]==="rack"||facilityStops.some(s=>s.id===topic[2]));
 assert(fieldText(topic,ops.snapshot).length<1200);
}
assert.equal(fieldRequest("What happens if the grid fails?").walk,false);
assert.equal(fieldRequest("Don't show me the UPS room"),null);
ops.change("utility",false);
ops.update(3);
assert.match(fieldText(visits[1],ops.snapshot),/32 simulated seconds/);
assert.match(fieldText(visits[9],ops.snapshot),/Latest simulated alarm/);
ops.update(5);
assert.match(fieldText(visits[1],ops.snapshot),/Standby generator/);
console.log("Passed 13 field questions, destinations and simulated outage checks.");
