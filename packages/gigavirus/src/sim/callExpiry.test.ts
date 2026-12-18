import { describe, expect, it } from "vite-plus/test";
import { MACROPHAGE, macrophageOf } from "./macrophage.ts";
import { buildModifiers } from "./meta/modifiers.ts";
import { Sim } from "./sim.ts";
import type { SimInput } from "./types.ts";

/**
 * Replays of the Resistance 5 Call-net expiry cases from SLOP-19 (handoffs/SLOP-19/call-expiry.mts):
 * the net's lifetime counts down at 1 / hazardLifeMult, so the shared escape check must project
 * it for its real seconds, not its raw lifetime.
 */
interface Case {
  seed: number;
  hz: number;
  kit: number;
  range: number;
  fixed: boolean;
  lean: boolean;
  sacLoss: number;
}

type Logged = { t: number; type: string; kind: string };

const KITS: Array<Array<string>> = [[], ["enzymes", "enzymes", "cilia", "flagella", "symbiosis"]];

/** These replays pin the one-act fight they were recorded on: its sacLoss, without the two acts. */
function replay(k: Case, until: number): Array<Logged> {
  const tune = MACROPHAGE as { sacLoss: number; acts: boolean };
  const keep = { sacLoss: tune.sacLoss, acts: tune.acts };
  tune.sacLoss = k.sacLoss;
  tune.acts = false;
  try {
    return run(k, until);
  } finally {
    tune.sacLoss = keep.sacLoss;
    tune.acts = keep.acts;
  }
}

function run(k: Case, until: number): Array<Logged> {
  const s = new Sim({
    seed: k.seed,
    stageId: "vein",
    mods: buildModifiers({}, "classic", 5),
    view: { x: -120, y: -208, w: 240, h: 416 },
  });
  s.setTouchInput(true);
  s.clearCreatures();
  s.graceEnabled = false;
  const p = s.player;
  for (const id of KITS[k.kit]) {
    s.applyMutation(id);
  }
  s.setPlayerRadius(56.1);
  const dt = 1 / k.hz;
  const z: Orbit = { side: 1, phase: "", open: 0 };
  const out: Array<Logged> = [];
  let start = 0;
  let x = p.x;
  let y = p.y;
  let zoom = 393 / (p.r * 10);
  let dir: SimInput = { moveX: 0, moveY: 0, lunge: false };
  let trial = false;
  let shot = false;
  let sample = 0;
  let lastLaunch = -999;
  for (let i = 0; i < 75 * k.hz; i++) {
    const c = s.bossCreature();
    const b = macrophageOf(s.boss);
    if (c && !start) {
      start = s.time;
    }
    if (!p.alive || (start && s.time - start > until)) {
      break;
    }
    if (c && b && s.time >= sample) {
      sample = s.time + 0.19 - 1e-7;
      dir = orbit(s, z, k.range / p.r);
      dir.lunge = false;
      const q = s.creatures.find((a) => a.alive && a.species.id === "callNet");
      const tell = b.callPose();
      if (k.lean && tell && tell.k >= 0.32 && trial) {
        const dx = p.x - tell.wx;
        const dy = p.y - tell.wy;
        const d = Math.hypot(dx, dy);
        const range = Math.hypot(dx + p.vx * (1 - tell.k) * 1.25, dy + p.vy * (1 - tell.k) * 1.25);
        if (range < 3.5 * p.r || d < 3.25 * p.r) {
          dir.moveX = dx / d;
          dir.moveY = dy / d;
        }
      }
      if (q && shot && s.time - lastLaunch >= 0.2 && k.lean) {
        const rx = q.x - p.x;
        const ry = q.y - p.y;
        const vx = q.vx - p.vx;
        const vy = q.vy - p.vy;
        const eta = Math.max(
          0,
          Math.min(0.45, q.lifetime, -(rx * vx + ry * vy) / (vx * vx + vy * vy || 1)),
        );
        if (Math.hypot(rx + vx * eta, ry + vy * eta) < p.r + q.r + 25) {
          const a = Math.atan2(q.vy, q.vx);
          const d = Math.sin(a) * rx - Math.cos(a) * ry > 0 ? 1 : -1;
          dir.moveX = -d * Math.sin(a);
          dir.moveY = d * Math.cos(a);
        }
      }
    }
    let tx = p.x + (p.vx + s.drift.x) * 0.18;
    let ty = p.y + (p.vy + s.drift.y) * 0.18;
    let zt = 393 / (p.r * 10);
    if (c) {
      const fit =
        Math.min(
          393 / (2 * (Math.abs(c.x - p.x) + c.r + 30)),
          681 / (2 * (Math.abs(c.y - p.y) + c.r + 30)),
        ) * 1.05;
      if (fit < zt) {
        zt = Math.max(zt * 0.62, fit);
        const f = 0.5 - Math.min(0.35, Math.max(0, (zt - fit) / zt));
        tx += ((p.x + c.x - 2 * tx) * f) / 2;
        ty += ((p.y + c.y - 2 * ty) * f) / 2;
      }
    }
    x += (tx - x) * (1 - Math.exp(-7 * dt));
    y += (ty - y) * (1 - Math.exp(-7 * dt));
    zoom *= Math.exp(Math.log(zt / zoom) * (1 - Math.exp(-2.4 * dt)));
    const w = 393 / zoom;
    const h = 681 / zoom;
    s.setView({
      x: x - w / 2,
      y: y - h / 2,
      w,
      h,
      screen: { w: 786, h: 1362, dpr: 2, safe: { top: 0, bottom: 0, left: 0, right: 0 } },
    });
    s.setControlZones([
      { x: 320 / 393, y: 608 / 681, r: 75 / 393 },
      k.fixed
        ? { x: (73 + dir.moveX * 44) / 393, y: (608 + dir.moveY * 44) / 681, r: 68 / 393 }
        : { x: 92 / 393, y: 552 / 681, r: 68 / 393 },
    ]);
    s.step(dt, dir);
    for (const e of s.drainEvents()) {
      const kind = "kind" in e && typeof e.kind === "string" ? e.kind : "";
      out.push({ t: +(s.time - start).toFixed(3), type: e.type, kind });
      if (e.type === "enemyWindup" && kind === "call") {
        trial = true;
      }
      if (e.type === "antibodyFire" && kind === "call") {
        shot = true;
        trial = false;
        lastLaunch = s.time;
      }
    }
  }
  return out;
}

interface Orbit {
  side: number;
  phase: string;
  open: number;
}

function orbit(s: Sim, z: Orbit, range: number): SimInput {
  const p = s.player;
  const c = s.bossCreature();
  const b = macrophageOf(s.boss);
  if (!c || !b) {
    return { moveX: 0, moveY: 0, lunge: false };
  }
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  const dl = Math.hypot(dx, dy) || 1;
  const nx = dx / dl;
  const ny = dy / dl;
  const phase = b.stateName();
  const u = s.topSpeed();
  if (phase !== z.phase) {
    z.phase = phase;
    z.open = s.time;
    const arm = phase === "reach-telegraph" ? b.armPose(s) : null;
    if (arm) {
      z.side = arm.side;
    } else if (phase === "lunge-telegraph" && Math.hypot(p.x, p.y) > s.arenaR - 600) {
      z.side = -ny * p.x + nx * p.y > 0 ? -1 : 1;
    }
  }
  const close = (a: { x: number; y: number }, q: { x: number; y: number }): number =>
    Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(p.x - q.x, p.y - q.y);
  const sacs =
    phase === "overextend" && s.time - z.open > 0.28
      ? s.creatures.filter((q) => q.alive && q.species.id === "lysosome").sort(close)
      : [];
  let x: number;
  let y: number;
  if (sacs.length) {
    const q = sacs[0];
    x = q.x - p.x - p.vx * 0.075;
    y = q.y - p.y - p.vy * 0.075;
  } else if (phase === "flee") {
    x = -dx;
    y = -dy;
  } else {
    let radial = Math.min(1, Math.max(-1, (p.r * (1 + range) + c.r - dl) / 90));
    let tang = 0.49 * z.side;
    if (
      phase === "lunge" ||
      phase === "lunge-telegraph" ||
      phase === "volley-telegraph" ||
      phase === "burst-telegraph"
    ) {
      tang = z.side;
      radial = Math.max(phase === "lunge" ? 0.28 : 0, radial);
    }
    if (phase === "reach" || phase === "reach-telegraph") {
      tang = z.side;
      radial = 0.36;
    }
    if (phase === "overextend" && b.missAge() < 0.28) {
      tang *= 0.35;
      radial *= 0.35;
    }
    x = (radial * nx - tang * ny) * u - s.drift.x;
    y = (radial * ny + tang * nx) * u - s.drift.y;
  }
  let k = Math.hypot(x, y) || 1;
  x /= k;
  y /= k;
  const gap = dl - p.r - c.r;
  if (phase !== "flee") {
    if (gap < 130) {
      const push = Math.max(0, (130 - gap) / 70);
      x += push * nx;
      y += push * ny;
    }
    const d = Math.hypot(p.x, p.y) || 1;
    if (d > s.arenaR - 400) {
      const kk = Math.max(0, (d - s.arenaR + 400) / 240);
      x -= (kk * p.x) / d;
      y -= (kk * p.y) / d;
    }
    for (const q of s.creatures) {
      if ((q.species.id === "antibody" || q.species.id === "burstDrop") && q.alive) {
        if (Math.hypot(q.x - p.x, q.y - p.y) > 350) {
          continue;
        }
        const fx = p.x + x * u * 0.16 - q.x - q.vx * 0.16;
        const fy = p.y + y * u * 0.16 - q.y - q.vy * 0.16;
        const dd = Math.hypot(fx, fy) || 1;
        if (dd < 130) {
          x += (fx / dd) * 1.2;
          y += (fy / dd) * 1.2;
        }
      }
    }
  }
  k = Math.hypot(x, y) || 1;
  return { moveX: x / k, moveY: y / k, lunge: false };
}

const at = (
  log: Array<Logged>,
  type: string,
  from: number,
  to: number,
  kind?: string,
): Array<Logged> =>
  log.filter(
    (e) => e.type === type && e.t >= from && e.t <= to && (kind === undefined || e.kind === kind),
  );

describe("Call net expiry at Resistance 5", () => {
  it("counts a hazard's lifetime in real seconds in the shared escape check at every Resistance", () => {
    for (let level = 0; level <= 5; level++) {
      const mods = buildModifiers({}, "classic", level);
      const s = new Sim({ seed: 1, stageId: "vein", mods });
      expect(s.threatHost().hazardLife, `Resistance ${level}`).toBe(mods.hazardLifeMult);
      expect(mods.hazardLifeMult).toBe(level >= 5 ? 1.5 : 1);
    }
  });

  for (const seed of [5, 12]) {
    it(`does not lock the Reach at 31.000 s while the net still lives (seed ${seed}, .033)`, () => {
      const log = replay(
        { seed, hz: 30, kit: 0, range: 190, fixed: true, lean: true, sacLoss: 0.033 },
        32,
      );
      expect(at(log, "antibodyFire", 30.15, 30.25, "call")).toHaveLength(1);
      expect(at(log, "enemyWindup", 30.2, 30.3, "reach")).toHaveLength(1);
      expect(at(log, "attackLock", 30.9, 31.1)).toHaveLength(0);
      expect(at(log, "tellCancel", 30.9, 31.1)).toHaveLength(1);
      expect(at(log, "bossSurge", 31.4, 31.6, "reach")).toHaveLength(0);
    });
  }

  it("does not open an Engulf at 26.600 s while the net still lives (seed 13, .035)", () => {
    const log = replay(
      { seed: 13, hz: 30, kit: 0, range: 190, fixed: true, lean: true, sacLoss: 0.035 },
      28,
    );
    expect(at(log, "antibodyFire", 25.1, 25.2, "call")).toHaveLength(1);
    expect(at(log, "enemyWindup", 26.55, 26.65, "lunge")).toHaveLength(0);
  });

  it("does not open a Burst at 38.017 s while the net still lives (seed 28, .035)", () => {
    const log = replay(
      { seed: 28, hz: 60, kit: 1, range: 190, fixed: false, lean: false, sacLoss: 0.035 },
      39,
    );
    expect(at(log, "antibodyFire", 37.2, 37.25, "call")).toHaveLength(1);
    expect(at(log, "enemyWindup", 37.99, 38.04, "burst")).toHaveLength(0);
  });
});
