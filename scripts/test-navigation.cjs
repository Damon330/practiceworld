// Run from the project root with Chrome and playwright-core installed.
const fs=require('fs'),path=require('path'),http=require('http');
const {chromium}=require(require.resolve('playwright-core',{paths:[process.cwd(),path.resolve('../mobile-qa')]}));
const root=path.resolve('dist');
const server=http.createServer((req,res)=>{
const f=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
if(!f.startsWith(root+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end()}
res.setHeader('Content-Type',f.endsWith('.webp')?'image/webp':f.endsWith('.mp4')?'video/mp4':/\.m?js$/.test(f)?'application/javascript':f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/octet-stream');fs.createReadStream(f).pipe(res)
});
server.listen(0,'127.0.0.1',async()=>{
let b;
try{
 b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--mute-audio']});
 const url='http://127.0.0.1:'+server.address().port+'/worlds.html';
const assert=require("node:assert/strict");
for(const size of ['phone','desk']){
 const p=await b.newPage(size==='phone'?{viewport:{width:390,height:844},hasTouch:true,isMobile:true}:{viewport:{width:1360,height:850}});
 p.setDefaultTimeout(30000);const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.log('ERR',e.message)});
 await p.route("**/api/**",r=>r.abort());
 const click=async sel=>p.locator(sel).first().click();
 await p.goto(url.replace('worlds.html','index.html'));await p.waitForSelector('.pw-launch');assert.equal(await p.locator('.pw-launch').count(),3);
 await click('[data-help]');await p.waitForSelector('dialog[open]');await click('dialog .pw-primary');
 await click('.pw-card.law .pw-launch');await p.waitForFunction(()=>window.practiceRenderer&&game?.stage3D?.environmentReady&&document.querySelector('#case-facts'),null,{timeout:80000});await p.evaluate(()=>voiceReplies=false);
 await p.waitForSelector('.law-console:not([inert])');
 const tab=async id=>click('.advanced-toolbar [data-law-jump="'+id+'"]');
 await p.fill('#case-facts','Saved draft');
 for(const id of ['law-tour','law-discussion','law-guide','lesson-console','law-lab']){
 await tab(id);await p.waitForSelector('#'+id+':visible');assert.equal(await p.locator('.advanced-toolbar [aria-pressed=true]').count(),1);
 }
 assert.equal(await p.inputValue('#case-facts'),'Saved draft');await tab('law-guide');await click('.dc-communication [data-law-jump=law-chat]');await p.waitForSelector('#chat input');await click('#close-talk');await tab('law-lab');assert.equal(await p.inputValue('#case-facts'),'Saved draft');await click('.pw-exit');await p.waitForSelector('.pw-feature');
 assert.match(await p.innerText('.pw-primary'),/Resume/);
 for(const route of ['progress','rooms','studio','login','worlds']){await click('.pw-header a[href="#'+route+'"]');await p.waitForFunction(route=>view===route,route);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)}
 await p.goBack();await p.waitForSelector('#learner-profile');await p.goForward();await p.waitForSelector('.pw-library');
 await click('.pw-card.data .pw-launch');await p.waitForSelector('.advanced-stage:not([inert])',{timeout:80000});await click('.dc-rail [data-dc-settings]');await p.waitForSelector('.advanced-view-settings[open] button:visible');await click('.dc-rail [data-dc-settings]');await click('.dc-rail [data-view=worlds]');await p.waitForSelector('.pw-library');
 await click('.pw-card.bible .pw-launch');await p.waitForSelector('.lesson:not([inert])',{timeout:80000});await click('.lesson-masthead [data-view=worlds]');await p.waitForSelector('.pw-library');assert.equal(await p.locator('.pw-status').count(),3);assert.equal(errors.length,0);console.log(size,'navigation PASS');await p.close()
}
}finally{await b?.close();server.close()}})
