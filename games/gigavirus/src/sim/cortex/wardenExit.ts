import { ARC_HITBOX, ArcPhase, ArcShape } from "../arcs.ts";
import type { Arc } from "../arcs.ts";
import type { BossHost } from "../boss.ts";
import { EXIT } from "../exitTest.ts";
import type { ExitWorld } from "../exitTest.ts";
import { ANCHOR_FIELD, anchorFieldDepth } from "../fields.ts";
import { clamp, len, wrapAngle } from "../math.ts";
import type { Creature } from "../types.ts";
import type { VeinExitPath } from "../veinExit.ts";

/** The Warden's inputs to the shared exit test. */
export const WARDEN_EXIT = {
  /** Clearance past every damage boundary, in player radii. */
  clearance: 0.25,
  rimBand: 120,
  inward: 0.3,
  /** A body that is not attacking keeps its velocity this long, then holds. */
  bodyCoast: 1,
} as const;

/** The shape of an arc that is live or about to be cast. */
export type ArcGeom = Pick<
  Arc,
  | "shape"
  | "ax"
  | "ay"
  | "bx"
  | "by"
  | "cx"
  | "cy"
  | "angle"
  | "spin"
  | "inner"
  | "outer"
  | "radius"
  | "closeSpeed"
  | "minRadius"
  | "gapAngle"
  | "gapHalf"
  | "width"
>;

/**
 * An arc that burns from `from` to `to` seconds ahead. A link between wandering neurons is
 * only foreseen as far as the shared exit test looks, like the bodies themselves.
 */
export interface Burn {
  arc: ArcGeom;
  from: number;
  to: number;
}

/** Every live, harmful arc on the floor, as the swimmer will meet it. */
export function liveBurns(arcs: ReadonlyArray<Arc>, out: Array<Burn> = []): Array<Burn> {
  for (const a of arcs) {
    if (a.harmless || a.bait !== 0 || (a.phase !== ArcPhase.Charge && a.phase !== ArcPhase.Fire)) {
      continue;
    }
    const from = a.phase === ArcPhase.Charge ? Math.max(0, a.charge - a.t) : 0;
    const to = a.phase === ArcPhase.Charge ? from + a.fire : Math.max(0, a.fire - a.t);
    if (a.shape === ArcShape.Line && from > EXIT.max) {
      continue;
    }
    out.push({ arc: a, from, to: a.shape === ArcShape.Line ? Math.min(to, EXIT.max) : to });
  }
  return out;
}

function segDist(ax: number, ay: number, bx: number, by: number, x: number, y: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const l2 = vx * vx + vy * vy;
  const u = l2 > 0 ? clamp(((x - ax) * vx + (y - ay) * vy) / l2, 0, 1) : 0;
  return len(x - ax - vx * u, y - ay - vy * u);
}

/** How far (x, y) is from a burning arc t seconds ahead: spokes keep turning, fired rings keep closing. */
export function burnDist(b: Burn, t: number, x: number, y: number): number {
  const a = b.arc;
  if (a.shape === ArcShape.Spoke) {
    const g = a.angle + a.spin * t;
    const c = Math.cos(g);
    const s = Math.sin(g);
    return segDist(
      a.cx + c * a.inner,
      a.cy + s * a.inner,
      a.cx + c * a.outer,
      a.cy + s * a.outer,
      x,
      y,
    );
  }
  if (a.shape !== ArcShape.Ring) {
    return segDist(a.ax, a.ay, a.bx, a.by, x, y);
  }
  const r = Math.max(a.minRadius, a.radius - a.closeSpeed * Math.max(0, t - b.from));
  const dx = x - a.cx;
  const dy = y - a.cy;
  const diff = wrapAngle(Math.atan2(dy, dx) - a.gapAngle);
  if (Math.abs(diff) < a.gapHalf) {
    const edge = a.gapAngle + (diff < 0 ? -a.gapHalf : a.gapHalf);
    return len(x - a.cx - Math.cos(edge) * r, y - a.cy - Math.sin(edge) * r);
  }
  return Math.abs(len(dx, dy) - r);
}

/**
 * What can strike the swimmer besides the Warden's move: her body on its path, every burning
 * arc, and every body the swimmer cannot eat, drifting on; anchor webs slow her as they do.
 * A wandering body is only foreseen as far as the shared exit test looks; a still one always. A body already touching her has
 * struck before the move and decides nothing about it.
 */
/** Neurons and their links' bodies do the swimmer no harm while she is fought: it swims through them. */
export function harmlessInFight(c: Creature): boolean {
  return c.species.behavior === "arclink";
}

function wardenWorld(
  host: BossHost,
  burns: ReadonlyArray<Burn>,
  path: VeinExitPath,
  end: number,
  top: number = host.playerTopSpeed,
): ExitWorld {
  const reach = host.playerTopSpeed * 1.5 * end + host.playerR;
  const life = host.mods?.hazardLifeMult ?? 1;
  const bodies: Array<Creature> = [];
  const webs: Array<Creature> = [];
  host.forEachCreature((o) => {
    if (o.species.behavior === "anchor") {
      webs.push(o);
    }
    if (o.id === path.skip || harmlessInFight(o) || (!o.species.hazard && o.r < host.edibleR)) {
      return;
    }
    const far = len(o.x - host.playerX, o.y - host.playerY) - o.r;
    if (far > reach + len(o.vx, o.vy) * end || far < host.playerR) {
      return;
    }
    bodies.push(o);
  });
  const at = { x: 0, y: 0 };
  return {
    start: () => {},
    pull: (_x, _y, _t, out) => {
      out.x = 0;
      out.y = 0;
    },
    struck: (body, t, keep) => {
      const hit = body.r * ARC_HITBOX.player + keep;
      for (const b of burns) {
        if (t < b.from - EXIT.step || t > b.to + EXIT.step) {
          continue;
        }
        if (burnDist(b, t, body.x, body.y) < b.arc.width + hit) {
          return true;
        }
      }
      path.at(Math.min(t, path.horizon), at);
      if (len(at.x - body.x, at.y - body.y) - path.r - body.r < keep) {
        return true;
      }
      for (const o of bodies) {
        if (
          (t > EXIT.max && o.species.params.speed > 0) ||
          (o.species.hazard && t >= o.lifetime * life)
        ) {
          continue;
        }
        const tb = o.species.hazard ? t : Math.min(t, WARDEN_EXIT.bodyCoast);
        if (len(o.x + o.vx * tb - body.x, o.y + o.vy * tb - body.y) - o.r - body.r < keep) {
          return true;
        }
      }
      return false;
    },
    slow: (body) => {
      let slow = 0;
      for (const w of webs) {
        slow = Math.max(
          slow,
          anchorFieldDepth(w, body.x, body.y, body.r) *
            (w.species.params.fieldSlow ?? ANCHOR_FIELD.defaultSlow),
        );
      }
      if (slow <= 0) {
        return;
      }
      const cap = top * (1 - slow);
      const sp = len(body.vx, body.vy);
      if (sp > cap && sp > 0) {
        const k = Math.max(cap / sp, Math.exp(-ANCHOR_FIELD.playerRate * EXIT.step));
        body.vx *= k;
        body.vy *= k;
      }
    },
  };
}

/**
 * The shared exit test with the Warden's move in it: her body on its settled path, every
 * arc in `burns` turning or closing as it will, and every body the swimmer cannot eat
 * drifting on. `since` is how long the swimmer has already had to read it; every caller
 * passes 0 at a lock, so nothing shown before it earns credit.
 */
export function wardenExitClear(
  host: BossHost,
  burns: ReadonlyArray<Burn>,
  path: VeinExitPath,
  since: number,
  still = false,
): boolean {
  if (!host.exitWorld || !host.playerAlive) {
    return true;
  }
  let last = path.horizon;
  for (const b of burns) {
    last = Math.max(last, b.to);
  }
  const end = clamp(last + EXIT.after, EXIT.min, EXIT.max);
  const rules = {
    end,
    dash: false,
    clearance: WARDEN_EXIT.clearance,
    rimBand: WARDEN_EXIT.rimBand,
    inward: WARDEN_EXIT.inward,
    stick: true,
  };
  if (!host.exitWorld(wardenWorld(host, burns, path, end), rules, since, still)) {
    return false;
  }
  return (
    !boosted(host) ||
    host.exitWorld(
      wardenWorld(host, burns, path, end, host.playerSwimSpeed),
      { ...rules, unboosted: true },
      since,
      still,
    )
  );
}

/** The swimmer has a timed speed boost now, which may fade inside any rollout of hers. */
function boosted(host: BossHost): boolean {
  return host.playerTopSpeed > host.playerSwimSpeed * 1.001;
}

/** The same world for a planned swim through the whole of the Warden's move, until `end`. */
export function wardenRideClear(
  host: BossHost,
  burns: ReadonlyArray<Burn>,
  path: VeinExitPath,
  plan: (x: number, y: number, t: number, out: { x: number; y: number }) => void,
  end: number,
  since: number,
  clearance: number = WARDEN_EXIT.clearance,
): boolean {
  if (!host.rideWorld || !host.playerAlive) {
    return true;
  }
  if (!host.rideWorld(wardenWorld(host, burns, path, end), plan, { end, clearance }, since)) {
    return false;
  }
  return (
    !boosted(host) ||
    host.rideWorld(
      wardenWorld(host, burns, path, end, host.playerSwimSpeed),
      plan,
      { end, clearance, unboosted: true },
      since,
    )
  );
}
