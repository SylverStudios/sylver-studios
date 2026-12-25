import assert from "node:assert/strict";
import { test } from "node:test";
import { createRun } from "../src/core.ts";
import { RULES } from "../src/data/rules.ts";
import { createTape, losingMoment } from "../src/replay.ts";

const KITS = ["shield", "mace"];
const of = (run, ...types) => run.events.filter(({ type }) => types.includes(type));

const spots = (notes) => notes.map(({ beat, key }) => `${beat} ${key}`);

/** Repeatable numbers for the scripted players. */
function dice(seed) {
  let state = (seed * 2_654_435_761) >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 4_294_967_296;
  };
}

/** Which pads each kind of player leads with on a 1. */
const LEADS = {
  attack: () => ["q"],
  guard: () => ["w"],
  reads({ phrase, crash, warded }, beat) {
    if (crash?.beat === beat && !warded) {
      return ["w"];
    }
    const offered = phrase.light === "tank" && phrase.offer?.beat === beat;
    return offered && (warded || !phrase.crash) ? ["q", "w"] : ["q"];
  },
  greedy: ({ phrase }, beat) =>
    phrase.light === "tank" && phrase.offer?.beat === beat ? ["q", "w"] : ["q"],
};

/** Plays the written notes up to a beat, hitting a share of them. */
function perform(run, { lead = "attack", accuracy = 1, until = 100, seed = 1 } = {}) {
  const roll = dice(seed);
  const done = new Set();
  for (let guard = 0; guard < 2000; guard++) {
    const view = run.view();
    if (view.phase === "won" || view.phase === "lost" || view.beat >= until) {
      break;
    }
    const next = view.bars
      .flatMap(({ notes }) => notes)
      .filter(({ id, state }) => state === "upcoming" && !done.has(id))
      .toSorted((a, b) => a.beat - b.beat)[0];
    if (!next || next.beat > until) {
      run.advance(until);
      break;
    }
    run.advance(next.beat);
    done.add(next.id);
    if (roll() < accuracy) {
      const pads = next.keys.length === 2 ? LEADS[lead](run.view(), next.beat) : [next.key];
      for (const key of pads) {
        run.press(key, next.beat);
      }
    }
  }
  return run;
}
const wins = (count, options, player) =>
  Array.from({ length: count }, (_, seed) =>
    perform(createRun({ ...options, seed }), { ...player, seed }),
  ).filter((run) => run.view().phase === "won").length;

test("the same seed and presses play the same fight", () => {
  const [one, two] = [1, 2].map(
    () => perform(createRun({ seed: 9 }), { lead: "reads", accuracy: 0.8 }).events,
  );
  assert.deepEqual(one, two);
});

test("either pad leads on a 1 and its groove holds until the other leads", () => {
  for (const kit of KITS) {
    const run = createRun({ kit });
    assert.deepEqual(run.view().bars[0].notes[0].keys, ["q", "w"]);
    run.press("w", 0);
    assert.equal(run.view().mode, "guard");
    perform(run, { until: 3.9 });
    run.advance(5);
    assert.equal(run.view().groove, "guard", "a missed 1 keeps the groove");
    run.press("q", 8);
    assert.equal(run.view().mode, "attack");
  }
});

/** What became of the first crash when the tank led the 1 with this pad. */
function answered(lead) {
  const run = perform(createRun({ seed: 3 }), { until: 15.5 });
  if (lead) {
    run.press(lead, 16);
  }
  run.advance(17);
  return of(run, "block", "impact").map(({ type, actor, why }) => why ?? `${type} ${actor}`);
}

test("a crash is stopped by the shield, by the ward, and by nothing else", () => {
  assert.deepEqual(answered("w"), ["block tank"]);
  assert.deepEqual(answered("q"), ["sword"]);
  assert.deepEqual(answered(null), ["missed"]);

  const reasons = new Set();
  for (let seed = 0; seed < 30; seed++) {
    const run = perform(createRun({ seed }), { lead: "greedy" });
    for (const { type, warded, beat } of run.events) {
      if (type === "crash" && warded) {
        assert.ok(of(run, "block").some((e) => e.beat === beat && e.actor === "healer"));
      }
    }
    for (const { why } of of(run, "impact")) {
      reasons.add(why);
    }
  }
  assert.ok(reasons.has("filling"), "a fill without a ward is hit, and says why");
});

test("the ward is up for a full bar before the fill is offered", () => {
  let seen = 0;
  for (let seed = 0; seed < 20; seed++) {
    const run = perform(createRun({ seed }), { lead: "reads" });
    const crashes = of(run, "crash");
    for (const { beat, until } of of(run, "ward")) {
      if (crashes.some((crash) => crash.beat === until)) {
        assert.equal(until - beat, 8);
        seen++;
      }
    }
  }
  assert.ok(seen > 10);
});

function flammed(gapMs) {
  const run = perform(createRun({ seed: 11, bpm: 80 }), { until: 27.5 });
  assert.equal(run.view().phrase.offer?.beat, 28);
  run.press("q", 28);
  run.press("w", 28 + gapMs / 750);
  return run;
}

test("two pads within 80 ms on the offered 1 play a fill; further apart they do not", () => {
  const flam = flammed(75);
  assert.equal(of(flam, "fill").at(-1).actor, "tank");
  assert.equal(flam.view().mode, "fill");
  assert.notEqual(of(flammed(95), "fill").at(-1)?.actor, "tank");
});

test("both pads on a 1 without a fill choose nothing", () => {
  for (const [first, second] of [
    ["q", "w"],
    ["w", "q"],
  ]) {
    for (const early of [0.05, 0, -0.05]) {
      const run = perform(createRun({ seed: 3 }), { until: 15.5 });
      const { groove } = run.view();
      assert.equal(run.press(first, 16 - early), true);
      assert.equal(run.press(second, 16 - early + 0.04), true);
      run.advance(16.4);
      const view = run.view();
      assert.equal(view.groove, groove, "the groove stays");
      assert.deepEqual(view.closed, { q: null, w: null }, "no pad shuts");
      assert.equal(of(run, "choice").length, 1);
      assert.equal(of(run, "impact").length, 1, "the crash is not blocked");
      assert.equal(view.hp.now, RULES.hp - RULES.crash[24]);
      const one = view.bars.find(({ index }) => index === 4);
      assert.equal(one.notes.filter(({ step }) => step === 0).length, 1);
      assert.equal(one.notes[0].state, "hit");
    }
  }
});

test("a boss without health stays down and the band goes to the last phrase", () => {
  const rules = { ...RULES, bossHp: { ...RULES.bossHp, gate: { 24: 600, 12: 300 } } };
  let dropped = 0;
  for (let seed = 0; seed < 24; seed++) {
    const run = perform(createRun({ seed, rules }), { lead: "reads" });
    const [down] = of(run, "reeling");
    const after = run.events.slice(run.events.indexOf(down) + 1);
    const swings = after.filter(({ type }) => ["windup", "crash", "impact"].includes(type));
    // A crash that reached its 1 together with the last hit has already landed.
    assert.ok(swings.every(({ beat }) => beat - down.beat < 0.3));
    const last = after.filter(({ type }) => type === "phrase").at(-1);
    assert.equal(last.index, 5);
    assert.ok(last.beat - down.beat <= 16, "at the next boundary");
    assert.equal(run.events.at(-1).type, "won");
    assert.ok(Math.abs(of(run, "finish")[0].beat - last.beat - 16) < 1e-6);
    const windup = of(run, "windup").at(-1);
    dropped += windup && !of(run, "crash").some(({ beat }) => beat === windup.lands) ? 1 : 0;
  }
  assert.ok(dropped > 0, "one of them was hit out of a windup");
});

test("a wild press shuts only its own pad, for one beat", () => {
  const run = createRun();
  run.press("q", 0);
  assert.equal(run.press("q", 0.5), false);
  assert.deepEqual(run.view().closed, { q: 0.5 + RULES.closed, w: null });
  assert.equal(run.press("w", 1), true);
  run.advance(1.6);
  assert.equal(run.view().closed.q, null);
});

test("notes that hang on the next hand are ghosts, and tapping one it took away shuts no pad", () => {
  let settled = 0;
  for (const kit of KITS) {
    for (const density of [1, 2, 3]) {
      const lead = (key) => {
        const run = perform(createRun({ kit, density, seed: 3 }), { until: 7.9 });
        const bar = () => run.view().bars.find(({ index }) => index === 2);
        const before = bar();
        run.press(key, 8);
        return { run, before, after: bar() };
      };
      const [attack, guard] = [lead("q"), lead("w")];
      const solid = (some) => spots(some.after.notes.filter(({ step }) => step > 0));
      const split = [solid(attack), solid(guard)].flatMap((some, i, both) =>
        some.filter((spot) => !both[1 - i].includes(spot)),
      );
      assert.deepEqual(new Set(spots(attack.before.ghosts)), new Set(split), "only one plays them");
      for (const { run, before, after } of [attack, guard]) {
        assert.deepEqual(after.ghosts, [], "the hand settles them");
        const kept = spots(after.notes);
        for (const ghost of before.ghosts.filter((spot) => !kept.includes(spots([spot])[0]))) {
          const { beat, key } = ghost;
          run.advance(beat);
          const [near] = after.notes.filter(
            (note) => note.key === key && Math.abs(note.beat - beat) <= RULES.windows.early,
          );
          if (!near) {
            assert.equal(run.press(key, beat), false);
            assert.equal(run.view().closed[key], null);
            assert.equal(of(run, "stray").at(-1).until, null);
            settled++;
          }
        }
      }
    }
  }
  assert.ok(settled > 0);
});

test("the first light of someone who has never filled is under the ward", () => {
  for (const boss of ["gate", "moth"]) {
    for (const form of [24, 12]) {
      for (let seed = 0; seed < 12; seed++) {
        const run = createRun({ boss, form, seed, welcome: true });
        while (run.view().phrase.light !== "tank") {
          run.advance(run.view().phrase.end + 0.1);
        }
        run.advance(run.view().phrase.offer.beat);
        assert.equal(run.view().warded, true, `${boss} ${form} ${seed}`);
      }
    }
  }
});

test("nobody plays on beat 4 of a groove's last bar, and both pads are open on the crash", () => {
  for (const kit of KITS) {
    for (const density of [1, 2, 3]) {
      const run = createRun({ kit, density, seed: 3 });
      run.advance(15);
      const { bars } = run.view();
      const last = bars.find(({ index }) => index === 3);
      const parts = [last.notes, ...(last.light === "tank" ? Object.values(last.parts) : [])];
      assert.ok(parts.flat().every(({ step }) => step < 3));
      const one = bars.find(({ index }) => index === 4).notes[0];
      assert.deepEqual([one.beat, one.keys], [16, ["q", "w"]]);
    }
  }
});

test("the last 1 belongs to the band", () => {
  for (const form of [24, 12]) {
    for (const lead of ["reads", "attack"]) {
      for (let seed = 0; seed < 12; seed++) {
        const run = perform(createRun({ form, seed }), { lead });
        const end = run.events.at(-1);
        if (end.type === "lost" && end.why === "fell") {
          continue;
        }
        const finish = of(run, "finish")[0];
        assert.equal(of(run, "gather")[0].beat, finish.beat - 4);
        const closing = run.events.filter(({ beat }) => beat > finish.beat - 4 - 1e-6);
        const boss = closing.filter(({ type }) => ["windup", "crash", "impact"].includes(type));
        assert.deepEqual(boss, []);
        assert.ok(end.type === "won" || end.why === "outlasted");
        assert.ok(Math.abs(end.beat - finish.beat - 0.25) < 0.01);
      }
    }
  }
});

test("a band on fire at the end of the thin phrase earns a two-bar solo", () => {
  const run = perform(createRun({ seed: 11 }), { lead: "reads" });
  const solo = of(run, "fill").find(({ kind }) => kind === "solo");
  assert.equal(solo.until - Math.round(solo.beat), 8);
  assert.equal(run.view().phase, "won");
});

test("reading the fight wins; the chart alone, one hand and mashing do not", () => {
  for (const kit of KITS) {
    assert.ok(wins(12, { kit }, { lead: "reads", accuracy: 0.85 }) >= 10);
    assert.ok(wins(12, { kit }, { lead: "reads", accuracy: 0.7 }) >= 8);
    assert.ok(wins(12, { kit }, { lead: "attack", accuracy: 1 }) <= 2);
    assert.ok(wins(12, { kit }, { lead: "guard", accuracy: 0.85 }) <= 2);
    const run = createRun({ kit });
    for (let beat = 0; beat < 97; beat += 0.27) {
      run.press("q", beat);
      run.press("w", beat + 0.02);
    }
    run.advance(97);
    assert.equal(run.view().phase, "lost");
  }
});

test("the first minute repeats an open crash and nobody can fall", () => {
  const run = createRun({ lesson: true });
  run.advance(200);
  assert.equal(of(run, "windup").length, 12);
  assert.equal(of(run, "fill", "ward", "lost").length, 0);
  assert.equal(run.view().hp.now, RULES.hp);
});

test("a loss is replayed exactly, up to the crash that did it", () => {
  const options = { seed: 5 };
  const run = createRun(options);
  const inputs = [];
  const press = run.press.bind(run);
  run.press = (key, beat) => {
    inputs.push({ key, beat, now: run.view().beat, accepted: true });
    return press(key, beat);
  };
  perform(run, { lead: "attack", accuracy: 0.9 });
  assert.equal(run.view().phase, "lost");
  const clip = losingMoment(run.events);
  assert.deepEqual(clip.coach?.keys, ["w"]);
  const tape = createTape(options, inputs);
  tape.advance(clip.from);
  assert.ok(tape.run.view().hp.now > 0);
  tape.advance(clip.to);
  assert.deepEqual(tape.run.events, run.events);
});
