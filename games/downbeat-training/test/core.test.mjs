import assert from "node:assert/strict";
import { test } from "node:test";
import { COMBOS, SOUNDS, STRIKES } from "../src/combos.ts";
import { compile, createEngine, WINDOW } from "../src/engine.ts";
import { INSTRUMENTS, render } from "../src/groove/instruments.ts";
import { createLesson } from "../src/lesson.ts";
import { needed } from "../src/sound.ts";
import { combos, dealt, inputs, LESSONS, presses, run } from "./player.mjs";

const HEROES = ["tank", "archer"];
const named = (id) => COMBOS.find((combo) => combo.id === id);
const total = (combo) => combo.damage.flat().reduce((a, b) => a + b, 0);
/** Plays patterns one after another, each given as [rows or combo id, first tick]. */
const play = (hero, sequence, { advanced = false, late = 0, until } = {}) =>
  run(
    createEngine({ hero, advanced }),
    sequence.flatMap(([what, from]) =>
      inputs(typeof what === "string" ? named(what) : what, from, late),
    ),
    until,
  );

const ids = (hero, advanced) =>
  COMBOS.filter((c) => c.hero === hero && Boolean(c.advanced) === advanced).map((c) => c.id);

test("the basic and advanced sets are all there, with three or four extra for each fighter", () => {
  assert.deepEqual(ids("tank", false), ["bang", "late", "block", "wall"]);
  assert.deepEqual(ids("archer", false), ["shot", "twin"]);
  for (const hero of HEROES) {
    const extra = ids(hero, true).length;
    assert.ok(extra >= 3 && extra <= 4, `${hero} has ${extra}`);
    const patterns = COMBOS.filter((c) => c.hero === hero).map(compile);
    assert.ok(patterns.some(({ length, combo }) => combo.advanced && length === 8));
    assert.ok(patterns.some(({ combo }) => combo.crash));
  }
});

test("every combo is well formed, different from the rest and has voices that exist", () => {
  for (const hero of HEROES) {
    const shapes = COMBOS.filter((c) => c.hero === hero).map((combo) =>
      JSON.stringify([compile(combo).notes.map((n) => [n.at, n.button, n.until]), combo.after]),
    );
    assert.equal(new Set(shapes).size, shapes.length, `two ${hero} combos are played the same`);
  }
  assert.ok(needed().length > 0);
  assert.ok(Object.values(SOUNDS).length && STRIKES.tank);
});

test("a pattern that does not add up is refused", () => {
  const combo = { id: "x", hero: "tank", J: "x...", damage: [1], sound: ["sword"] };
  assert.throws(() => compile({ ...combo, J: "x.." }), /4 or 8 steps/);
  assert.throws(() => compile({ ...combo, J: "=x.." }), /bad J/);
  assert.throws(() => compile({ ...combo, J: "x.x." }), /2 damage/);
  assert.throws(() => compile({ ...combo, F: "x... x..." }), /bad J/);
});

for (const combo of COMBOS) {
  const length = compile(combo).length;
  // From the top, and from the other half of a bar or the next bar.
  const starts = combo.after ? [4, 12] : combo.half ? [0, 8] : length === 8 ? [0, 8] : [0, 4, 12];
  test(`${combo.hero} ${combo.id} is recognised by playing it as written`, () => {
    for (const from of starts) {
      const before = combo.after ? [[combo.after, from - 4]] : [];
      const events = play(combo.hero, [...before, [combo, from]], { advanced: true });
      const found = events.filter((e) => e.type === "combo" && e.id === combo.id);
      assert.equal(found.length, 1, `from tick ${from}: ${combos(events)}`);
      assert.equal(found[0].start, from);
      const expected = total(combo) + (combo.after ? total(named(combo.after)) : 0);
      assert.equal(dealt(events), expected, `damage from tick ${from}`);
      assert.equal(found[0].damage, total(combo));
      assert.ok(
        presses(events).every((p) => !["whiff", "wobble", "dry", "fumble"].includes(p.kind)),
      );
    }
  });
}

test("advanced combos stay out of the basic set", () => {
  for (const combo of COMBOS.filter((c) => c.advanced)) {
    const events = play(combo.hero, [[combo, 0]]);
    assert.ok(!combos(events).includes(combo.id), combo.id);
  }
});

test("the tank attacks on any beat for 1, and off the beat for nothing", () => {
  const on = play("tank", [[{ J: "x.x. x.x." }, 0]]);
  assert.deepEqual(
    presses(on).map((p) => [p.kind, p.damage]),
    Array.from({ length: 4 }, () => ["strike", [1]]),
  );
  const off = play("tank", [[{ J: ".x.x" }, 0]]);
  assert.deepEqual(
    presses(off).map((p) => [p.kind, p.damage]),
    [
      ["whiff", []],
      ["whiff", []],
    ],
  );
});

test("a shield bang needs the shield down on the attack, and pays at once", () => {
  const bang = play("tank", [["bang", 0]]);
  assert.deepEqual(combos(bang), ["bang"]);
  assert.equal(bang.find((e) => e.type === "combo").beat, 1);
  const early = run(createEngine({ hero: "tank" }), [
    { op: "press", button: "F", beat: 0 },
    { op: "release", button: "F", beat: 0.5 },
    { op: "press", button: "J", beat: 1 },
  ]);
  assert.deepEqual(combos(early), []);
  assert.equal(dealt(early), 1, "what is left is a plain attack");
});

test("the late finish follows a bang on 1 and 2 with 3 left silent", () => {
  const events = play("tank", [
    ["bang", 0],
    ["late", 4],
  ]);
  assert.deepEqual(combos(events), ["bang", "late"]);
  assert.ok(total(named("late")) > 2, "more than two plain attacks");
  const noisy = play("tank", [
    ["bang", 0],
    [{ J: "xxx." }, 4],
  ]);
  assert.deepEqual(combos(noisy), ["bang"], "an attack on 3 spoils it");
  assert.deepEqual(combos(play("tank", [["late", 4]])), [], "and it needs the bang");
  const second = play("tank", [
    ["bang", 4],
    ["late", 8],
  ]);
  assert.deepEqual(combos(second), ["bang"], "a bang on 3 and 4 does not set it up");
});

test("the shield can be held for half a bar or a whole one", () => {
  const half = play("tank", [["block", 0]]);
  assert.deepEqual(combos(half), ["block"]);
  const whole = play("tank", [["wall", 0]]);
  assert.deepEqual(combos(whole), ["block", "wall"]);
  assert.deepEqual(
    whole.filter((e) => e.type === "combo").map((e) => [e.size, e.beat >= 1.5]),
    [
      ["small", true],
      ["big", true],
    ],
  );
  const tap = play("tank", [[{ F: "x..." }, 0]]);
  assert.deepEqual(combos(tap), []);
});

test("any two halves mix into a bar, and halves chain without end", () => {
  for (const hero of HEROES) {
    const halves = COMBOS.filter((c) => c.hero === hero && !c.after && compile(c).length === 4);
    for (const first of halves) {
      for (const second of halves) {
        const events = play(
          hero,
          [
            [first, 0],
            [second, 4],
          ],
          { advanced: true },
        );
        const found = combos(events);
        assert.ok(found.includes(first.id), `${first.id} then ${second.id}: ${found}`);
        assert.ok(found.includes(second.id), `${first.id} then ${second.id}: ${found}`);
        assert.equal(dealt(events), total(first) + total(second), `${first.id} then ${second.id}`);
      }
    }
    const chain = Array.from({ length: 24 }, (_, i) => [halves[i % halves.length], i * 4]);
    assert.equal(combos(play(hero, chain, { advanced: true })).length >= 24, true);
  }
});

test("presses a little early or late still count, and further out do not", () => {
  const sets = [
    ["tank", [["bang", 8]], "bang"],
    [
      "tank",
      [
        ["bang", 8],
        ["late", 12],
      ],
      "late",
    ],
    ["archer", [["shot", 8]], "shot"],
    ["archer", [["twin", 8]], "twin"],
  ];
  for (const [hero, sequence, id] of sets) {
    for (const late of [-0.2, -0.08, 0.08, 0.2]) {
      const events = play(hero, sequence, { late });
      assert.ok(combos(events).includes(id), `${id} ${late} beats out`);
      const grade = Math.abs(late) < 0.1 ? "perfect" : "good";
      assert.ok(presses(events).every((p) => p.grade === grade));
    }
  }
  // Too far out: a beat's attack lands between beats.
  for (const late of [-(WINDOW + 0.05), WINDOW + 0.05]) {
    const events = play("tank", [["bang", 8]], { late });
    assert.deepEqual(combos(events), [], `${late} beats out`);
  }
});

test("a press just before beat 1 belongs to beat 1", () => {
  const events = run(createEngine({ hero: "archer" }), [
    { op: "press", button: "F", beat: -0.2 },
    { op: "release", button: "F", beat: 0 },
    { op: "press", button: "J", beat: 0.85 },
  ]);
  assert.deepEqual(combos(events), ["shot"]);
});

test("two arrows fly at three quarters each", () => {
  const events = play("archer", [["twin", 0]]);
  const loose = presses(events).at(-1);
  assert.deepEqual(loose.damage, [0.75, 0.75]);
  assert.equal(events.find((e) => e.type === "combo" && e.id === "twin").damage, 1.5);
});

test("a third nock spills the arrows, and she is back on the next half bar", () => {
  const engine = createEngine({ hero: "archer" });
  const events = run(engine, inputs({ F: "xxx.", J: "...x" }, 0), 1.6);
  assert.deepEqual(
    presses(events).map((p) => p.kind),
    ["nock", "nock", "fumble", "scramble"],
  );
  assert.equal(engine.arrows, 0);
  assert.equal(engine.lockedUntil, 4);
  const after = run(engine, inputs(named("shot"), 4), 6);
  assert.deepEqual(combos(after), ["shot"]);
});

test("a nock off the beat is a fumble too", () => {
  for (const beat of [0.5, 0.3, 1.5, 2.45]) {
    const events = run(createEngine({ hero: "archer" }), [{ op: "press", button: "F", beat }]);
    assert.equal(presses(events)[0].kind, "fumble", `nock at beat ${beat}`);
  }
});

test("an arrow loosed at the wrong time falls short, and an empty bow twangs", () => {
  const gone = play("archer", [[{ F: "x... ....", J: ".... x..." }, 0]]);
  assert.equal(dealt(gone), 0);
  assert.equal(presses(gone).at(-1).kind, "dry", "the arrow was lowered at the half bar");
  const soon = play("archer", [[{ F: "x...", J: ".x.." }, 0]]);
  assert.equal(presses(soon).at(-1).kind, "wobble");
  const empty = play("archer", [[{ J: "x..." }, 0]]);
  assert.equal(presses(empty)[0].kind, "dry");
});

test("an unused arrow is lowered when its half bar is over", () => {
  const engine = createEngine({ hero: "archer" });
  const events = run(engine, inputs({ F: "x..." }, 0), 2);
  assert.equal(events.at(-1).type, "drop");
  assert.equal(engine.arrows, 0);
});

test("the tutorial moves on as each idea is played, for both fighters", () => {
  for (const hero of HEROES) {
    const lesson = createLesson(hero);
    const engine = createEngine({ hero });
    let tick = 0;
    while (!lesson.done) {
      const { goal } = lesson.step;
      const events = run(engine, inputs(lesson.step, tick), (tick + 8) / 2 - 0.3);
      events.forEach((event) => lesson.take(event));
      tick += 8;
      assert.ok(tick < 200, `${hero} is stuck on ${goal}`);
    }
    assert.equal(lesson.index, LESSONS[hero].length);
  }
  assert.deepEqual(
    LESSONS.tank.map((step) => step.goal),
    ["strike", "wall", "bang", "late"],
  );
  assert.deepEqual(
    LESSONS.archer.map((step) => [step.goal, step.need]),
    [
      ["shot", 3],
      ["twin", 3],
      ["fumble", 1],
    ],
  );
});

test("the player's voices are soft, short, ease in and out and never repeat exactly", () => {
  const rate = 24_000;
  for (const [name, { length }] of INSTRUMENTS) {
    const takes = [0, 1].map((take) => render(name, rate, take));
    for (const samples of takes) {
      const peak = samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
      assert.ok(peak > 0 && peak <= 0.37, `${name} peaks at ${peak}`);
      // No click at either end: it starts and finishes on silence.
      assert.ok(Math.abs(samples[0]) < 0.01 && samples.at(-1) === 0, name);
    }
    assert.ok(name === "draw" || length <= 0.7, `${name} rings for ${length}s`);
    assert.notDeepEqual(takes[0], takes[1], `${name} is the same every time`);
  }
});
