const {chromium}=require(require.resolve('playwright-core',{paths:[process.cwd(),'../mobile-qa']})),fs=require('fs'),http=require('http');
const server=http.createServer((req,res)=>{let f='dist'+req.url.split('?')[0];if(!fs.existsSync(f)){res.writeHead(404);return res.end()}res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.html')?'text/html':'application/octet-stream');fs.createReadStream(f).pipe(res)}).listen(0,'127.0.0.1',async()=>{
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
try{const p=await b.newPage();p.on('pageerror',e=>console.log(e.stack));p.on('console',m=>{if(m.type()==='warning')console.log(m.text().slice(0,100))});
const calls=[];
await p.route("**/api/voice",route=>{
 console.log(route.request().postDataJSON().text.slice(0,45));calls.push(route.request().postDataJSON().world);
 const wave=Buffer.alloc(8044);
 wave.write("RIFF");wave.writeUInt32LE(8036,4);wave.write("WAVEfmt ",8);
 [16,65537,8000,16000,1048578].forEach((v,i)=>wave.writeUInt32LE(v,16+i*4));
 wave.write("data",36);wave.writeUInt32LE(8000,40);
 return route.fulfill({contentType:"audio/wav",body:wave});
});
await p.goto('http://127.0.0.1:'+server.address().port+'/worlds.html');
await p.evaluate(()=>begin("law"));
await p.waitForFunction(()=>game?.stage3D?.trainer?.ready,null,{timeout:16000});
console.log(await p.evaluate(async()=>{const s=game.stage3D;await s.partner().whenReady();for(const a of s.actors.members.values())for(const gesture of ['idle','welcome','explain','think','crossed','success','tablet'])for(let i=0;i<45;i++)a.update(.02,{x:0,z:0,viewer:{x:0,z:2},gesture,face:{jawOpen:.5,stress:.3}});return [s.actors.members.size,document.querySelectorAll('[data-law-jump="law-live"]').length]}));
await p.waitForFunction(()=>game.stage3D.environmentReady);
console.log(await p.evaluate(()=>{
 const scene=game.stage3D.actors.scene,props=scene.getObjectByName("PROP_Court"),crest=scene.getObjectByName("Nigerian national emblem");
 if(!crest||!props)throw Error("Missing crest or props");
 return props.children.map(o=>[o.material?.name,o.visible]);
}));
await p.waitForTimeout(1700);calls.length=0;
await p.evaluate(()=>courtExample());
await p.waitForFunction(()=>!game.stage3D.actors.dialogue,null,{timeout:12000});
console.log(calls);require('assert').deepStrictEqual(calls,['law','law-counsel','law']);
calls.length=0;await p.evaluate(()=>courtExample(true));
await p.waitForFunction(()=>!game.stage3D.actors.dialogue,null,{timeout:18000});
require('assert').deepStrictEqual(calls,['law','law-counsel','law','law-respondent','law']);
const turns=[];
await p.route("**/api/tutor",route=>{
 const body=route.request().postDataJSON();
 turns.push(body);
 return route.fulfill({json:{reply:"Response from "+body.actor,next:body.actor==="ahmed"?"respondent":"counsel"}});
});
await p.evaluate(()=>{document.querySelector("#law-discussion").open=true;document.querySelector("#hearing-panel input").checked=false;document.querySelector("#hearing-panel button").click()});
await p.waitForFunction(()=>document.querySelector("#hearing-panel small").textContent.startsWith("Your turn"));
require("assert").deepStrictEqual(turns.map(x=>x.actor),["ahmed","respondent","counsel","ahmed"]);
require("assert").ok(turns[2].history.at(-1).content.includes("respondent"));
console.log("Discussion OK");
await p.unroute("**/api/tutor");
await p.route("**/api/tutor",async route=>{await new Promise(resolve=>setTimeout(resolve,350));await route.fulfill({json:{reply:"obsolete turn",next:"counsel"}}).catch(()=>{})});
await p.evaluate(()=>{document.querySelector("#hearing-panel button").click()});
await p.waitForTimeout(100);
await p.evaluate(()=>document.querySelectorAll("#hearing-panel button")[1].click());
await p.waitForTimeout(550);
require("assert").equal(await p.evaluate(()=>document.querySelector("#hearing-panel").textContent.includes("obsolete turn")||!!game.stage3D.actors.dialogue),false);
console.log(await p.evaluate(()=>{const bones=[];game.stage3D.actors.scene.traverse(o=>{if(o.isBone)bones.push(o.matrixWorld.elements.every(Number.isFinite))});return [bones.length,bones.every(Boolean)]}));}finally{await b.close();server.close()}})
