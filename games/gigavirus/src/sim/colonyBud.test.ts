import { describe, expect, it } from "vite-plus/test";
import { COLONY, colonyFocus, colonyOf } from "./colony.ts";
import type { ColonyBoss, ColonySatelliteView } from "./colony.ts";
import type { SimEvent } from "./events.ts";
import { len, wrapAngle } from "./math.ts";
import { Sim } from "./sim.ts";
import { TUNING } from "./tuning.ts";
import type { Creature, ViewRect } from "./types.ts";

const dt = 1 / 60;
const idle = { moveX: 0, moveY: 0, lunge: false };
type Input = typeof idle;

const PHONE = 681 / 393;
const DESKTOP = 900 / 1440;

function col(sim: Sim): ColonyBoss {
  return colonyOf(sim.boss)!;
}

/** The fight camera's view of the swimmer and her, `tall` times as high as it is wide. */
function look(sim: Sim, tall: number): ViewRect {
  const p = sim.player;
  const b = sim.bossCreature();
  if (!b || !colonyOf(sim.boss)) {
    return { x: p.x - 600, y: p.y - 600, w: 1200, h: 1200 };
  }
  const short = col(sim).viewShort();
  const k = colonyFocus(p.x, p.y, b.x, b.y, b.r, short);
  const w = tall > 1 ? short : short / tall;
  const h = tall > 1 ? short * tall : short;
  return { x: p.x + (b.x - p.x) * k - w / 2, y: p.y + (b.y - p.y) * k - h / 2, w, h };
}

function step(sim: Sim, input: Input = idle, tall = PHONE): Array<SimEvent> {
  sim.setView(look(sim, tall));
  sim.step(dt, input);
  return sim.drainEvents();
}

function fight(seed: number): Sim {
  const sim = new Sim({ seed });
  sim.clearCreatures();
  sim.graceEnabled = false;
  sim.godMode = true;
  sim.setPlayerRadius(TUNING.criticalRadius + 0.5);
  for (let i = 0; i < 60 * 30 && colonyOf(sim.boss)?.stateName() !== "fight"; i++) {
    step(sim);
  }
  return sim;
}

/** Holds the swimmer still at radius r, a skin gap from her, at a bearing from her. */
function hold(sim: Sim, r: number, gap: number, bearing: number): void {
  const b = sim.bossCreature()!;
  const p = sim.player;
  sim.setPlayerRadius(r);
  p.x = b.x + Math.cos(bearing) * (b.r + r + gap);
  p.y = b.y + Math.sin(bearing) * (b.r + r + gap);
  const lim = (sim.arenaR - r) / Math.max(1, len(p.x, p.y));
  if (lim < 1) {
    p.x *= lim;
    p.y *= lim;
  }
  p.vx = 0;
  p.vy = 0;
}

function inside(v: ViewRect, x: number, y: number, m: number): boolean {
  return x - m >= v.x && x + m <= v.x + v.w && y - m >= v.y && y + m <= v.y + v.h;
}

function bud(sim: Sim, id?: number): ColonySatelliteView | undefined {
  return col(sim)
    .satelliteViews(sim.time)
    .find((s) => (s.state === "crawl" || s.state === "dig") && s.id === (id ?? s.id));
}

function body(sim: Sim, species: string): Creature | undefined {
  return sim.creatures.find((c) => c.alive && c.species.id === species);
}

/** The skin gap from her at which a satellite planted for a swimmer of radius r has room. */
function roomGap(r: number): number {
  const sat = r + (COLONY.radius - r) * COLONY.satShare;
  return sat * COLONY.satRing + Math.max(COLONY.satChannelMin, r * COLONY.satChannel.at(-1)!);
}

/** A bud crawling `far` or more from her skin for `creep` seconds, the swimmer at radius r having waited out of its way. */
function crawlingBud(seed: number, r: number, far: number, creep = 0) {
  const sim = fight(seed);
  let out: number | undefined;
  const b = sim.bossCreature()!;
  const bearing = Math.atan2(-b.y, -b.x);
  for (let i = 0; i < 60 * 20; i++) {
    hold(sim, r, 500, bearing);
    step(sim);
    const at = bud(sim);
    if (at && len(at.x - b.x, at.y - b.y) - b.r >= far) {
      out ??= sim.time;
      if (sim.time - out >= creep) {
        return { sim, at };
      }
    }
  }
  throw new Error("no bud came out");
}

/** Seconds until a swimmer of this speed can meet a bud this far off that keeps its heading. */
function meet(dx: number, dy: number, dir: number, speed: number): number {
  const along = (dx * Math.cos(dir) + dy * Math.sin(dir)) * COLONY.budSpeed;
  const k = speed ** 2 - COLONY.budSpeed ** 2;
  return (along + Math.sqrt(along ** 2 + k * (dx * dx + dy * dy))) / k;
}

/**
 * The swimmer goes for a crawling bud at full speed from `turn` round from straight behind it; with
 * `wait` he keeps still until it is that near his skin; with `dash` he presses DASH that long after it stops; with `line` it lies
 * between her and him, and he backs off once it stops; with `lead` he steers for where he will meet it, not for
 * where it is; with `straight` the bud crawls straight
 * across open water, far from her, and she does not attack.
 */
function goFor(o: {
  r: number;
  seed: number;
  turn?: number;
  line?: boolean;
  wait?: number;
  dash?: number;
  lead?: boolean;
  straight?: boolean;
}) {
  const start = crawlingBud(o.seed, o.r, roomGap(o.r) + 20, 1);
  const sim = start.sim;
  let at = start.at;
  const p = sim.player;
  const b = sim.bossCreature()!;
  if (o.straight) {
    const s = col(sim)["sats"].find((q) => q.id === at.id)!;
    const far = b.r + roomGap(o.r) + 700;
    const l = len(b.x, b.y);
    s.x = b.x - (b.x / l) * far;
    s.y = b.y - (b.y / l) * far;
    s.dir = Math.atan2(b.x, -b.y);
    s.tx = s.x + Math.cos(s.dir) * 1000;
    s.ty = s.y + Math.sin(s.dir) * 1000;
    s.tryAt = Number.POSITIVE_INFINITY;
    col(sim)["nextAt"] = Number.POSITIVE_INFINITY;
    col(sim)["attacks"] = [];
    at = { ...at, x: s.x, y: s.y, dir: s.dir };
  }
  const a = o.line ? Math.atan2(at.y - b.y, at.x - b.x) : at.dir + Math.PI + (o.turn ?? 0);
  const swim = o.wait === undefined ? sim.topSpeed() : 0;
  const d = o.r + at.bud + (swim > 0 ? swim * 0.85 : 260);
  p.x = at.x + Math.cos(a) * d;
  p.y = at.y + Math.sin(a) * d;
  const lead = o.lead ? meet(at.x - p.x, at.y - p.y, at.dir, swim) * COLONY.budSpeed : 0;
  const aim = Math.atan2(
    at.y + Math.sin(at.dir) * lead - p.y,
    at.x + Math.cos(at.dir) * lead - p.x,
  );
  p.vx = Math.cos(aim) * swim;
  p.vy = Math.sin(aim) * swim;
  sim.godMode = false;
  p.invuln = 0;
  let go = o.wait === undefined;
  let stop: { t: number; x: number; y: number } | null = null;
  let dashAt = Number.POSITIVE_INFINITY;
  let rootAt = -1;
  let sat: Creature | undefined;
  let gain = 0;
  let hurt = 0;
  for (let i = 0; i < 60 * 8 && bud(sim, at.id); i++) {
    const s = bud(sim, at.id)!;
    let dx = s.x - p.x;
    let dy = s.y - p.y;
    if (o.lead && s.state === "crawl") {
      const t = meet(dx, dy, s.dir, sim.topSpeed());
      dx += Math.cos(s.dir) * COLONY.budSpeed * t;
      dy += Math.sin(s.dir) * COLONY.budSpeed * t;
    }
    const l = len(dx, dy);
    go ||= l - p.r - s.bud < (o.wait ?? 0);
    const input: Input = { moveX: go ? dx / l : 0, moveY: go ? dy / l : 0, lunge: false };
    if (o.line && stop) {
      input.moveX = -dx / l;
      input.moveY = -dy / l;
    }
    if (sim.time >= dashAt) {
      input.lunge = true;
      dashAt = Number.POSITIVE_INFINITY;
    }
    const area = p.r * p.r;
    for (const e of step(sim, input)) {
      if (e.type === "colonyDig" && e.id === at.id) {
        stop = { t: sim.time, x: e.x, y: e.y };
        dashAt = sim.time + (o.dash ?? Number.POSITIVE_INFINITY);
      }
      if (e.type === "colonyRoot" && !bud(sim, at.id)) {
        rootAt = sim.time;
        sat = sim.creatureById(e.id);
        expect(e.dug).toBe(true);
      }
      if (e.type === "hit" && e.bySpecies === "satellite") {
        hurt++;
      }
      if (e.type === "eat" && e.id === at.id) {
        gain = p.r * p.r - area;
      }
    }
  }
  return { sim, stop, rootAt, sat, gain, hurt };
}

/** How far a point is from the line between her and the swimmer. */
function aside(sim: Sim, x: number, y: number): number {
  const b = sim.bossCreature()!;
  const p = sim.player;
  const d = len(p.x - b.x, p.y - b.y);
  const ux = (p.x - b.x) / d;
  const uy = (p.y - b.y) / d;
  const k = Math.max(0, Math.min(d, (x - b.x) * ux + (y - b.y) * uy));
  return len(x - b.x - ux * k, y - b.y - uy * k);
}

describe("the Colony's bud digs in when threatened (SYL-191)", () => {
  it("leaves from the side of her facing away from the swimmer, so waiting at her near side never gets it", () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const sim = fight(seed);
      const b = sim.bossCreature()!;
      const bearing = seed * 1.1;
      let first: ColonySatelliteView | undefined;
      for (let i = 0; i < 60 * 20 && !first; i++) {
        hold(sim, sim.player.r, 20, bearing);
        step(sim);
        first = bud(sim);
      }
      const out = Math.atan2(first!.y - b.y, first!.x - b.x);
      expect(Math.abs(wrapAngle(out - bearing))).toBeGreaterThan(Math.PI / 2);
    }
  });

  it("stops and roots where it stands when a swimmer trails it at full stick, before he can reach it", () => {
    for (const r of [56.5, 110, 150]) {
      const run = goFor({ r, seed: 3 });
      expect(run.stop, `radius ${r}`).not.toBeNull();
      expect(run.gain).toBe(0);
      expect(run.rootAt - run.stop!.t).toBeCloseTo(COLONY.budBite, 1);
      const sat = run.sat!;
      expect(len(sat.x - run.stop!.x, sat.y - run.stop!.y)).toBeLessThan(1);
      expect(run.hurt).toBe(0);
    }
  });

  it("is bitten by a swimmer who waits in its path or uses DASH, for one loose cell's worth", () => {
    for (const r of [56.5, 110, 150]) {
      for (const how of [{ turn: Math.PI, wait: 70 }, { dash: 0.25 }]) {
        const run = goFor({ r, seed: 3, ...how });
        const at = `radius ${r}, ${JSON.stringify(how)}`;
        expect(run.rootAt, at).toBe(-1);
        const cell = col(run.sim).partGain() * run.sim.stats.biomassMult;
        expect(run.gain, at).toBeGreaterThan(cell * 0.9);
        expect(run.gain, at).toBeLessThan(cell * 1.5);
        expect(run.hurt).toBe(0);
      }
    }
  });

  it("is bitten by a swimmer who crosses its path from either side at full stick, at any size", () => {
    for (const r of [56.5, 110, 150, 180]) {
      for (const turn of [70, 90, 110, 250, 270, 290]) {
        for (const lead of Math.cos((turn * Math.PI) / 180) > 0.1 ? [true] : [true, false]) {
          for (const seed of [3, 4, 5]) {
            const run = goFor({ r, seed, turn: (turn * Math.PI) / 180, lead, straight: true });
            const at = `radius ${r}, seed ${seed}, ${turn} degrees round, ${lead ? "leading it" : "straight at it"}`;
            expect(run.gain, at).toBeGreaterThan(0);
            expect(run.rootAt, at).toBe(-1);
            expect(run.hurt, at).toBe(0);
          }
        }
      }
    }
  });

  it("digs in before a swimmer who meets it head-on at full stick can bite it, at any size, dead ahead or a little to either side", () => {
    for (const r of [56.5, 110, 150, 180]) {
      for (const turn of [150, 165, 180, 195, 210]) {
        for (const seed of [3, 4, 5]) {
          const run = goFor({ r, seed, turn: (turn * Math.PI) / 180, straight: true });
          const at = `radius ${r}, seed ${seed}, ${turn} degrees round`;
          expect(run.stop, at).not.toBeNull();
          expect(run.gain, at).toBe(0);
          expect(run.rootAt, at).toBeGreaterThan(0);
          expect(run.hurt, at).toBe(0);
        }
      }
    }
  });

  it("digs in before a swimmer who chases it from behind can bite it, at any size, aimed straight or a little to either side", () => {
    for (const r of [56.5, 110, 150, 180]) {
      for (const turn of [-30, -15, 0, 15, 30]) {
        for (const seed of [3, 4, 5]) {
          const run = goFor({ r, seed, turn: (turn * Math.PI) / 180 });
          const at = `radius ${r}, seed ${seed}, ${turn} degrees round`;
          expect(run.stop, at).not.toBeNull();
          expect(run.gain, at).toBe(0);
          expect(run.rootAt, at).toBeGreaterThan(0);
          expect(run.hurt, at).toBe(0);
        }
      }
    }
  });

  it("keeps crawling and stays edible, however fast he comes, where a satellite has no room beside her", () => {
    let eaten = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { sim, at } = crawlingBud(seed, 56.5, 40);
      const p = sim.player;
      const b = sim.bossCreature()!;
      const out = Math.atan2(at.y - b.y, at.x - b.x);
      p.x = at.x + Math.cos(out) * (p.r + at.bud + 5);
      p.y = at.y + Math.sin(out) * (p.r + at.bud + 5);
      p.vx = -Math.cos(out) * sim.topSpeed();
      p.vy = -Math.sin(out) * sim.topSpeed();
      for (let i = 0; i < 60 && bud(sim)?.state === "crawl"; i++) {
        const s = bud(sim)!;
        const l = len(s.x - p.x, s.y - p.y);
        const input = { moveX: (s.x - p.x) / l, moveY: (s.y - p.y) / l, lunge: false };
        for (const e of step(sim, input)) {
          eaten += e.type === "eat" && e.id === at.id ? 1 : 0;
          if (e.type === "colonyDig") {
            expect(len(e.x - b.x, e.y - b.y) - b.r).toBeGreaterThanOrEqual(roomGap(p.r) - 1);
          }
        }
      }
    }
    expect(eaten).toBeGreaterThan(0);
  });

  it("shows as food until the bite window closes, then as danger while it grows, harmless and inedible", () => {
    const { sim, sat } = goFor({ r: 110, seed: 3 });
    const p = sim.player;
    let seen = 0;
    for (let i = 0; i < 50; i++) {
      expect(sat!.edible).toBe(false);
      p.x = sat!.x;
      p.y = sat!.y;
      const ev = step(sim);
      expect(
        ev.some(
          (e) =>
            (e.type === "hit" && e.bySpecies === "satellite") ||
            (e.type === "eat" && e.species === "satellite"),
        ),
      ).toBe(false);
      seen++;
    }
    expect(seen).toBe(50);
    const other = crawlingBud(4, 110, roomGap(110) + 20);
    const q = other.sim.player;
    q.x = other.at.x - Math.cos(other.at.dir) * 400;
    q.y = other.at.y - Math.sin(other.at.dir) * 400;
    for (let i = 0; i < 60 && bud(other.sim)?.state !== "dig"; i++) {
      step(other.sim, {
        moveX: Math.cos(other.at.dir),
        moveY: Math.sin(other.at.dir),
        lunge: false,
      });
    }
    expect(bud(other.sim)?.state).toBe("dig");
    expect(body(other.sim, "satbud")!.edible).toBe(true);
  });

  it("gives a swimmer on top of it when it finishes growing time to react and steer off, then hurts like any satellite", () => {
    for (const r of [56.5, 110, 150]) {
      for (const leave of [true, false]) {
        const run = goFor({ r, seed: 3 });
        const sim = run.sim;
        const p = sim.player;
        const b = sim.bossCreature()!;
        const sat = run.sat!;
        const out = Math.atan2(sat.y - b.y, sat.x - b.x);
        const grown = sim.time + COLONY.satGrow;
        let hitAt = -1;
        for (let i = 0; i < 60 * 5 && hitAt < 0; i++) {
          if (sim.time < grown || !leave) {
            p.x = sat.x;
            p.y = sat.y;
            p.vx = 0;
            p.vy = 0;
            p.invuln = 0;
          }
          const steer = leave && sim.time >= grown + 0.4;
          const input = steer ? { moveX: Math.cos(out), moveY: Math.sin(out), lunge: false } : idle;
          if (step(sim, input).some((e) => e.type === "hit" && e.bySpecies === "satellite")) {
            hitAt = sim.time;
          }
        }
        if (leave) {
          expect(hitAt, `radius ${r}`).toBe(-1);
        } else {
          expect(hitAt - grown, `radius ${r}`).toBeGreaterThan(0.6);
        }
      }
    }
  });

  it("may dig in on the line between her and the swimmer, and counts against the cap like any other", () => {
    const { sim, sat } = goFor({ r: 56.5, seed: 3, line: true });
    const b = sim.bossCreature()!;
    expect(aside(sim, sat!.x, sat!.y)).toBeLessThan(sat!.r + sim.player.r);
    const bearing = Math.atan2(sat!.y - b.y, sat!.x - b.x);
    sim.godMode = true;
    for (let i = 0; i < 60 * 20; i++) {
      hold(sim, 56.5, 1100, bearing);
      const ev = step(sim);
      expect(ev.some((e) => e.type === "colonyPlant")).toBe(false);
      expect(col(sim).satelliteViews(sim.time)).toHaveLength(COLONY.satCap[0]);
    }
  });
});

describe("the Colony's satellites root beside the fight, in view (SYL-89)", () => {
  it("sends each bud to a spot fully in view, on his side of her and beside the line between them, up to radius 180 on a desktop", () => {
    for (const tall of [PHONE, DESKTOP]) {
      for (const r of [56.5, 100, 150, 180]) {
        for (const seed of [1, 2, 3]) {
          const sim = fight(seed);
          const b = sim.bossCreature()!;
          let spot: Extract<SimEvent, { type: "colonyPlant" }> | undefined;
          for (let i = 0; i < 60 * 10 && !spot; i++) {
            hold(sim, r, 400, Math.atan2(-b.y, -b.x));
            spot = step(sim, idle, tall).find((e) => e.type === "colonyPlant");
          }
          const at = `radius ${r}, seed ${seed}, ${tall > 1 ? "phone" : "desktop"}`;
          const p = sim.player;
          expect(inside(sim.view, spot!.x, spot!.y, spot!.r), at).toBe(true);
          expect((spot!.x - b.x) * (p.x - b.x) + (spot!.y - b.y) * (p.y - b.y)).toBeGreaterThan(0);
          expect(aside(sim, spot!.x, spot!.y)).toBeGreaterThan(spot!.r * COLONY.satRing + r);
          expect(spot!.r).toBeGreaterThan(r);
        }
      }
    }
  });

  it("follows the view of a swimmer who keeps moving, and still roots, in view and off the line", () => {
    for (const tall of [PHONE, DESKTOP]) {
      let rooted = 0;
      for (const seed of [2, 3, 4, 5]) {
        const sim = fight(seed);
        const start = sim.time;
        let bearing = Math.atan2(-sim.bossCreature()!.y, -sim.bossCreature()!.x);
        const born = new Map<number, number>();
        for (let i = 0; i < 60 * 45; i++) {
          const swim = 0.5 * sim.topSpeed();
          const side = Math.sign(Math.sin(((sim.time - start) * Math.PI * 2) / 7));
          bearing += (swim / (COLONY.radius + 550)) * dt * side;
          hold(sim, 150, 400, bearing);
          for (const e of step(sim, idle, tall)) {
            if (e.type === "colonyRoot" && !e.dug) {
              rooted++;
              expect(inside(sim.view, e.x, e.y, e.r), `seed ${seed}`).toBe(true);
              expect(aside(sim, e.x, e.y)).toBeGreaterThan(e.r + sim.player.r);
            }
          }
          for (const s of col(sim).satelliteViews(sim.time)) {
            if (s.state === "crawl") {
              born.set(s.id, born.get(s.id) ?? sim.time);
              expect(sim.time - born.get(s.id)!).toBeLessThan(COLONY.budCrawl[1] + 6);
            }
          }
        }
      }
      expect(rooted).toBeGreaterThanOrEqual(6);
    }
  });

  it("roots or digs in even for a swimmer who never stops circling her", () => {
    for (const seed of [1, 2, 3]) {
      const sim = fight(seed);
      let bearing = seed;
      let took = -1;
      let left = -1;
      for (let i = 0; i < 60 * 40 && took < 0; i++) {
        bearing += (sim.topSpeed() / (COLONY.radius + 520)) * dt;
        hold(sim, 56.5, 460, bearing);
        for (const e of step(sim)) {
          if (e.type === "colonyPlant") {
            left = sim.time;
          }
          if (e.type === "colonyRoot") {
            took = sim.time - left;
          }
        }
      }
      expect(took).toBeGreaterThan(0);
      expect(took).toBeLessThan(COLONY.budCrawl[1] + 4);
    }
  });

  it("never pins a bud between her and a standing satellite: all three find room late in the fight", () => {
    for (const seed of [3, 4, 5]) {
      const sim = fight(seed);
      const p = sim.player;
      const b = sim.bossCreature()!;
      let standing = 0;
      for (let i = 0; i < 60 * 80 && standing < 3; i++) {
        sim.setPlayerRadius(180);
        p.capsid = 3;
        const a = Math.atan2(p.y - b.y, p.x - b.x);
        const way = Math.sign(Math.sin(sim.time * 0.9));
        const back = (b.r + 600 - len(p.x - b.x, p.y - b.y)) / 150;
        const out = Math.max(-1, Math.min(1, back));
        let mx = -Math.sin(a) * way + Math.cos(a) * out;
        let my = Math.cos(a) * way + Math.sin(a) * out;
        for (const c of sim.creatures) {
          const d = len(p.x - c.x, p.y - c.y) || 1;
          const near = 1 - (d - 180 - c.r) / 160;
          if (c.alive && c.species.id === "satbud" && near > 0) {
            mx += ((p.x - c.x) / d) * 2 * near;
            my += ((p.y - c.y) / d) * 2 * near;
          }
        }
        const l = len(mx, my) || 1;
        step(sim, { moveX: (mx / l) * 0.6, moveY: (my / l) * 0.6, lunge: false });
        standing = col(sim)
          .satelliteViews(sim.time)
          .filter((s) => s.state !== "crawl" && s.state !== "dig").length;
      }
      expect(standing, `seed ${seed}`).toBe(3);
    }
  });
});
