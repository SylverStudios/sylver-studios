import assert from "node:assert/strict";
import { test } from "node:test";
import { createRun } from "../src/core.ts";
import { barOf, notesOf, WEAPON_SETS } from "../src/data/combos.ts";
import { RULES, TEMPOS } from "../src/data/rules.ts";
import { createTape, losingMoment } from "../src/replay.ts";
import { dice, perform, wins } from "./players.mjs";

const KITS = ["shield", "mace"];
const of = (run, ...types) => run.events.filter(({ type }) => types.includes(type));
const barAt = (run, index) => run.view().bars.find((bar) => bar.index === index);
const spots = (notes) => notes.map(({ step, key }) => `${step} ${key}`);
const written = (kit, id) => spots(notesOf(WEAPON_SETS[kit][id]));
/** A player who defends every other bar without looking. */
const alternate = (_, bar) => (bar.index % 2 ? "defence" : "offence");

/** Plays one bar of a combo exactly as written, lifting guard when its tail ends. */
function play(run, combo, index, { skip = () => false } = {}) {
  const { kit } = run.view();
  const moves = [];
  for (const [i, note] of barOf(WEAPON_SETS[kit][combo], 0).entries()) {
    if (!skip(note, i)) {
      moves.push({ at: index * 4 + note.step, key: note.key, down: true });
      if (note.hold) {
        moves.push({ at: index * 4 + note.step + note.hold, key: note.key, down: false });
      }
    }
  }
  for (const { at, key, down } of moves.toSorted((a, b) => a.at - b.at)) {
    if (down) {
      run.press(key, at);
    } else {
      run.release(key, at);
    }
  }
  run.advance(index * 4 + 3.9);
}

/** A press made at 1.05 that is only handed over once the song is at 1.5. */
function handedLate(options) {
  const run = createRun(options);
  run.press("light", 0);
  run.advance(1.5);
  return { accepted: run.press("light", 1.05), run };
}

test("the same seed and inputs play the same fight", () => {
  const [one, two] = [1, 2].map(
    () => perform(createRun({ seed: 9 }), { pick: "reads", accuracy: 0.8 }).events,
  );
  assert.deepEqual(one, two);
});

test("a press handed over late is judged by when it was made", () => {
  assert.equal(handedLate().accepted, false, "without the wait the note is already gone");
  const waited = handedLate({ lag: 0.34 });
  assert.equal(waited.accepted, true);
  assert.equal(of(waited.run, "miss").filter(({ actor }) => actor === "tank").length, 0);
  assert.equal(of(waited.run, "armed").at(-1).grade, "perfect");
  const absent = createRun({ lag: 0.34 });
  absent.press("light", 0);
  absent.advance(1.7);
  assert.equal(of(absent, "miss").filter(({ actor }) => actor === "tank").length, 1);
});

test("a single bang is kept, and a second one anywhere makes the stack", () => {
  const run = createRun();
  play(run, "defence", 0, { skip: (_, i) => i > 1 });
  assert.deepEqual([run.view().stacks.now, run.view().stacks.spare], [0, true]);
  play(run, "defence", 1, { skip: (_, i) => i > 1 });
  assert.deepEqual([run.view().stacks.now, run.view().stacks.spare], [1, false]);
  play(run, "defence", 2);
  assert.deepEqual([run.view().stacks.now, run.view().stacks.spare], [2, false], "one a bar");
});

test("the combos are the ones on the card", () => {
  assert.deepEqual(written("shield", "offence"), ["0 light", "1 light", "2 light", "3 heavy"]);
  assert.deepEqual(written("shield", "defence"), [
    "0 guard",
    "1 light",
    "2 guard",
    "3 light",
    "3.5 light",
  ]);
  for (const kit of KITS) {
    const { offence, defence, solo } = WEAPON_SETS[kit];
    assert.deepEqual([offence.key, defence.key, solo.key], ["light", "guard", "heavy"]);
    assert.equal(solo.bars, 2);
    assert.deepEqual(spots(barOf(solo, 1)), spots(barOf(offence, 0)), "a solo ends in offence");
  }
});

test("the first press on a 1 picks the combo, and only then are its notes written", () => {
  for (const [key, combo] of [
    ["light", "offence"],
    ["guard", "defence"],
  ]) {
    const run = createRun();
    const before = barAt(run, 0);
    assert.equal(before.chosen, false);
    assert.deepEqual(before.notes, []);
    assert.deepEqual(
      before.openings.map(({ key: opening, ready }) => [opening, ready]),
      [
        ["light", true],
        ["guard", true],
        ["heavy", false],
      ],
    );
    assert.equal(run.press(key, 0), true);
    const after = barAt(run, 0);
    assert.equal(after.combo, combo);
    assert.equal(after.notes.length, barOf(WEAPON_SETS.shield[combo], 0).length);
    assert.equal(barAt(run, 1).combo, combo, "the next bar leans to it");
    assert.equal(barAt(run, 1).chosen, false);
  }
});

test("a missed 1 loses that note, and the bar plays as the last combo", () => {
  const run = createRun();
  play(run, "defence", 0);
  run.advance(4.3);
  const bar = barAt(run, 1);
  assert.equal(bar.combo, "defence");
  assert.equal(bar.chosen, true);
  assert.equal(bar.notes[0].state, "miss");
  assert.ok(bar.notes.slice(1).every(({ state }) => state === "upcoming"));
  run.press("guard", 5);
  run.press("light", 5);
  assert.equal(barAt(run, 1).notes[1].state === "miss", false, "the rest of the bar is there");
});

test("a bang needs the shield up, and a bare one costs nothing", () => {
  const run = createRun();
  run.press("guard", 0);
  run.release("guard", 0.6);
  assert.equal(run.press("light", 1), false);
  assert.equal(of(run, "stray").at(-1).reason, "unguarded");
  assert.equal(run.view().closed.light, null);
  run.press("guard", 1.05);
  assert.equal(run.press("light", 1.1), true, "raised in time, the note is still there");
});

test("holding guard down is not a fresh hold", () => {
  const run = createRun();
  run.press("guard", 0);
  run.press("light", 1);
  run.press("light", 3);
  run.press("light", 3.5);
  run.advance(3.9);
  const { notes } = barAt(run, 0);
  assert.deepEqual(
    notes.map(({ state }) => state),
    ["hit", "hit", "miss", "hit", "hit"],
  );
  assert.equal(of(run, "clean").length, 0);
  assert.equal(run.view().stacks.now, 1, "the bangs still count");
});

test("two bangs of a defence bar earn a stack, three is the most, and each lasts eight bars", () => {
  for (const kit of KITS) {
    const run = createRun({ kit, lesson: true, rules: { ...RULES, soloNeed: 99 } });
    play(run, "defence", 0, { skip: (_, i) => i === 1 });
    assert.equal(run.view().stacks.now, 1, "two of three bangs");
    play(run, "defence", 1);
    play(run, "defence", 2);
    assert.equal(run.view().stacks.now, 3);
    play(run, "defence", 3);
    assert.equal(run.view().stacks.now, 3);
  }
  const run = createRun({ boss: "gate", seed: 1, rules: { ...RULES, pip: 0 } });
  play(run, "defence", 4);
  assert.equal(run.view().stacks.now, 1);
  for (let index = 5; index < 8; index++) {
    play(run, "offence", index);
  }
  run.advance(48);
  assert.equal(run.view().stacks.now, 0, "spent or faded");
});

/** A lesson has a one-pip crash on every phrase. */
test("a crash spends stacks and only what they cannot stop gets through", () => {
  const stopped = createRun({ lesson: true });
  play(stopped, "defence", 0);
  stopped.advance(16.5);
  assert.deepEqual(
    of(stopped, "block", "impact").map(({ type, actor }) => [type, actor]),
    [["block", "tank"]],
  );
  assert.equal(stopped.view().stacks.now, 0);
  const open = createRun({ lesson: true });
  open.advance(16.5);
  assert.deepEqual(
    of(open, "impact").map(({ pips }) => pips),
    [1],
  );
});

test("the healer's dome stops a crash without spending a stack", () => {
  let seen = 0;
  for (let seed = 0; seed < 20; seed++) {
    const run = perform(createRun({ seed }), { pick: "reads" });
    for (const event of of(run, "crash").filter(({ warded }) => warded)) {
      const after = run.events.slice(event.seq + 1, event.seq + 3);
      assert.equal(after[0].type, "block");
      assert.equal(after[0].actor, "healer");
      assert.ok(!after.some(({ type }) => type === "stack"));
      seen++;
    }
  }
  assert.ok(seen > 4);
});

test("a solo is earned by clean combos, stays ready, and fills two bars", () => {
  const run = createRun({ lesson: true });
  for (let index = 0; index < 4; index++) {
    assert.equal(run.view().solo.ready, false);
    play(run, "offence", index);
  }
  assert.equal(run.view().solo.ready, true);
  play(run, "offence", 4);
  assert.equal(run.view().solo.ready, true, "until used");
  run.press("heavy", 20);
  assert.equal(barAt(run, 5).combo, "solo");
  assert.equal(barAt(run, 6).combo, "solo");
  assert.equal(barAt(run, 6).chosen, true);
  assert.equal(run.view().solo.ready, false);
});

test("a heavy on a 1 before the solo is ready is a wild press", () => {
  const run = createRun();
  assert.equal(run.press("heavy", 0), false);
  assert.equal(run.view().closed.heavy, RULES.closed);
});

test("a stack stops its pip whatever the tank is playing, a solo too", () => {
  const rules = { ...RULES, soloNeed: 0 };
  const run = createRun({ lesson: true, rules });
  play(run, "defence", 0);
  play(run, "offence", 1);
  play(run, "offence", 2);
  run.press("heavy", 12);
  run.advance(17);
  assert.deepEqual(
    of(run, "crash", "block", "impact").map(({ type }) => type),
    ["crash", "block"],
  );
  assert.equal(run.view().stacks.now, 0);
});

test("the archer's support makes the tank hit harder", () => {
  const run = createRun({ lesson: true });
  for (let index = 0; index < 4; index++) {
    play(run, "offence", index);
  }
  const tank = of(run, "hit").filter(({ actor }) => actor === "tank");
  const boosted = tank.filter(({ boosted }) => boosted);
  assert.ok(boosted.length > 0 && boosted.length < tank.length);
  const plain = tank.find(({ boosted }) => !boosted);
  assert.ok(Math.abs(boosted[0].damage - plain.damage * RULES.support) < 1e-9);
});

test("a boss without health stays down and the band goes to the last phrase", () => {
  const rules = { ...RULES, bossHp: { ...RULES.bossHp, gate: { 24: 500, 12: 300 } } };
  for (let seed = 0; seed < 12; seed++) {
    const run = perform(createRun({ seed, rules }), { pick: "reads" });
    const [down] = of(run, "reeling");
    const after = run.events.slice(run.events.indexOf(down) + 1);
    const swings = after.filter(({ type }) => ["windup", "crash", "impact"].includes(type));
    assert.ok(swings.every(({ beat }) => beat - down.beat < 0.3));
    assert.equal(run.events.at(-1).type, "won");
  }
});

test("a wild press shuts only its own pad, for one beat, and guard never shuts", () => {
  const run = createRun();
  run.press("light", 0);
  assert.equal(run.press("light", 0.5), false);
  assert.deepEqual(run.view().closed, { guard: null, light: 0.5 + RULES.closed, heavy: null });
  assert.equal(run.press("guard", 0.6), false);
  assert.equal(run.view().closed.guard, null);
});

test("the last 1 belongs to the band", () => {
  for (const form of [24, 12]) {
    for (let seed = 0; seed < 12; seed++) {
      const run = perform(createRun({ form, seed }), { pick: "reads" });
      const end = run.events.at(-1);
      if (end.type === "lost" && end.why === "fell") {
        continue;
      }
      const finish = of(run, "finish")[0];
      assert.equal(of(run, "gather")[0].beat, finish.beat - 4);
      const closing = run.events.filter(({ beat }) => beat > finish.beat - 4 - 1e-6);
      assert.deepEqual(
        closing.filter(({ type }) => ["windup", "crash", "impact"].includes(type)),
        [],
      );
      assert.ok(end.type === "won" || end.why === "outlasted");
    }
  }
});

test("reading the boss wins; one combo, a stuck thumb and mashing do not", () => {
  for (const kit of KITS) {
    for (const bpm of TEMPOS) {
      assert.ok(wins(12, { kit, bpm }, { pick: "reads", accuracy: 0.85 }) >= 10, `${kit} ${bpm}`);
    }
    for (const accuracy of [0.85, 0.7]) {
      const read = wins(200, { kit }, { pick: "reads", accuracy });
      assert.ok(read > wins(200, { kit }, { pick: alternate, accuracy }), `${kit} ${accuracy}`);
      assert.ok(read >= 150, `${kit} ${accuracy}: ${read} of 200`);
    }
    assert.equal(wins(12, { kit }, { pick: "offence" }), 0);
    assert.equal(wins(12, { kit }, { pick: "defence" }), 0);
    assert.equal(wins(12, { kit }, { pick: "defence", stuck: true }), 0);
    let mashed = 0;
    for (let seed = 0; seed < 6; seed++) {
      const run = createRun({ kit, seed });
      const roll = dice(seed);
      for (let beat = 0; beat < 97; beat += 0.27) {
        for (const key of ["guard", "light", "heavy"]) {
          run.press(key, beat + roll() * 0.02);
        }
        run.release("guard", beat + 0.1);
      }
      run.advance(97);
      mashed += run.view().phase === "won";
    }
    assert.equal(mashed, 0);
  }
});

test("the first minute repeats a small crash and nobody can fall", () => {
  const run = createRun({ lesson: true });
  run.advance(200);
  assert.equal(of(run, "windup").length, 12);
  assert.equal(of(run, "ward", "lost").length, 0);
  assert.equal(run.view().hp.now, RULES.hp);
});

test("a loss is replayed exactly, holds and all, up to the crash that did it", () => {
  const options = { seed: 5 };
  const run = createRun(options);
  const inputs = [];
  for (const [name, down] of [
    ["press", true],
    ["release", false],
  ]) {
    const act = run[name].bind(run);
    run[name] = (key, beat) => {
      inputs.push({ key, beat, down, now: run.view().beat, accepted: true });
      return act(key, beat);
    };
  }
  perform(run, { pick: "offence", accuracy: 0.9 });
  assert.equal(run.view().phase, "lost");
  const clip = losingMoment(run.events);
  assert.deepEqual(clip.coach?.keys, ["guard"]);
  const tape = createTape(options, inputs);
  tape.advance(clip.from);
  assert.ok(tape.run.view().hp.now > 0);
  tape.advance(clip.to);
  assert.deepEqual(tape.run.events, run.events);
});
