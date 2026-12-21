import assert from "node:assert/strict";
import test from "node:test";
import { BEAT_MS, EARLY_MS, LATE_MS, createFight } from "./core.mjs";

const start = (options) => createFight({ seed: 42, humans: 1, ...options });
const hit = (game, cue, offset = 0) => {
  game.advance(cue.dueMs + offset);
  assert.equal(game.press(cue.key), true);
};
const events = (game, type) => game.snapshot().events.filter((event) => event.type === type);

test("early press locks the cue but delays contact, and never repeats", () => {
  const game = start();
  const [guard] = game.view().cues;
  game.advance(guard.dueMs - EARLY_MS - 1);
  assert.equal(game.press("w"), false);
  assert.equal(events(game, "input").at(-1).reason, "early");
  hit(game, guard, -EARLY_MS);
  assert.equal(game.view().cues[0].armed, true);
  assert.equal(game.press("w"), false);
  assert.equal(events(game, "hit").length, 0);
  game.advance(guard.dueMs);
  assert.deepEqual(
    events(game, "hit").map(({ ms, kind, grade }) => ({ ms, kind, grade })),
    [{ ms: guard.dueMs, kind: "guard", grade: "good" }],
  );
  assert.equal(game.view().cues[0].linked, true);
});

test("both late subdivisions acknowledge immediately without moving the downstream cue", () => {
  for (const [offset, grid] of [
    [105, 0.25],
    [130, 0.375],
    [LATE_MS - 0.005, 0.375],
  ]) {
    const game = start();
    const [guard] = game.view().cues;
    hit(game, guard, offset);
    const resolveMs = guard.dueMs + BEAT_MS * grid;
    assert.equal(events(game, "input").at(-1).resolveMs, resolveMs);
    assert.equal(game.view().cues[0].signal, "locked");
    assert.equal(events(game, "hit").length, 0);
    assert.equal(events(game, "enemy").length, 0);
    game.advance(resolveMs);
    assert.equal(events(game, "hit").at(-1).ms, resolveMs);
    assert.equal(events(game, "miss").length, 0);
    assert.equal(game.view().cues[0].kind, "echo");
    assert.equal(game.view().cues[0].dueMs, 6 * BEAT_MS);
    assert.equal(game.press("w"), false);
  }
});

test("the half-open deadline lands the enemy blow before a recovery cue", () => {
  const game = start();
  const [guard] = game.view().cues;
  game.advance(guard.dueMs + LATE_MS);
  assert.equal(game.press("w"), false);
  assert.equal(events(game, "input").at(-1).reason, "late");
  assert.equal(game.view().hp, 91);
  assert.deepEqual(
    game
      .snapshot()
      .events.slice(2)
      .map((event) => event.type),
    ["miss", "enemy", "cue", "input"],
  );
  const [heal] = game.view().cues;
  assert.equal(heal.kind, "heal");
  assert.equal(heal.key, "g");
  assert.equal(heal.target, guard.target);
  assert.equal(heal.linked, false);
  game.advance(heal.dueMs);
  assert.equal(game.view().hp, 100);
  assert.equal(game.view().cues[0].linked, false);
});

test("a full human relay opens an optional fill; forged ally input has no effect", () => {
  const solo = start();
  assert.equal(solo.press("constructor"), false);
  solo.advance(4 * BEAT_MS);
  assert.equal(solo.press("g"), false);
  assert.equal(events(solo, "input").at(-1).reason, "unassigned");
  const team = start({ humans: 3, weapon: "bright" });
  for (const key of ["w", "f", "p", "q"]) {
    const [cue] = team.view().cues;
    assert.equal(cue.key, key);
    hit(team, cue);
  }
  assert.deepEqual(
    events(team, "hit").map((event) => event.damage),
    [5, 6, 22, 11],
  );
  assert.equal(team.view().bestChain, 3);
});

test("parry opens F at the boss; a missed parry opens G at the injured ally on the same beat", () => {
  const outcomes = [-150, 130, null].map((offset) => {
    const game = start({ humans: 3 });
    const [guard] = game.view().cues;
    if (offset !== null) {
      hit(game, guard, offset);
    }
    game.advance(guard.dueMs + (3 * BEAT_MS) / 8);
    const [response] = game.view().cues;
    game.advance(response.dueMs);
    const alternative = response.key === "f" ? "g" : "f";
    assert.equal(game.press(alternative), false);
    assert.equal(game.press(response.key), true);
    return response;
  });
  assert.deepEqual(
    outcomes.map(({ key, target, dueMs }) => [key, target, dueMs]),
    [
      ["f", "boss", 6 * BEAT_MS],
      ["f", "boss", 6 * BEAT_MS],
      ["g", "tank", 6 * BEAT_MS],
    ],
  );
  assert.ok(outcomes.every(({ bornMs, dueMs }) => dueMs - bornMs > 830));
});

test("the next guard never masks a fill still waiting on late resolution", () => {
  const game = start({ humans: 3 });
  for (let i = 0; i < 4; i++) {
    const [cue] = game.view().cues;
    hit(game, cue, -95);
    game.advance(cue.dueMs);
  }
  game.advance(11.5 * BEAT_MS);
  for (let i = 0; i < 3; i++) {
    hit(game, game.view().cues[0]);
  }
  const [fill] = game.view().cues;
  assert.equal(fill.kind, "weapon");
  hit(game, fill, LATE_MS - 0.005);
  assert.equal(game.view().cues.length, 1);
  game.advance(fill.dueMs + (3 * BEAT_MS) / 8);
  assert.equal(events(game, "hit").at(-1).id, fill.id);
  assert.equal(game.view().cues.length, 0);
  game.advance(19.5 * BEAT_MS);
  assert.equal(game.view().cues[0].kind, "guard");
});

function run(options, policy, offset = -90) {
  const game = start(options);
  for (let i = 0; i < 3500 && game.view().phase === "playing"; i++) {
    const state = game.view();
    const cue = state.cues.find((item) => item.human && !item.armed && policy(item, state));
    if (cue && state.ms < cue.dueMs + offset && state.ms + 30 >= cue.dueMs + offset) {
      hit(game, cue, offset);
    } else {
      game.advance(state.ms + 30);
    }
  }
  return game.snapshot();
}

test("constant +130 ms can clear every solo role; slow cue-blind key guesses cannot", () => {
  for (const boss of ["gate", "moth"]) {
    for (const role of ["tank", "healer", "archer"]) {
      const late = run({ boss, role }, () => true, 130);
      assert.equal(late.phase, "won", `${boss} ${role} +130ms`);
      const keys = { tank: "qw", healer: "f", archer: "op" }[role];
      for (const interval of [360, 400, BEAT_MS]) {
        const game = start({ boss, role });
        for (let i = 1; i * interval < 100_000 && game.view().phase === "playing"; i++) {
          game.advance(i * interval);
          game.press(keys[(i - 1) % keys.length]);
        }
        assert.equal(game.view().phase, "lost", `${boss} ${role} ignores cues at ${interval}ms`);
      }
    }
  }
});

test("all party sizes can clear normally without optional fills; no-input solo always loses", () => {
  for (const boss of ["gate", "moth"]) {
    for (const humans of [1, 2, 3]) {
      const state = run({ boss, humans }, (cue) => !cue.optional);
      assert.equal(state.phase, "won", `${boss} with ${humans} players`);
      assert.ok(state.hp > 0);
      assert.equal(state.bestChain, 3);
      assert.ok(
        state.events.some((event) => event.type === "hit" && event.human && event.grade === "good"),
      );
    }
    for (const role of ["tank", "healer", "archer"]) {
      assert.equal(run({ boss, role }, () => false).phase, "lost", `${boss} with idle ${role}`);
    }
  }
});

test("both charts give practiced and imperfect parties a full arc and distinct skill fills", () => {
  for (const boss of ["gate", "moth"]) {
    const imperfect = run(
      { boss, humans: 3 },
      (cue, state) => !cue.optional && !(cue.kind === "guard" && state.round % 5 === 0),
    );
    assert.equal(imperfect.phase, "won", `${boss} imperfect`);
    assert.ok(imperfect.hp > 0 && imperfect.ms >= 45_000 && imperfect.ms <= 90_000);
    assert.equal(imperfect.events.filter((event) => event.type === "rally").length, 0);
    let last;
    for (const weapon of ["steady", "bright"]) {
      const skilled = run({ boss, weapon, humans: 3 }, () => true, -20);
      assert.equal(skilled.phase, "won", `${boss} ${weapon}`);
      assert.ok(skilled.ms >= 45_000 && skilled.ms <= 90_000);
      assert.deepEqual(
        skilled.events.filter((event) => event.type === "movement").map((event) => event.name),
        ["prepare", "answer", "coda"],
      );
      const rally = skilled.events
        .filter((event) => event.type === "cue" && event.fillTotal === 3)
        .slice(0, 3);
      assert.equal(rally.length, 3);
      const gap = (weapon === "steady" ? 0.75 : 0.5) * BEAT_MS;
      assert.ok(Math.abs(rally[1].dueMs - rally[0].dueMs - gap) < 1e-6);
      assert.ok(Math.abs(rally[2].dueMs - rally[1].dueMs - gap) < 1e-6);
      assert.notEqual(skilled.ms, last);
      last = skilled.ms;
    }
  }
});

test("idle and mash lose without bot carries, while each role can clear at 75 percent", () => {
  for (const boss of ["gate", "moth"]) {
    for (const role of ["tank", "healer", "archer"]) {
      const assignedKeys = { tank: "qw", healer: "fg", archer: "op" }[role];
      for (const keys of [assignedKeys, "qwfgop"]) {
        const mash = start({ role, boss });
        for (let t = 0; t <= 100_000 && mash.view().phase === "playing"; t += 10) {
          mash.advance(t);
          for (const key of keys) {
            mash.press(key);
          }
        }
        assert.equal(mash.view().phase, "lost");
        assert.equal(mash.view().players.find((player) => player.id === role).hits, 0);
        assert.ok(events(mash, "input").some((event) => event.reason === "rushing"));
      }

      for (const ratio of [0.25, 0.5, 0.75]) {
        const assigned = new Map();
        const chance = run({ role, boss }, (cue) => {
          if (cue.optional) {
            return false;
          }
          if (!assigned.has(cue.id)) {
            const occurrence = assigned.size + 1;
            assigned.set(
              cue.id,
              ratio === 0.25
                ? occurrence % 4 === 0
                : ratio === 0.5
                  ? occurrence % 2 === 1
                  : occurrence % 4 !== 0,
            );
          }
          return assigned.get(cue.id);
        });
        assert.equal(chance.phase, ratio === 0.75 ? "won" : "lost", `${boss} ${role} ${ratio}`);
        assert.ok(
          chance.events.some(
            (event) =>
              event.type === "hit" &&
              (event.kind === "heal" || event.kind === "echo") &&
              event.hpDelta > 0,
          ),
        );
      }
    }
  }
});

test("seeded encounter and bot input are step-size independent", () => {
  const a = start({ boss: "moth", role: "archer" });
  const b = start({ boss: "moth", role: "archer" });
  a.advance(30_000);
  for (let t = 1; t <= 30_000; t += 7) {
    b.advance(t);
  }
  b.advance(30_000);
  assert.deepEqual(a.snapshot(), b.snapshot());
  const snapshot = a.snapshot();
  snapshot.events[0].key = "k";
  snapshot.players[0].hits = 999;
  assert.notEqual(a.snapshot().events[0].key, "k");
  assert.notEqual(a.snapshot().players[0].hits, 999);
});
