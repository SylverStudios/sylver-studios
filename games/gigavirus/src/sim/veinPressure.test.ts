import { afterAll, beforeAll, describe, expect, it, onTestFinished } from "vite-plus/test";
import { botInput, viewFor } from "./bot.ts";
import { aliveCap, DEBUT } from "./director.ts";
import { Sim } from "./sim.ts";
import { SPECIES, speciesById } from "./species.ts";
import { stageById, viewSpan } from "./stages.ts";
import { TUNING } from "./tuning.ts";
import { buildModifiers } from "./meta/modifiers.ts";
import type { RunCarry } from "./progression.ts";
import type { SimInput } from "./types.ts";
import { pinStagedEntrances } from "./stagedEntrances.ts";

const dt = 1 / 60;
const idle: SimInput = { moveX: 0, moveY: 0, lunge: false };

function holdAt(
  sim: Sim,
  progress: number,
  seconds: number,
  each: () => void = () => {},
  swim = false,
): void {
  const s = sim.stage;
  const r = s.startRadius + (s.criticalRadius - s.startRadius) * progress;
  for (let t = 0; t < seconds; t += dt) {
    sim.setPlayerRadius(r);
    sim.setView(viewFor(sim, 0.46));
    sim.step(dt, swim ? botInput(sim, { skill: 1 }) : idle);
    each();
  }
}

/** The swimmer radius at a Vein progress. */
function radius(progress: number | undefined): number {
  return 10 + 46 * (progress ?? 0);
}

describe("Vein size windows", () => {
  let unpin: (() => void) | undefined;
  beforeAll(() => {
    unpin = pinStagedEntrances();
  });
  afterAll(() => unpin?.());
  it("prepare the lymphocyte from r14, the neutrophil from r18, the B-cell from r24 and the monocyte from r32.5, at 1.60/1.75/1.90/2.05 of her radius", () => {
    expect(radius(SPECIES.lymphocyte.minProgress)).toBeCloseTo(14, 1);
    expect(radius(SPECIES.neutrophil.minProgress)).toBeCloseTo(18, 1);
    expect(radius(SPECIES.bcell.minProgress)).toBeCloseTo(24, 1);
    expect(radius(SPECIES.monocyte.minProgress)).toBeCloseTo(32.5, 1);
    expect(stageById("vein").debuts).toEqual({
      redcell: { ratio: 1.45, from: 11 },
      lymphocyte: { ratio: 1.6 },
      neutrophil: { ratio: 1.75 },
      bcell: { ratio: 1.9 },
      monocyte: { ratio: 2.05 },
    });
  });

  it("allow 12 lymphocytes, 12 neutrophils, 5 monocytes and 8 B-cells, and never more", () => {
    expect(
      [SPECIES.lymphocyte, SPECIES.neutrophil, SPECIES.monocyte, SPECIES.bcell].map(
        (d) => d.maxAlive,
      ),
    ).toEqual([12, 12, 5, 8]);
    const sim = new Sim({ seed: 8, stageId: "vein" });
    sim.godMode = true;
    const most: Record<string, number> = {};
    holdAt(
      sim,
      0.6,
      60,
      () => {
        const n: Record<string, number> = {};
        for (const c of sim.creatures) {
          if (c.alive) {
            n[c.species.id] = (n[c.species.id] ?? 0) + 1;
          }
        }
        for (const [id, k] of Object.entries(n)) {
          most[id] = Math.max(most[id] ?? 0, k);
        }
      },
      true,
    );
    for (const d of [SPECIES.lymphocyte, SPECIES.neutrophil, SPECIES.monocyte, SPECIES.bcell]) {
      expect(most[d.id] ?? 0).toBeLessThanOrEqual(d.maxAlive);
    }
    expect(most.neutrophil ?? 0).toBeGreaterThan(0);
    expect(most.bcell ?? 0).toBeGreaterThan(0);
  });

  it("ask for larger bodies at a .38 share by the end of the feed", () => {
    expect(stageById("vein").director?.largerShareStart).toBe(0.65);
    expect(stageById("vein").director?.largerShareEnd).toBe(0.38);
  });

  it("open the Vein with a 12 s grace and 7 s fade, apart from the Dish's 5 s pocket", () => {
    const vein = new Sim({ seed: 2, stageId: "vein" });
    vein.godMode = true;
    holdAt(vein, 0, 11.9);
    expect(vein.inGraceWindow()).toBe(true);
    holdAt(vein, 0, 0.3);
    expect(vein.inGraceWindow()).toBe(false);
    expect(vein.graceRadius()).toBeGreaterThan(0);
    holdAt(vein, 0, 7);
    expect(vein.graceRadius()).toBe(0);
    expect(stageById("dish").director?.graceTime).toBe(5);
    expect(stageById("dish").director?.graceFadeTime).toBe(4);
    expect(TUNING.director.graceTime).toBe(20);
    expect(TUNING.director.graceFadeTime).toBe(15);
  });

  it("space the Vein's first looks at least 3 s apart and keep the default 2.5 s elsewhere", () => {
    expect(TUNING.director.debutGap).toBe(2.5);
    expect(stageById("vein").director?.debutGap).toBe(3);
    const sim = new Sim({ seed: 2, stageId: "vein" });
    sim.godMode = true;
    const times: Array<number> = [];
    for (const at of [0.1, 0.19, 0.32, 0.5]) {
      holdAt(
        sim,
        at,
        15,
        () => {
          for (const e of sim.drainEvents()) {
            if (e.type === "threatDebut") {
              times.push(sim.time);
            }
          }
        },
        true,
      );
    }
    expect(times.length).toBeGreaterThanOrEqual(3);
    for (let k = 1; k < times.length; k++) {
      expect(times[k] - times[k - 1]).toBeGreaterThanOrEqual(3 - 1e-9);
    }
  });

  it("keep the Macrophage's supporting caps at 10/4/2/3 and the new caps in the feed", () => {
    const hunters = [SPECIES.lymphocyte, SPECIES.neutrophil, SPECIES.monocyte, SPECIES.bcell];
    expect(hunters.map((d) => aliveCap({ bossActive: false }, d))).toEqual([12, 12, 5, 8]);
    expect(hunters.map((d) => aliveCap({ bossActive: true }, d))).toEqual([10, 4, 2, 3]);
    expect(aliveCap({ bossActive: true }, SPECIES.amoeba)).toBe(SPECIES.amoeba.maxAlive);
  });

  it.each([51, 92])(
    "space an idle player's first looks 3 s apart once the late monocyte supply starts (seed %i)",
    (seed) => {
      DEBUT.on = false;
      onTestFinished(() => {
        DEBUT.on = true;
      });
      const sim = new Sim({ seed, stageId: "vein" });
      sim.godMode = true;
      const looks = new Map<string, number>();
      holdAt(sim, 0.5, 35, () => {
        const v = sim.view;
        for (const c of sim.creatures) {
          const inside = c.x > v.x && c.x < v.x + v.w && c.y > v.y && c.y < v.y + v.h;
          if (c.alive && (c.species.minProgress ?? 0) > 0 && inside && !looks.has(c.species.id)) {
            looks.set(c.species.id, sim.time);
          }
        }
      });
      const times = [...looks.values()].sort((a, b) => a - b);
      expect(times.length).toBeGreaterThanOrEqual(2);
      for (let k = 1; k < times.length; k++) {
        expect(times[k] - times[k - 1]).toBeGreaterThanOrEqual(3 - 1e-9);
      }
    },
  );

  it.each([2, 5, 9])(
    "introduce one new species at a time, 3 s after the last first look, and never attack before its callout (seed %i)",
    (seed) => {
      const sim = new Sim({ seed, stageId: "vein" });
      sim.godMode = true;
      const looks = new Map<string, number>();
      const debuts = new Map<string, number>();
      const attacks = new Map<string, number>();
      holdAt(
        sim,
        0.55,
        90,
        () => {
          for (const e of sim.drainEvents()) {
            if (e.type === "threatDebut") {
              debuts.set(e.species, sim.time);
            }
            if (e.type === "alert" || e.type === "enemyWindup") {
              const kind = sim.creatureById(e.id)?.species.id;
              if (kind && !attacks.has(kind)) {
                attacks.set(kind, sim.time);
              }
            }
          }
          const v = sim.view;
          for (const c of sim.creatures) {
            const inside = c.x > v.x && c.x < v.x + v.w && c.y > v.y && c.y < v.y + v.h;
            if (c.alive && (c.species.minProgress ?? 0) > 0 && inside && !looks.has(c.species.id)) {
              looks.set(c.species.id, sim.time);
            }
          }
        },
        true,
      );
      const times = [...looks.values()].sort((a, b) => a - b);
      expect(times.length).toBeGreaterThanOrEqual(3);
      for (let k = 1; k < times.length; k++) {
        expect(times[k] - times[k - 1]).toBeGreaterThanOrEqual(3 - 1e-9);
      }
      expect(attacks.size).toBeGreaterThan(0);
      for (const [kind, at] of attacks) {
        expect(debuts.get(kind) ?? Infinity).toBeLessThanOrEqual(at);
      }
    },
  );

  it.each([5, 7, 11])(
    "announce each first example in ladder order at its ratio, fully in view, and keep every class's first tell a debut gap from another class's announcement (seed %i)",
    (seed) => {
      const sim = new Sim({ seed, stageId: "vein" });
      sim.godMode = true;
      const plan = stageById("vein").debuts ?? {};
      const debuts: Array<[string, number]> = [];
      const firsts: Array<[string, number]> = [];
      const told = new Set<string>();
      for (const at of [0.1, 0.19, 0.32, 0.5]) {
        holdAt(
          sim,
          at,
          20,
          () => {
            for (const e of sim.drainEvents()) {
              const c = e.type === "threatDebut" ? sim.creatureById(e.id) : undefined;
              if (c) {
                debuts.push([c.species.id, sim.time]);
                const ratio = plan[c.species.id]?.ratio ?? 0;
                expect(Math.abs(c.r / sim.player.r - ratio)).toBeLessThanOrEqual(0.05 + 1e-9);
                expect(c.r).toBeGreaterThanOrEqual(sim.edibleRadius());
                const v = sim.view;
                expect(c.x - c.r).toBeGreaterThanOrEqual(v.x);
                expect(c.x + c.r).toBeLessThanOrEqual(v.x + v.w);
                expect(c.y + c.r).toBeLessThanOrEqual(v.y + v.h);
              }
              if (e.type === "alert" || e.type === "enemyWindup") {
                const kind = sim.creatureById(e.id)?.species.id;
                if (kind && kind in plan && !told.has(kind)) {
                  told.add(kind);
                  firsts.push([kind, sim.time]);
                }
              }
            }
          },
          true,
        );
      }
      expect(debuts.length).toBeGreaterThanOrEqual(3);
      const rungs = Object.keys(plan).filter((id) => (speciesById(id)?.minProgress ?? 0) > 0);
      const order = debuts.flatMap(([id]) => (rungs.includes(id) ? [rungs.indexOf(id)] : []));
      expect(order).toEqual([...order].sort((a, b) => a - b));
      expect(firsts.length).toBeGreaterThan(0);
      for (const [told, t] of firsts) {
        for (const [shown, d] of debuts) {
          if (told !== shown) {
            expect(Math.abs(t - d)).toBeGreaterThanOrEqual(3 - 1e-9);
          }
        }
      }
    },
  );
});

const FULL_BANK = {
  membrane: 2,
  agility: 3,
  medium: 3,
  quick: 3,
  headstart: 3,
  reroll: 2,
  banish: 2,
  primed: 1,
  repair: 1,
  wider: 1,
};

/** The full-bank arrival at numeric seed 3, lane 3 of the Vein board (SLOP-19's live trace). */
const SEED3_LANE3: RunCarry = {
  seed: 3,
  stacks: [
    ["chemotaxis", 1],
    ["receptor", 1],
    ["spores", 1],
    ["flagella", 1],
    ["capsid", 1],
  ],
  picked: ["chemotaxis", "receptor", "spores", "flagella", "capsid"],
  score: 5578.164338712793,
  run: {
    eaten: 128,
    maxFrenzy: 42,
    grazes: 3,
    hitsTaken: 2,
    lunges: 46,
    pounces: 39,
    maxRadius: 73.98067018234646,
    bossesDevoured: 1,
    timeAlive: 167.2833333333586,
    stagesCleared: 1,
  },
  capsid: 5,
  maxCapsid: 6,
  dormantUsed: false,
  level: 6,
};

const LADDERED = new Set(["lymphocyte", "neutrophil", "bcell", "monocyte"]);

/**
 * A whole Vein feed with the bot at phone shape, refilled to two capsid: every hit or body contact
 * by a laddered class before its card, and every card shown with a second red body of its class in view.
 */
function entrances(seed: number, carry?: RunCarry) {
  const sim = new Sim({
    seed,
    stageId: "vein",
    carry,
    mods: buildModifiers(FULL_BANK, "classic", 0),
  });
  const named = new Set<string>();
  const early: Array<string> = [];
  const crowded: Array<string> = [];
  let cards = 0;
  for (let i = 0; i < 150 * 60 && sim.phase === "feed" && sim.player.alive; i++) {
    sim.setView(viewFor(sim, 393 / 681));
    const p = sim.player;
    if (p.maxCapsid >= 2) {
      p.capsid = Math.max(p.capsid, 2);
    }
    sim.step(dt, botInput(sim, { skill: 1 }));
    const er = sim.edibleRadius();
    const v = sim.view;
    for (const e of sim.drainEvents()) {
      if (e.type === "threatDebut" && LADDERED.has(e.species)) {
        cards++;
        named.add(e.species);
        const others = sim.creatures.filter(
          (c) =>
            c.alive &&
            c.id !== e.id &&
            c.species.id === e.species &&
            c.r >= er &&
            c.x + c.r > v.x &&
            c.x - c.r < v.x + v.w &&
            c.y + c.r > v.y &&
            c.y - c.r < v.y + v.h,
        );
        if (others.length > 0) {
          crowded.push(`${e.species} at ${sim.time.toFixed(2)}`);
        }
      }
      if (e.type === "hit") {
        const by = sim.creatureById(e.byId);
        const kind = by?.species.id === "antibody" ? "bcell" : by?.species.id;
        if (kind && LADDERED.has(kind) && !named.has(kind)) {
          early.push(`${kind} ${e.byId} hit at ${sim.time.toFixed(2)}`);
        }
      }
    }
    for (const c of sim.creatures) {
      if (
        c.alive &&
        LADDERED.has(c.species.id) &&
        !named.has(c.species.id) &&
        c.r >= er &&
        Math.hypot(c.x - p.x, c.y - p.y) < (c.r + p.r) * 0.84
      ) {
        early.push(`${c.species.id} ${c.id} touched at ${sim.time.toFixed(2)}`);
      }
    }
  }
  return { early, crowded, cards };
}

/** Arrivals of SLOP-19's three Monocyte traces on RJ's board at bea501d. */
const TRACES = {
  plain52: {
    arrival: {
      seed: 52,
      stacks: [
        ["capsid", 3],
        ["cilia", 2],
        ["hunger", 1],
      ],
      picked: ["capsid", "cilia", "cilia", "capsid", "capsid", "hunger"],
      score: 4907.475677037255,
      run: {
        eaten: 139,
        maxFrenzy: 24,
        grazes: 4,
        hitsTaken: 2,
        lunges: 45,
        pounces: 42,
        maxRadius: 65.48548108828122,
        bossesDevoured: 1,
        timeAlive: 138.40000000000228,
        stagesCleared: 1,
      },
      capsid: 5,
      maxCapsid: 6,
      dormantUsed: false,
      level: 6,
    },
    blocked: [
      "overdrive",
      "adrenaline",
      "apex",
      "dormant",
      "chain",
      "sense",
      "second_wind",
      "parasite",
      "hypermutation",
      "swarm",
    ],
  },
  plain306: {
    arrival: {
      seed: 306,
      stacks: [
        ["capsid", 3],
        ["enzymes", 2],
        ["fever", 1],
      ],
      picked: ["capsid", "enzymes", "capsid", "enzymes", "capsid", "fever"],
      score: 4277.042748801173,
      run: {
        eaten: 116,
        maxFrenzy: 36,
        grazes: 2,
        hitsTaken: 4,
        lunges: 42,
        pounces: 32,
        maxRadius: 73.44603823034134,
        bossesDevoured: 1,
        timeAlive: 150.5833333333453,
        stagesCleared: 1,
      },
      capsid: 3,
      maxCapsid: 6,
      dormantUsed: false,
      level: 6,
    },
    blocked: [
      "adrenaline",
      "apex",
      "dormant",
      "chain",
      "sense",
      "parasite",
      "hypermutation",
      "swarm",
    ],
  },
  rj211: {
    arrival: {
      seed: 211,
      stacks: [
        ["enzymes", 1],
        ["flagella", 1],
        ["metabolism", 1],
        ["capsid", 2],
        ["titan", 1],
      ],
      picked: ["enzymes", "flagella", "metabolism", "capsid", "capsid", "titan"],
      score: 5367.613571821236,
      run: {
        eaten: 116,
        maxFrenzy: 51,
        grazes: 4,
        hitsTaken: 1,
        lunges: 38,
        pounces: 35,
        maxRadius: 74.06709906800586,
        bossesDevoured: 1,
        timeAlive: 120.1333333333278,
        stagesCleared: 1,
      },
      capsid: 7,
      maxCapsid: 7,
      dormantUsed: false,
      level: 6,
    },
    blocked: [
      "adrenaline",
      "apex",
      "dormant",
      "chain",
      "sense",
      "parasite",
      "hypermutation",
      "swarm",
    ],
  },
} satisfies Record<string, { arrival: RunCarry; blocked: Array<string> }>;
const PLAIN_KIT: Pick<RunCarry, "stacks" | "picked"> = {
  stacks: [
    ["chemotaxis", 1],
    ["molt", 1],
    ["cilia", 1],
    ["regen", 1],
    ["flagella", 1],
  ],
  picked: ["chemotaxis", "molt", "cilia", "regen", "flagella"],
};
const RJ9_KIT: Pick<RunCarry, "stacks" | "picked"> = {
  stacks: [
    ["cilia", 1],
    ["flagella", 2],
    ["chain", 1],
    ["regen", 1],
    ["hunger", 1],
  ],
  picked: ["cilia", "flagella", "chain", "regen", "hunger"],
};

/** Phone layouts of RJ's board: 393×681 with the stick floating above the dash, or fixed beside it. */
const RJ_LAYOUT = {
  floating: [
    { x: 320 / 393, y: 608 / 681, r: 75 / 393 },
    { x: 95 / 393, y: 520 / 681, r: 68 / 393 },
  ],
  fixed: [
    { x: 320 / 393, y: 608 / 681, r: 75 / 393 },
    { x: 73 / 393, y: 608 / 681, r: 68 / 393 },
  ],
};

/** The board's camera: it leads her travel and eases toward the stage's span. */
class BoardCam {
  x = 0;
  y = 0;
  zoom = 4;
  init = false;

  update(sim: Sim) {
    const p = sim.player;
    const stage = stageById("vein");
    const zt = 393 / (p.r * viewSpan(sim.progress(), stage.viewFloor));
    const tx = p.x + (p.vx + sim.drift.x) * 0.18;
    const ty = p.y + (p.vy + sim.drift.y) * 0.18;
    if (!this.init) {
      this.x = tx;
      this.y = ty;
      this.zoom = zt;
      this.init = true;
    }
    const kx = 1 - Math.exp(-7 * dt);
    this.x += (tx - this.x) * kx;
    this.y += (ty - this.y) * kx;
    const zk = 1 - Math.exp(-2.4 * dt);
    this.zoom = Math.exp(Math.log(this.zoom) + (Math.log(zt) - Math.log(this.zoom)) * zk);
    const w = 393 / this.zoom;
    const h = 681 / this.zoom;
    return { x: this.x - w / 2, y: this.y - h / 2, w, h };
  }
}

/** The board's RJ-touch feeding stick: the best clear meal, steering off red bodies' near passes. */
function rjFeed(sim: Sim) {
  const p = sim.player;
  const er = sim.edibleRadius();
  const sense = Math.max(sim.view.w, sim.view.h) * 0.75;
  const reds = sim.creatures.filter(
    (c) => c.alive && (c.species.hazard || c.r >= er) && Math.hypot(c.x - p.x, c.y - p.y) < sense,
  );
  let best = 0;
  let tx = 0;
  let ty = 0;
  let found = false;
  for (const c of sim.creatures) {
    if (!c.alive || c.species.hazard || c.r >= er) {
      continue;
    }
    const dx = c.x - p.x;
    const dy = c.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > sense) {
      continue;
    }
    if (reds.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < o.r + p.r * 1.6 + 20)) {
      continue;
    }
    const value = (c.r * c.r) / Math.pow(d + 20, 1.35);
    if (value > best) {
      best = value;
      tx = dx / (d || 1);
      ty = dy / (d || 1);
      found = true;
    }
  }
  if (!found) {
    const d = Math.hypot(p.x, p.y) || 1;
    tx = (-p.x / d) * 0.6;
    ty = (-p.y / d) * 0.6;
  }
  const sp = Math.max(Math.hypot(p.vx, p.vy), sim.topSpeed() * 0.6);
  const vx = tx * sp;
  const vy = ty * sp;
  let ax = 0;
  let ay = 0;
  for (const o of reds) {
    const rx = o.x - p.x;
    const ry = o.y - p.y;
    const wx = (o.vx ?? 0) - vx;
    const wy = (o.vy ?? 0) - vy;
    const ww = wx * wx + wy * wy;
    const tca = ww > 1e-6 ? Math.min(0.8, Math.max(0, -(rx * wx + ry * wy) / ww)) : 0;
    const mx = rx + wx * tca;
    const my = ry + wy * tca;
    const miss = Math.hypot(mx, my);
    const clear = o.r + p.r * 1.6 + 12;
    if (miss < clear) {
      const k = 3 * (1 - miss / clear) * (1 - (tca / (0.8 + 1e-6)) * 0.6);
      const ml = miss || 1;
      ax -= (mx / ml) * k;
      ay -= (my / ml) * k;
    }
  }
  return { moveX: tx + ax, moveY: ty + ay };
}

/**
 * One run of RJ's board (simulation): the RJ-touch pilot holding course (no dodge), deciding every
 * 1/30 s and acting .15 s late, refilled to two capsid, drafting by preference. Returns every hit or
 * body contact by a laddered class before its card.
 */
function rjBoardRun(
  arrival: RunCarry,
  kit: Pick<RunCarry, "stacks" | "picked">,
  genes: Record<string, number>,
  draftPref: Array<string>,
  blocked: Array<string>,
  layout: keyof typeof RJ_LAYOUT,
  until: number,
) {
  const sim = new Sim({
    seed: arrival.seed,
    stageId: "vein",
    carry: { ...arrival, ...kit, level: 6 },
    mods: buildModifiers(genes, "classic", 0),
    blocked: new Set(blocked),
  });
  const cam = new BoardCam();
  const p = sim.player;
  sim.setControlZones(RJ_LAYOUT[layout]);
  sim.setTouchInput(true);
  sim.setView(cam.update(sim));
  const queue: Array<{ at: number; x: number; y: number }> = [];
  let next = 0;
  let stick = { moveX: 0, moveY: 0, lunge: false };
  const named = new Set<string>();
  const early: Array<string> = [];
  const touched = new Set<number>();
  let cards = 0;
  while (p.alive && sim.time <= until && sim.phase === "feed") {
    sim.setView(cam.update(sim));
    if (sim.time >= next) {
      next = sim.time + 1 / 30 - 1e-9;
      const b = rjFeed(sim);
      const m = Math.hypot(b.moveX, b.moveY);
      const k = m > 0.05 ? Math.min(1, m) / m : 0;
      queue.push({ at: sim.time + 0.15, x: b.moveX * k, y: b.moveY * k });
    }
    while (queue.length > 0 && queue[0].at <= sim.time + 1e-9) {
      const q = queue.shift()!;
      stick = { moveX: q.x, moveY: q.y, lunge: false };
    }
    if (p.maxCapsid >= 2) {
      p.capsid = Math.max(p.capsid, 2);
    }
    sim.step(dt, stick);
    const er = sim.edibleRadius();
    for (const e of sim.drainEvents()) {
      if (e.type === "threatDebut" && LADDERED.has(e.species)) {
        cards++;
        named.add(e.species);
      }
      if (e.type === "hit") {
        const by = sim.creatureById(e.byId);
        const kind = by?.species.id === "antibody" ? "bcell" : by?.species.id;
        if (kind && LADDERED.has(kind) && !named.has(kind)) {
          early.push(`${kind} ${e.byId} hit at ${sim.time.toFixed(2)}`);
        }
      }
    }
    for (const c of sim.creatures) {
      if (
        c.alive &&
        LADDERED.has(c.species.id) &&
        !named.has(c.species.id) &&
        c.r >= er &&
        Math.hypot(c.x - p.x, c.y - p.y) < (c.r + p.r) * 0.84 &&
        !touched.has(c.id)
      ) {
        touched.add(c.id);
        early.push(`${c.species.id} ${c.id} touched at ${sim.time.toFixed(2)}`);
      }
    }
    let n = 0;
    while (sim.pendingLevels > 0 && p.alive && n < 20) {
      const offer = sim.rollDraft();
      if (offer.length === 0) {
        sim.consumeLevel();
        continue;
      }
      const pick = draftPref.map((id) => offer.find((o) => o.id === id)).find(Boolean) ?? offer[0];
      sim.applyMutation(pick.id);
      sim.consumeLevel();
      n++;
    }
    if (n > 0) {
      sim.recueThreats();
    }
  }
  return { early, cards };
}

describe("Vein entrances", () => {
  let unpin: (() => void) | undefined;
  beforeAll(() => {
    unpin = pinStagedEntrances();
  });
  afterAll(() => unpin?.());
  it("lets no laddered class hit or touch her before its card on the full-bank seed 3, lane 3 arrival", () => {
    const run = entrances(3, SEED3_LANE3);
    expect(run.cards).toBeGreaterThan(0);
    expect(run.early).toEqual([]);
    expect(run.crowded).toEqual([]);
  });

  it("over the board seeds, has no pre-name hit or touch by a laddered class and no card with a second red body of its class in view", () => {
    let cards = 0;
    const early: Array<string> = [];
    const crowded: Array<string> = [];
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      const run = entrances(seed);
      cards += run.cards;
      early.push(...run.early.map((x) => `seed ${seed}: ${x}`));
      crowded.push(...run.crowded.map((x) => `seed ${seed}: ${x}`));
    }
    expect(cards).toBeGreaterThan(24);
    expect(early).toEqual([]);
    expect(crowded).toEqual([]);
  }, 60_000);
  it("keeps SLOP-19's out-of-window Monocyte off her before its card on RJ's board traces", () => {
    const runs = [
      rjBoardRun(TRACES.plain52.arrival, PLAIN_KIT, {}, [], TRACES.plain52.blocked, "floating", 84),
      rjBoardRun(TRACES.plain306.arrival, PLAIN_KIT, {}, [], TRACES.plain306.blocked, "fixed", 86),
      rjBoardRun(
        TRACES.rj211.arrival,
        RJ9_KIT,
        { quick: 1, reroll: 1 },
        ["enzymes", "cilia", "capsid", "overdrive"],
        TRACES.rj211.blocked,
        "fixed",
        70,
      ),
    ];
    expect(runs.map((r) => r.cards).every((n) => n > 0)).toBe(true);
    expect(
      runs.flatMap((r, i) =>
        r.early.map((x) => `${["plain 52", "plain 306", "rj9 211"][i]}: ${x}`),
      ),
    ).toEqual([]);
  }, 60_000);
});
