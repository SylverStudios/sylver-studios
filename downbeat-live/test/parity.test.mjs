import assert from "node:assert/strict";
import test from "node:test";
import { rollingRun } from "../../downbeat/tank/rolling/core.mjs";

import { createRun } from "../src/core.ts";
import { TEMPOS } from "../src/data/rules.ts";

const KITS = ["shield", "mace"];
const BOSSES = ["gate", "moth"];
const KEYS = ["q", "w", "e", "r"];

function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d_2b_79_f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** What the old core recorded, in beats. Its armed events carry the landing time in `at`. */
function oldFacts(events, beat) {
  return events.map((event) => {
    const at = event.at / beat;
    switch (event.type) {
      case "bar": {
        return [at, "bar", event.index, event.mode];
      }
      case "armed": {
        return [at, "armed", event.key, event.move, event.offset / beat];
      }
      case "hit": {
        const { index, step, key, move, damage, exact } = event;
        return [at, "hit", index, step, key, move, damage, exact];
      }
      case "miss": {
        return [at, "miss", event.index, event.step];
      }
      case "switch": {
        return [at, "switch", event.index, event.mode];
      }
      case "fill": {
        return [at, "fill", event.index];
      }
      case "impact": {
        return [at, "impact", event.index, event.damage, event.covered];
      }
      case "won":
      case "lost": {
        return [at, event.type];
      }
      default: {
        return [at, "call", event.type, event.index];
      }
    }
  });
}

/** The same facts from the new core. Event types the old core never had are left out. */
function newFacts(events) {
  return events.flatMap((event) => {
    const { beat, bar } = event;
    switch (event.type) {
      case "bar": {
        return [[beat, "bar", bar, event.mode]];
      }
      case "armed": {
        return [[event.lands, "armed", event.key, event.move, event.offset]];
      }
      case "hit": {
        const { step, key, move, damage, grade } = event;
        return [[beat, "hit", bar, step, key, move, damage, grade === "perfect"]];
      }
      case "miss": {
        return [[beat, "miss", bar, event.step]];
      }
      case "switch": {
        return [[beat, "switch", bar, event.stance]];
      }
      case "fill": {
        return [[beat, "fill", bar]];
      }
      case "impact": {
        return [[beat, "impact", bar, event.damage, event.covered]];
      }
      case "call": {
        return [[beat, "call", event.call, bar]];
      }
      case "won":
      case "lost": {
        return [[beat, event.type]];
      }
      default: {
        return [];
      }
    }
  });
}

function same(actual, expected, label) {
  assert.equal(actual.length, expected.length, `${label}: event count`);
  for (const [i, facts] of expected.entries()) {
    for (const [j, want] of facts.entries()) {
      const got = actual[i][j];
      if (typeof want === "number" && typeof got === "number") {
        assert.ok(
          Math.abs(want - got) < 1e-5,
          `${label}: event ${i} ${JSON.stringify(actual[i])} != ${JSON.stringify(facts)}`,
        );
      } else {
        assert.equal(got, want, `${label}: event ${i}`);
      }
    }
  }
}

function part({ tempo, practice, seed, skill }) {
  const roll = random(seed * 7 + tempo);
  const presses = [];
  for (let bar = 0; bar < (practice ? 12 : 16); bar++) {
    for (const step of [0, 1, 1.5, 2, 2.5, 3, 3.5]) {
      if (roll() < 0.3 * (1 - skill)) {
        continue;
      }
      presses.push({
        at: Math.max(-3.9, bar * 4 + step + (roll() - 0.5) * (1 - skill) * 0.9),
        key: KEYS[Math.floor(roll() * (step === 0 ? 4 : 2))],
      });
    }
  }
  return presses.toSorted((a, b) => a.at - b.at);
}

/** One fight in both cores with the same presses. */
function duel(options) {
  const { kit, boss, tempo, practice, seed } = options;
  const label = JSON.stringify(options);
  const old = rollingRun({ kit, boss, tempo, practice, seed });
  const run = createRun({ kit, boss, bpm: tempo, practice, seed });
  const { beat } = old.view().meter;
  let accepted = 0;
  for (const { at, key } of part(options)) {
    const before = old.press(key, at * beat);
    const after = run.press(key, at);
    assert.equal(after, before, `${label}: ${key} at ${at}`);
    accepted += Number(after);
  }
  const end = (practice ? 12 : 16) * 4 + 0.01;
  old.advance(end * beat);
  run.advance(end);
  same(newFacts(run.events), oldFacts(old.events, beat), label);
  const was = old.view();
  const is = run.view();
  assert.deepEqual(
    [is.phase, is.hp.now, is.bossHp.now, is.hits, is.misses, is.stance],
    [was.phase, was.hp, was.bossHp, was.hits, was.misses, was.stance],
    label,
  );
  assert.deepEqual(
    [is.fill.readyBar, is.interrupt.readyBar],
    [was.fillReady, was.breakReady],
    label,
  );
  return { accepted, kinds: run.events.map(({ type }) => type), phase: is.phase };
}

test("the new core plays the same fight as the rolling Tank Study", () => {
  const kinds = new Set();
  const phases = new Set();
  let fights = 0;
  let accepted = 0;
  for (let i = 0; i < 1440; i++) {
    const seed = Math.floor(i / 24);
    const result = duel({
      kit: KITS[i % 2],
      boss: BOSSES[Math.floor(i / 2) % 2],
      tempo: TEMPOS[Math.floor(i / 4) % 3],
      practice: Math.floor(i / 12) % 2 === 1,
      seed,
      skill: (seed % 6) / 5,
    });
    fights++;
    accepted += result.accepted;
    phases.add(result.phase);
    for (const kind of result.kinds) {
      kinds.add(kind);
    }
  }
  assert.equal(fights, 1440);
  assert.ok(accepted > 20_000, `only ${accepted} presses landed`);
  for (const kind of ["hit", "miss", "switch", "fill", "interrupt", "impact", "won", "lost"]) {
    assert.ok(kinds.has(kind), `no fight produced ${kind}`);
  }
  assert.deepEqual(phases, new Set(["lost", "playing", "won"]));
});

test("the timing windows open and close on the same instant", () => {
  for (const tempo of TEMPOS) {
    const { early, late, beat } = rollingRun({ tempo }).view().meter;
    for (const at of [-early - 0.01, -early + 0.01, 0, late - 0.01, late + 0.01]) {
      const old = rollingRun({ tempo });
      const run = createRun({ bpm: tempo });
      assert.equal(run.press("q", at / beat), old.press("q", at), `${tempo} BPM, ${at} ms`);
    }
  }
});
