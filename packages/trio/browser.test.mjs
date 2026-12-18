import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";

test(
  "offline skins preserve the live fight, recorded preview and audio controls",
  { timeout: 30_000 },
  async () => {
    const profile = await mkdtemp(join(tmpdir(), "encounter-chromium-"));
    const chrome = spawn(
      process.env.CHROMIUM_BIN || "chromium",
      [
        "--headless",
        "--no-sandbox",
        "--disable-background-networking",
        "--disable-default-apps",
        "--disable-sync",
        "--remote-debugging-port=0",
        `--user-data-dir=${profile}`,
        "about:blank",
      ],
      { stdio: "ignore" },
    );
    const exited = Promise.race([once(chrome, "exit"), once(chrome, "error")]);
    exited.catch(() => {});
    let ws;
    try {
      let port;
      for (let i = 0; i < 400 && !port; i++) {
        port = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => null);
        if (!port) {
          await Promise.race([
            delay(50),
            exited.then(() => {
              throw new Error("Chromium exited before debugger started");
            }),
          ]);
        }
      }
      assert.ok(port, "Chromium debugger started");
      const [page] = await (
        await fetch(`http://127.0.0.1:${Number.parseInt(port, 10)}/json/list`)
      ).json();
      ws = new WebSocket(page.webSocketDebuggerUrl);
      await once(ws, "open");
      const pending = new Map(),
        errors = [],
        requests = [];
      let id = 0;
      ws.addEventListener("message", ({ data }) => {
        const message = JSON.parse(data);
        if (message.id) {
          const { resolve, reject } = pending.get(message.id);
          pending.delete(message.id);
          if (message.error) {
            reject(new Error(message.error.message));
          } else {
            resolve(message.result);
          }
        }
        if (message.method === "Runtime.exceptionThrown") {
          errors.push(message.params.exceptionDetails);
        }
        if (message.method === "Network.requestWillBeSent") {
          requests.push(message.params.request.url);
        }
      });
      const cdp = (method, params = {}) =>
        new Promise((resolve, reject) => {
          pending.set(++id, { resolve, reject });
          ws.send(JSON.stringify({ id, method, params }));
        });
      const evaluate = async (expression) => {
        const result = await cdp("Runtime.evaluate", {
          expression,
          returnByValue: true,
          userGesture: true,
          awaitPromise: true,
        });
        assert.ok(!result.exceptionDetails, result.exceptionDetails?.exception?.description);
        return result.result.value;
      };
      await Promise.all([cdp("Runtime.enable"), cdp("Page.enable"), cdp("Network.enable")]);
      await cdp("Network.emulateNetworkConditions", {
        offline: true,
        latency: 0,
        downloadThroughput: 0,
        uploadThroughput: 0,
      });
      await cdp("Page.addScriptToEvaluateOnNewDocument", {
        source: "window.requestAnimationFrame=()=>0;",
      });
      await cdp("Page.navigate", { url: new URL("trio.html", import.meta.url).href });
      let ready;
      for (let i = 0; i < 100 && !ready; i++) {
        ready = await evaluate(
          `document.readyState==='complete' && typeof fight!=='undefined' && !!fight`,
        );
        if (!ready) {
          await delay(50);
        }
      }
      assert.ok(ready, "offline artifact initialized");

      const result = await evaluate(`(()=>{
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
          if (swapping && g.phase===1 && ((!activeRally && g.special?.kind==='rally') ||
            (!activeFocus && g.special?.kind==='focus' && g.special.target===0) ||
            (!activeCast && g.cast) || (!activeRelay && g.relay===1))) {
            activeRally ||= g.special?.kind==='rally';
            activeFocus ||= g.special?.kind==='focus' && g.special.target===0;
            activeCast ||= g.cast>g.t;
            activeRelay ||= g.relay===1;
            const before=JSON.stringify(g), count=batches, cursor=seen;
            pick(skin.id==='fantasy'?'sci-fi':'fantasy');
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
        if (g.special?.kind==='rally' && !g.special.checked[0]) {
          render();
          const before=JSON.stringify(g);
          key('KeyW','keydown'); key('KeyW','keyup');
          key('KeyE','keydown'); key('KeyE','keyup');
          checkButtons[0].button.click();
          ignored&&=before===JSON.stringify(g);
          pick('sci-fi');
        }
        return JSON.stringify(g)===state;
      });
      const preview=ignored&&sameReplay&&JSON.stringify(events)===JSON.stringify(a.events);
      const replayFinished=ui['preview-state'].textContent;
      ui.retry.click(); events=[];
      const replayRetry=g.t===0&&ui.beat.dataset.count==='1'&&a.states.every(state=>{
        advance(); return JSON.stringify(g)===state;
      })&&JSON.stringify(events)===JSON.stringify(a.events);
      ui.preview.click();
      const returned=!reel&&g.t===0&&g.humans===1&&ui.skin.value==='sci-fi';
      present=deliver;
      const examples=a.events.some(e=>e.type==='brace'&&e.bonus===4) && a.events.some(e=>e.type==='interrupt') &&
        a.events.some(e=>e.type==='beat-hit') && !a.events.some(e=>['whiff','release'].includes(e.type));
      return {initial,examples,live,untouched:c.untouched,activeCast:c.activeCast,activeRelay:c.activeRelay,
        activeRally:c.activeRally,activeFocus:c.activeFocus,result:c.result,sequence,targets,preview,replayRetry,replayFinished,returned};
    })()`);
      assert.deepEqual(result.initial, {
        title: "Bellward · Trio relay",
        skin: "fantasy",
        appearance: 2,
      });
      for (const key of [
        "examples",
        "live",
        "untouched",
        "activeCast",
        "activeRelay",
        "activeRally",
        "activeFocus",
        "sequence",
        "targets",
        "preview",
        "replayRetry",
        "returned",
      ]) {
        assert.equal(result[key], true, key);
      }
      assert.equal(result.replayFinished, "Preview complete · press Retry to replay");
      assert.equal(result.result.won, true);
      assert.equal(result.result.grade, "S");

      const audio = await evaluate(`(async()=>{
      reset(); unlock(); await audio.resume();
      syncSound(0);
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
      assert.deepEqual(audio, { playing: true, stable: true, mute: true, cuesOnly: true });

      const metronome = await evaluate(`(async()=>{
        reset(5);
        await audio.resume();
        const clicks=[], contactTimes=[], pitches=[];
        const original=tone;
        let schedulingAt=0;
        tone=(notes,type,at,voices)=>{
          if(voices===clicking) {
            clicks.push(schedulingAt+at-audio.currentTime);
            pitches.push(notes[0][0][0]);
          }
          if(voices===seatAudio[0].voices) contactTimes.push(schedulingAt+at-audio.currentTime);
          original(notes,type,at,voices);
        };
        const sync=(t)=>{ schedulingAt=t; syncSound(t); };
        try {
          for(let frame=0;frame<210;frame++) {
            sync(g.t);
            if(frame===104) command(0,0);
            advance();
          }
          const steady=clicks.length===8&&clicks.every((t,i)=>Math.abs(t-i*BEAT)<0.004);
          const independent=!musicOn&&sounding.size===0&&clicking.size>0;
          const accent=pitches[0]===pitches[4]&&pitches[0]>pitches[1]&&pitches.slice(1,4).every(p=>p===pitches[1]);
          const contacts=contactTimes.length===4&&contactTimes.every((t,i)=>Math.abs(t-(4+i)*BEAT)<.004);
          ui['guide-open'].click();
          const before=clicks.length;
          const pausedAt=g.t;
          loop(1000);loop(1100);sync(g.t);
          const paused=g.t===pausedAt&&clicks.length===before&&clicking.size===0&&ui.beat.dataset.pulse==='false';
          ui['guide-close'].click();
          sync(g.t);
          const resumed=clicks.length===before+1&&Math.abs(clicks.at(-1)-3.5)<0.004;
          ui.sound.click();
          const mutedBefore=clicks.length;
          sync(4);
          const muted=clicking.size===0&&clicks.length===mutedBefore;
          ui.sound.click();
          await audio.resume();
          ui.retry.click();
          sync(g.t);
          render();
          const retry=g.t===0&&!musicOn&&Math.abs(clicks.at(-1))<0.004&&ui.beat.dataset.pulse==='true';
          return {steady,accent,contacts,independent,paused,resumed,muted,retry};
        } finally { tone=original; pauseSound(); }
      })()`);
      for (const [key, passed] of Object.entries(metronome)) {
        assert.equal(passed, true, `metronome: ${key}`);
      }

      const stations = await evaluate(`(()=>{
        const lit=()=>({
          rings:floorRings.filter(e=>e.dataset.lit==='true').map(e=>e.dataset.ring).join(''),
          seats:actionVisuals.map(({pad})=>Number(pad.dataset.lit==='true')).join('')
        });
        humans=3; reset(5);
        command(1,1);
        const support=lit();
        command(2,0);
        const shared=lit();
        command(0,0);
        const tank=lit();
        for(let i=0;i<15;i++) advance();
        command(1,1);
        const rejected=lit();
        command(0,0);
        const missed=lit();
        while(!g.lanes[2].lastRelease) advance();
        render();
        const released=lit();
        reset(6);
        const cleared=lit();
        return {support,shared,tank,rejected,missed,released,cleared};
      })()`);
      assert.deepEqual(stations, {
        support: { rings: "3", seats: "010" },
        shared: { rings: "3", seats: "011" },
        tank: { rings: "13", seats: "111" },
        rejected: { rings: "", seats: "000" },
        missed: { rings: "", seats: "000" },
        released: { rings: "13", seats: "101" },
        cleared: { rings: "", seats: "000" },
      });

      const windups = await evaluate(`(()=>{
        const key=(type,repeat=false)=>window.dispatchEvent(new KeyboardEvent(type,{code:'KeyQ',repeat}));
        const log=[]; const deliver=present;
        present=batch=>{ log.push(...batch); deliver(batch); };
        const run=frames=>{ for (let i=0;i<frames;i++) advance(); render(); };
        const count=type=>log.filter(e=>e.type===type&&e.source==='tank').length;
        humans=1; reset(7); log.length=0;
        run(60*12);
        const idle=g.hp===190&&!log.some(e=>e.type==='windup');
        humans=3; reset(7); log.length=0; run(17);
        key('keydown');
        for(let i=0;i<130;i++) { key('keydown',true); run(1); }
        key('keyup');
        const held=count('windup')===1&&count('brace')===1&&count('beat-hit')===0&&g.lanes[0].wind===null;
        run(90);
        const noLoop=count('brace')===1&&count('windup')===1;
        const attempt=(mode)=>{
          reset(7); log.length=0; run(17);
          cards[0].buttons[0].click();
          const {end,contacts}=g.lanes[0].wind;
          for(const {beat} of contacts) {
            if(mode==='missed') {
              while(g.t<beat*BEAT-.16) run(1);
              key('keydown'); key('keyup');
            }
            while(g.t<beat*BEAT-1e-7) run(1);
            if(mode!=='plain') { key('keydown'); key('keyup'); }
          }
          const pending=g.lanes[0].wind.end===end&&count('brace')===0;
          run(31);
          return {pending,event:log.find(e=>e.type==='brace'),count:count('beat-hit')};
        };
        const plain=attempt('plain'), missed=attempt('missed'), perfect=attempt('perfect');
        present=deliver;
        return {idle,held,noLoop,plain,missed,perfect};
      })()`);
      for (const key of ["idle", "held", "noLoop"]) {
        assert.equal(windups[key], true, key);
      }
      assert.deepEqual(windups.plain, windups.missed);
      assert.equal(windups.plain.pending, true);
      assert.equal(windups.perfect.pending, true);
      assert.equal(windups.perfect.count, 4);
      assert.equal(windups.perfect.event.bonus, 4);
      assert.ok(windups.perfect.event.damage >= windups.plain.event.damage + 4);
      assert.equal(windups.perfect.event.t, windups.plain.event.t);

      const press = async (key) => {
        for (const type of ["keyDown", "keyUp"]) {
          await cdp("Input.dispatchKeyEvent", { type, key: key.toLowerCase(), code: `Key${key}` });
        }
      };
      const click = async (selector) => {
        const { x, y } = await evaluate(`(()=>{
        const el=document.querySelector(${JSON.stringify(selector)});
        el.scrollIntoView({block:'center'});
        const box=el.getBoundingClientRect();
        return {x:box.x+box.width/2,y:box.y+box.height/2};
      })()`);
        for (const type of ["mousePressed", "mouseReleased"]) {
          await cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
        }
      };
      await evaluate(`function playUntil(what) {
      for (let frame=0;frame<3600;frame++) {
        if (what()) { render(); return true; }
        if (g.result) break;
        for (let i=0;i<g.humans;i++) {
          if (!g.lanes[i].wind && !(g.lanes[i].recovery?.until>g.t)) command(i,0);
          if (i===0 && g.cast) command(0,1);
          if (i===1 && g.relay===1) command(1,1);
        }
        advance();
      }
      return false;
    }`);
      for (const [count, skinId, width, height] of [
        [1, "fantasy", 1280, 900],
        [2, "sci-fi", 390, 844],
        [2, "sci-fi", 320, 800],
        [3, "fantasy", 1280, 900],
        [3, "sci-fi", 1280, 900],
      ]) {
        await cdp("Emulation.setDeviceMetricsOverride", {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: width < 500,
        });
        await click(`[data-humans="${count}"]`);
        await evaluate(
          `ui.skin.value=${JSON.stringify(skinId)}; ui.skin.dispatchEvent(new Event('change')); reset(421);`,
        );
        await evaluate(`for(let k=0;k<16;k++) advance(); render();`);
        await press("Q");
        if (count > 1) {
          await click(".lane.support .actions .act:first-child");
        }
        if (count === 3) {
          await press("O");
        }
        await evaluate(`while(g.t<.34) advance(); render();`);
        await press("Q");
        assert.equal(await evaluate(`g.basics===0&&g.lanes[0].wind.contacts[0].mark===-1`), true);
        await evaluate(`while(g.t<1-1e-7) advance(); render();`);
        assert.equal(await evaluate(`units[0].cue.textContent`), "◆ Q");
        await press("Q");
        assert.equal(await evaluate(`units[0].cue.textContent`), "+1 DMG");
        assert.equal(
          await evaluate(`units[0].phrase.querySelectorAll('[data-mark=hit]').length`),
          1,
        );
        await evaluate(`while(g.t<1.5-1e-7) advance(); render();`);
        if (count > 1) {
          await click(".lane.support .actions .act:first-child");
          assert.equal(await evaluate(`units[1].cue.textContent`), "+3 HEAL");
        }
        if (count === 3) {
          await press("O");
          assert.equal(await evaluate(`units[2].cue.textContent`), "+2 DMG");
          assert.equal(
            await evaluate(`actionVisuals.slice(1).every(a=>a.pad.dataset.bonus==='true')`),
            true,
          );
        }
        await evaluate(`window.scrollTo(0,0);`);

        assert.ok(await evaluate(`playUntil(()=>g.special?.kind==='rally')`));
        const ward = await evaluate(`(()=>{
        const box=ui['enemy-tell'].getBoundingClientRect();
        return {name:ui['tell-title'].textContent,shape:ui['tell-mark'].textContent,prompt:ui['tell-prompt'].textContent,
          value:Number(ui['tell-meter'].style.getPropertyValue('--value')),
          underBoss:ui['enemy-tell'].closest('.scope')!==null,
          clear:units.every(u=>{
            const r=u.body.getBoundingClientRect();
            return r.left>=box.right||r.right<=box.left||r.top>=box.bottom||r.bottom<=box.top;
          }),
          buttons:cards.filter(c=>!c.el.hidden&&!c.response.hidden).map(c=>c.response.querySelector('kbd').textContent)};
      })()`);
        assert.equal(ward.underBoss, true);
        assert.ok(ward.clear, `${width}: ward tell clears the fighters`);
        assert.equal(ward.shape, "◇");
        assert.match(ward.prompt, /WARD · Check in 0\/3/);
        assert.deepEqual(ward.buttons, ["A", "H", "L"].slice(0, count));
        if (width < 500) {
          assert.ok(
            await evaluate(
              `ui.lanes.getBoundingClientRect().bottom<=ui.mechanic.getBoundingClientRect().top`,
            ),
          );
        }
        await press("A");
        await press("A");
        assert.equal(await evaluate(`g.special.checked.filter(Boolean).length`), 1);
        if (count > 1) {
          await click(".lane.support .response");
        }
        if (count === 3) {
          await press("L");
        }
        if (count < 3) {
          assert.ok(
            (await evaluate(
              `(()=>{ for (let i=0;i<22;i++) advance(); render(); return Number(ui['tell-meter'].style.getPropertyValue('--value')); })()`,
            )) < ward.value,
          );
        }
        assert.ok(await evaluate(`playUntil(()=>g.special?.kind==='focus')`));
        assert.equal(await evaluate(`g.rallies`), 1);
        assert.equal(await evaluate(`ui['tell-mark'].textContent`), "◎");
        const aimedAt = async () =>
          evaluate(`(()=>{
            render();
            const field=ui.firefield.getBoundingClientRect();
            const source=ui.portrait.getBoundingClientRect();
            const target=units[g.special.target].body.getBoundingClientRect();
            const close=(attr,value)=>Math.abs(Number(focusLine.getAttribute(attr))-value)<1;
            return !ui['focus-path'].hasAttribute('hidden')&&close('x1',source.left+source.width/2-field.left)
              &&close('y1',source.top+source.height*.53-field.top)&&close('x2',target.left+target.width/2-field.left)
              &&close('y2',target.top+target.height*.53-field.top);
          })()`);
        assert.equal(
          await aimedAt(),
          true,
          `${width}: focus aim starts at boss and ends at target`,
        );
        await click(".lane.tank .response");
        assert.equal(await evaluate(`g.special.target`), 0);
        assert.equal(await aimedAt(), true, `${width}: Taunt redirects arena arrow to tank`);
        assert.ok(await evaluate(`playUntil(()=>g.phase===1&&g.cast)`));
        assert.equal(await evaluate(`ui['tell-mark'].textContent`), "!");
        assert.notEqual(await evaluate(`ui['tell-title'].textContent`), ward.name);
        assert.match(await evaluate(`ui['tell-prompt'].textContent`), /INTERRUPT.*\[W\]/);
        assert.equal(
          await evaluate(`cards[0].buttons[1].querySelector('small').textContent`),
          "Interrupt now",
        );
        const beforeCast = await evaluate(
          `Number(ui['tell-meter'].style.getPropertyValue('--value'))`,
        );
        assert.ok(
          await evaluate(`(()=>{
        for (let i=0;i<160 && g.cast;i++) {
          const stage=laneStatus(g,0)[0];
          if (stage==='contact') { render(); return true; }
          if (stage==='ready') command(0,0);
          advance();
        }
        return false;
      })()`),
          "flash is reachable while the cast is still active",
        );
        assert.ok(
          (await evaluate(`Number(ui['tell-meter'].style.getPropertyValue('--value'))`)) <=
            beforeCast,
        );
        const deadline = await evaluate(`g.lanes[0].wind.end`);
        const basics = await evaluate(`g.basics`);
        if (count === 2) {
          await click(".lane.tank .actions .act:nth-child(2)");
        } else {
          await press("W");
        }
        assert.equal(
          await evaluate(
            `g.cast===0 && g.relay===1 && g.basics===${basics} && !g.lanes[0].wind && g.lanes[0].recovery.until===${deadline}`,
          ),
          true,
        );
        await press("Q");
        assert.equal(await evaluate(`units[0].cue.textContent`), "‖ RECOVER");
      }

      for (const [width, height] of [
        [1280, 800],
        [768, 900],
        [390, 844],
        [320, 720],
      ]) {
        await cdp("Emulation.setDeviceMetricsOverride", {
          width,
          height,
          deviceScaleFactor: 1,
          mobile: width < 500,
        });
        const layout = await evaluate(`(()=>{
        humans=3; reset(5); for (let i=0;i<30;i++) advance(); command(0,0); command(1,0); command(2,0);
        for (let i=0;i<50;i++) advance(); render();
        const boxes=units.map(u=>u.el.querySelector('.rig').getBoundingClientRect());
        const vitals=units.map(u=>u.el.querySelector('.vitals').getBoundingClientRect());
        const tags=units.map(u=>u.badge.textContent+':'+getComputedStyle(u.el.querySelector('.seat-tag i'),null).clipPath+':'+getComputedStyle(u.el.querySelector('.seat-tag i')).borderRadius);
        const pads=[...floor.querySelectorAll('.station')];
        const pad=actionVisuals.map(({pad})=>pad.getBoundingClientRect());
        const cx=(r)=>(r.left+r.right)/2;
        const cy=(r)=>(r.top+r.bottom)/2;
        const overlap=boxes.some((a,i)=>boxes.slice(i+1).some(b=>Math.hypot(cx(a)-cx(b),cy(a)-cy(b))<(a.width+b.width)*.46));
        const center=floor.querySelector('.enemy-pad').getBoundingClientRect();
        const boss=ui.portrait.getBoundingClientRect();
        const feet=boxes.every((r,i)=>Math.abs(cx(r)-cx(pad[i]))<1&&Math.abs(r.top+0.84*r.height-cy(pad[i]))<1);
        const formation=Math.abs(cx(center)-cx(boss))<1&&cy(pad[0])>cy(center)&&cx(pad[1])<cx(center)&&cx(pad[2])>cx(center)
          &&pad[0].top>pad[2].top&&pads.length===12&&floor.querySelectorAll('.station[data-ring="2"][data-occupant]').length===0;
        const contained=vitals.every(r=>r.left>=ui.arena.getBoundingClientRect().left&&r.right<=ui.arena.getBoundingClientRect().right&&r.bottom<ui.cast.getBoundingClientRect().top);
        return {overflow:document.documentElement.scrollWidth>innerWidth,overlap,tags,feet,formation,contained};
      })()`);
        assert.equal(layout.overflow, false, `${width}: horizontal overflow`);
        assert.equal(layout.overlap, false, `${width}: fighters overlap`);
        assert.equal(layout.feet, true, `${width}: fighters stand on projected stations`);
        assert.equal(layout.formation, true, `${width}: boss and fixed ring formation`);
        assert.equal(layout.contained, true, `${width}: vitals clear the floor HUD`);
        assert.deepEqual(
          layout.tags.map((t) => t.split(":")[0]),
          ["P1", "P2", "P3"],
        );
        assert.equal(new Set(layout.tags).size, 3, "seat shapes differ");
        assert.equal(
          await evaluate(`(()=>{
            reset(20);
            for(let n=0;n<300&&g.nextPulse-g.t>.17;n++) advance();
            render();
            const field=ui.firefield.getBoundingClientRect();
            const enemy=ui.portrait.getBoundingClientRect();
            const {el,lines,pellets}=barrages[0];
            return !el.hidden&&lines.every((line,i)=>{
              const target=units[i].body.getBoundingClientRect();
              const reads=(name,value)=>Math.abs(Number(line.getAttribute(name))-value)<1;
              return !pellets[i].hidden&&reads('x1',enemy.left+enemy.width/2-field.left)
                &&reads('y1',enemy.top+enemy.height*.53-field.top)
                &&reads('x2',target.left+target.width/2-field.left)
                &&reads('y2',target.top+target.height*.53-field.top);
            });
          })()`),
          true,
          `${width}: projectile trails start at the enemy and land on fighters`,
        );
      }
      await cdp("Emulation.clearDeviceMetricsOverride");

      await cdp("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value: "reduce" }],
      });
      const reduced = await evaluate(`(()=>{
      reset();
      for (let i=0;i<320;i++) advance();
      render();
      const warning=!ui['enemy-tell'].hidden&&ui['tell-prompt'].textContent.includes('INTERRUPT')&&!ui['cast-meter'].hidden;
      command(0,1);
      return {warning,still:getComputedStyle(ui.portrait).animationName==='none',
        noPop:!ui.arena.querySelector('.pop'),interrupt:ui['cast-name'].textContent.includes('INTERRUPTED'),
        beatStill:ui.beat.dataset.pulse==='false',
        calmRing:floorRings[0].dataset.lit==='true'&&getComputedStyle(floorRings[0]).filter==='none'};
    })()`);
      assert.deepEqual(reduced, {
        warning: true,
        still: true,
        noPop: true,
        interrupt: true,
        beatStill: true,
        calmRing: true,
      });
      const calm = await evaluate(`(()=>{
      reset(3); command(0,0);
      while (laneStatus(g,0)[0]!=='contact') advance();
      render();
      const flash=units[0].el.querySelector('.flash');
      return {anim:getComputedStyle(flash).animationName,shown:getComputedStyle(flash).opacity==='1',
        outline:getComputedStyle(units[0].el.querySelector('.rig')).outlineStyle,cue:getComputedStyle(units[0].cue).display};
    })()`);
      assert.deepEqual(calm, { anim: "none", shown: true, outline: "solid", cue: "block" });
      await evaluate(`reset(3); for(let i=0;i<17;i++) advance();`);
      await press("Q");
      await evaluate(`while(g.t<.5-1e-7) advance(); render();`);
      await press("Q");
      assert.equal(await evaluate(`getComputedStyle(units[0].fighter).animationName`), "none");
      assert.equal(await evaluate(`units[0].cue.textContent`), "+1 DMG");
      assert.equal(await evaluate(`beatTraces.every(e=>e.hasAttribute('hidden'))`), true);
      assert.ok(requests.some((url) => url.startsWith("file:")));
      assert.deepEqual(
        requests.filter((url) => /^https?:/.test(url)),
        [],
      );
      assert.deepEqual(errors, []);
    } finally {
      ws?.close();
      chrome.kill();
      await exited.catch(() => {});
      await rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
    }
  },
);
