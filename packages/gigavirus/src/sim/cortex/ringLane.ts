import { ARC_HITBOX } from "../arcs.ts";
import { len, TAU } from "../math.ts";
import type { Vec2 } from "../twists.ts";

export const LANE = {
  speedFrac: 0.75,
  reaction: 0.25,
  restart: 0.36,
  margin: 4,
  depths: 7,
  step: 24,
  rotations: 24,
  resamples: 12,
} as const;

export interface LaneRing {
  radius: number;
  gapAngle: number;
  gapHalf: number;
  charge: number;
  fire: number;
}

export interface LaneDisk {
  x: number;
  y: number;
  r: number;
}

export interface LaneSlow extends LaneDisk {
  k: number;
}

export interface LaneInput {
  cx: number;
  cy: number;
  px: number;
  py: number;
  pr: number;
  speed: number;
  reversal: number;
  /** Seconds the swimmer takes to react to the cast; LANE.reaction when unset. */
  reaction?: number;
  arenaR: number;
  closeSpeed: number;
  minRadius: number;
  width: number;
  rings: ReadonlyArray<LaneRing>;
  blockers: ReadonlyArray<LaneDisk>;
  slows: ReadonlyArray<LaneSlow>;
}

export interface LaneStop {
  x: number;
  y: number;
  d: number;
  angle: number;
  arrive: number;
  pass: number;
}

export interface RingLane {
  stops: Array<LaneStop>;
  path: Array<Vec2>;
  slack: number;
}

interface Cand {
  d: number;
  x: number;
  y: number;
  arrive: number;
  leave: number;
}

interface Node {
  slack: number;
  prev: number;
  path: Array<Vec2>;
}

export function laneClearance(pr: number, width: number): number {
  return width + pr * ARC_HITBOX.player + LANE.margin;
}

function open(input: LaneInput, x: number, y: number): boolean {
  if (len(x, y) > input.arenaR - input.pr - 1) {
    return false;
  }
  for (const b of input.blockers) {
    if (len(x - b.x, y - b.y) < b.r + input.pr) {
      return false;
    }
  }
  return true;
}

function pace(input: LaneInput, x: number, y: number): number {
  let k = 1;
  for (const s of input.slows) {
    if (len(x - s.x, y - s.y) < s.r) {
      k = Math.min(k, s.k);
    }
  }
  return input.speed * k;
}

function walk(input: LaneInput, pts: ReadonlyArray<Vec2>): number {
  let t = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const l = len(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.ceil(l / LANE.step));
    for (let k = 1; k <= n; k++) {
      const x = a.x + ((b.x - a.x) * k) / n;
      const y = a.y + ((b.y - a.y) * k) / n;
      if (!open(input, x, y)) {
        return Number.POSITIVE_INFINITY;
      }
      t += l / n / pace(input, x, y);
    }
  }
  return t;
}

function around(input: LaneInput, d: number, from: number, to: number, dir: number): Array<Vec2> {
  let sweep = ((((to - from) * dir) % TAU) + TAU) % TAU;
  sweep *= dir;
  const n = Math.max(1, Math.ceil((Math.abs(sweep) * d) / LANE.step));
  const pts: Array<Vec2> = [];
  for (let k = 0; k <= n; k++) {
    const a = from + (sweep * k) / n;
    pts.push({ x: input.cx + Math.cos(a) * d, y: input.cy + Math.sin(a) * d });
  }
  return pts;
}

function candidates(input: LaneInput, ring: LaneRing, clear: number): Array<Cand> {
  const v = input.closeSpeed;
  const s = Math.sin(Math.min(ring.gapHalf, Math.PI / 2));
  const lo = Math.max(
    clear / Math.max(s, 1e-3),
    input.minRadius + clear,
    ring.radius - v * ring.fire,
  );
  const hi = ring.radius;
  const out: Array<Cand> = [];
  if (lo > hi) {
    return out;
  }
  for (let k = 0; k < LANE.depths; k++) {
    const d = lo + ((hi - lo) * k) / (LANE.depths - 1);
    const x = input.cx + Math.cos(ring.gapAngle) * d;
    const y = input.cy + Math.sin(ring.gapAngle) * d;
    if (!open(input, x, y)) {
      continue;
    }
    const cross = ring.charge + (ring.radius - d) / v;
    out.push({ d, x, y, arrive: cross - clear / v, leave: cross + clear / v });
  }
  return out;
}

function restart(input: LaneInput): number {
  return LANE.restart * input.reversal;
}

function first(input: LaneInput, start: Vec2, c: Cand): Node | null {
  const path = [start, { x: c.x, y: c.y }];
  const slack = c.arrive - (input.reaction ?? LANE.reaction) - restart(input) - walk(input, path);
  return slack >= 0 ? { slack, prev: -1, path } : null;
}

function link(
  input: LaneInput,
  i: number,
  prevs: ReadonlyArray<Cand>,
  prevNodes: ReadonlyArray<Node | null>,
  c: Cand,
): Node | null {
  let best: Node | null = null;
  for (let j = 0; j < prevs.length; j++) {
    const p = prevs[j];
    const from = prevNodes[j];
    if (!from || p.d > c.d) {
      continue;
    }
    for (const dir of [1, -1]) {
      const path = around(input, p.d, input.rings[i - 1].gapAngle, input.rings[i].gapAngle, dir);
      path.push({ x: c.x, y: c.y });
      const slack = Math.min(from.slack, c.arrive - p.leave - restart(input) - walk(input, path));
      if (slack >= 0 && (!best || slack > best.slack)) {
        best = { slack, prev: j, path };
      }
    }
  }
  return best;
}

export function planRingLane(raw: LaneInput): RingLane | null {
  const input: LaneInput = {
    ...raw,
    blockers: raw.blockers.filter((b) => len(raw.px - b.x, raw.py - b.y) >= b.r + raw.pr),
  };
  const clear = laneClearance(input.pr, input.width);
  const levels = input.rings.map((r) => candidates(input, r, clear));
  if (levels.some((l) => l.length === 0)) {
    return null;
  }
  const start: Vec2 = { x: input.px, y: input.py };
  const nodes: Array<Array<Node | null>> = [];
  for (let i = 0; i < levels.length; i++) {
    const row: Array<Node | null> = [];
    for (const c of levels[i]) {
      row.push(i === 0 ? first(input, start, c) : link(input, i, levels[i - 1], nodes[i - 1], c));
    }
    nodes.push(row);
  }
  const last = nodes.length - 1;
  let pick = -1;
  nodes[last].forEach((n, k) => {
    if (n && (pick < 0 || n.slack > (nodes[last][pick]?.slack ?? -1))) {
      pick = k;
    }
  });
  if (pick < 0) {
    return null;
  }
  const stops: Array<LaneStop> = [];
  const parts: Array<Array<Vec2>> = [];
  let k = pick;
  const slack = nodes[last][pick]?.slack ?? 0;
  for (let i = last; i >= 0; i--) {
    const node = nodes[i][k];
    const c = levels[i][k];
    if (!node) {
      return null;
    }
    stops.unshift({
      x: c.x,
      y: c.y,
      d: c.d,
      angle: input.rings[i].gapAngle,
      arrive: c.arrive,
      pass: c.leave,
    });
    parts.unshift(node.path);
    k = node.prev;
  }
  const path: Array<Vec2> = [];
  for (const part of parts) {
    for (const pt of part) {
      const tail = path.at(-1);
      if (!tail || len(tail.x - pt.x, tail.y - pt.y) > 0.5) {
        path.push(pt);
      }
    }
  }
  return { stops, path, slack };
}
