import { D3, D3_KINDS } from "../../sim/proto/dish3.ts";
import type { D3AttackKind, D3Body, D3Species, Dish3 } from "../../sim/proto/dish3.ts";

interface Pose {
  sp: D3Species;
  d: number;
  dx: number;
  dy: number;
  h: number;
  kind: D3AttackKind | null;
  sign: number;
  u: number;
}

const TELL: Record<D3AttackKind, number> = {
  curl: D3.curlTell,
  bow: D3.bowTell,
  fan: D3.fanTell,
  ring: D3.ringTell,
};

const POSES: ReadonlyArray<Pose> = [
  { sp: "bacillus", d: 16, dx: -70, dy: -110, h: 0, kind: null, sign: 1, u: 0 },
  { sp: "bacillus", d: 16, dx: 0, dy: -110, h: 0, kind: "curl", sign: 1, u: 0.5 },
  { sp: "bacillus", d: 16, dx: 70, dy: -110, h: 0, kind: "curl", sign: 1, u: 1 },
  { sp: "para", d: 28, dx: -70, dy: -45, h: 0, kind: null, sign: 1, u: 0 },
  { sp: "para", d: 28, dx: 0, dy: -45, h: 0, kind: "bow", sign: 1, u: 0.5 },
  { sp: "para", d: 28, dx: 70, dy: -45, h: 0, kind: "bow", sign: 1, u: 1 },
  { sp: "vibrio", d: 22, dx: -70, dy: 55, h: 0, kind: null, sign: 1, u: 0 },
  { sp: "vibrio", d: 22, dx: 0, dy: 55, h: 0, kind: "fan", sign: 1, u: 1 },
  { sp: "teacher", d: 24, dx: 70, dy: 55, h: 0, kind: "ring", sign: 1, u: 1 },
];

export function stageGallery(sim: Dish3): void {
  const p = sim.player;
  p.vx = 0;
  p.vy = 0;
  const cx = p.x;
  const cy = p.y;
  const t = sim.t;
  sim.bodies = POSES.map((q, i): D3Body => {
    const kd = D3_KINDS[q.sp];
    const b: D3Body = {
      id: 9000 + i,
      sp: q.sp,
      d: q.d,
      half: kd.half * q.d,
      rad: kd.rad * q.d,
      x: cx + q.dx,
      y: cy + q.dy,
      h: q.h,
      state: q.kind ? "tell" : "swim",
      edible: false,
      budAt: -9,
      liveAt: -9,
      rim: false,
      nx: 1,
      ny: 0,
      plan: [],
      atk: null,
      nextAtk: 1e9,
      readyAt: 1e9,
      flipAt: -1,
      goneAt: -1,
      runNext: false,
      inLeft: 0,
      startleAt: -9,
      phase: i,
      attacks: 0,
      suppressAt: -9,
    };
    if (q.kind) {
      const tell = TELL[q.kind];
      const tellAt = t - tell * q.u;
      b.atk = {
        id: 9100 + i,
        kind: q.kind,
        role: "demo",
        body: b.id,
        tellAt,
        fireAt: tellAt + tell,
        endAt: tellAt + tell + 1,
        aimX: b.x,
        aimY: b.y - 60,
        heading: -Math.PI / 2,
        sign: q.sign,
        side: q.sign,
        gap: 0,
        shots: [],
        seeds: [],
        fired: false,
        meal: "",
        seen: true,
        hidden: false,
        armed: q.u >= 1 && (q.kind === "curl" || q.kind === "bow"),
      };
    }
    return b;
  });
  sim.shots = [];
  sim.seeds = [];
}
