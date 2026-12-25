import assert from "node:assert/strict";
import test from "node:test";
import { BEAT_MS, EARLY_MS, LATE_MS } from "../core.mjs";
import { BAR_LIMIT, BAR_MS, createTankRun, KITS } from "./core.mjs";

function onBar(run, index) {
  run.advance(index * BAR_MS);
  return run.view().bar;
}

function untilCall(run, kind) {
  for (let index = 0; index < BAR_LIMIT; index++) {
    const bar = onBar(run, index);
    if (bar.kind === kind) {
      return bar;
    }
  }
  assert.fail(`No ${kind} in this chart`);
}

function timeline(seed) {
  const run = createTankRun({ seed });
  return Array.from({ length: 4 }, (_, i) => onBar(run, i).kind);
}

test("fixed hand phrases and extra eighths, with a real rest in the twin maces", () => {
  assert.deepEqual(KITS.shield.phrase, [
    [0, "q"],
    [1, "w"],
    [2, "q"],
    [3, "w"],
  ]);
  assert.deepEqual(KITS.mace.phrase, [
    [0, "q"],
    [1, "w"],
    [1.5, "q"],
    [3, "q"],
    [3.5, "w"],
  ]);
});

test("W on one cuts a slam for either kit; Q instead doubles equally timed strikes", () => {
  for (const kit of Object.keys(KITS)) {
    const guard = createTankRun({ kit });
    const press = createTankRun({ kit });
    const a = untilCall(guard, "slam");
    const b = untilCall(press, "slam");
    assert.equal(a.index, b.index);
    assert.equal(guard.press("w", a.notes[0].at), true);
    assert.equal(press.press("q", b.notes[0].at), true);
    for (const note of a.notes.slice(1)) {
      assert.equal(guard.press(note.key, note.at), true);
      assert.equal(press.press(note.key, note.at), true);
    }
    const impact = (run) =>
      run.events.find((event) => event.type === "impact" && event.bar === a.index);
    assert.equal(impact(guard).damage, 8);
    assert.equal(impact(press).damage, 32);
    const swing = (run) =>
      run.events.find((event) => event.type === "hit" && event.bar === a.index && event.beat === 1);
    assert.equal(swing(press).damage, 2 * swing(guard).damage);
    assert.equal(onBar(guard, a.index + 1).stance, null);
  }
});

test("rally lands on two, archer opening on four, and both alter the same-beat strike", () => {
  const run = createTankRun();
  const bar = onBar(run, 0);
  assert.equal(run.view().next.index, 1);
  run.press("q", 0);
  run.press("w", BEAT_MS - EARLY_MS);
  assert.equal(bar.landed, false);
  run.advance(BEAT_MS);
  assert.equal(bar.empowered, "rally");
  assert.equal(run.events.find((e) => e.type === "rally").at, BEAT_MS);
  assert.equal(run.events.find((e) => e.type === "hit" && e.beat === 1).damage, 18);
  const exposed = untilCall(run, "break");
  run.press("w", exposed.index * BAR_MS + 3 * BEAT_MS);
  assert.equal(exposed.empowered, "break");
  assert.equal(run.events.at(-1).damage, 11);
});

test("optional Q replaces W on a charge, including the very late cutoff, and cools down", () => {
  const run = createTankRun({ boss: "moth", seed: 0 });
  const bar = untilCall(run, "charge");
  const note = bar.notes.find((entry) => entry.beat === 1);
  assert.equal(run.canInterrupt(bar), true);
  assert.equal(run.press("q", note.at + LATE_MS - 0.1), true);
  run.advance(note.at + 200);
  assert.equal(bar.interrupted, true);
  assert.equal(bar.empowered, "break");
  assert.equal(
    run.events.some((event) => event.type === "impact" && event.bar === bar.index),
    false,
  );
  assert.equal(run.canInterrupt({ kind: "charge", index: bar.index + 1 }), false);
  assert.equal(run.canInterrupt({ kind: "charge", index: bar.index + 2 }), true);
  const standard = createTankRun({ boss: "moth", seed: 0 });
  untilCall(standard, "charge");
  assert.equal(standard.press("w", note.at), true);
  standard.advance(note.at + 200);
  assert.equal(
    standard.events.find((event) => event.type === "impact" && event.bar === bar.index).damage,
    25,
  );
});

test("late cutoff, half-beat recovery and an unplayed 1 do not erase the phrase", () => {
  const run = createTankRun({ kit: "mace", practice: true });
  const bar = onBar(run, 0);
  assert.equal(run.press("q", LATE_MS), false);
  assert.equal(bar.notes[0].status, "miss");
  assert.equal(bar.stance, null);
  assert.equal(run.press("w", BEAT_MS + 130), true);
  const armed = run.events.at(-1);
  assert.equal(armed.type, "armed");
  assert.ok(armed.resolveAt > BEAT_MS + 130 && armed.resolveAt < BEAT_MS * 1.5);
  assert.equal(run.press("q", BEAT_MS * 1.5 - 35), true);
  run.advance(BEAT_MS * 2);
  assert.equal(run.view().hits, 2);
  assert.equal(run.view().misses, 1);
  assert.equal(run.press("q", BAR_MS - EARLY_MS), true);
  assert.equal(onBar(run, 1).stance, "press");
});

test("seeds reshuffle calls, not the groove; planning clears either boss with either kit", () => {
  assert.notDeepEqual(timeline(42), timeline(700));
  for (const kit of Object.keys(KITS)) {
    for (const boss of ["gate", "moth"]) {
      for (const seed of [0, 42, 77, 700, 9001]) {
        const run = createTankRun({ kit, boss, seed });
        for (let i = 0; i < BAR_LIMIT && run.view().phase === "playing"; i++) {
          const bar = onBar(run, i);
          if (run.view().phase !== "playing") {
            break;
          }
          const interrupt = run.canInterrupt(bar);
          for (const note of bar.notes) {
            const key =
              note.beat === 0 && (bar.kind === "slam" || (bar.kind === "charge" && !interrupt))
                ? "w"
                : note.beat === 1 && interrupt
                  ? "q"
                  : note.key;
            run.press(key, note.at - 46);
          }
          run.advance((i + 1) * BAR_MS - 1);
        }
        assert.equal(run.view().phase, "won", `${kit}/${boss}/${seed}`);
      }
    }
  }
});
