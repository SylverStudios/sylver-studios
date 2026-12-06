const moveTips={brace:"Hit + guard",interrupt:"Interrupt",repair:"Repair + pulse",amplify:"Amplify",burst:"Damage / cash in",evade:"Personal guard"};
const ui = {};
for (const el of document.querySelectorAll('[id]')) ui[el.id] = el;
const checkKeys=['A','H','L'];
const defaultTactics={rally:'Rally Check',focus:'Focused Strike'};
const checkButtons=roles.map((role,i)=>{
  const button=document.createElement('button');
  button.type='button';
  button.className=`check ${role.id}`;
  const label=document.createElement('b'), state=document.createElement('small');
  label.textContent=role.name;
  button.append(label,state);
  button.addEventListener('click',()=>bossCommand('rally',i));
  ui.checks.append(button);
  return {button,state};
});
const focusLine=ui['focus-path'].querySelector('line');
const units = roles.map(role=>{
  const el=document.createElement('div');
  el.className=`unit ${role.id}`;
  el.innerHTML=`<img class="body" alt="">
    <span class="unit-hit" aria-hidden="true" hidden></span><div class="unit-head"><b></b><span>${role.name}</span></div>
    <span class="unit-hp"></span><div class="bar" aria-hidden="true"><i></i></div>`;
  ui.party.append(el);
  return {el,body:el.querySelector('.body'),badge:el.querySelector('b'),hit:el.querySelector('.unit-hit'),hp:el.querySelector('.unit-hp'),bar:el.querySelector('.bar')};
});
const barrages=[false,true].map(heavy=>{
  const el=document.createElement('div');
  const heavyMark=`data-heavy="${heavy}"`;
  el.innerHTML=`<svg class="shot-trail" ${heavyMark} viewBox="0 0 100 100" preserveAspectRatio="none"><line/><line/><line/></svg>${`<i class="shot" ${heavyMark} hidden></i>`.repeat(3)}`;
  ui.firefield.append(el);
  return {el,pellets:[...el.querySelectorAll('.shot')],lines:[...el.querySelectorAll('line')],heavy};
});
const cards = roles.map((role, index) => {
  const el = document.createElement('article');
  el.className = `lane ${role.id}`;
  el.innerHTML = `<div class="tempo"><div><b></b><small></small></div></div>
    <div><div class="lane-head"><h3>${role.name}</h3><span class="badge"></span></div><p class="intent"></p>
    <div class="actions">${role.moves.map((_,move)=>`<button type="button" class="act"><kbd>${role.keys[move]}</kbd><span><strong></strong><small></small></span></button>`).join('')}</div></div>`;
  ui.lanes.append(el);
  const buttons = [...el.querySelectorAll('.act')];
  buttons.forEach((button, move) => button.addEventListener('click', () => {
    unlock();
    command(index, move);
  }));
  return {el,badge:el.querySelector('.badge'),intent:el.querySelector('.intent'),tempo:el.querySelector('.tempo'),status:el.querySelector('.tempo b'),sub:el.querySelector('.tempo small'),buttons};
});
const steps = [...document.querySelectorAll('[data-step]')];
const modes = [...document.querySelectorAll('[data-humans]')];
const held = new Set();
const NOTE_LOOKAHEAD=.085;
const beatName = off => off ? '&' : 'Beat';
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
let g, fight, skin, reel, replayAt=0, seen=0, flash=null, humans=1, soundOn=true, musicOn=true, audio, volume, groove, grooveCursor=null, last=0, accum=0;
const sounding=new Set(), effects=new Set();
const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
const attr = (el, key, value) => { if (el.getAttribute(key) !== value) el.setAttribute(key,value); };
const data = (el, key, value) => { value = String(value); if (el.dataset[key] !== value) el.dataset[key] = value; };
const bar = (el, value) => el.style.setProperty('--value', clamp(value,0,1).toFixed(3));
const secs = n => `${Math.max(0,n).toFixed(1)}s`;
const wave = () => waves[g.phase];
const enemy = () => skin.enemies[wave().id];
const moveName = id => skin.moves[id];
const tacticName = id => skin.tactics?.[id] ?? defaultTactics[id];

function unlock() {
  if (!soundOn) return;
  try {
    if (!audio) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      audio = new Audio();
      volume = audio.createGain();
      volume.gain.value = .65;
      volume.connect(audio.destination);
      groove = audio.createGain();
      groove.gain.value = .24;
      groove.connect(volume);
    }
    if (audio.state === 'suspended') audio.resume().catch(()=>{});
  } catch {}
}
function tone(notes, type='sine', at, musical=false) {
  if (!soundOn || audio?.state !== 'running') return;
  const now = at ?? audio.currentTime;
  const voices=musical?sounding:effects;
  notes.forEach(([freq, offset, length, amp = .12]) => {
    const o = audio.createOscillator(), v = audio.createGain();
    const start = Math.max(audio.currentTime,now+offset);
    o.type = type;
    o.frequency.setValueAtTime(Array.isArray(freq)?freq[0]:freq,start);
    if (Array.isArray(freq)) o.frequency.exponentialRampToValueAtTime(freq[1],start+length*.75);
    v.gain.setValueAtTime(.001,start);
    v.gain.exponentialRampToValueAtTime(amp,start+Math.min(.012,length/3));
    v.gain.exponentialRampToValueAtTime(.001,start+length);
    voices.add(o);
    o.addEventListener('ended',()=>voices.delete(o),{once:true});
    o.connect(v); v.connect(musical?groove:volume); o.start(start); o.stop(start+length+.01);
  });
}
function stopVoices(voices) {
  for (const voice of voices) voice.stop();
  voices.clear();
}
function stopGroove() { stopVoices(sounding); grooveCursor=null; }
function pauseSound() { stopGroove(); stopVoices(effects); }
function syncGroove() {
  if (!musicOn || !soundOn || g.result || audio?.state!=='running') return;
  const earliest=Math.ceil((g.t-.025)/SUB);
  grooveCursor=Math.max(grooveCursor ?? earliest,earliest);
  const now=audio.currentTime;
  while (grooveCursor*SUB<=g.t+NOTE_LOOKAHEAD) {
    const step=grooveCursor++;
    const at=now+Math.max(0,step*SUB-g.t);
    const part=step%16, off=part%2;
    tone([[off?1350:970,0,.038,off?.075:.14]],'triangle',at,true);
    if (part===0 || part===4 || part===8 || part===12) {
      const root=[98,82.4,110,87.3][Math.floor(step/16)%4];
      tone([[[79,38],0,.17,.43],[root/2,.015,.29,.25]],'sine',at,true);
      if (part===0) tone([[root*2,.004,.52,.11],[root*2.5,.013,.47,.07],[root*3,.023,.42,.069]],'sine',at,true);
    }
    if (part===2 || part===6 || part===10 || part===14) tone([[[215,104],0,.099,.23],[6800,.004,.03,.04]],'triangle',at,true);
  }
}
function pop(message, color) {
  if (reduced.matches) return;
  ui.arena.querySelector('.pop')?.remove();
  const el = document.createElement('span');
  el.className = 'pop';
  el.textContent = message;
  el.setAttribute('aria-hidden','true');
  el.style.setProperty('--pop', color);
  ui.arena.append(el);
  el.addEventListener('animationend',()=>el.remove(),{once:true});
}

const cues = {
  miss:[[[125,0,.12,.08]],'triangle'],
  early:[[[680,0,.08,.07],[1020,.045,.09,.07]]],
  brace:[[[165,0,.09,.10]],'triangle'],
  interrupt:[[[280,0,.11],[440,.065,.13]],'triangle'],
  'interrupt-spent':[[[145,0,.1,.08]],'triangle'],
  repair:[[[410,0,.095,.08],[520,.045,.1,.05]]],
  amplify:[[[392,0,.15],[587,.075,.18],[784,.15,.2]]],
  'amplify-spent':[[[330,0,.14,.09]]],
  evade:[[[240,0,.12,.08]]],
  burst:[[[98,0,.23,.20],[294,0,.16],[440,.08,.2],[659,.16,.29],[880,.24,.32]],'triangle'],
  strike:[[[198,0,.10,.09]],'triangle'],
  'drill-clear':[[[440,0,.13],[660,.12,.22]]],
  victory:[[[392,0,.22],[523,.12,.24],[659,.24,.3],[784,.36,.43]],'triangle'],
  defeat:[[[250,0,.24],[163,.17,.28],[98,.36,.4]],'triangle'],
  cast:[[[196,0,.16],[155,.22,.21]],'triangle'],
  'cast-warning':[[[220,0,.1,.09],[220,.18,.1,.09],[220,.36,.1,.09]],'triangle'],
  impact:[[[75,0,.25,.20],[56,.09,.3,.16]],'triangle'],
  rally:[[[523,0,.13],[660,.1,.16]]],
  'rally-check':[[[480,0,.13,.045]]],
  focus:[[[160,0,.15],[130,.17,.22]],'triangle'],
  taunt:[[[250,0,.16],[420,.07,.13]],'triangle'],
  'focus-result':[[[86,0,.24,.18]],'triangle'],
  pulse:[[[[112,62],0,.08,.10]],'triangle']
};

function present(events) {
  for (const event of events) {
    if (event.seq<=seen) continue;
    seen=event.seq;
    if (event.type==='victory' || event.type==='defeat') {
      stopGroove();
      showResult();
      ui.result.hidden=false;
      ui.again.focus({preventScroll:true});
    }
    const cue=cues[event.type];
    if (cue) tone(cue[0],skin.sound?.[event.type] ?? cue[1]);
    if (event.type==='rally-result' && event.count===3) tone([[440,0,.19],[660,.08,.2],[880,.16,.25]]);
    const flair={
      interrupt:['cut','INTERRUPTED','var(--support)'],
      amplify:['amp','AMPLIFIED','var(--support)'],
      burst:['burst',`RELAY COMPLETE / ${event.damage}`,'var(--striker)'],
      impact:['danger',skin.enemies[event.source]?.cast.toUpperCase(),'var(--danger)'],
      'rally-result':event.count===3?['amp','TEAM RALLIED','var(--support)']:null,
      'focus-result':event.type==='focus-result'?
        ['danger',focusResult(roles.findIndex(r=>r.id===event.targets[0]),event.redirected,event.damage),'var(--danger)']:null
    }[event.type];
    if (!flair || reduced.matches) continue;
    flash={kind:flair[0],until:event.t+.28};
    pop(flair[1],flair[2]);
  }
}

function rallyResult(count, heal, flow) {
  return count ? `${count}/3 · Up to +${heal} HP each · +${flow} Flow` : '0/3 · No bonus. Keep fighting.';
}
function focusResult(target, redirected, damage) {
  return `${redirected?'Intercepted · ':''}${roles[target].name} took ${damage}`;
}
function signalText(id, ...payload) {
  const [amount, second, third]=payload;
  switch (id) {
    case 'ready': return 'Save W for the cast.';
    case 'interrupt': return `Interrupted. Support: ${moveName('amplify')}.`;
    case 'spent': return `${moveName('interrupt')} spent out of cast. It won’t expose the target.`;
    case 'amplify': return `Amplified. Striker: ${moveName('burst')}.`;
    case 'no-opening': return `${moveName('amplify')} repaired the crew, but there was no opening to amplify.`;
    case 'burst': return `RELAY COMPLETE · Amplified ${moveName('burst')} hit for ${amount}.`;
    case 'drill-relay': return `Drill clear. Use that relay again against ${skin.enemies.boss.name}.`;
    case 'drill-clear': return `Drill clear. Try the complete relay against ${skin.enemies.boss.name}.`;
    case 'boss': return `Boss incoming. Watch for ${tacticName('rally')}.`;
    case 'rally': return `${tacticName('rally')}. Check your own role box before time runs out.`;
    case 'rally-result': return `${tacticName('rally')}: ${rallyResult(amount,second,third)}`;
    case 'focus': return `${tacticName('focus')}: ${roles[amount].name} targeted. ${amount?'Tank can Taunt with E.':'No Taunt needed.'}`;
    case 'taunt': return `Taunted. Tank will take the hit for ${roles[amount].name}.`;
    case 'focus-result': return `${tacticName('focus')}: ${focusResult(amount,second,third)}.`;
    case 'expired-support': return 'Opening closed before Support amplified.';
    case 'expired-striker': return 'Opening closed before Striker cashed in.';
    case 'casting': return 'Casting. Tank, interrupt with W.';
    case 'impact': return `Cast hit. ${moveName('repair')} the crew.`;
  }
}

function showResult() {
  const {won,grade,reason,flow}=g.result;
  const relays=`${g.chains} full boss ${g.chains===1?'relay':'relays'}`;
  const failure=reason?.type==='fallen' ? `${roles.find(r=>r.id===reason.target).name} lost all HP.` :
    reason?.type==='timeout' ? `${skin.enemies.boss.name} held out for 82 seconds.` : null;
  text(ui.grade,grade);
  text(ui['result-title'],won?skin.victory:'Crew down');
  ui.reasons.replaceChildren(...[
    failure || `${relays} · S needs 2`,
    ...(failure?[relays]:[]),
    `${g.interrupts} boss ${g.interrupts===1?'interrupt':'interrupts'} · ${g.hits} ${skin.enemies.boss.cast} landed · S allows 1`,
    `${flow}% average boss flow · S needs ${S_FLOW}%`,
    `${g.rallies} full rallies · ${g.redirects} strikes intercepted`,
    `${g.early} clean reloads · ${g.misses} early misses`
  ].map(line=>Object.assign(document.createElement('li'),{textContent:line})));
}

const chain = ['interrupt','amplify','burst'];
function clearCosmetics() {
  flash=null;
  ui.arena.querySelector('.pop')?.remove();
}
function setSkin(next) {
  skin=next;
  ui.skin.value=skin.id;
  const root=document.documentElement;
  root.dataset.motion=skin.motion;
  for (const [key,value] of Object.entries(skin.palette)) root.style.setProperty(`--${key}`,value);
  document.title=`${skin.title} · Trio relay`;
  text(ui['game-title'],skin.title);
  text(ui['guide-chain'],chain.map(moveName).join(' → '));
  text(ui['guide-rally'],`${tacticName('rally')}:`);
  text(ui['guide-focus'],`${tacticName('focus')}:`);
  steps.forEach((step,i)=>text(step.querySelector('small'),`${moveName(chain[i])} · ${roles[i].name} [${roles[i].keys[i===2?0:1]}]`));
  roles.forEach((role,i)=>{
    units[i].body.src=skin.roles[role.id].portrait;
    cards[i].buttons.forEach((button,j)=>{
      const name=moveName(role.moves[j]);
      text(button.querySelector('strong'),name);
      button.setAttribute('aria-label',`${role.name}: ${name} (${role.keys[j]})`);
    });
  });
  clearCosmetics();
  if (g?.result) showResult();
  if (g) render();
}

function recordPreview({humans,frames,inputs,seed}) {
  const run=createEncounter({humans,seed});
  let next=0;
  return Array.from({length:frames+1},(_,frame)=>{
    if (frame) run.tick(STEP);
    while (inputs[next]?.[0]===frame) {
      const [, seat, action]=inputs[next++];
      if (typeof action==='number') run.act(seat,action);
      else run.respond(action,seat);
    }
    return {state:run.snapshot(),events:run.drain()};
  });
}

function reset(seed=Math.floor(Math.random()*4294967296)) {
  last=0;
  accum=0;
  seen=0;
  replayAt=0;
  pauseSound();
  clearCosmetics();
  if (!reel) fight=createEncounter({humans,seed});
  g=reel?reel[0].state:fight.snapshot();
  modes.forEach((mode,i)=>{
    mode.disabled=Boolean(reel);
    mode.setAttribute('aria-pressed',String(i+1===g.humans));
  });
  text(ui.preview,reel?'Leave preview':'Watch preview');
  ui['preview-state'].hidden=!reel;
  text(ui['preview-state'],reel?'Recorded preview · combat inputs off':'');
  if (reel) present(reel[0].events);
  render();
}

function advance() {
  if (reel) {
    if (replayAt>=reel.length-1) return;
    const frame=reel[++replayAt];
    g=frame.state;
    present(frame.events);
    if (replayAt===reel.length-1) {
      stopGroove();
      text(ui['preview-state'],'Preview complete · press Retry to replay');
    }
    return;
  }
  if (g.result) return;
  fight.tick(STEP);
  g=fight.snapshot();
  present(fight.drain());
}

function command(i, move) {
  if (reel || i>=humans || !isLive(g) || ui.guide.open) return;
  fight.act(i,move);
  g=fight.snapshot();
  present(fight.drain());
  render();
}
function bossCommand(kind, i) {
  if (reel || ui.guide.open || document.hidden || !fight.respond(kind,i)) return;
  unlock();
  g=fight.snapshot();
  present(fight.drain());
  render();
}

function availability(i, move) {
  const l=g.lanes[i];
  const wait=Math.max(0,l.lock-g.t,l.ready-g.t,move===1?l.utility-g.t:0);
  return laneStatus(g,i)[0]==='early' && (move===0 || g.t>=l.utility) ? 'Early now' : wait>0 ? secs(wait) : 'Ready';
}
function intention(i) {
  if (g.result) return 'Run complete';
  if (g.interlude) return 'Boss incoming';
  const fault=g.lanes[i].fault;
  if (fault?.type==='miss' && g.t<fault.t+.75) return 'Early miss · wait for READY';
  if (fault?.type==='early' && g.t<fault.t+.85) return 'Clean reload · next tempo −22%';
  if (i===0) {
    if (g.cast) return `Interrupt [W] · ${availability(i,1)}`;
    if (g.relay===1 || g.relay===2) return 'Opening passed';
    return 'Save W for the cast';
  }
  if (i===1) {
    if (g.relay===1) return `Amplify [G] · ${availability(i,1)}`;
    if (g.relay===2) return 'Opening passed';
    if (g.cast || g.nextCast-g.t<4.1) return 'Save G for the opening';
    return `${moveName('repair')} between casts`;
  }
  if (g.relay===2) return `Cash in [O] · ${availability(i,0)}`;
  if (g.relay===1 || g.cast || g.nextCast-g.t<4.1) return 'Save O for the handoff';
  return 'Fire between casts';
}
function renderAttack() {
  const live=isLive(g);
  const focus=live && g.special?.kind==='focus' ? g.special : null;
  ui['focus-path'].toggleAttribute('hidden',!focus);
  if (focus) {
    const field=ui.firefield.getBoundingClientRect();
    const source=ui.portrait.getBoundingClientRect();
    const target=units[focus.target].body.getBoundingClientRect();
    for (const [key,value] of Object.entries({
      x1:source.left+source.width/2-field.left,y1:source.top+source.height*.56-field.top,
      x2:target.left+target.width/2-field.left,y2:target.top+target.height*.45-field.top
    })) focusLine.setAttribute(key,value);
    data(ui['focus-path'],'redirected',focus.target!==focus.original);
  }
  const cast=g.cast?g.cast-g.t:Infinity;
  const pulse=g.nextPulse-g.t;
  ui.windup.hidden=!live || !(pulse<=.60 || g.cast);
  const p=g.cast?clamp(1-cast/3,0,1):clamp(1-pulse/.60,0,1);
  ui.windup.style.setProperty('--size',(.6+p*.8).toFixed(2));
  ui.windup.style.setProperty('--alpha',(.27+p*.65).toFixed(2));
  const visible=live && (pulse<=.6 || cast<=.54);
  const field=visible?ui.firefield.getBoundingClientRect():null;
  const points=visible?units.map(({body})=>{
    const r=body.getBoundingClientRect();
    return [100*(r.left+r.width*.5-field.left)/field.width,100*(r.top+r.height*.55-field.top)/field.height];
  }):[];
  barrages.forEach(({el,pellets,lines,heavy})=>{
    const due=heavy?cast:pulse, launch=heavy?.45:.28, warn=heavy?.54:.60;
    el.hidden=!live || due>warn;
    if (el.hidden) return;
    const travel=clamp(1-due/launch,0,1);
    pellets.forEach((shot,i)=>{
      const [x,y]=points[i], line=lines[i];
      for (const [key,value] of Object.entries({x1:50,y1:39,x2:x,y2:y})) line.setAttribute(key,value);
      shot.hidden=due>launch;
      if (shot.hidden) return;
      shot.style.setProperty('--size',String(heavy?1.75:i===0?1.06:.55));
      shot.style.setProperty('--x',`${50+(x-50)*travel}%`);
      shot.style.setProperty('--y',`${39+(y-39)*travel}%`);
    });
  });
}
function renderMechanic() {
  ui.mechanic.hidden=g.phase===0 || !isLive(g);
  const event=g.special || g.specialResult;
  const active=g.special?.kind;
  const next=bossPattern[g.bossIndex%bossPattern.length];
  data(ui.mechanic,'active',active||'');
  text(ui['mechanic-title'],event?tacticName(event.kind):'Boss tactics');
  text(ui['mechanic-time'],active?secs(event.until-g.t):'');
  let note=g.cast || g.relay ? 'Follow the handoff.' : `Next: ${tacticName(next) ?? enemy().cast}`;
  if (active==='rally') {
    note=reel?'Recorded check-ins.':g.humans===1?'Click your box or use Tab + Enter.':'Click your box or use its role key.';
  } else if (active==='focus') {
    note=event.target!==event.original ? `Tank intercepts for ${roles[event.original].name}.` :
      `Target: ${roles[event.target].name}.${event.target===0?' No Taunt needed.':' Tank can redirect.'}`;
  } else if (g.specialResult) {
    note=event.kind==='rally'?rallyResult(event.count,event.heal,event.flow):focusResult(event.target,event.redirected,event.damage);
  }
  text(ui['mechanic-note'],note);
  ui['mechanic-meter'].hidden=!active;
  if (active) bar(ui['mechanic-meter'],(event.until-g.t)/bossWindows[active]);
  ui.checks.hidden=event?.kind!=='rally';
  checkButtons.forEach(({button,state},i)=>{
    const human=i<g.humans, done=event?.checked?.[i] ?? false;
    data(button,'state',done?'done':active==='rally'?'pending':'miss');
    button.disabled=Boolean(reel) || !human || ui.checks.hidden;
    attr(button,'aria-disabled',String(Boolean(reel) || active!=='rally' || done || !human));
    attr(button,'aria-pressed',String(done));
    if (human && g.humans>1) attr(button,'aria-keyshortcuts',checkKeys[i]);
    else button.removeAttribute('aria-keyshortcuts');
    text(state,done?'✓ Checked':active!=='rally'?'Missed':!human?'Bot…':reel?'Replay':g.humans===1?'Your check':`P${i+1} · ${checkKeys[i]}`);
  });
  ui.taunt.hidden=active!=='focus';
  attr(ui.taunt,'aria-disabled',String(Boolean(reel) || active!=='focus' || event.target===0));
  text(ui.taunt,active==='focus' && event.target===0 ?
    (event.original===0?'Tank targeted · No Taunt needed':'✓ Taunted · Tank intercepts') : 'Taunt [E] · Tank');
}
function render() {
  data(ui.arena,'phase',g.phase);
  data(ui.arena,'cast',Boolean(g.cast));
  data(ui.arena,'flash',!reduced.matches && flash && g.t<flash.until?flash.kind:'');
  data(ui.music,'pulse',!g.result && g.t%BEAT<.085);
  text(ui['phase-label'],g.phase===0?'01 / Drill':'02 / Boss');
  text(ui['enemy-name'],enemy().name);
  if (ui.portrait.getAttribute('src')!==enemy().portrait) ui.portrait.src=enemy().portrait;
  const t=Math.floor(g.t);
  text(ui.clock,`${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`);
  text(ui['enemy-hp-label'],`${Math.ceil(g.hp)} / ${wave().hp}`);
  bar(ui['enemy-hp'],g.hp/wave().hp);
  data(ui.cast,'hot',Boolean(g.cast));
  const castTitle=g.result?'Channel closed':g.interlude?'Drill clear':g.cast?`${enemy().cast.toUpperCase()} CASTING`:g.relay===1?'INTERRUPTED · EXPOSED':g.relay===2?'OPENING AMPLIFIED':g.relay===3?'RELAY COMPLETE':'Next cast';
  const castTip=g.result?'':g.interlude?`Boss in ${secs(g.interlude-g.t)}`:g.cast?`Interrupt · ${secs(g.cast-g.t)}`:g.relay===1?`${moveName('amplify')} · ${secs(g.relayUntil-g.t)}`:g.relay===2?`${moveName('burst')} · ${secs(g.relayUntil-g.t)}`:g.relay===3?'Burst confirmed':Number.isFinite(g.nextCast)?secs(g.nextCast-g.t):'After boss tactics';
  const tactic=isLive(g)?g.special:null;
  data(ui.cast,'tactic',tactic?.kind ?? '');
  const tacticPrompt=tactic?.kind==='focus'?`${roles[tactic.target].name} targeted`:'Check in';
  text(ui['cast-name'],tactic?tacticName(tactic.kind):castTitle);
  text(ui['cast-tip'],tactic?`${tacticPrompt} · ${secs(tactic.until-g.t)}`:castTip);
  ui['cast-meter'].hidden=!g.cast;
  bar(ui['cast-meter'],(g.cast-g.t)/3);
  text(ui['flow-value'],`${Math.round(g.flow)}%`);
  attr(ui['flow-gauge'],'aria-valuenow',String(Math.round(g.flow)));
  bar(ui['flow-gauge'],g.flow/100);
  const quiet=roles.filter((_,i)=>g.t-g.lanes[i].lastAction>7.5);
  text(ui['flow-note'],g.result?'Boss average in debrief.':g.interlude?'Health restored for the boss.':quiet.length?`Fading · ${quiet.map(r=>r.name).join(', ')} quiet`: `+${Math.round(g.flow*.18)}% damage`);
  text(ui.signal,signalText(...g.signal));
  renderMechanic();
  steps.forEach((step,i)=>{
    const active=isLive(g) && (i===0 ? g.cast>0 : g.relay===i);
    const done=g.relay>i;
    const label=active ? (i>=g.humans?'BOT · ':'')+(i===0?secs(g.cast-g.t):secs(g.relayUntil-g.t)) : done ? 'DONE' : i===0 ? 'SAVE' : 'WAIT';
    data(step,'state',active?'next':done?'done':'wait');
    text(step.lastElementChild,label);
  });
  renderAttack();
  data(ui.lanes,'humans',g.humans);
  ui.lanes.style.setProperty('--humans',g.humans);
  units.forEach((unit,i)=>{
    const l=g.lanes[i],r=roles[i],human=i<g.humans;
    const hit=Boolean(l.lastHit && g.t<l.lastHit.t+.42), guard=g.t<l.guard;
    data(unit.el,'human',human); data(unit.el,'hit',hit); data(unit.el,'guard',guard);
    const targeted=isLive(g) && g.special?.kind==='focus' && g.special.target===i;
    data(unit.el,'target',targeted);
    data(unit.el,'intercept',targeted && g.special.original!==i);
    text(unit.badge,human?(reel?'REPLAY':g.humans===1?'YOU':`P${i+1}`):'BOT');
    text(unit.hp,`HP ${l.hp} / ${r.hp}`);
    bar(unit.bar,l.hp/r.hp);
    unit.hit.hidden=!hit;
    if (hit) text(unit.hit,`−${l.lastHit.damage}`);
  });
  cards.forEach((card,i)=>{
    const l=g.lanes[i],r=roles[i],human=i<g.humans;
    card.el.hidden=!human;
    if (!human) return;
    const [s,p]=laneStatus(g,i);
    text(card.badge,reel?'REPLAY':g.humans===1?'YOU':`P${i+1}`);
    data(card.badge,'human',true);
    text(card.intent,intention(i));
    card.tempo.style.setProperty('--angle',`${(270*p).toFixed(1)}deg`);
    const offset=t=>`${(270*clamp((t-l.start)/(l.baseReady-l.start),0,1)).toFixed(1)}deg`;
    card.tempo.style.setProperty('--open',l.slot?offset(l.slot.open):'0deg');
    card.tempo.style.setProperty('--close',l.slot?offset(l.slot.close):'0deg');
    data(card.tempo,'status',s);
    data(card.tempo,'taxed',l.taxed);
    text(card.status,s==='ready'?'READY':s==='early'?'HIT NOW':s==='miss'?'MISS':`${secs(l.ready-g.t)}`);
    const upcoming=r.phrase[l.phrase%r.phrase.length];
    text(card.sub,s==='ready'||l.taxed||!l.slot?`Next: ${beatName(upcoming)}`:`${beatName(l.slot.off)} → ${beatName(upcoming)}`);
    card.buttons.forEach((button,move)=>{
      const reserve=move===1 && l.utility>g.t;
      const disabled=Boolean(reel) || !human || !isLive(g) || reserve;
      const prime=isLive(g) && !reserve && ((i===0 && move===1 && g.cast) || (i===1 && move===1 && g.relay===1) || (i===2 && move===0 && g.relay===2));
      const aria=String(disabled);
      if (button.getAttribute('aria-disabled')!==aria) button.setAttribute('aria-disabled',aria);
      data(button,'prime',Boolean(prime));
      text(button.querySelector('small'),reserve ? `${secs(l.utility-g.t)} cooldown` : moveTips[r.moves[move]]);
    });
  });
  ui.result.hidden=!g.result;
}
function loop(now) {
  const dt=last?Math.min(.1,(now-last)/1000):0;
  last=now;
  if (!ui.guide.open && !document.hidden) {
    accum+=dt;
    while (accum>=STEP) { advance(); accum-=STEP; }
    if (!reel || replayAt<reel.length-1) syncGroove();
    render();
  }
  requestAnimationFrame(loop);
}
const keymap=new Map(roles.flatMap((r,i)=>r.keys.map((key,j)=>[`Key${key}`,[i,j]])));
const bossKeys=new Map(checkKeys.map((key,i)=>[`Key${key}`,i]));
ui.taunt.addEventListener('click',()=>bossCommand('focus',0));
window.addEventListener('keydown',e=>{
  if (e.repeat && (e.key==='Enter' || e.key===' ') && e.target.closest?.('button')) {
    e.preventDefault();
    return;
  }
  if (e.altKey||e.metaKey||e.ctrlKey||ui.guide.open) return;
  const move=keymap.get(e.code);
  const check=humans>1?bossKeys.get(e.code):undefined;
  if (!move && check===undefined && !['KeyR','KeyM','KeyE'].includes(e.code)) return;

  e.preventDefault();
  if (e.repeat || held.has(e.code)) return;
  held.add(e.code);
  if (e.code==='KeyM') { toggleSound(); return; }
  if (e.code==='KeyE') { bossCommand('focus',0); return; }
  if (check!==undefined) { bossCommand('rally',check); return; }
  unlock();
  if (e.code==='KeyR') { reset(); return; }
  command(...move);
});
window.addEventListener('keyup',e=>held.delete(e.code));
window.addEventListener('blur',()=>held.clear());
ui['guide-open'].addEventListener('click',()=>{
  unlock();
  pauseSound();
  ui.guide.showModal();
  ui['guide-close'].focus();
});
ui['guide-close'].addEventListener('click',()=>ui.guide.close());
ui.guide.addEventListener('close',()=>{
  last=0;
  ui['guide-open'].focus();
});
document.addEventListener('visibilitychange',()=>{
  last=0;
  if (document.hidden) pauseSound();
});
function toggleSound() {
  soundOn=!soundOn;
  if (volume) volume.gain.value=soundOn ? .65 : 0;
  if (soundOn) unlock();
  else pauseSound();
  text(ui.sound,soundOn?'Mute':'Unmute');
  ui.sound.setAttribute('aria-pressed',String(!soundOn));
}
ui.sound.addEventListener('click',toggleSound);
ui.music.addEventListener('click',()=>{
  musicOn=!musicOn;
  ui.music.setAttribute('aria-pressed',String(musicOn));
  if (musicOn) unlock(); else stopGroove();
});
[ui.retry,ui.again].forEach(button=>button.addEventListener('click',()=>{ unlock(); reset(); ui.retry.focus({preventScroll:true}); }));
modes.forEach((mode,i)=>mode.addEventListener('click',()=>{ unlock(); if (!reel && humans!==i+1) { humans=i+1; reset(); } }));
ui.skin.replaceChildren(...skins.map(pack=>new Option(pack.label,pack.id)));
ui.skin.addEventListener('change',()=>setSkin(skins.find(pack=>pack.id===ui.skin.value)));
ui.preview.addEventListener('click',()=>{
  unlock();
  reel=reel?null:recordPreview(previewFixture);
  reset();
});
reduced.addEventListener('change',()=>{ if (reduced.matches) clearCosmetics(); });
setSkin(skins.find(s=>s.id==='fantasy'));
reset();
requestAnimationFrame(loop);
