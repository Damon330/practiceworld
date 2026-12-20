const assert=require('node:assert/strict'),fs=require('fs'),http=require('http'),{EventEmitter}=require('events');
const {chromium}=require(require.resolve('playwright-core',{paths:[process.cwd(),'../mobile-qa']}));
const compile=require('./register-worlds.cjs'),catalog=require('../api/_profiles.json'),tutor=require('../api/tutor.js');
const server=http.createServer((req,res)=>{
 const f='dist'+req.url.split('?')[0];
 if(!fs.existsSync(f)){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.html')?'text/html':'application/octet-stream');
 if(f==='dist/world-registry.js')return res.end("globalThis.practiceWorlds="+JSON.stringify(catalog));
 fs.createReadStream(f).pipe(res)
}).listen(0,'127.0.0.1',async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
 try{
 const p=await browser.newPage(),base='http://127.0.0.1:'+server.address().port;
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base+'/world-designer.html');
 await p.evaluate(()=>{
  let i=0;for(const field of document.querySelectorAll("input,textarea"))field.value="example"+(++i);
  document.querySelectorAll("select")[2].value="quinn";
 });
 const dl=p.waitForEvent('download',{timeout:5000});
 await p.click('[type=submit]');
 const draft=JSON.parse(fs.readFileSync(await (await dl).path(),'utf8'));
 assert.throws(()=>compile([draft,draft]));
 const bad=structuredClone(draft);bad.actors[0].permissions.push("operate_scene");
 assert.throws(()=>compile([bad]));
 Object.assign(catalog,compile([draft]));
 await p.goto(base+'/worlds.html');
 await p.evaluate(()=>{db.profile={name:"QA"};showAllWorlds=true;go("worlds")});
 await p.click('a[href*="seminar.html"]',{timeout:5000});
 process.env.OPENAI_API_KEY='test';
 const turns=[];
 global.fetch=async(url,options)=>{
  const input=JSON.parse(options.body);turns.push(input.instructions);
  assert.deepEqual(input.text.format.schema.properties.action.enum,['say']);
  const target=input.text.format.schema.properties.target.enum[0];
  return Response.json({status:"completed",output:[{content:[{type:"output_text",text:JSON.stringify({action:'say',reply:'Practice',target,component:''})}]}]});
 };
 async function ask(body){
  const res=Object.assign(new EventEmitter(),{setHeader(){},status(code){this.code=code;return this},json(value){return [this.code,value]}});
  return tutor({method:'POST',headers:{'content-type':'application/json'},body},res)
 }
 assert.equal((await ask({world:draft.id,actor:"unregistered",mode:"discussion",message:"test"}))[0],403);
 await p.route('**/api/tutor',async route=>{const [status,json]=await ask(route.request().postDataJSON());await route.fulfill({status,json})});
 await p.uncheck('input[type=checkbox]');
 await p.click('button');
 await p.waitForFunction(()=>document.querySelector("small").textContent.startsWith("Your turn"),null,{timeout:15000});
 assert.equal(turns.length,3);assert.ok(turns[1].includes(draft.actors[1].role));assert.deepEqual(errors,[]);
 console.log("Designer export, registration, library launch, two rigs, role validation and discussion passed");
 }finally{await browser.close();server.close()}
});
