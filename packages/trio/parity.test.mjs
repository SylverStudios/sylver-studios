import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";

const coreSource = readFileSync(new URL("./core.js", import.meta.url), "utf8").replaceAll(
  /^export /gm,
  "",
);
function coreGame(humans, seed) {
  const context = vm.createContext({ structuredClone, Math, console });
  vm.runInContext(`${coreSource}\nglobalThis.createEncounter=createEncounter;`, context);
  return context.createEncounter({ humans, seed });
}

function until(run, condition, frames = 4200) {
  for (let i = 0; i < frames; i++) {
    const state = run.snapshot();
    if (condition(state)) {
      return state;
    }
    assert.equal(state.result, null, "encounter ended before the expected step");
    if (state.humans === 3 && !state.lanes[2].wind) {
      run.act(2, 0);
    }
    run.tick(1 / 60);
  }
  assert.fail("expected step did not occur");
}

function firstRally(humans, seed) {
  const run = coreGame(humans, seed);
  until(run, (g) => g.cast);
  assert.ok(run.act(0, 1));
  if (humans >= 2) {
    assert.ok(run.act(1, 1));
  }
  if (humans === 3) {
    assert.ok(run.snapshot().lanes[2].wind || run.act(2, 0));
  }
  until(run, (g) => g.special?.kind === "rally");
  run.drain();
  return run;
}

const STEP_S = 1 / 60,
  BEAT = 0.5,
  roles = ["tank", "support", "striker"].map((id) => ({ id }));
function ticks(run, seconds) {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    run.tick(STEP_S);
  }
  return run.snapshot();
}
const attacks = new Set([
  "windup",
  "beat-hit",
  "brace",
  "repair",
  "strike",
  "burst",
  "interrupt",
  "amplify",
  "evade",
]);

test("idle humans never attack, and bots stay inert until a human acts", () => {
  for (const humans of [1, 2, 3]) {
    const run = coreGame(humans, 9);
    const s = ticks(run, 4.5);
    assert.equal(s.hp, 190);
    assert.equal(run.drain().filter((e) => attacks.has(e.type)).length, 0);
    const later = ticks(run, 30);
    assert.equal(later.phase, 0, "idle crew never clears the drill");
    assert.equal(later.hp, 190);
  }
});

test("one tap starts exactly one windup that lands once at its deadline and never loops", () => {
  for (const [i, cycle, type] of [
    [0, 2, "brace"],
    [1, 2.65, "repair"],
    [2, 2, "strike"],
  ]) {
    const run = coreGame(3, 4);
    ticks(run, 0.5);
    assert.ok(run.act(i, 0));
    const start = run.snapshot().t;
    ticks(run, cycle - 0.05);
    assert.ok(run.snapshot().lanes[i].wind, "still winding before deadline");
    ticks(run, 0.1);
    const after = run.snapshot();
    assert.equal(after.lanes[i].wind, null);
    ticks(run, 8);
    const events = run.drain().filter((e) => e.source === roles[i].id);
    assert.deepEqual(
      Array.from(events, (e) => e.type),
      ["windup", type],
    );
    const landed = events[1].t - start;
    assert.ok(Math.abs(landed - cycle) < 0.02, `${type} landed at ${landed}`);
  }
});

function go(run, to) {
  run.tick(to - run.snapshot().t);
}

test("offbeat windups use the shared beat grid and resolve once at equal potency-independent deadlines", () => {
  const roles = [
    { source: "tank", type: "brace", offsets: [0, 1, 2, 3], bonus: 4, field: "damage" },
    { source: "support", type: "repair", offsets: [2, 3], bonus: 6, field: "heal" },
    { source: "striker", type: "strike", offsets: [0, 2], bonus: 4, field: "damage" },
  ];
  for (const [i, role] of roles.entries()) {
    const play = (mode) => {
      const run = coreGame(3, 4);
      const start = i === 1 ? 8.27 : 0.27;
      ticks(run, start);
      assert.ok(run.act(i, 0));
      const { wind } = run.snapshot().lanes[i];
      const expected = Math.ceil(wind.start / BEAT);
      assert.deepEqual(
        wind.contacts.map(({ beat }) => beat),
        role.offsets.map((o) => expected + o),
      );
      for (const { beat } of wind.contacts) {
        const target = beat * BEAT;
        if (mode === "missed") {
          go(run, target - 0.16);
          assert.equal(run.act(i, 0), false);
        }
        go(run, target);
        if (mode !== "plain") {
          assert.equal(run.act(i, 0), mode === "perfect");
          assert.equal(run.act(i, 0), false, "one attempt per contact, even on repeat");
        }
        const lane = run.snapshot().lanes[i];
        assert.equal(lane.wind.end, wind.end);
        assert.equal(lane.lastRelease, null);
        assert.equal(lane.recovery, null);
      }
      go(run, wind.end - 0.001);
      assert.equal(run.snapshot().basics, 0);
      go(run, wind.end);
      const events = run.drain().filter((e) => e.source === role.source);
      const impact = events.find((e) => e.type === role.type);
      assert.equal(impact.bonus, mode === "perfect" ? role.bonus : 0);
      assert.equal(impact.t, wind.end);
      assert.equal(
        events.filter((e) => e.type === "beat-hit").length,
        mode === "perfect" ? role.offsets.length : 0,
      );
      assert.equal(run.snapshot().basics, 1);
      return impact[role.field];
    };
    const base = play("plain");
    assert.equal(play("missed"), base);
    assert.ok(play("perfect") >= base + role.bonus);
  }
});

test("Tank has four distinct contacts for aligned and offbeat starts; held or mashed inputs cannot farm them", () => {
  for (const start of [0, 0.017, 0.12, 0.249, 0.372, 0.499, 0.5, 0.501, 1.92, 2.18]) {
    const run = coreGame(3, 421);
    go(run, start);
    run.act(0, 0);
    const { wind } = run.snapshot().lanes[0];
    assert.ok(Math.abs(wind.end - wind.start - 4 * BEAT) < 1e-7);
    assert.equal(wind.contacts.length, 4);
    for (const [i, { beat }] of wind.contacts.entries()) {
      if (i > 0) {
        assert.equal(beat, wind.contacts[i - 1].beat + 1);
      }
      go(run, Math.min(wind.end - 0.001, Math.max(start + 0.04, beat * BEAT)));
      assert.equal(run.act(0, 0), true);
      assert.equal(run.act(0, 0), false);
    }
    go(run, wind.end);
    assert.equal(run.drain().find((e) => e.type === "brace").bonus, 4);
  }
  const mash = coreGame(3, 421);
  go(mash, 0.27);
  mash.act(0, 0);
  const { wind } = mash.snapshot().lanes[0];
  for (let i = 1; i < 120; i++) {
    go(mash, wind.start + i * STEP_S);
    mash.act(0, 0);
  }
  go(mash, wind.end);
  assert.equal(mash.drain().find((e) => e.type === "brace").bonus, 0);
  assert.equal(mash.snapshot().basics, 1);
});

test("Rimstrike cuts Tank's phrase, saves the cast response and preserves the original deadline", () => {
  for (const [onBeat, banked] of [
    [false, false],
    [true, false],
    [true, true],
  ]) {
    const run = coreGame(3, 421);
    go(run, 5.27);
    assert.ok(run.act(0, 0));
    const { wind } = run.snapshot().lanes[0];
    go(run, wind.contacts[0].beat * BEAT + (onBeat ? 0 : -0.15));
    if (banked) {
      assert.ok(run.act(0, 0));
    }
    assert.ok(run.act(0, 1));
    const s = run.snapshot(),
      l = s.lanes[0];
    assert.equal(s.cast, 0);
    assert.equal(s.relay, 1);
    assert.equal(l.wind, null);
    assert.equal(l.recovery.until, wind.end);
    assert.equal(l.utility, s.t + 10.2);
    assert.equal(s.basics, 0);
    assert.equal(s.timed, 0);
    assert.equal(
      run.drain().some((e) => e.type === "brace"),
      false,
    );
    go(run, wind.end - 0.001);
    assert.equal(run.act(0, 0), false);
    go(run, wind.end);
    assert.equal(run.snapshot().basics, 0, "no duplicate at the old deadline");
    assert.ok(run.act(0, 0));
    assert.equal(run.act(0, 1), false);
    assert.ok(run.snapshot().lanes[0].wind);
    ticks(run, 2.2);
    assert.equal(run.snapshot().basics, 1);
  }
  const ready = coreGame(3, 421);
  go(ready, 5);
  assert.ok(ready.act(0, 1), "interrupt without a windup");
  assert.equal(ready.snapshot().lanes[0].recovery, null);
  assert.ok(ready.act(0, 0), "no global recovery");
  const offCast = coreGame(3, 421);
  offCast.act(0, 0);
  const { wind } = offCast.snapshot().lanes[0];
  go(offCast, 0.4);
  assert.ok(offCast.act(0, 1));
  assert.ok(offCast.snapshot().lanes[0].guard > 0.4);
  assert.equal(offCast.snapshot().lanes[0].recovery.until, wind.end);
});

test("utilities, taunt and rally stay available during a windup", () => {
  const run = coreGame(3, 421);
  until(run, (g) => g.cast);
  for (const i of [0, 1, 2]) {
    assert.ok(run.snapshot().lanes[i].wind || run.act(i, 0));
  }
  assert.ok(run.act(0, 1), "interrupt mid-windup");
  assert.ok(run.act(1, 1), "amplify mid-windup");
  const s = run.snapshot();
  assert.equal(s.relay, 2);
  assert.equal(s.lanes[0].wind, null, "only Tank’s windup is cut");
  assert.ok(
    s.lanes.slice(1).every((l) => l.wind),
    "other windups continue",
  );
  until(run, (g) => g.chains === 1 || g.drillChains === 1);
  const boss = until(run, (g) => g.special?.kind === "rally");
  assert.ok(run.act(0, 0));
  assert.ok(run.respond("rally", 0));
  const focus = until(run, (g) => {
    if (g.special?.kind === "rally") {
      run.respond("rally", 1);
      run.respond("rally", 2);
    }
    return g.special?.kind === "focus";
  });
  assert.ok(run.snapshot().lanes[0].wind || run.act(0, 0));
  if (focus.special.target !== 0) {
    assert.ok(run.respond("focus", 0), "taunt mid-windup");
  }
  assert.ok(boss);
});

test("bots start their own windups after a human acts and never retap", () => {
  const run = coreGame(1, 12);
  ticks(run, 0.5);
  run.act(0, 0);
  ticks(run, 40);
  const events = run.drain();
  for (const id of ["support", "striker"]) {
    assert.ok(
      events.filter((e) => e.source === id && e.type === "windup").length >= 3,
      `${id} bot initiates`,
    );
    assert.equal(events.filter((e) => e.source === id && e.type === "beat-hit").length, 0);
  }
});

function policy(humans, seed, mode) {
  const run = coreGame(humans, seed);
  let s = run.snapshot();
  const wait = {};
  const due = (k, d) => {
    wait[k] ??= s.t + d;
    if (s.t < wait[k]) {
      return false;
    }
    delete wait[k];
    return true;
  };
  while (!s.result && s.t < 200) {
    run.tick(STEP_S);
    s = run.snapshot();
    for (let i = 0; i < humans; i++) {
      const l = s.lanes[i];
      if (!l.wind && !(l.recovery?.until > s.t)) {
        if (due(`b${i}`, 0.4)) {
          run.act(i, 0);
        }
      } else if (l.wind && mode !== "plain") {
        const offset = mode === "timed" ? 0.035 : -0.17;
        if (
          l.wind.contacts.some(
            (c) =>
              !c.mark && s.t >= c.beat * BEAT + offset && s.t < c.beat * BEAT + offset + STEP_S,
          )
        ) {
          run.act(i, 0);
        }
      }
      if (i === 0 && s.cast && due("w", 0.45)) {
        run.act(0, 1);
      }
      if (i === 1 && s.relay === 1 && due("g", 0.45)) {
        run.act(1, 1);
      }
      if (s.special?.kind === "rally" && !s.special.checked[i] && due(`r${i}`, 0.6)) {
        run.respond("rally", i);
      }
      if (i === 0 && s.special?.kind === "focus" && s.special.target !== 0 && due("t", 0.6)) {
        run.respond("focus", 0);
      }
    }
  }
  return s;
}

test("without autos every roster can still win, and timing is a bonus rather than a requirement", () => {
  const lengths = {};
  for (const humans of [1, 2, 3]) {
    for (const mode of ["plain", "timed", "sloppy"]) {
      const s = policy(humans, 101 + humans, mode);
      assert.equal(s.result?.won, true, `${humans} humans ${mode}`);
      const length = s.t - s.started;
      assert.ok(length > 25 && length < 75, `boss length ${length}`);
      lengths[`${humans}${mode}`] = length;
    }
  }
  for (const humans of [1, 2, 3]) {
    assert.ok(lengths[`${humans}timed`] <= lengths[`${humans}plain`]);
    assert.equal(lengths[`${humans}plain`], lengths[`${humans}sloppy`]);
  }
});

test("rally is once per seat; only bots stagger and partial or missed rolls are recoverable", () => {
  const solo = firstRally(1, 421);
  const open = solo.snapshot();
  const offsets = open.special.botAt.slice(1).map((t) => t - open.t);
  assert.equal(open.special.botAt[0], null);
  assert.ok(offsets[0] >= 0.65 && offsets[0] <= 0.99);
  assert.ok(offsets[1] >= 1.25 && offsets[1] <= 1.59);
  assert.notDeepEqual(firstRally(1, 33).snapshot().special.botAt, open.special.botAt);
  assert.equal(solo.respond("rally", 1), false);
  assert.equal(solo.respond("rally", 0), true);
  assert.equal(solo.respond("rally", 0), false);
  const done = until(solo, (g) => g.rallies === 1);
  assert.deepEqual(
    done.lanes.map((l) => l.hp),
    [136, 108, 108],
  );
  const checked = solo.drain().filter((e) => e.type === "rally-check");
  assert.deepEqual(
    Array.from(checked, (e) => e.source),
    ["tank", "support", "striker"],
  );
  assert.ok(checked[2].t > checked[1].t && checked[1].t > open.t);
  assert.equal(done.specialResult.flow, 22);

  for (const [humans, humanCheck, count] of [
    [2, 1, 2],
    [3, null, 0],
  ]) {
    const run = firstRally(humans);
    if (humanCheck !== null) {
      assert.ok(run.respond("rally", humanCheck));
    }
    const partial = until(run, (g) => g.specialResult?.kind === "rally");
    assert.equal(partial.specialResult.count, count);
    assert.equal(partial.specialResult.flow, count * 5);
    assert.equal(run.respond("rally", 0), false, "deadline passed");
    until(run, (g) => g.special?.kind === "focus");
  }
});

test("focused strike damages only the announced or redirected target and leaves room for the relay", () => {
  for (const redirect of [true, false]) {
    const run = firstRally(3);
    for (const i of [0, 1, 2]) {
      assert.ok(run.respond("rally", i));
    }
    const focus = until(run, (g) => g.special?.kind === "focus");
    assert.equal(focus.special.target, 1);
    assert.equal(focus.cast || focus.relay, 0);
    assert.equal(run.respond("focus", 1), false);
    if (redirect) {
      assert.ok(run.respond("focus", 0));
      assert.equal(run.respond("focus", 0), false);
    }
    const after = until(run, (g) => g.specialResult?.kind === "focus");
    assert.deepEqual(
      after.lanes.map((l, i) => focus.lanes[i].hp - l.hp),
      redirect ? [34, 0, 0] : [0, 48, 0],
    );
    const events = run.drain();
    assert.deepEqual(Array.from(events.find((e) => e.type === "focus").targets), ["support"]);
    assert.deepEqual(Array.from(events.find((e) => e.type === "focus-result").targets), [
      redirect ? "tank" : "support",
    ]);
    assert.equal(after.redirects, Number(redirect));
    until(run, (g) => g.cast);
    assert.ok(run.act(0, 1));
    assert.ok(run.act(1, 1));
    assert.ok(run.act(2, 0) || run.snapshot().lanes[2].wind);
    until(run, (g) => g.chains === 1, 300);
  }
});

test("a strike already aimed at Tank needs no Taunt", () => {
  const run = firstRally(3);
  const focus = until(run, (g) => {
    if (g.cast && g.lanes[0].utility <= g.t) {
      assert.ok(run.act(0, 1));
    }
    if (g.special?.kind === "rally" && !g.special.checked[0]) {
      assert.ok(run.respond("rally", 0));
    }
    return g.special?.kind === "focus" && g.special.original === 0;
  });
  assert.equal(run.respond("focus", 0), false);
  const after = until(run, (g) => g.specialResult?.kind === "focus");
  assert.equal(focus.lanes[0].hp - after.lanes[0].hp, 34);
  assert.equal(after.redirects, 0);
});
