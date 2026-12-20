// Common navigation for the public homepage and the 3D world library.
window.practicePortal=(()=>{
 const paths={
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  progress:'M3 3v18h18M7 15l5-6 4 3 5-8',
  rooms:'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M16 4a3.5 3.5 0 0 1 0 7M18 14q4 1 4 6',
  studio:'M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4M13 21h8',
  user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
  arrow:'M4 12h16m-7-7 7 7-7 7',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.7 2.5Q12 12.5 12 14m0 3v.01',
  law:'M12 3v17m-5 1h10M3 7l9-2 9 2M5 7l-3 8h6L5 7m14 0-3 8h6l-3-8',
  bible:'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14',
  data:'M3 4h18v6H3zM3 14h18v6H3zM7 7h.1M7 17h.1',
  play:'M7 4l13 8-13 8z',close:'M6 6l12 12M6 18 18 6'
 };
 const icon=k=>'<svg aria-hidden="true" width="20" height="20" fill="'+(k==='play'?'currentColor':'none')+'" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>';
 const mark='<svg aria-hidden="true" width="35" height="35" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.6"><circle cx="20" cy="20" r="17"/><ellipse cx="20" cy="20" rx="8" ry="17" transform="rotate(35 20 20)"/><path d="M6 10Q17 17 34 30M3 21Q14 22 25 36M14 4Q25 9 37 19"/></svg>';
 const escape=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
 const worlds=[
  ['law','Law & Advocacy','Courtroom','Practise a hearing, question witnesses and present your case in Abuja.'],
  ['data-advance','Data Centre Advance','Data hall','Inspect server racks with Mr Jide and respond to a cooling alarm.'],
  ['bible','Virtual Bible World','Upper Room','Explore the Last Supper with Ruth and examine the Gospel accounts.']
 ];
 function header(profile,view,home){
  const link=(k,label,glyph)=>'<a '+(k===view?'aria-current="page" ':'')+'href="'+(home?'./worlds.html':'')+'#'+k+'">'+icon(glyph)+label+'</a>';
  return '<div class="pw-bar"><a class="pw-brand" href="./">'+mark+'PracticeWorld</a><nav aria-label="Main navigation">'+(home?'<a href="#worlds" aria-current="page">'+icon('grid')+'Worlds</a>':link("worlds","Worlds","grid"))+link("progress","Progress","progress")+link("rooms","Rooms","rooms")+link("studio","Studio","studio")+'</nav><a class="pw-profile" href="'+(home?'./worlds.html':'')+'#login" id="profile-control">'+icon("user")+'<span>'+escape(profile?.guest?'Guest':profile?.name||'Profile')+'</span></a></div>';
 }
 function gallery(db,home=false){
  const current=db.active;
  const idOf=run=>run?.variant||run?.world;
  const running=current&&!current.done&&!current.context&&!current.assignment&&(current.mode==='guided'||current.world==='data')?current:null;
  const run=id=>idOf(running)===id?running:db.dataRuns?.[id];
  const href=id=>(home?'./worlds.html':'')+'#'+id;
  const registered=Object.values(window.practiceWorlds||{}).filter(x=>x.engine==='seminar');
  const featured=worlds.find(([k])=>idOf(running)===k)||worlds[0];
  const [key,title,category,desc]=featured;
  const label=run(key)?'Continue learning':'Featured world';
  const action=run(key)?'Resume world':'Enter courtroom';
  const cards=worlds.map(([id,name,kind,summary])=>{
   const tag=id==='data-advance'?'data':id, saved=run(id);
   const n=saved?.advanced?.module;
   const status=Number.isFinite(n)?Math.min(100,Math.round(n*100/12))+'% complete':'In progress';
   return '<article class="pw-card '+tag+'"><div class="pw-photo">'+(saved?'<span class="pw-status">'+status+'</span>':'')+'</div><div class="pw-body"><div class="pw-kind">'+icon(tag)+kind+'</div><h3>'+name+'</h3><p>'+summary+'</p><div class="pw-actions"><a class="pw-launch" aria-label="'+(saved?'Resume ':'Enter ')+name+'" href="'+href(id)+'">'+(saved?'Resume world':'Enter world')+icon('arrow')+'</a>'+(saved&&!home?'<button class="pw-restart" data-restart="'+id+'">Start over</button>':'')+'</div></div></article>';
  });
  for(const entry of registered)cards.push('<article class="pw-card seminar"><div class="pw-photo"></div><div class="pw-body"><div class="pw-kind">'+icon('rooms')+'Group practice</div><h3>'+escape(entry.name)+'</h3><p>'+escape(entry.objective)+'</p><a class="pw-launch" href="./seminar.html?world='+encodeURIComponent(entry.id)+'">Enter world '+icon('arrow')+'</a></div></article>');
  return '<section class="pw-library"><div class="pw-feature '+key+'"><div class="pw-feature-copy"><div class="pw-eyebrow"><i></i>'+label+'</div><h1 tabindex="-1">'+title+'</h1><p>'+desc+'</p><a class="pw-primary" href="'+href(key)+'">'+icon('play')+action+'</a></div></div>'+
  '<div class="pw-section" id="'+(home?'worlds':'explore-worlds')+'"><h2>Explore worlds</h2><button type="button" data-help>'+icon('help')+'How to play</button></div><div class="pw-cards" id="world-library">'+cards.join('')+'</div></section>';
 }
 document.addEventListener('click',e=>{
  if(!e.target.closest('[data-help]'))return;
  const d=document.createElement('dialog');d.className='pw-help';d.setAttribute('aria-labelledby','help-title');
  d.innerHTML='<form method="dialog"><button aria-label="Close help">'+icon('close')+'</button></form><h2 id="help-title">How to play</h2><h3>Choose a world</h3><p>Select a world to begin. You can use your browser or select Enter VR with a compatible headset.</p><h3>Move and explore</h3><p>Drag to look around. Use the arrow keys or WASD to walk. On a phone, use the on-screen arrows.</p><h3>Talk to your guide</h3><p>Select a guide or press E nearby. Type your question or choose Speak to use your microphone.</p><h3>Pick up where you left off</h3><p>Return to Worlds to resume on this browser. Completed attempts appear in Progress.</p><form method="dialog"><button class="pw-primary">Got it</button></form>';
  document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal()
 });
 return {header,gallery}
})();
