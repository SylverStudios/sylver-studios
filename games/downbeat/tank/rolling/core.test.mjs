import assert from "node:assert/strict";
import test from "node:test";
import { FILLS, TEMPOS, grid, rollingRun } from "./core.mjs";

function notes(bar) {
  return bar.notes.map(({ step, key }) => [step, key]);
}

function play(run, index, one = "q") {
  const { bars, meter } = run.view();
  const at = index * meter.bar;
  if (one) {
    assert.equal(run.press(one, at), true);
  }
  for (const note of bars[index].notes.slice(1)) {
    assert.equal(run.press(note.key, note.at), true);
  }
}

function approach(kind) {
  const run = rollingRun({ boss: "moth", seed: 0 });
  const { bars } = run.view();
  const bar = bars.find((entry) => entry.kind === kind);
  return { run, bar };
}

const impact = ({ run, bar }) =>
  run.events.find((event) => event.type === "impact" && event.index === bar.index);

test("80/96/116 BPM share the fractional grace and all event placements", () => {
  for (const tempo of TEMPOS) {
    const meter = grid(tempo);
    assert.equal(meter.beat, 60_000 / tempo);
    const early = rollingRun({ kit: "mace", tempo });
    assert.equal(early.press("q", -meter.early - 0.01), false);
    assert.equal(early.press("q", -meter.early), true);
    assert.equal(early.view().bars[0].notes[0].input.at, 0);
    early.advance(0);
    assert.equal(early.view().hits, 1);
    assert.equal(early.press("w", meter.beat + meter.beat * 0.28), true);
    const resolution = early.view().bars[0].notes[1].input.at;
    assert.equal(resolution, meter.beat * 1.375);
    assert.equal(early.press("q", meter.beat * 1.5), true);
    assert.equal(early.events.find((e) => e.type === "rally").at, meter.beat);
    assert.equal(early.view().hits, 3);
    const late = rollingRun({ tempo });
    assert.equal(late.press("q", meter.late), false);
    assert.equal(late.view().misses, 1);
  }
});

test("normal one stays in the current mode; optional E replaces it and persists until deliberate E", () => {
  for (const kit of ["shield", "mace"]) {
    const run = rollingRun({ kit, practice: true });
    const { bars, meter } = run.view();
    assert.equal(run.press("w", 0), false);
    assert.equal(run.press("q", 0), true);
    assert.equal(run.view().stance, "attack");
    play(run, 1, "e");
    assert.equal(run.press("q", meter.bar * 2), true);
    assert.equal(bars[1].mode, "brace");
    assert.equal(bars[2].mode, "brace");
    assert.equal(run.press("e", meter.bar * 2 + meter.beat), false);
    assert.equal(run.press("e", meter.bar * 3 - meter.beat * 0.12), true);
    assert.equal(run.projectedMode(3), "attack");
    assert.equal(run.press("q", meter.bar * 3), false);
    assert.equal(run.view().stance, "attack");
  }
});

test("the R fill uses the previewed notes, preserves the prior stance and enforces cooldown", () => {
  for (const [kit, fill] of Object.entries(FILLS)) {
    const run = rollingRun({ kit, practice: true });
    const { bars, meter } = run.view();
    play(run, 0, "e");
    assert.equal(run.press("r", meter.bar - meter.early / 2), true);
    assert.deepEqual(notes(bars[1]).slice(1), fill.slice(1));
    assert.equal(run.press("q", meter.bar), false);
    for (const note of bars[1].notes.slice(1)) {
      assert.equal(run.press(note.key, note.at), true);
    }
    assert.equal(bars[1].mode, "fill");
    assert.equal(run.view().stance, "brace");
    run.advance(2 * meter.bar);
    assert.equal(bars[2].mode, "brace");
    assert.equal(run.press("r", 2 * meter.bar), false);
    play(run, 2);
    assert.equal(bars[2].mode, "brace");
    assert.equal(run.press("r", 3 * meter.bar), false);
    play(run, 3);
    assert.equal(run.press("r", 4 * meter.bar), true);
    assert.equal(run.view().hits, fill.length * 4 + 1);
    assert.equal(run.view().misses, 0);
  }
});

test("a missed one or an ineligible switch leaves the bar and clock intact", () => {
  const run = rollingRun({ kit: "mace" });
  const { bars, meter } = run.view();
  assert.equal(run.press("e", meter.late + 1), false);
  assert.equal(run.press("w", meter.beat), true);
  assert.equal(run.press("q", meter.beat * 1.5), true);
  assert.equal(run.press("q", meter.beat * 3), true);
  assert.equal(run.press("w", meter.beat * 3.5), true);
  assert.equal(run.view().hits, 4);
  assert.equal(run.view().misses, 1);
  run.advance(meter.bar);
  assert.equal(bars[0].mode, "attack");
  assert.equal(bars[1].mode, "attack");
  assert.equal(run.view().t, meter.bar);
});

test("attacking, bracing and interrupting cause different outcomes on the same announced beat", () => {
  const guarded = approach("slam");
  const exposed = approach("slam");
  play(guarded.run, guarded.bar.index, "e");
  play(exposed.run, exposed.bar.index);
  assert.equal(impact(guarded).damage, 8);
  assert.equal(impact(exposed).damage, 32);

  const { run, bar } = approach("charge");
  const { meter } = run.view();
  const at = bar.notes[1].at;
  assert.equal(run.press("q", at + meter.late - 0.01), true);
  run.advance(at + meter.beat / 2);
  assert.equal(bar.interrupted, true);
  assert.equal(
    run.events.some((event) => event.type === "impact" && event.index === bar.index),
    false,
  );
  assert.equal(run.view().breakReady, bar.index + 2);
});

test("playing both learned kit patterns with occasional purposeful changes can clear at every tempo", () => {
  for (const tempo of TEMPOS) {
    for (const kit of ["shield", "mace"]) {
      for (const boss of ["gate", "moth"]) {
        const run = rollingRun({ boss, kit, tempo });
        const { bars } = run.view();
        for (const bar of bars) {
          if (run.view().phase !== "playing") {
            break;
          }
          const charge = run.available(bar.index, "break");
          const needsGuard = bar.kind === "slam" || (bar.kind === "charge" && !charge);
          const one =
            needsGuard !== (run.view().stance === "brace")
              ? "e"
              : !needsGuard && run.available(bar.index, "fill")
                ? "r"
                : "q";
          run.press(one, bar.notes[0].at);
          for (const note of bar.notes.slice(1)) {
            run.press(charge && note.step === 1 ? "q" : note.key, note.at);
          }
        }
        assert.equal(run.view().phase, "won", `${tempo}/${kit}/${boss}`);
      }
    }
  }
});
