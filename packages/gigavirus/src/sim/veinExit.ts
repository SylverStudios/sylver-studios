import { ANTIBODY, antibodyRadius } from "./antibody.ts";
import { EXIT, exitClear } from "./exitTest.ts";
import type { ExitWorld } from "./exitTest.ts";
import { approachAngle, clamp, len } from "./math.ts";
import type { PlayerBody } from "./player.ts";
import { SPECIES } from "./species.ts";
import type { ThreatHost } from "./threatGate.ts";
import type { Creature } from "./types.ts";
import { VEIN_LOCK, veinAttack } from "./veinBehaviors.ts";

/** The Vein's inputs to the shared exit test. */
export const VEIN_EXIT = {
  /** Reaction from the first actionable cue: keyboard and mouse, then touch. */
  react: 0.23,
  reactTouch: 0.4,
  /** Clearance past every damage boundary, in player radii. */
  clearance: 0.25,
  rimBand: 120,
  inward: 0.3,
  /** How far ahead a pursuing lymphocyte aims, in seconds of the swimmer's motion. */
  chaseLead: 0.3,
  /** Turn rates of an aiming tell, rad/s: neutrophil, then B-cell. */
  lungeTurn: 7,
  volleyTurn: 6,
  /** Antibodies fly straight this long before they home. */
  straight: 0.12,
} as const;

export type VeinAttackKind = "lunge" | "volley" | "chase";

type MoverKind = VeinAttackKind | "shot" | "body";

interface Mover {
  c: Creature;
  kind: MoverKind;
  r: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  h: number;
  /** Seconds of tell left (lunge, volley, chase), counted from the start of the rollout. */
  wait: number;
  /** Seconds of action left after the tell: dash, chase. For a shot, its life. */
  act: number;
  age: number;
  /** Drift from the current, constant over the rollout. */
  fx: number;
  fy: number;
  fired: boolean;
}

const FLOW = { x: 0, y: 0 };

export function veinReact(host: ThreatHost): number {
  return host.touch ? VEIN_EXIT.reactTouch : VEIN_EXIT.react;
}

/**
 * The shared exit test for a Vein attack: the candidate is rolled out as it will
 * actually move (a lunge aims at the swimmer until its lock, then dashes; a volley
 * aims, then two homing antibodies fly; a pursuit waits out its alert, then chases),
 * together with every other committed attack, every live antibody and every body
 * the swimmer cannot eat. No future DASH.
 */
export function veinExitHolds(
  cand: Creature,
  kind: VeinAttackKind,
  host: ThreatHost,
  reactLeft: number,
): boolean {
  const p = host.player;
  const u = p.r;
  const top = host.topSpeed;
  const shotV = top * ANTIBODY.speedFactor;
  const shotR = (c: Creature): number => antibodyRadius(c.r, u);
  const movers: Array<Mover> = [];
  const add = (c: Creature, k: MoverKind, wait: number, act: number): void => {
    const k0 = c.species.flowFactor ?? 1;
    host.flowAt(c.x, c.y, FLOW);
    movers.push({
      c,
      kind: k,
      r: c.r,
      x: c.x,
      y: c.y,
      vx: c.vx,
      vy: c.vy,
      h: c.heading,
      wait,
      act,
      age: c.age,
      fx: FLOW.x * k0,
      fy: FLOW.y * k0,
      fired: false,
    });
  };
  let last = 0;
  const horizon = (m: Mover): number => {
    switch (m.kind) {
      case "lunge":
      case "chase":
        return m.wait + m.act;
      case "volley":
        return (
          m.wait + Math.min(ANTIBODY.life, (len(m.x - p.x, m.y - p.y) + top * EXIT.max) / shotV)
        );
      case "shot":
        return m.act;
      default:
        return 0;
    }
  };
  const params = cand.species.params;
  if (kind === "lunge") {
    add(cand, "lunge", params.windup ?? 0.75, params.dashTime ?? 0.4);
  } else if (kind === "volley") {
    add(cand, "volley", params.windup ?? 0.8, 0);
  } else {
    add(cand, "chase", params.alertTime ?? 0.7, params.chaseTime ?? 2.5);
  }
  for (const o of host.creatures) {
    if (!o.alive || o === cand || (!o.species.hazard && o.r < host.edibleR)) {
      continue;
    }
    const a = veinAttack(o);
    const q = o.species.params;
    if (o.species.hazard) {
      add(o, "shot", 0, Math.max(0, o.lifetime));
    } else if (a?.kind === "lunge") {
      add(o, "lunge", a.telling ? a.left : 0, a.telling ? (q.dashTime ?? 0.4) : a.left);
    } else if (a?.kind === "volley") {
      add(o, "volley", a.left, 0);
    } else if (a?.kind === "chase") {
      add(o, "chase", a.telling ? a.left : 0, a.telling ? (q.chaseTime ?? 2.5) : a.left);
    } else {
      add(o, "body", 0, 0);
    }
  }
  for (const m of movers) {
    last = Math.max(last, horizon(m));
  }
  const end = clamp(last + EXIT.after, EXIT.min, EXIT.max);
  const reach = top * 1.5 * end + u;
  const near = movers.filter((m) => {
    const q = m.c.species.params;
    const pace =
      m.kind === "lunge"
        ? (q.dashSpeed ?? 480)
        : m.kind === "volley" || m.kind === "shot"
          ? shotV
          : m.kind === "chase"
            ? (q.chaseSpeed ?? 0.85) * top
            : len(m.vx, m.vy) + len(m.fx, m.fy);
    return m.c === cand || len(m.x - p.x, m.y - p.y) < reach + m.r + pace * end + 2 * shotV * 0.2;
  });
  const shots: Array<Mover> = [];
  const init = near.map((m) => ({ ...m }));
  const world: ExitWorld = {
    start: () => {
      shots.length = 0;
      for (let i = 0; i < near.length; i++) {
        Object.assign(near[i], init[i]);
      }
    },
    pull: (_x, _y, _t, out) => {
      out.x = 0;
      out.y = 0;
    },
    struck: (body, t, keep) => {
      const dt = EXIT.step;
      for (const m of near) {
        if (stepMover(m, body, t, dt, top, shots, shotR(m.c), shotV)) {
          continue;
        }
        if (len(m.x - body.x, m.y - body.y) - m.r - u < keep) {
          return true;
        }
      }
      for (const s of shots) {
        stepShot(s, body, dt);
        if (s.act > 0 && len(s.x - body.x, s.y - body.y) - s.r - u < keep) {
          return true;
        }
      }
      return false;
    },
  };
  return exitClear(host, world, {
    end,
    reactLeft,
    dash: false,
    clearance: VEIN_EXIT.clearance,
    rimBand: VEIN_EXIT.rimBand,
    inward: VEIN_EXIT.inward,
  });
}

function aimAt(m: Mover, body: PlayerBody, eta: number): number {
  return Math.atan2(body.y + body.vy * eta - m.y, body.x + body.vx * eta - m.x);
}

/** Advances one mover one step; true when it has nothing left that can hurt (a spent shot). */
function stepMover(
  m: Mover,
  body: PlayerBody,
  t: number,
  dt: number,
  top: number,
  shots: Array<Mover>,
  shotR: number,
  shotV: number,
): boolean {
  const q = m.c.species.params;
  switch (m.kind) {
    case "lunge": {
      const dash = q.dashSpeed ?? 480;
      if (t <= m.wait) {
        if (m.wait - t > VEIN_LOCK) {
          const gap = Math.max(0, len(body.x - m.x, body.y - m.y) - m.r - body.r);
          const eta = m.wait - t + Math.min(q.dashTime ?? 0.4, gap / dash);
          m.h = approachAngle(m.h, aimAt(m, body, eta), VEIN_EXIT.lungeTurn * dt);
        }
      } else if (t <= m.wait + m.act) {
        m.x += Math.cos(m.h) * dash * dt;
        m.y += Math.sin(m.h) * dash * dt;
      }
      return false;
    }
    case "volley": {
      if (t <= m.wait) {
        if (m.wait - t > VEIN_LOCK) {
          const flight = Math.max(0, len(body.x - m.x, body.y - m.y) - m.r - body.r) / shotV;
          const eta = m.wait - t + Math.min(ANTIBODY.life, flight);
          m.h = approachAngle(m.h, aimAt(m, body, eta), VEIN_EXIT.volleyTurn * dt);
        }
      } else if (!m.fired) {
        m.fired = true;
        const n = q.shots ?? 1;
        const spread = q.spread ?? 0.3;
        for (let i = 0; i < n; i++) {
          const k = n === 1 ? 0 : i / (n - 1) - 0.5;
          const a = m.h + k * spread;
          const d = m.r + shotR + 2;
          shots.push({
            c: m.c,
            kind: "shot",
            r: shotR,
            x: m.x + Math.cos(a) * d,
            y: m.y + Math.sin(a) * d,
            vx: Math.cos(a) * shotV,
            vy: Math.sin(a) * shotV,
            h: a,
            wait: 0,
            act: ANTIBODY.life,
            age: 0,
            fx: m.fx * ((SPECIES.antibody.flowFactor ?? 1) / (m.c.species.flowFactor ?? 1)),
            fy: m.fy * ((SPECIES.antibody.flowFactor ?? 1) / (m.c.species.flowFactor ?? 1)),
            fired: true,
          });
        }
      }
      return false;
    }
    case "chase": {
      if (t <= m.wait) {
        m.vx *= Math.exp(-5 * dt);
        m.vy *= Math.exp(-5 * dt);
      } else if (t <= m.wait + m.act) {
        const tx = body.x + body.vx * VEIN_EXIT.chaseLead - m.x;
        const ty = body.y + body.vy * VEIN_EXIT.chaseLead - m.y;
        const d = len(tx, ty) || 1;
        const cap = (q.chaseSpeed ?? 0.85) * top;
        let ax = (tx / d) * cap - m.vx;
        let ay = (ty / d) * cap - m.vy;
        const most = (q.accel ?? 300) * dt;
        const a = len(ax, ay);
        if (a > most) {
          ax *= most / a;
          ay *= most / a;
        }
        m.vx += ax;
        m.vy += ay;
      } else {
        m.vx *= Math.exp(-1.6 * dt);
        m.vy *= Math.exp(-1.6 * dt);
      }
      m.x += (m.vx + m.fx) * dt;
      m.y += (m.vy + m.fy) * dt;
      return false;
    }
    case "shot":
      stepShot(m, body, dt);
      return m.act <= 0;
    default: {
      if (t <= 1) {
        m.x += (m.vx + m.fx) * dt;
        m.y += (m.vy + m.fy) * dt;
      }
      return false;
    }
  }
}

/** One step of an antibody: straight at first, then homing on the swimmer, fading over its last .6 s. */
function stepShot(s: Mover, body: PlayerBody, dt: number): void {
  if (s.act <= 0) {
    return;
  }
  s.age += dt;
  s.act -= dt;
  const speed = len(s.vx, s.vy);
  if (s.age > VEIN_EXIT.straight) {
    const fade = s.act < 0.6 ? Math.max(0, s.act) / 0.6 : 1;
    const turn = (SPECIES.antibody.params.turnRate ?? 1.9) * (s.c.turn || 1) * fade;
    s.h = approachAngle(s.h, Math.atan2(body.y - s.y, body.x - s.x), turn * dt);
  }
  s.vx = Math.cos(s.h) * speed;
  s.vy = Math.sin(s.h) * speed;
  s.x += (s.vx + s.fx) * dt;
  s.y += (s.vy + s.fy) * dt;
}
