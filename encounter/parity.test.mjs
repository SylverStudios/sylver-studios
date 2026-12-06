import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import vm from 'node:vm';
import test from 'node:test';

const upstream = execFileSync('git', ['show', '013220f:trio.html'], { encoding: 'utf8' });
const markup = upstream;
const script = markup.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(script, 'verified upstream script exists');

function upstreamGame(humans) {
  const elements = new Map();
  const element = () => ({
    dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} },
    append() {}, addEventListener() {}, setAttribute() {}, removeAttribute() {}, remove() {},
    contains() { return false; }, closest() { return null; }, matches() { return false; },
    get hidden() { return false; }, set hidden(_) {}, get open() { return false; },
    get textContent() { return ''; }, set textContent(_) {}, get innerHTML() { return ''; }, set innerHTML(_) {},
    querySelector() { return element(); }, querySelectorAll() { return []; },
    replaceChildren() {}, focus() {}, showModal() {}, close() {},
    getAttribute() { return null; }, getBoundingClientRect() { return { width: 1, height: 1 }; }
  });
  const document = {
    hidden: false, createElement: element, addEventListener() {},
    querySelectorAll(selector) {
      if (selector === '[id]') return [...markup.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => document.getElementById(id));
      if (selector === '[data-step]') return [];
      if (selector === '[data-humans]') return [];
      return [];
    },
    getElementById(id) { if (!elements.has(id)) elements.set(id, Object.assign(element(), { id })); return elements.get(id); }
  };
  const window = { addEventListener() {}, matchMedia: () => ({ matches: true }) };
  const context = vm.createContext({
    document, window, console, Math, Map, Set, requestAnimationFrame() {},
    performance: { now: () => 0 }, AudioContext: undefined
  });
  const bridge = `;globalThis.replay={get g(){return g},get humans(){return humans},tick,act};`;
  vm.runInContext(script.replace('let g, humans=1,', `let g, humans=${humans},`) + bridge, context);
  return context.replay;
}

const coreSource = readFileSync(new URL('./core.js', import.meta.url), 'utf8');
const fixture = JSON.parse(readFileSync(new URL('./fixtures/preview.json', import.meta.url),'utf8'));
function coreGame(humans, seed) {
  const context = vm.createContext({ structuredClone, Math, console });
  vm.runInContext(`${coreSource}\nglobalThis.createEncounter=createEncounter;`, context);
  return context.createEncounter({ humans, seed });
}

function normalized(game, upstreamMode = false) {
  const s = upstreamMode ? game.g : game.snapshot();
  const out = structuredClone(s);
  if (upstreamMode) out.humans = game.humans;
  for (const lane of out.lanes) {
    if (upstreamMode) {
      lane.fault=lane.fault.startsWith('Early miss')?'miss':lane.fault?'early':null;
      if (!lane.fault) lane.faultUntil=0;
    } else {
      lane.faultUntil=lane.fault?lane.fault.t+(lane.fault.type==='miss'?.75:.85):0;
      lane.fault=lane.fault?.type ?? null;
      lane.hitUntil=lane.lastHit?lane.lastHit.t+.42:0;
      lane.hitAmount=lane.lastHit?.damage ?? 0;
      delete lane.lastHit;
    }
  }
  if (out.result) out.result = { won: out.result.won, grade: out.result.grade };
  return out;
}

const fields = [
  'humans','t', 'phase', 'started', 'hp', 'nextCast', 'nextPulse', 'cast', 'warned', 'relay',
  'relayUntil', 'botWait', 'interlude', 'result', 'flow', 'flowTotal', 'flowTime',
  'hits', 'interrupts', 'chains', 'drillChains', 'early', 'misses', 'lanes'
];

function compare(upstreamContext, core, label) {
  const a = normalized(upstreamContext, true);
  const b = normalized(core);
  for (const field of fields) assert.deepEqual(b[field], a[field], `${label}: ${field}`);
}

test('the drill and the transition to the boss match upstream combat', () => {
  const scenarios = [
    { name: 'idle', humans: 1, frames: 6000, inputs:[], verify:g=>assert.equal(g.phase,1) },
    { name: 'two people', humans: 2, frames: 1000, inputs:[[315,0,1],[350,1,1]], verify:g=>assert.ok(g.drillChains) },
    { name: 'three people', humans: 3, frames: 1000, inputs:[[315,0,1],[350,1,1],[380,2,0]], verify:g=>assert.ok(g.drillChains) },
    { name: 'charge miss and clean early', humans: 3, frames: 450, inputs:[[6,0,0],[6,1,0],[60,0,0],[135,1,0]], verify:g=>{
      assert.equal(g.misses,1);
      assert.equal(g.early,1);
    } },
    { name: 'solo fixture drill', ...fixture, verify:g=>assert.equal(g.drillChains,1) }
  ];
  for (const scenario of scenarios) {
    const original = upstreamGame(scenario.humans);
    const core = coreGame(scenario.humans);
    let at=0;
    compare(original,core,`${scenario.name} initial`);
    for (let frame=1;frame<=scenario.frames;frame++) {
      original.tick(1/60);
      core.tick(1/60);
      if (original.g.phase===1) {
        const a=normalized(original,true), b=normalized(core);
        for (const field of fields.filter(k=>!['nextCast','nextPulse'].includes(k))) {
          assert.deepEqual(b[field],a[field],`${scenario.name} boss transition: ${field}`);
        }
        break;
      }
      while (scenario.inputs[at]?.[0]===frame) {
        const [, lane, move]=scenario.inputs[at++];
        assert.equal(core.act(lane,move),original.act(lane,move,false));
      }
      compare(original, core, `${scenario.name} frame ${frame}`);
    }
    scenario.verify(core.snapshot());
  }
});

function until(run, condition, frames=4200) {
  for (let i=0;i<frames;i++) {
    const state=run.snapshot();
    if (condition(state)) return state;
    assert.equal(state.result,null,'encounter ended before the expected step');
    run.tick(1/60);
  }
  assert.fail('expected step did not occur');
}

function firstRally(humans, seed) {
  const run=coreGame(humans,seed);
  until(run,g=>g.cast);
  assert.ok(run.act(0,1));
  if (humans>=2) assert.ok(run.act(1,1));
  if (humans===3) assert.ok(run.act(2,0));
  until(run,g=>g.special?.kind==='rally');
  run.drain();
  return run;
}

test('rally is once per seat; only bots stagger and partial or missed rolls are recoverable', () => {
  const solo=firstRally(1,421);
  const open=solo.snapshot();
  const offsets=open.special.botAt.slice(1).map(t=>t-open.t);
  assert.equal(open.special.botAt[0],null);
  assert.ok(offsets[0]>=.65 && offsets[0]<=.99);
  assert.ok(offsets[1]>=1.25 && offsets[1]<=1.59);
  assert.notDeepEqual(firstRally(1,33).snapshot().special.botAt,open.special.botAt);
  assert.equal(solo.respond('rally',1),false);
  assert.equal(solo.respond('rally',0),true);
  assert.equal(solo.respond('rally',0),false);
  const done=until(solo,g=>g.rallies===1);
  assert.deepEqual(done.lanes.map(l=>l.hp),[136,108,108]);
  const checked=solo.drain().filter(e=>e.type==='rally-check');
  assert.deepEqual(Array.from(checked,e=>e.source),['tank','support','striker']);
  assert.ok(checked[2].t>checked[1].t && checked[1].t>open.t);
  assert.equal(done.specialResult.flow,22);

  for (const [humans,humanCheck,count] of [[2,1,2],[3,null,0]]) {
    const run=firstRally(humans);
    if (humanCheck!==null) assert.ok(run.respond('rally',humanCheck));
    const partial=until(run,g=>g.specialResult?.kind==='rally');
    assert.equal(partial.specialResult.count,count);
    assert.equal(partial.specialResult.flow,count*5);
    assert.equal(run.respond('rally',0),false,'deadline passed');
    until(run,g=>g.special?.kind==='focus');
  }
});

test('focused strike damages only the announced or redirected target and leaves room for the relay', () => {
  for (const redirect of [true,false]) {
    const run=firstRally(3);
    for (const i of [0,1,2]) assert.ok(run.respond('rally',i));
    const focus=until(run,g=>g.special?.kind==='focus');
    assert.equal(focus.special.target,1);
    assert.equal(focus.cast||focus.relay,0);
    assert.equal(run.respond('focus',1),false);
    if (redirect) {
      assert.ok(run.respond('focus',0));
      assert.equal(run.respond('focus',0),false);
    }
    const after=until(run,g=>g.specialResult?.kind==='focus');
    assert.deepEqual(after.lanes.map((l,i)=>focus.lanes[i].hp-l.hp),redirect?[34,0,0]:[0,48,0]);
    const events=run.drain();
    assert.deepEqual(Array.from(events.find(e=>e.type==='focus').targets),['support']);
    assert.deepEqual(Array.from(events.find(e=>e.type==='focus-result').targets),[redirect?'tank':'support']);
    assert.equal(after.redirects,Number(redirect));
    until(run,g=>g.cast);
    assert.ok(run.act(0,1));
    assert.ok(run.act(1,1));
    assert.ok(run.act(2,0));
    assert.equal(run.snapshot().chains,1);
  }
});

test('a strike already aimed at Tank needs no Taunt', () => {
  const run=firstRally(3);
  const focus=until(run,g=>{
    if (g.cast && g.lanes[0].utility<=g.t) assert.ok(run.act(0,1));
    if (g.special?.kind==='rally' && !g.special.checked[0]) assert.ok(run.respond('rally',0));
    return g.special?.kind==='focus' && g.special.original===0;
  });
  assert.equal(run.respond('focus',0),false);
  const after=until(run,g=>g.specialResult?.kind==='focus');
  assert.equal(focus.lanes[0].hp-after.lanes[0].hp,34);
  assert.equal(after.redirects,0);
});
