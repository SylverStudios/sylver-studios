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
function coreGame(humans) {
  const context = vm.createContext({ structuredClone, Math, console });
  vm.runInContext(`${coreSource}\nglobalThis.createEncounter=createEncounter;`, context);
  return context.createEncounter({ humans });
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

test('encounter core matches upstream combat replay', () => {
  const scenarios = [
    { name: 'idle', humans: 1, frames: 6000, inputs:[], verify:g=>assert.equal(g.result.won,false) },
    { name: 'two people', humans: 2, frames: 1000, inputs:[[315,0,1],[350,1,1]], verify:g=>assert.ok(g.drillChains) },
    { name: 'three people', humans: 3, frames: 1000, inputs:[[315,0,1],[350,1,1],[380,2,0]], verify:g=>assert.ok(g.drillChains) },
    { name: 'charge miss and clean early', humans: 3, frames: 450, inputs:[[6,0,0],[6,1,0],[60,0,0],[135,1,0]], verify:g=>{
      assert.equal(g.misses,1);
      assert.equal(g.early,1);
    } },
    { name: 'solo fixture victory', ...fixture, verify:g=>{
      assert.equal(g.result.grade,'S');
      assert.equal(g.hits,0);
      assert.equal(g.chains,2);
    } }
  ];
  for (const scenario of scenarios) {
    const original = upstreamGame(scenario.humans);
    const core = coreGame(scenario.humans);
    let at=0;
    compare(original,core,`${scenario.name} initial`);
    for (let frame=1;frame<=scenario.frames;frame++) {
      original.tick(1/60);
      core.tick(1/60);
      while (scenario.inputs[at]?.[0]===frame) {
        const [, lane, move]=scenario.inputs[at++];
        assert.equal(core.act(lane,move),original.act(lane,move,false));
      }
      compare(original, core, `${scenario.name} frame ${frame}`);
    }
    scenario.verify(core.snapshot());
  }
});
