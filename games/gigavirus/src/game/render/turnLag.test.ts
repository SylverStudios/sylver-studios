import { describe, expect, it } from "vite-plus/test";
import { TurnLag } from "./turnLag.ts";

const DEG = Math.PI / 180;
const RATES = [30, 60, 120];

interface Sample {
  t: number;
  axis: number;
  tip: number;
}

function drive(hz: number, secs: number, heading: (t: number) => number): Array<Sample> {
  const lag = new TurnLag();
  const out: Array<Sample> = [];
  let prev = heading(0);
  for (let i = 1; i <= Math.round(secs * hz); i++) {
    const h = heading(i / hz);
    lag.update(h - prev, 1 / hz);
    prev = h;
    out.push({ t: i / hz, axis: lag.axisLag(), tip: lag.tip });
  }
  return out;
}

function at(rows: Array<Sample>, t: number): Sample {
  const row = rows.find((r) => Math.abs(r.t - t) < 1e-9);
  if (!row) {
    throw new Error(`no sample at ${t}`);
  }
  return row;
}

function steady(settle: number): number {
  return ((300 * settle) / 3) * (1 - Math.exp((-3 * 0.2) / settle));
}

function sameAtEveryRate(heading: (t: number) => number): Array<Array<Sample>> {
  const runs = RATES.map((hz) => drive(hz, 0.5, heading));
  for (let n = 1; n <= 15; n++) {
    const [a, ...rest] = runs.map((r) => at(r, n / 30));
    for (const b of rest) {
      expect(b.axis, `axis at ${n}/30 s`).toBeCloseTo(a.axis, 9);
      expect(b.tip, `tip at ${n}/30 s`).toBeCloseTo(a.tip, 9);
    }
  }
  return runs;
}

describe("turn lag", () => {
  it("is the same at 30, 60 and 120 Hz through a steady turn", () => {
    const runs = sameAtEveryRate((t) => Math.min(t, 0.2) * 300 * DEG);
    const end = at(runs[0], 0.2);
    expect(end.axis / DEG).toBeCloseTo(steady(0.08), 6);
    expect(end.tip / DEG).toBeCloseTo(steady(0.14), 6);
    expect(at(runs[0], 0.3).tip / DEG).toBeCloseTo(steady(0.14) * Math.exp(-0.3 / 0.14), 6);
  });

  it("is the same at 30, 60 and 120 Hz after a snap the sim made at a frame start", () => {
    const runs = sameAtEveryRate((t) => (t > 0.1 + 1e-9 ? -120 * DEG : 0));
    expect(at(runs[0], 0.2).axis / DEG).toBeCloseTo(60 * Math.exp(-0.3 / 0.08), 6);
    expect(at(runs[0], 0.2).tip / DEG).toBeCloseTo(-120 * Math.exp(-0.3 / 0.14), 6);
    expect(at(runs[2], 0.1 + 1 / 60).axis / DEG).toBeCloseTo(12, 9);
  });

  it("caps the stretch axis at 12 degrees and turns it the shortest way", () => {
    const lag = new TurnLag();
    lag.update(80 * DEG, 1 / 120);
    expect(lag.axisLag() / DEG).toBeCloseTo(12, 9);
    const back = new TurnLag();
    back.update(100 * DEG, 1 / 120);
    expect(back.axisLag() / DEG).toBeCloseTo(-12, 9);
  });

  it("leaves the stretch axis alone on a reversal while the tail swings round", () => {
    const lag = new TurnLag();
    lag.update(Math.PI, 1 / 60);
    expect(lag.axisLag()).toBeCloseTo(0, 12);
    expect(lag.tip / DEG).toBeCloseTo(180 * Math.exp(-3 / 0.14 / 60), 6);
  });
});
