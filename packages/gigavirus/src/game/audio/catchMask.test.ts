import { describe, expect, it } from "vite-plus/test";
import type { PlayHandle } from "./audio.ts";
import { CATCH_MASK_S, CatchMask } from "./catchMask.ts";

const CATCH_S = 0.38;
const RATES = [0.96, 1, 1.04];
const FRAME = 1 / 60;

class FakeAudio {
  now = 0;
  private last = Number.NEGATIVE_INFINITY;
  readonly sounds: Array<{ at: number; end: number; stoppedAt: number }> = [];

  catchSound(rate: number): PlayHandle | null {
    if (this.now - this.last < 0.025) {
      return null;
    }
    this.last = this.now;
    const s = { at: this.now, end: this.now + CATCH_S / rate, stoppedAt: Number.POSITIVE_INFINITY };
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

  audibleAt(t: number): number {
    return this.audibleDuring(t, t + 1e-6);
  }
}

function offsets(): Array<number> {
  const out: Array<number> = [];
  for (let d = -CATCH_MASK_S; d <= CATCH_MASK_S + 1e-9; d += 0.005) {
    out.push(Math.round(d * 1000) / 1000);
  }
  for (let f = -24; f <= 24; f++) {
    out.push(f * FRAME);
  }
  return out;
}

type Step = { t: number; kind: "charge" | "catch"; order: number };

function runTimeline(steps: ReadonlyArray<Step>, rate: number): FakeAudio {
  const audio = new FakeAudio();
  const mask = new CatchMask();
  const sorted = [...steps].sort((a, b) => a.t - b.t || a.order - b.order);
  for (const s of sorted) {
    audio.now = s.t;
    if (s.kind === "charge") {
      mask.charge(s.t);
    } else {
      mask.play(s.t, () => audio.catchSound(rate));
    }
  }
  return audio;
}

describe("a seed catch never masks a Pollen wind-up", () => {
  const charges = [1.6, 4.46, 7.32, 10.18];

  it("plays a catch at every offset from -0.4 to +0.4 s around each charge start", () => {
    for (const rate of RATES) {
      for (const d of offsets()) {
        for (const order of [0, 1]) {
          const steps: Array<Step> = charges.map((t) => ({ t, kind: "charge", order: 1 - order }));
          for (const t of charges) {
            steps.push({ t: t + d, kind: "catch", order });
          }
          const audio = runTimeline(steps, rate);
          for (const t of charges) {
            expect(
              audio.audibleDuring(t, t + CATCH_MASK_S),
              `rate ${rate} offset ${d} order ${order} charge ${t}`,
            ).toBe(0);
          }
        }
      }
    }
  });

  it("cuts every catch still sounding, including one whose twin was throttled in the same frame", () => {
    for (const rate of RATES) {
      for (const d of offsets().filter((x) => x < 0)) {
        for (const gap of [0, FRAME, 0.1, 0.2]) {
          const steps: Array<Step> = [];
          for (const t of charges) {
            steps.push(
              { t, kind: "charge", order: 1 },
              { t: t + d - gap, kind: "catch", order: 0 },
              { t: t + d, kind: "catch", order: 0 },
            );
          }
          const audio = runTimeline(steps, rate);
          for (const t of charges) {
            expect(
              audio.audibleDuring(t, t + CATCH_MASK_S),
              `rate ${rate} offset ${d} gap ${gap}`,
            ).toBe(0);
          }
        }
      }
    }
  });

  it("still plays catches well clear of a charge", () => {
    const audio = runTimeline(
      [
        { t: 1, kind: "charge", order: 0 },
        { t: 1 + CATCH_MASK_S + 0.01, kind: "catch", order: 0 },
        { t: 3, kind: "catch", order: 0 },
      ],
      1,
    );
    expect(audio.sounds).toHaveLength(2);
    expect(audio.audibleAt(3.1)).toBe(1);
  });
});
