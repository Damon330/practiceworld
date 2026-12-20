const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const html=fs.readFileSync('dist/worlds.html','utf8');
const scripts=html.split('<script>')[1].split('</script>')[0];new Function(scripts);
const ctx=vm.createContext({console,assert,save(){},renderLesson(){},cancelSpeech(){},game:null,voiceReplies:false,followGuide:false,guidedDemo:null,guidePresentation:null,tourTarget:null,guidePose:{},escapeHtml:String,Recognition:null});
vm.runInContext(scripts.slice(scripts.indexOf('const courtRoles='),scripts.indexOf('const advancedIcons=')),ctx);
vm.runInContext(`(async()=>{
 const a={world:'law'};
 for(const [mode,lines] of Object.entries({
 appearance:[],reply:[],moot:["A writ of summons for property damage","Statement of claim, witness list, written statements and document copies","Civil Form 6 signed by counsel and client","Affidavit of service and memorandum of appearance"],
 trial:["The witness box, under oath","Do you adopt your written statement?","You did not see the crate being loaded, did you?","When did you first see the crate?","Leave and further cross-examination","Exhibit A and Nwosu show damage at delivery but cannot establish when the crate was loaded."],
 contradiction:["In paragraph 4 of your signed statement you said 10.30, correct?","No, the judge assesses credibility and the explanation."]})){
  startCourt(a,mode);const c=a.court,ex=courtCases[mode];recognizeCourt(a);
  await courtResponse(a,"My Lord, "+ex.name+" for the wrong party");assert.equal(c.phase,"appearance");
  await courtResponse(a,"May it please Your Lordship, "+ex.name+" for the "+ex.party);
  for(const [i,line] of lines.entries()){
   assert.equal(c.stage,i);await courtResponse(a,"I don't know");assert.equal(c.stage,i);
   if(mode==="trial"&&i===1){await courtResponse(a,"Do you adopt your statement saying the crate was damaged?");assert.equal(c.stage,i)}
   await courtResponse(a,line);assert.equal(c.stage,i+1,line);
  }
  assert.equal(c.phase,"done");console.log(mode,"passed");
 }
})()`,ctx).catch(e=>{console.error(e);process.exitCode=1});

