const {chromium}=require(require.resolve('playwright-core',{paths:[process.cwd(),'../mobile-qa']})),fs=require('fs'),http=require('http');
const server=http.createServer((req,res)=>{let f='dist'+req.url.split('?')[0];if(!fs.existsSync(f)){res.writeHead(404);return res.end()}res.setHeader('Content-Type',/\.m?js$/.test(f)?'application/javascript':f.endsWith('.html')?'text/html':f.endsWith('.css')?'text/css':'application/octet-stream');fs.createReadStream(f).pipe(res)}).listen(0,'127.0.0.1',async()=>{
const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
try{const p=await b.newPage();p.on('pageerror',e=>console.log(e.stack));p.on('console',m=>{if(m.type()==='warning')console.log(m.text().slice(0,100))});

await p.route('**/api/tutor',r=>r.fulfill({json:{reply:"Simulated "+r.request().postDataJSON().speaker}}));
await p.goto('http://127.0.0.1:'+server.address().port+'/worlds.html');
await p.evaluate(()=>{voiceReplies=false;begin('law')});
await p.waitForFunction(()=>game?.stage3D?.environmentReady,null,{timeout:60000});
await p.setInputFiles('#trial-panel input[type=file]',{name:'case.txt',mimeType:'text/plain',buffer:Buffer.from('Disputed contract in Abuja')},{timeout:5000});
await p.waitForFunction(()=>document.querySelector('#case-facts').value.startsWith('Disputed'));
for(const [kind,n] of [['Civil',10],['Criminal',11],['Historical',7]]){
 await p.evaluate(k=>{
 const el=document.querySelector('#case-kind');if(el.value!==k){el.value=k;el.onchange()}
 document.querySelector('#case-consent').checked=true;document.querySelector('#case-begin').click()
 },kind);
 for(let i=0;i<n;i++){
 const value=await p.evaluate(async()=>{
 const q=s=>document.querySelector(s);q('.trial-run textarea').value='Test submission';await q('#case-send').onclick();
 if(q('#case-next').hidden)throw Error(q('#trial-panel [role=status]').textContent);
 const v=q('.trial-run h3').textContent;q('#case-next').click();return v});
 console.log(value)
 }
 await p.evaluate(()=>document.querySelector('#case-end').click());
}
console.log(await p.evaluate(()=>Array.from(game.stage3D.actors.members.keys())));
}finally{await b.close();server.close()}})
