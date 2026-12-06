import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';

test('offline skins preserve the live fight, recorded preview and audio controls', {timeout:30_000}, async ()=>{
  const profile=await mkdtemp(join(tmpdir(),'encounter-chromium-'));
  const chrome=spawn(process.env.CHROMIUM_BIN || 'chromium',[
    '--headless','--no-sandbox','--disable-background-networking','--disable-default-apps',
    '--disable-sync','--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'
  ],{stdio:'ignore'});
  const exited=Promise.race([once(chrome,'exit'),once(chrome,'error')]);
  exited.catch(()=>{});
  let ws;
  try {
    let port;
    for (let i=0;i<100&&!port;i++) {
      port=await readFile(join(profile,'DevToolsActivePort'),'utf8').catch(()=>null);
      if (!port) await Promise.race([delay(50),exited.then(()=>{ throw new Error('Chromium exited before debugger started'); })]);
    }
    assert.ok(port,'Chromium debugger started');
    const [page]=await (await fetch(`http://127.0.0.1:${parseInt(port,10)}/json/list`)).json();
    ws=new WebSocket(page.webSocketDebuggerUrl);
    await once(ws,'open');
    const pending=new Map(), errors=[], requests=[];
    let id=0;
    ws.addEventListener('message',({data})=>{
      const message=JSON.parse(data);
      if (message.id) {
        const {resolve,reject}=pending.get(message.id);
        pending.delete(message.id);
        if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
      }
      if (message.method==='Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
      if (message.method==='Network.requestWillBeSent') requests.push(message.params.request.url);
    });
    const cdp=(method,params={})=>new Promise((resolve,reject)=>{
      pending.set(++id,{resolve,reject});
      ws.send(JSON.stringify({id,method,params}));
    });
    const evaluate=async expression=>{
      const result=await cdp('Runtime.evaluate',{expression,returnByValue:true,userGesture:true,awaitPromise:true});
      assert.ok(!result.exceptionDetails,result.exceptionDetails?.exception?.description);
      return result.result.value;
    };
    await Promise.all([cdp('Runtime.enable'),cdp('Page.enable'),cdp('Network.enable')]);
    await cdp('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    await cdp('Page.addScriptToEvaluateOnNewDocument',{source:'window.requestAnimationFrame=()=>0;'});
    await cdp('Page.navigate',{url:new URL('../trio.html',import.meta.url).href});
    let ready;
    for (let i=0;i<100&&!ready;i++) {
      ready=await evaluate(`document.readyState==='complete' && typeof fight!=='undefined' && !!fight`);
      if (!ready) await delay(50);
    }
    assert.ok(ready,'offline artifact initialized');

    const result=await evaluate(`(()=>{
      const initial={ title:document.title, skin:ui.skin.value, appearance:ui.skin.options.length };
      const pick=id=>{ ui.skin.value=id; ui.skin.dispatchEvent(new Event('change')); };
      const deliver=present;
      let events=[], batches=0;
      present=batch=>{ events.push(...batch); batches++; deliver(batch); };
      const key=(code,type)=>window.dispatchEvent(new KeyboardEvent(type,{ code }));
      const play=(id,swapping)=>{
        pick(id); reset(previewFixture.seed); events=[]; batches=0;
        let input=0, untouched=true, activeCast=false, activeRelay=false, activeRally=false, activeFocus=false;
        const states=[];
        for (let frame=1;frame<=previewFixture.frames;frame++) {
          advance();
          if (swapping&&[645,850,1061,1062].includes(frame)) {
            if (frame===645) activeRally=g.special?.kind==='rally';
            if (frame===850) activeFocus=g.special?.kind==='focus'&&g.special.target===0;
            if (frame===1061) activeCast=g.cast>g.t;
            if (frame===1062) activeRelay=g.relay===1;
            const before=JSON.stringify(g), count=batches, cursor=seen;
            pick([645,1061].includes(frame)?'sci-fi':'fantasy');
            untouched&&=before===JSON.stringify(g)&&count===batches&&cursor===seen;
          }
          while (previewFixture.inputs[input]?.[0]===frame) {
            const [, ,move]=previewFixture.inputs[input++];
            if (move==='rally') { render(); checkButtons[0].button.click(); }
            else {
              const code=move==='focus'?'KeyE':move?'KeyW':'KeyQ';
              key(code,'keydown'); key(code,'keyup');
            }
          }
          states.push(JSON.stringify(g));
        }
        return { states, events, untouched, activeCast, activeRelay, activeRally, activeFocus, result:g.result };
      };
      const a=play('fantasy',false), b=play('sci-fi',false), c=play('fantasy',true);
      const live=[b,c].every(run=>run.states.every((state,i)=>state===a.states[i]) &&
        JSON.stringify(run.events)===JSON.stringify(a.events));
      const sequence=a.events.every((e,i)=>e.seq===i+1&&(!i||e.t>=a.events[i-1].t));
      const bossCast=a.events.find(e=>e.type==='cast'&&e.source==='boss');
      const targets=bossCast.targets.join(',')==='tank,support,striker'&&bossCast.until===bossCast.t+3;
      ui.preview.click(); events=[];
      let ignored=true;
      const sameReplay=a.states.every((state,i)=>{
        advance();
        if (i===644) {
          render();
          const before=JSON.stringify(g);
          key('KeyW','keydown'); key('KeyW','keyup');
          key('KeyE','keydown'); key('KeyE','keyup');
          checkButtons[0].button.click();
          ignored=before===JSON.stringify(g);
          pick('sci-fi');
        }
        return JSON.stringify(g)===state;
      });
      const preview=ignored&&sameReplay&&JSON.stringify(events)===JSON.stringify(a.events);
      const replayFinished=ui['preview-state'].textContent;
      ui.preview.click();
      const returned=!reel&&g.t===0&&g.humans===1&&ui.skin.value==='sci-fi';
      present=deliver;
      return {initial,live,untouched:c.untouched,activeCast:c.activeCast,activeRelay:c.activeRelay,
        activeRally:c.activeRally,activeFocus:c.activeFocus,result:c.result,sequence,targets,preview,replayFinished,returned};
    })()`);
    assert.deepEqual(result.initial,{title:'Bellward · Trio relay',skin:'fantasy',appearance:2});
    for (const key of ['live','untouched','activeCast','activeRelay','activeRally','activeFocus','sequence','targets','preview','returned']) {
      assert.equal(result[key],true,key);
    }
    assert.equal(result.replayFinished,'Preview complete · press Retry to replay');
    assert.equal(result.result.won,true);
    assert.equal(result.result.grade,'S');

    const audio=await evaluate(`(async()=>{
      reset(); unlock(); await audio.resume();
      syncGroove();
      const cursor=grooveCursor, playing=sounding.size>0;
      ui.skin.value='fantasy';
      ui.skin.dispatchEvent(new Event('change'));
      const stable=cursor===grooveCursor&&sounding.size>0;
      ui.sound.click();
      present([{seq:1,t:0,source:'boss',targets:[],type:'cast'}]);
      const mute=!soundOn&&effects.size===0&&sounding.size===0&&volume.gain.value===0;
      ui.sound.click(); ui.music.click();
      present([{seq:2,t:0,source:'boss',targets:[],type:'cast'}]);
      const cuesOnly=!musicOn&&sounding.size===0&&effects.size>0;
      return {playing,stable,mute,cuesOnly};
    })()`);
    assert.deepEqual(audio,{playing:true,stable:true,mute:true,cuesOnly:true});

    await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    const reduced=await evaluate(`(()=>{
      reset();
      for (let i=0;i<320;i++) advance();
      render();
      const warning=!ui['cast-meter'].hidden&&ui['cast-tip'].textContent.includes('Interrupt');
      command(0,1);
      return {warning,still:getComputedStyle(ui.portrait).animationName==='none',
        noPop:!ui.arena.querySelector('.pop'),interrupt:ui['cast-name'].textContent.includes('INTERRUPTED')};
    })()`);
    assert.deepEqual(reduced,{warning:true,still:true,noPop:true,interrupt:true});
    assert.ok(requests.some(url=>url.startsWith('file:')));
    assert.deepEqual(requests.filter(url=>/^https?:/.test(url)),[]);
    assert.deepEqual(errors,[]);
  } finally {
    ws?.close();
    chrome.kill();
    await exited.catch(()=>{});
    await rm(profile,{recursive:true,force:true,maxRetries:6,retryDelay:100});
  }
});
