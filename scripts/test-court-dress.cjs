const fs=require('fs'),path=require('path'),http=require('http');
const {chromium}=require(require.resolve('playwright-core',{paths:[path.resolve('../mobile-qa')]}));
const root=path.resolve('dist');
const server=http.createServer((req,res)=>{
const f=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end()}
res.setHeader('Content-Type',/\.m?js$/.test(f)?'application/javascript':f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/octet-stream');fs.createReadStream(f).pipe(res)
});
server.listen(0,'127.0.0.1',async()=>{
let b;
try{
 b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--mute-audio']});
 const url='http://127.0.0.1:'+server.address().port+'/worlds.html';
 await Promise.all(['litigation','exercise'].map(async mode=>{
 const p=await b.newPage({viewport:{width:820,height:600}});
 p.on('pageerror',e=>{console.error(mode,e.message);process.exitCode=1});p.on('console',m=>{if(m.text().startsWith('OBS'))console.log(mode,m.text())});
 await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:')&&!r.request().url().includes('/api/')?r.continue():r.abort());
 await p.goto(url);
 await p.evaluate(()=>{voiceReplies=false;begin('law')});
 await p.waitForFunction(()=>game?.stage3D?.environmentReady&&document.querySelector('#case-begin'),null,{timeout:60000});
 console.log(mode,'loaded');
 const outcome=await p.evaluate(mode=>{
 const scene=game.stage3D,q=s=>document.querySelector(s),button=()=>q(mode==='litigation'?'#case-send':'#court-recognize');
 window.ev=[]; const log=(...v)=>{ev.push(v);console.log('OBS',...v)};
 const old=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...args){if(this.context===window.courtKnocks)log('knock',this.context.state);return old.apply(this,args)};
 const orig=scene.trainer.constructor.prototype.update;
 const poses={};scene.trainer.constructor.prototype.update=function(dt,state){
 let result=orig.call(this,dt,state);
 const pose=!state?'absent':state.seated?'sat':'up';
 if(poses[this.id]!==pose){log(this.id,pose,state?.x,scene.hearingStage,button()?.disabled);poses[this.id]=pose}
 if(this.id==='judge'&&state){window.judgeX=state.x}
 return result};
 if(mode==='litigation'){
 q('#case-facts').value='A fictional dispute.';q('#case-consent').checked=true;q('#case-begin').click();
 }else{const btn=q('[data-court-mode="appearance"]');if(btn)btn.click();else startCourt(db.active,'appearance')}
 let prev; const watch=()=>{const s=scene.hearingStage;if(prev!==s){log('stage',s,button()?.disabled,window.judgeX);prev=s}
 if(!button()?.disabled&&button()){window.done=true;return}requestAnimationFrame(watch)};requestAnimationFrame(watch);
 return [scene.hearingStage,button()?.disabled,q('#trial-panel [role=status]')?.textContent,typeof scene.beginEntry];
 },mode);
 console.log(mode,'start',outcome);
 try{await p.waitForFunction(()=>window.done,null,{timeout:90000});await p.waitForTimeout(600);console.log(mode,'end',await p.evaluate(()=>[game.stage3D.hearingStage,window.judgeX,document.querySelector('#trial-panel [role=status]')?.textContent,window.courtKnocks?.state]))}catch(e){console.log(mode,e.message,await p.evaluate(()=>[game?.stage3D?.hearingStage,Array.from(game.stage3D.actors.members.values(),a=>[a.id,a.ready])]))}
 const clothes=await p.evaluate(()=>{
 const scene=game.stage3D.actors.scene,items={Judge:0,Barrister:0};let active=0;
 scene.traverse(m=>{if(m.isSkinnedMesh&&m.morphTargetDictionary?.BenchFold!==undefined){
 if(m.material.name.includes('Bar wool')&&m.material.normalMap&&m.material.map){
 let group=m;while(group&&!/^(Judge|Barrister)Dress/.test(group.name))group=group.parent;
 if(group)items[group.name.startsWith("Judge")?"Judge":"Barrister"]++;
 if(m.morphTargetInfluences[0]>.94)active++;
 }
 }});return {...items,active};
 });
 console.log(mode,"Regalia",clothes);
 if(clothes.Judge!==1||clothes.Barrister!==2||clothes.active!==3) process.exitCode=1;
 const ok=await p.evaluate(()=>{const check=(id,pose,index=0)=>ev.findIndex(([n,s],i)=>i>=index&&n===id&&s===pose);const judge=check("judge","sat");return window.done&&ev.filter(e=>e[0]==="knock"&&e[1]==="running").length===3&&judge>check('judge','up')&&check('judge','up')>check("counsel","up")&&["counsel","respondent"].every(id=>check(id,"up")>check(id,"sat")&&check(id,"sat",judge)>judge)&&check("ahmed","sat")>judge&&window.judgeX===0}); console.log(mode,ok?'PASS':'FAIL');if(!ok)process.exitCode=1;await p.close();

 }));
} catch(e){console.error(e);process.exitCode=1}finally{await b?.close();server.close()}
});




