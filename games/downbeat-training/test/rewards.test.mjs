import assert from "node:assert/strict";
import { test } from "node:test";
import { COMBOS, LINKS } from "../src/combos.ts";
import { compile, createEngine, kindOf } from "../src/engine.ts";
import { notesAt } from "../src/groove/band.ts";
import { INSTRUMENTS } from "../src/groove/instruments.ts";
import { BONUS, createRewards, FULL, LAYERS } from "../src/groove/rewards.ts";
import { NIGHT_YARD, YARD } from "../src/environments/songs.ts";
import { score } from "../src/score.ts";
import { parts } from "../src/groove/voicing.ts";
import { needed } from "../src/sound.ts";
import { inputs } from "./player.mjs";

const HEROES = ["tank", "archer"];
const named = (id) => COMBOS.find((combo) => combo.id === id);
const rows = (what) => (typeof what === "string" ? named(what) : what);

/**
 * Plays [combo id or rows, first tick] pairs through the engine and the rewards on one clock, as the
 * game does. Returns the combos as scored and every layer change.
 */
function play(hero, sequence, { until, advanced = true } = {}) {
  const engine = createEngine({ hero, advanced });
  const rewards = createRewards();
  const found = [];
  const layers = [];
  let clock = -1;
  const take = (events) => {
    for (const event of events) {
      const scored = score(rewards, event);
      if (event.type === "combo") {
        found.push({ ...event, ...scored });
      }
    }
  };
  const creep = (to) => {
    while (clock < to) {
      clock = Math.min(to, clock + 1 / 32);
      take(engine.advance(clock));
      layers.push(...rewards.advance(clock));
    }
  };
  const list = sequence.flatMap(([what, from]) => inputs(rows(what), from));
  for (const { op, button, beat } of list.toSorted((a, b) => a.beat - b.beat)) {
    creep(beat);
    take(engine[op](button, beat));
  }
  creep(until ?? clock + 4);
  return { found, layers, rewards, engine };
}

/** One entry of a sequence for each half bar; null is a rest. */
const halves = (list) => list.flatMap((what, i) => (what ? [[what, i * 4]] : []));
/** The level from each bar line, starting with bar 1's. */
const levels = ({ layers }) => layers.map(({ level }) => level);
const times = (count, ...what) => Array.from({ length: count }, () => what).flat();

/** Two attacks off the beat and a press that means nothing. */
const SLOPPY = { J: ".x.x .x.x" };

test("a layer arrives on a bar line, one at a time, up to the full song", () => {
  const { layers } = play("tank", halves(times(6, "bang", "bang")), { until: 24 });
  assert.deepEqual(
    layers.map(({ at }) => at),
    [4, 8, 12, 16, 20, 24],
  );
  assert.deepEqual(
    layers.map(({ level }) => level),
    [1, 1, 2, 2, 3, 3],
  );
  assert.ok(layers.every(({ level, before }) => Math.abs(level - before) <= 1));
  assert.equal(layers.at(-1).level, LAYERS);
});

test("nothing changes until the bar is over", () => {
  const rewards = createRewards();
  rewards.press(0, true);
  rewards.press(4, true);
  assert.deepEqual(rewards.advance(3.75), []);
  assert.equal(rewards.level, 0);
  assert.deepEqual(rewards.advance(3.8), [{ at: 4, level: 1, before: 0 }]);
});

test("basic combos alone reach the full song, whoever plays them", () => {
  const sets = {
    "shield bang": ["tank", ["bang", "bang"]],
    "bang and finish": ["tank", ["bang", "late"]],
    block: ["tank", ["block", "block"]],
    shot: ["archer", ["shot", "shot"]],
    "twin shot": ["archer", ["twin", "twin"]],
    strikes: ["tank", [{ J: "x.x." }, { J: "x.x." }]],
  };
  for (const [name, [hero, bar]] of Object.entries(sets)) {
    const run = play(hero, halves(times(5, bar[0], bar[1])), { advanced: false, until: 20 });
    assert.equal(run.rewards.level, LAYERS, name);
  }
  const walls = play(
    "tank",
    Array.from({ length: 5 }, (_, i) => ["wall", i * 8]),
    { until: 20 },
  );
  assert.equal(walls.rewards.level, LAYERS, "one press a bar, held");
});

test("one slip strips nothing, and sloppy bars take one layer each", () => {
  const good = times(6, "bang", "bang");
  // An attack on the "&" in an otherwise good bar.
  const slip = play("tank", halves([...good, { J: "x..x" }, "bang"]), { until: 28 });
  assert.equal(levels(slip).at(-1), 3);
  const sloppy = play("tank", halves([...good, ...times(4, SLOPPY)]), { until: 40 });
  assert.deepEqual(levels(sloppy).slice(5), [3, 2, 1, 0, 0]);
  const back = play("tank", halves([...good, SLOPPY, null, ...times(2, "bang", "bang")]), {
    until: 36,
  });
  assert.equal(levels(back).at(-1), 3, "and good bars bring it straight back");
});

test("a fumble and the arrows on the floor are one bad bar, not a silence", () => {
  const full = times(6, "shot", "shot");
  const run = play("archer", halves([...full, { F: "xxx." }, { J: "x.x." }]), { until: 28 });
  assert.equal(levels(run).at(-1), 2);
});

test("resting for a bar is free, and long idling winds down to the drums", () => {
  const good = times(6, "bang", "bang");
  const rest = play("tank", halves(good), { until: 28 });
  assert.equal(levels(rest).at(-1), 3);
  const idle = play("tank", halves(good), { until: 56 });
  assert.deepEqual(levels(idle).slice(6), [3, 3, 2, 2, 1, 1, 0, 0]);
  assert.equal(idle.rewards.groove, 0);
  assert.ok(FULL > 0);
});

test("each fighter has two or three links, one of them in Basic, and they name real combos", () => {
  for (const hero of HEROES) {
    const links = LINKS.filter(({ to }) => named(to).hero === hero);
    assert.ok(links.length >= 2 && links.length <= 3, `${hero} has ${links.length}`);
    for (const { from, to, extra } of links) {
      assert.equal(named(from).hero, hero);
      assert.notEqual(from, to);
      assert.ok(extra > 0);
    }
    assert.ok(
      links.some(({ from, to }) => !named(from).advanced && !named(to).advanced),
      `${hero} has no basic link`,
    );
  }
  for (const combo of COMBOS.filter((c) => c.after)) {
    assert.ok(
      LINKS.some(({ from, to }) => from === combo.after && to === combo.id),
      `${combo.id} follows ${combo.after} but is not a link`,
    );
  }
});

/** Where a link can be played: the setter ends where the set-up combo may start. */
function placing({ from, to }) {
  const length = compile(named(from)).length;
  const start = compile(named(to)).length === 8 ? 8 : 4;
  return [start - length, start];
}

for (const link of LINKS) {
  const { from, to, extra } = link;
  const hero = named(to).hero;
  test(`${hero}: ${from} sets up ${to}, which then hits harder`, () => {
    const [first, then] = placing(link);
    const run = play(hero, [
      [from, first],
      [to, then],
    ]);
    const landed = run.found.find(({ id }) => id === to);
    assert.ok(landed, run.found.map(({ id }) => id).join());
    assert.deepEqual([landed.from, landed.extra], [from, extra]);
    const total = named(to)
      .damage.flat()
      .reduce((a, b) => a + b, 0);
    assert.equal(landed.damage, total, "its own damage is as it was");

    // Without its setter, or with a gap after it, it is the plain combo.
    for (const sequence of [
      [[to, then]],
      [
        [from, first],
        [to, then + 8],
      ],
    ]) {
      const plain = play(hero, sequence).found.filter(({ id }) => id === to);
      assert.ok(
        plain.every((combo) => combo.from === null && combo.extra === 0),
        `${to} without ${from}`,
      );
      assert.equal(plain.length, named(to).after ? 0 : 1);
    }
  });

  test(`${hero}: ${to} is primed as soon as ${from} has its last note down`, () => {
    const [first, then] = placing(link);
    const engine = createEngine({ hero, advanced: true });
    const pattern = engine.patterns.find(({ combo }) => combo.id === to);
    const presses = inputs(named(from), first).filter(({ op }) => op === "press");
    const last = Math.max(...presses.map(({ beat }) => beat));
    for (const { op, button, beat } of inputs(named(from), first).toSorted(
      (a, b) => a.beat - b.beat,
    )) {
      if (beat <= last) {
        engine[op](button, beat);
      }
    }
    assert.equal(engine.primed(pattern, then, last)?.from, from);
  });
}

test("a set-up is only offered where the combo can be played", () => {
  // A bang on 3 and 4 is followed by beat 1, where the Late Finish cannot start.
  const engine = createEngine({ hero: "tank" });
  for (const { op, button, beat } of inputs(named("bang"), 4).toSorted((a, b) => a.beat - b.beat)) {
    engine[op](button, beat);
  }
  const late = engine.patterns.find(({ combo }) => combo.id === "late");
  assert.equal(engine.primed(late, 8, 3.2), null);
});

test("a Wall is a long Block, so it sets up the bang too", () => {
  const run = play("tank", [
    ["wall", 0],
    ["bang", 8],
  ]);
  assert.equal(run.found.find(({ id }) => id === "bang").from, "block");
});

test("mixing raises the bonus, and repeating lets it settle back to nothing", () => {
  const run = play(
    "tank",
    halves(["bang", "block", "rattle", "bang", "bang", "bang", "bang", "bang"]),
  );
  assert.deepEqual(
    run.found.map(({ mix }) => mix),
    [0, 1, 2, 3, 2, 1, 0, 0],
  );
  for (const { damage, mix, bonus } of run.found) {
    assert.equal(bonus, damage * mix * BONUS);
    assert.ok(mix >= 0 && bonus >= 0);
  }
  assert.deepEqual(run.found[3].colours, ["#ff8561", "#9be564", "#3cc7b2"]);
});

test("two basic combos in turn are enough to fill the bonus", () => {
  const run = play("archer", halves(times(3, "shot", "twin")), { advanced: false });
  assert.deepEqual(
    run.found.map(({ mix }) => mix),
    [0, 1, 2, 3, 3, 3],
  );
});

test("one combo over and over is never a mix, a Wall's first half included", () => {
  for (const [hero, sequence] of [
    ["tank", halves(times(6, "bang"))],
    ["tank", Array.from({ length: 4 }, (_, i) => ["wall", i * 8])],
    ["archer", halves(times(6, "shot"))],
  ]) {
    const run = play(hero, sequence);
    assert.ok(
      run.found.filter(({ id }) => id !== "block").every(({ mix }) => mix === 0),
      sequence[0][0],
    );
    assert.equal(run.rewards.mix, 0);
  }
  assert.equal(kindOf(named("wall")), "block");
});

test("a mix is forgotten after two bars without a combo", () => {
  const sequence = halves(["bang", "block"]);
  assert.equal(play("tank", sequence, { until: 6 }).rewards.mix, 1);
  const later = play("tank", sequence, { until: 14 });
  assert.equal(later.rewards.mix, 0);
  assert.deepEqual(later.rewards.recent, []);
});

test("every song plays drums always and adds bass, chords and melody", () => {
  for (const song of [YARD, NIGHT_YARD]) {
    assert.ok(song.melody.bars.every((bar) => bar.length === 16 && /^[.0-3]+$/.test(bar)));
    for (const line of [...song.drums, song.bass, song.harmony.stabs]) {
      assert.equal(line.grid.length, 16, line.voice);
    }
    for (let bar = 0; bar < 8; bar++) {
      const notes = Array.from({ length: 16 }, (_, i) => notesAt(song, bar * 16 + i)).flat();
      for (const layer of [0, 1, 2, 3]) {
        assert.ok(
          notes.some((note) => note.layer === layer),
          `bar ${bar} has nothing in layer ${layer}`,
        );
      }
    }
  }
  assert.notDeepEqual(YARD.drums, NIGHT_YARD.drums);
});

test("the new player sounds are short and have voices that exist", () => {
  const sounds = needed();
  for (const spec of sounds) {
    for (const { name, delay } of parts(spec)) {
      assert.ok(name === "draw" || INSTRUMENTS.get(name).length + delay <= 0.7, spec);
    }
  }
});
