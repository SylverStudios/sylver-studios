import { Raster, animated, ramp } from "./core.ts";
import type { Sheet } from "./core.ts";
import {
  around,
  capsule,
  circle,
  ellipse,
  fill,
  outline,
  outlineOutside,
  curve,
  shade,
} from "./shade.ts";

const BODY = ramp("#3b0b55", "#6d179b", "#a126d0", "#e03cff", "#f487ff", "#ffd4f4");
const STALK = ramp("#3b0b55", "#7a1aa8", "#b52ee0", "#e85cff", "#f9a6ff");
const BULB = ramp("#3b0b55", "#b52ee0", "#f07bff", "#ffb0f4", "#ffdcf6", "#fff6fd");
const CORE = ramp("#a126d0", "#f07ee8", "#ffb3ec", "#ffd6f3", "#ffecf9", "#ffffff");

interface Tier {
  size: number;
  radius: number;
  spikes: number;
  long: number;
  short: number;
  bulb: number;
  bulbShort: number;
  stalk: number;
  core: number;
  genome: boolean;
  dither: number;
}

const TIERS: ReadonlyArray<Tier> = [
  {
    size: 32,
    radius: 12,
    spikes: 8,
    long: 13.2,
    short: 13.2,
    bulb: 0,
    bulbShort: 0,
    stalk: 0,
    core: 4.2,
    genome: false,
    dither: 0,
  },
  {
    size: 48,
    radius: 20,
    spikes: 10,
    long: 21.2,
    short: 21.2,
    bulb: 0,
    bulbShort: 0,
    stalk: 0,
    core: 6.5,
    genome: false,
    dither: 0,
  },
  {
    size: 96,
    radius: 32,
    spikes: 12,
    long: 41.5,
    short: 38,
    bulb: 3.6,
    bulbShort: 3,
    stalk: 1.7,
    core: 10.5,
    genome: true,
    dither: 0.12,
  },
  {
    size: 128,
    radius: 52,
    spikes: 16,
    long: 58.6,
    short: 55.6,
    bulb: 4,
    bulbShort: 3.4,
    stalk: 2,
    core: 15,
    genome: true,
    dither: 0.12,
  },
];

function spikeAngle(t: Tier, i: number): number {
  return -Math.PI / 2 + (i * Math.PI * 2) / t.spikes;
}

function base(t: Tier): Raster {
  const r = new Raster(t.size, t.size);
  const c = t.size / 2;
  if (t.stalk > 0) {
    for (let i = 0; i < t.spikes; i++) {
      const a = spikeAngle(t, i);
      const tip = i % 2 === 0 ? t.long : t.short;
      const ax = c + Math.cos(a) * (t.radius - 3);
      const ay = c + Math.sin(a) * (t.radius - 3);
      const bx = c + Math.cos(a) * tip;
      const by = c + Math.sin(a) * tip;
      shade(r, capsule(ax, ay, bx, by, t.stalk + 0.4, t.stalk - 0.2), {
        ramp: STALK,
        bounds: [
          Math.min(ax, bx) - 4,
          Math.min(ay, by) - 4,
          Math.max(ax, bx) + 4,
          Math.max(ay, by) + 4,
        ],
        dome: t.stalk + 0.4,
        steps: [0.1, 0.6],
      });
    }
  }
  shade(r, circle(c, c, t.radius), {
    ramp: BODY,
    bounds: around(c, c, t.radius),
    toneLo: 1,
    steps: [-0.05, 0.3, 0.78],
    dither: t.dither,
    rim: BODY[4],
    bounce: t.radius > 16 ? BODY[2] : null,
  });
  const hx = c - t.radius * 0.45;
  const hy = c - t.radius * 0.47;
  fill(
    r,
    ellipse(hx, hy, Math.max(1.1, t.radius * 0.2), Math.max(0.6, t.radius * 0.1), -Math.PI / 4),
    BODY[5],
    undefined,
    around(hx, hy, t.radius * 0.25),
  );
  if (t.radius > 16) {
    const glow = t.core + Math.max(1.5, t.radius * 0.07);
    shade(r, circle(c, c, glow), {
      ramp: BODY,
      bounds: around(c, c, glow),
      toneLo: 3,
      steps: [0.75],
    });
  }
  return r;
}

function knob(r: Raster, x: number, y: number, bright: boolean): void {
  r.set(x, y, bright ? BULB[5] : BULB[3]);
  r.set(x + 1, y, bright ? BULB[4] : BULB[2]);
  r.set(x, y + 1, bright ? BULB[4] : BULB[2]);
  r.set(x + 1, y + 1, bright ? BULB[3] : BULB[1]);
}

function frame(t: Tier, under: Raster, f: number): Raster {
  const r = under.clone();
  const c = t.size / 2;
  const pulse = [0, 1, 2, 1][f];
  if (t.bulb > 0) {
    for (let i = 0; i < t.spikes; i++) {
      const a = spikeAngle(t, i);
      const isLong = i % 2 === 0;
      const tip = isLong ? t.long : t.short;
      const br = isLong ? t.bulb : t.bulbShort;
      const bx = c + Math.cos(a) * tip;
      const by = c + Math.sin(a) * tip;
      const shimmer = (i + f) % 4 === 0;
      shade(r, circle(bx, by, br), {
        ramp: BULB,
        bounds: around(bx, by, br),
        toneLo: shimmer ? 2 : 1,
        steps: [0.2, 0.7],
        spec: shimmer ? 0.88 : 0.96,
      });
    }
  }
  const core = t.core + (t.radius > 30 ? pulse * 0.45 : 0);
  shade(r, circle(c, c, core), {
    ramp: CORE,
    bounds: around(c, c, core),
    edge: CORE[0],
    toneLo: 1 + (pulse > 1 ? 1 : 0),
    steps: [0.15, 0.6],
    spec: 0.95,
  });
  if (t.genome) {
    const pts: Array<[number, number]> = [];
    for (let s = 0; s <= 160; s++) {
      const u = s / 160;
      const a = u * Math.PI * 3.1 + 0.6 + f * 0.25;
      const rr = core * (0.18 + 0.5 * u);
      pts.push([c + Math.cos(a) * rr, c + Math.sin(a) * rr]);
    }
    curve(r, pts, CORE[1]);
  }
  outline(r, BODY[0]);
  if (t.bulb === 0) {
    const knobs = new Raster(t.size, t.size);
    for (let i = 0; i < t.spikes; i++) {
      const a = spikeAngle(t, i);
      knob(
        knobs,
        Math.round(c + Math.cos(a) * t.long - 1),
        Math.round(c + Math.sin(a) * t.long - 1),
        (i + f) % 4 === 0,
      );
    }
    outlineOutside(knobs, BODY[0]);
    for (let i = 0; i < knobs.px.length; i++) {
      const k = knobs.px[i];
      if (k !== 0 && (r.px[i] === 0 || k !== BODY[0])) {
        r.px[i] = k;
      }
    }
  }
  return r;
}

function tier(t: Tier): () => Sheet {
  return () => {
    const under = base(t);
    return animated(
      [0, 1, 2, 3].map((f) => frame(t, under, f)),
      6,
      t.radius,
    );
  };
}

export const PLAYER = {
  "player.classic.t1": tier(TIERS[0]),
  "player.classic.t2": tier(TIERS[1]),
  "player.classic.t3": tier(TIERS[2]),
  "player.classic.t4": tier(TIERS[3]),
} satisfies Record<string, () => Sheet>;
