import { describe, expect, it } from "vite-plus/test";
import type { Rarity } from "../../sim/mutations.ts";
import {
  ARM_CAP,
  ARM_MIN,
  ArmGate,
  crossesCard,
  FOCUS_LIFT,
  focusGrow,
  headroom,
  popClear,
  popLimit,
  DRAFT_PARTICLE_CAP,
  DRAFT_UNDER_CAP,
  TIER,
  TIER_MARK,
  dealOrder,
  fanfare,
  framePoint,
  frameSpawn,
  recolorCard,
  revealPlan,
} from "./tiers.ts";
import type { Fanfare } from "./tiers.ts";

const DRAFT: ReadonlyArray<Rarity> = ["common", "rare", "epic", "legendary"];
const DANGER = 0xff_4b_2b;

function rgb(c: number): [number, number, number] {
  return [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff];
}

function hue(c: number): number {
  const [r, g, b] = rgb(c).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) {
    return 0;
  }
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

function luma(c: number): number {
  const [r, g, b] = rgb(c);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

describe("tier colours", () => {
  it("are green, blue, purple and orange", () => {
    expect(hue(TIER.common.base)).toBeGreaterThan(80);
    expect(hue(TIER.common.base)).toBeLessThan(140);
    expect(hue(TIER.rare.base)).toBeGreaterThan(200);
    expect(hue(TIER.rare.base)).toBeLessThan(230);
    expect(hue(TIER.epic.base)).toBeGreaterThan(260);
    expect(hue(TIER.epic.base)).toBeLessThan(290);
    expect(hue(TIER.legendary.base)).toBeGreaterThan(20);
    expect(hue(TIER.legendary.base)).toBeLessThan(40);
  });

  it("keep Legendary orange clear of danger red", () => {
    expect(hue(TIER.legendary.base) - hue(DANGER)).toBeGreaterThanOrEqual(15);
  });

  it("give each tier a light step for text and a dark step for fills", () => {
    for (const r of DRAFT) {
      expect(luma(TIER[r].light)).toBeGreaterThan(luma(TIER[r].base));
      expect(luma(TIER[r].dark)).toBeLessThan(luma(TIER[r].base));
      expect(luma(TIER[r].light) - luma(TIER[r].dark)).toBeGreaterThan(110);
    }
  });
});

describe("tier marks", () => {
  it("climb in rank, frame weight and pips, so greyscale still ranks them", () => {
    for (let i = 1; i < DRAFT.length; i++) {
      const a = TIER_MARK[DRAFT[i - 1]];
      const b = TIER_MARK[DRAFT[i]];
      expect(b.rank).toBeGreaterThan(a.rank);
      expect(b.weight).toBeGreaterThan(a.weight);
      expect(b.pips).toBeGreaterThan(a.pips);
      expect(b.corners).toBeGreaterThanOrEqual(a.corners);
    }
  });

  it("keep the frame line inside the 4 ui px band that card text never enters", () => {
    for (const r of DRAFT) {
      expect(TIER_MARK[r].weight).toBeLessThanOrEqual(4);
    }
  });
});

function spawned(f: Fanfare): number {
  return f.puff + f.ring + 2 * f.burst;
}

describe("fanfare", () => {
  for (const calm of [false, true]) {
    it(`climbs with tier${calm ? " when calm" : ""}`, () => {
      for (let i = 1; i < DRAFT.length; i++) {
        const a = fanfare(DRAFT[i - 1], calm);
        const b = fanfare(DRAFT[i], calm);
        expect(b.glow).toBeGreaterThan(a.glow);
        expect(b.dim).toBeGreaterThanOrEqual(a.dim);
        expect(b.pop).toBeGreaterThan(a.pop);
        expect(b.puff + b.ring + b.burst).toBeGreaterThan(a.puff + a.ring + a.burst);
      }
    });
  }

  it("calm drops rays, sheen runs, orbiting motes, sparkle, punch and shake", () => {
    for (const r of DRAFT) {
      const f = fanfare(r, true);
      expect(f.rays + f.sheen + f.motes + f.sparkle + f.punch + f.shake).toBe(0);
    }
  });

  it("only Legendary has an anticipation beat, a music dip, shake, standing rays and a continuous foil", () => {
    for (const r of DRAFT) {
      const f = fanfare(r, false);
      const legendary = r === "legendary";
      expect(f.anticipationMs > 0).toBe(legendary);
      expect(f.duck < 1).toBe(legendary);
      expect(f.shake > 0).toBe(legendary);
      expect(f.rayRest > 0).toBe(legendary);
      expect(f.sheen > 0 && f.sheenGapMs <= 0).toBe(legendary);
    }
  });

  it("keeps something alive at rest on every tier above Common, and nothing on Common", () => {
    const c = fanfare("common", false);
    expect(c.sheen + c.motes + c.sparkle + c.rays * c.rayRest + c.breathe).toBe(0);
    expect(fanfare("rare", false).sheen).toBeGreaterThan(0);
    expect(fanfare("epic", false).motes).toBeGreaterThan(0);
    expect(fanfare("epic", false).breathe).toBeGreaterThan(0);
    expect(fanfare("legendary", false).sparkle).toBeGreaterThan(0);
    expect(fanfare("legendary", false).breathe).toBeGreaterThan(fanfare("epic", false).breathe);
  });

  it("gives Legendary about twice Epic's reveal", () => {
    const e = fanfare("epic", false);
    const l = fanfare("legendary", false);
    expect(l.burst).toBeGreaterThanOrEqual(2 * e.burst);
    expect(l.rays * l.rayLen).toBeGreaterThanOrEqual(2 * e.rays * e.rayLen);
    expect(l.flash).toBeGreaterThan(e.flash);
    expect(l.popHoldMs).toBeGreaterThan(e.popHoldMs);
  });

  it("a full row's reveal and pick fit the two pooled emitters, glints included", () => {
    const land = DRAFT.reduce(
      (n, r) => n + spawned(fanfare(r, false)) + 2 * fanfare(r, false).sparkle,
      0,
    );
    const pick = spawned(fanfare("legendary", false));
    const anticipation = 14;
    expect(land + pick + anticipation).toBeLessThanOrEqual(DRAFT_PARTICLE_CAP + DRAFT_UNDER_CAP);
  });
});

describe("reveal order", () => {
  it("deals lowest tier first and Legendary last, after Epic", () => {
    expect(dealOrder(["legendary", "common", "epic"])).toEqual([1, 2, 0]);
    expect(dealOrder(["epic", "rare", "rare", "legendary"])).toEqual([1, 2, 0, 3]);
  });

  it("holds picks until every card has landed, never past the 3.0 s floor", () => {
    for (const calm of [false, true]) {
      const plan = revealPlan(["legendary", "epic", "rare", "common"], 140, calm);
      expect(plan.start[0]).toBeGreaterThan(plan.start[1]);
      expect(plan.start[1]).toBeGreaterThan(plan.start[2]);
      expect(plan.arm).toBe(plan.readable);
      expect(plan.arm).toBeLessThan(1500);
      expect(plan.arm).toBeLessThanOrEqual(ARM_CAP);
    }
    const commons = revealPlan(["common", "common", "common"], 140, false);
    expect(commons.arm).toBeLessThan(800);
  });

  it("caps the hold at 3.0 s however long the row", () => {
    const long = revealPlan(new Array<Rarity>(30).fill("epic"), 140, false);
    expect(long.readable).toBeGreaterThan(ARM_CAP);
    expect(long.arm).toBe(ARM_CAP);
  });
});

describe("framePoint", () => {
  it("runs the frame line clockwise from the top-left corner", () => {
    expect(framePoint(100, 60, 0, 2)).toEqual({ x: -48, y: -28 });
    expect(framePoint(100, 60, 0.25, 2)).toEqual({ x: 28, y: -28 });
    expect(framePoint(100, 60, 0.5, 2)).toEqual({ x: 48, y: 28 });
    expect(framePoint(100, 60, 1.5, 2)).toEqual({ x: 48, y: 28 });
  });
});

describe("frameSpawn", () => {
  it("starts on the card's outer edge and points away from it", () => {
    for (let k = 0; k < 1; k += 0.01) {
      const e = frameSpawn(120, 50, k);
      const onEdge = Math.abs(Math.abs(e.x) - 60) < 1e-6 || Math.abs(Math.abs(e.y) - 25) < 1e-6;
      expect(onEdge).toBe(true);
      expect(e.x * e.nx + e.y * e.ny).toBeGreaterThan(0);
    }
  });
});

describe("recolorCard", () => {
  const MAGENTA = [0xe6, 0x0c, 0xca, 255];
  const FACE = [0x00, 0x24, 0x2a, 255];
  const run = (rarity: Rarity, keepBezel: boolean) => {
    const px = new Uint8ClampedArray([...MAGENTA, ...FACE, 0, 0, 0, 0]);
    recolorCard(px, rarity, keepBezel);
    return px;
  };

  it("turns the magenta bezel into the tier's own hue", () => {
    for (const r of ["common", "rare", "epic"] as const) {
      const px = run(r, false);
      const got = (px[0] << 16) | (px[1] << 8) | px[2];
      expect(Math.abs(hue(got) - hue(TIER[r].base))).toBeLessThan(25);
    }
  });

  it("washes the face toward the tier and leaves transparent pixels alone", () => {
    const px = run("common", false);
    expect(px[5]).toBeGreaterThan(FACE[1]);
    expect(Array.from(px.slice(8))).toEqual([0, 0, 0, 0]);
  });

  it("keeps the Legendary art's own bezel", () => {
    const px = run("legendary", true);
    expect(Array.from(px.slice(0, 4))).toEqual(MAGENTA);
  });
});

describe("ArmGate", () => {
  it("never opens picks before the last card has landed, however long the deal", () => {
    const gate = new ArmGate(3, 0);
    gate.land();
    gate.land();
    expect(gate.wait(1200)).toBeNull();
    gate.land();
    expect(gate.wait(1200)).toBe(0);
  });

  it("holds the old 420 ms floor when the cards land early", () => {
    const gate = new ArmGate(1, 1000);
    gate.land();
    expect(gate.wait(1100)).toBe(ARM_MIN - 100);
  });

  it("opens at the 3.0 s cap even if a landing never reports", () => {
    const gate = new ArmGate(2, 0);
    expect(gate.wait(ARM_CAP - 1)).toBeNull();
    expect(gate.wait(ARM_CAP)).toBe(0);
  });
});

describe("neighbours", () => {
  const right = { x: 110, y: 0, w: 100, h: 60 };

  it("sends a spark headed over the next card's face behind the cards", () => {
    expect(crossesCard(100, 30, 140, 30, [right])).toBe(true);
    expect(crossesCard(100, 30, 100, -30, [right])).toBe(false);
  });

  it("caps a pop so the card grows at most into the gap, never over its neighbour", () => {
    const cap = popLimit(1.22, 170, 4);
    expect(((cap - 1) * 170) / 2).toBeLessThan(4 / 2);
    expect(popLimit(1.22, 100, 400)).toBe(1.22);
    expect(popLimit(1.07, 170, 0)).toBe(1);
  });
});

describe("draft headroom", () => {
  it("keeps a focused, popped card and its chip below the subtitle at every card height", () => {
    for (const rise of [6, 12, 20]) {
      for (let ch = 40; ch <= 176; ch++) {
        for (const pop of [1, 1.07, 1.16, 1.22]) {
          const scale = (1 + focusGrow(ch)) * popClear(pop, ch);
          const reach = rise + FOCUS_LIFT + (ch / 2) * (scale - 1);
          expect(reach).toBeLessThanOrEqual(headroom(rise));
        }
      }
    }
  });
});
