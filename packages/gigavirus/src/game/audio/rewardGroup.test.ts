import { describe, expect, it } from "vite-plus/test";
import type { SimEvent } from "../../sim/events.ts";
import type { PlayHandle } from "./audio.ts";
import { fanBurst, isWindUp, REWARD_QUIET_S, RewardGroup } from "./rewardGroup.ts";

const CATCH_S = 0.38;
const SHRINK_S = 1.05;
const RATES = [0.96, 1, 1.04];
const FRAME = 1 / 60;

class FakeAudio {
  now = 0;
  private readonly last = new Map<string, number>();
  readonly sounds: Array<{ key: string; at: number; end: number; stoppedAt: number }> = [];

  play(key: string, length: number, rate: number): PlayHandle | null {
    if (this.now - (this.last.get(key) ?? Number.NEGATIVE_INFINITY) < 0.025) {
      return null;
    }
    this.last.set(key, this.now);
    const s = {
      key,
      at: this.now,
      end: this.now + length / rate,
      stoppedAt: Number.POSITIVE_INFINITY,
    };
    this.sounds.push(s);
    return {
      stop: () => {
        s.stoppedAt = Math.min(s.stoppedAt, this.now);
      },
    };
  }

  audibleDuring(from: number, to: number): number {
    return this.sounds.filter((s) => Math.max(s.at, from) < Math.min(s.end, s.stoppedAt, to))
      .length;
  }
}

type Step = { t: number; kind: "onset" | "catch"; order: number };

function offsets(): Array<number> {
  const out: Array<number> = [];
  for (let d = -REWARD_QUIET_S; d <= REWARD_QUIET_S + 1e-9; d += 0.005) {
    out.push(Math.round(d * 1000) / 1000);
  }
  for (let f = -24; f <= 24; f++) {
    out.push(f * FRAME);
  }
  return out;
}

function run(steps: ReadonlyArray<Step>, rate: number): FakeAudio {
  const audio = new FakeAudio();
  const group = new RewardGroup();
  const sorted = [...steps].sort((a, b) => a.t - b.t || a.order - b.order);
  for (const s of sorted) {
    audio.now = s.t;
    if (s.kind === "onset") {
      group.onset(s.t);
    } else {
      group.play(s.t, () => audio.play("sfx.colony.seed.catch", CATCH_S, rate));
      group.play(s.t, () => audio.play("sfx.apex.shrink", SHRINK_S, rate));
    }
  }
  return audio;
}

const ONSETS = [1.6, 2.6, 4.46, 5.5, 7.32, 10.18];

function onsets(order: number): Array<Step> {
  return ONSETS.map((t) => ({ t, kind: "onset", order }));
}

describe("the Colony reward group never masks a wind-up", () => {
  it("cuts or skips one catch and its shrink at every offset from -0.4 to +0.4 s around each onset", () => {
    for (const rate of RATES) {
      for (const d of offsets()) {
        for (const order of [0, 1]) {
          const steps = onsets(1 - order);
          for (const t of ONSETS) {
            steps.push({ t: t + d, kind: "catch", order });
          }
          const audio = run(steps, rate);
          for (const t of ONSETS) {
            expect(
              audio.audibleDuring(t, t + REWARD_QUIET_S),
              `rate ${rate} offset ${d} order ${order} onset ${t}`,
            ).toBe(0);
          }
        }
      }
    }
  });

  it("cuts simultaneous and staggered catches before an onset, even when the second play is throttled", () => {
    for (const rate of RATES) {
      for (const d of offsets().filter((x) => x <= 0)) {
        for (const gap of [0, FRAME / 2, FRAME, 0.073, 0.133, 0.3]) {
          const steps = onsets(1);
          for (const t of ONSETS) {
            steps.push(
              { t: t + d - gap, kind: "catch", order: 0 },
              { t: t + d, kind: "catch", order: 0 },
            );
          }
          const audio = run(steps, rate);
          for (const t of ONSETS) {
            expect(
              audio.audibleDuring(t, t + REWARD_QUIET_S),
              `rate ${rate} offset ${d} gap ${gap}`,
            ).toBe(0);
          }
        }
      }
    }
  });

  it("skips simultaneous and staggered catches after an onset", () => {
    for (const d of offsets().filter((x) => x >= 0)) {
      for (const gap of [0, FRAME, 0.073]) {
        const steps = onsets(0);
        for (const t of ONSETS) {
          steps.push(
            { t: t + d, kind: "catch", order: 1 },
            { t: t + d + gap, kind: "catch", order: 1 },
          );
        }
        const audio = run(steps, 1);
        for (const t of ONSETS) {
          expect(audio.audibleDuring(t, t + REWARD_QUIET_S), `offset ${d} gap ${gap}`).toBe(0);
        }
      }
    }
  });

  it("stops everything live on a restart and still rewards catches clear of any onset", () => {
    const audio = new FakeAudio();
    const group = new RewardGroup();
    audio.now = 1;
    group.play(1, () => audio.play("sfx.colony.seed.catch", CATCH_S, 1));
    group.play(1, () => audio.play("sfx.apex.shrink", SHRINK_S, 1));
    expect(audio.audibleDuring(1.2, 1.21)).toBe(2);
    audio.now = 1.25;
    group.reset();
    expect(audio.audibleDuring(1.25, 3)).toBe(0);
    audio.now = 1.3;
    group.play(1.3, () => audio.play("sfx.colony.seed.catch", CATCH_S, 1));
    expect(audio.audibleDuring(1.31, 1.32)).toBe(1);
  });

  it("treats every Colony wind-up and the flip as an onset", () => {
    const base = { id: 1, x: 0, y: 0, lead: 0.75 };
    const windUps: Array<SimEvent> = [
      { type: "colonyAttack", kind: "pollen", phase: "tell", ...base },
      { type: "colonyAttack", kind: "pollen", phase: "charge", ...base },
      { type: "colonyAttack", kind: "sling", phase: "tell", ...base },
      { type: "colonyAttack", kind: "pod", phase: "tell", ...base },
      { type: "colonyAttack", kind: "fan", phase: "tell", ...base },
      { type: "colonyAttack", kind: "scar", phase: "tell", ...base },
      { type: "colonyAttack", kind: "scar", phase: "charge", ...base },
      { type: "bossTelegraph", id: 1, kind: "surge", x: 0, y: 0, tx: 1, ty: 0 },
      { type: "bossEdible", id: 1, edible: true },
    ];
    for (const e of windUps) {
      expect(isWindUp(e)).toBe(true);
    }
    expect(isWindUp({ type: "colonyAttack", kind: "pollen", phase: "fire", ...base })).toBe(false);
    expect(isWindUp({ type: "colonyAttack", kind: "fan", phase: "fire", ...base })).toBe(false);
    expect(isWindUp({ type: "bossEdible", id: 1, edible: false })).toBe(false);
  });

  it("plays the fan burst once for a fan that fires and never for one that is cancelled", () => {
    const base = { id: 7, x: 0, y: 0, lead: 0 };
    const tell: SimEvent = { type: "colonyAttack", kind: "fan", phase: "tell", ...base, lead: 0.5 };
    const fire: SimEvent = { type: "colonyAttack", kind: "fan", phase: "fire", ...base };
    const cancel: SimEvent = { type: "colonyAttack", kind: "fan", phase: "cancel", ...base };
    expect([tell, cancel].filter(fanBurst)).toHaveLength(0);
    expect([tell, fire].filter(fanBurst)).toHaveLength(1);
    expect(isWindUp(tell)).toBe(true);
    expect(isWindUp(cancel)).toBe(false);
  });
});
