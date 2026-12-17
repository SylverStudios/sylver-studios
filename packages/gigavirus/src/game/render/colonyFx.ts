import type Phaser from "phaser";
import { COLONY, colonyOf, colonyRailMarks } from "../../sim/colony.ts";
import type {
  ColonyBoss,
  ColonyLashEdge,
  ColonyLashView,
  ColonyLean,
  ColonySurgeView,
  ColonyVolleyView,
} from "../../sim/colony.ts";
import { clamp, lerp, smoothstep } from "../../sim/math.ts";
import type { Sim } from "../../sim/sim.ts";
import type { Creature, ViewRect } from "../../sim/types.ts";
import { RAIL_COLORS, drawRail, railRect, railScreen } from "../camera/edgeRail.ts";
import type { PlacedMark } from "../camera/edgeRail.ts";
import { services } from "../services.ts";
import { poseScale } from "./creatures.ts";
import type { CreaturePose } from "./creatures.ts";

const KEY = {
  shoulder: "fx.colony.shoulder",
  port: "fx.colony.port",
  cheek: "fx.colony.fan.cheek",
  tip: "fx.colony.fan.tip",
} as const;

const DEPTH = 1000.9;

const SURGE_POSE = {
  pull: 0.5,
  back: -0.14,
  backAxial: 0.81,
  backTransverse: 1.16,
  drive: 0.07,
  driveAxial: 1.11,
  driveTransverse: 0.93,
  settle: 0.12,
} as const;

const LEAN = {
  start: 0.5,
  full: 0.72,
  reach: 0.1,
  axial: 1.16,
  transverse: 0.89,
  recoilAxial: 0.88,
  recoilTransverse: 1.1,
  recoil: 0.12,
} as const;

const PIECE = {
  shoulderMother: 177,
  shoulderFloor: 0.242,
  shoulderChild: 103,
  portAt: 1.04,
  portRatio: 162,
  portFloor: 0.29,
  cheekAt: 0.895,
  cheekRatio: 51,
  cheekStep: 0.1,
  tipFrom: 1.18,
  tipTo: 1.35,
  tipMove: 0.32,
  tipRatio: 0.016,
  tipCss: [0.315, 0.44] as const,
} as const;

interface Pt {
  x: number;
  y: number;
}

const PT: Pt = { x: 0, y: 0 };

function surgePose(s: ColonySurgeView, r: number): CreaturePose | undefined {
  const S = SURGE_POSE;
  if (s.phase === "tell") {
    const half = COLONY.surgeTelegraph * S.pull;
    if (s.el <= half) {
      const k = smoothstep(s.el / half);
      return {
        aim: s.aim,
        offset: S.back * k * r,
        axial: lerp(1, S.backAxial, k),
        transverse: lerp(1, S.backTransverse, k),
      };
    }
    const k = smoothstep((s.el - half) / (COLONY.surgeTelegraph - half));
    return {
      aim: s.aim,
      offset: lerp(S.back, S.drive, k) * r,
      axial: lerp(S.backAxial, S.driveAxial, k),
      transverse: lerp(S.backTransverse, S.driveTransverse, k),
    };
  }
  if (s.phase === "drive") {
    return {
      aim: s.aim,
      offset: S.drive * (1 - smoothstep(s.el / S.settle)) * r,
      axial: S.driveAxial,
      transverse: S.driveTransverse,
    };
  }
  if (s.el >= S.settle) {
    return undefined;
  }
  const k = smoothstep(s.el / S.settle);
  return {
    aim: s.aim,
    offset: 0,
    axial: lerp(S.driveAxial, 1, k),
    transverse: lerp(S.driveTransverse, 1, k),
  };
}

function leanPose(l: ColonyLean, r: number): CreaturePose | undefined {
  const L = LEAN;
  if (l.after < 0) {
    const k = smoothstep((l.u - L.start) / (L.full - L.start));
    if (k <= 0) {
      return undefined;
    }
    return {
      aim: l.aim,
      offset: L.reach * k * r,
      axial: lerp(1, L.axial, k),
      transverse: lerp(1, L.transverse, k),
    };
  }
  if (l.after < L.recoil) {
    const k = smoothstep(l.after / L.recoil);
    return {
      aim: l.aim,
      offset: L.reach * (1 - k) * r,
      axial: lerp(L.axial, L.recoilAxial, k),
      transverse: lerp(L.transverse, L.recoilTransverse, k),
    };
  }
  if (l.after < L.recoil * 2) {
    const k = smoothstep(l.after / L.recoil - 1);
    return {
      aim: l.aim,
      offset: 0,
      axial: lerp(L.recoilAxial, 1, k),
      transverse: lerp(L.recoilTransverse, 1, k),
    };
  }
  return undefined;
}

function poseIn(col: ColonyBoss, sim: Sim, c: Creature): CreaturePose | undefined {
  if (c.id === col.id) {
    const s = col.surgeView(sim.time, c);
    return s ? surgePose(s, c.r) : undefined;
  }
  if (c.parentId !== col.id) {
    return undefined;
  }
  const l = col.leanOf(c.id, sim.time);
  return l ? leanPose(l, c.r * poseScale(c)) : undefined;
}

export function colonyPose(sim: Sim, c: Creature): CreaturePose | undefined {
  const col = colonyOf(sim.boss);
  return col && c.alive ? poseIn(col, sim, c) : undefined;
}

function skin(
  x: number,
  y: number,
  r: number,
  pose: CreaturePose | undefined,
  a: number,
  k: number,
): Pt {
  let dx = Math.cos(a) * k * r;
  let dy = Math.sin(a) * k * r;
  PT.x = x;
  PT.y = y;
  if (pose) {
    const ca = Math.cos(pose.aim);
    const sa = Math.sin(pose.aim);
    const along = (dx * ca + dy * sa) * pose.axial;
    const across = (dy * ca - dx * sa) * pose.transverse;
    dx = along * ca - across * sa;
    dy = along * sa + across * ca;
    PT.x += ca * pose.offset;
    PT.y += sa * pose.offset;
  }
  PT.x += dx;
  PT.y += dy;
  return PT;
}

function frameAt(el: number, step: number, last: number): number {
  return Math.max(0, Math.min(last, Math.floor(el / step)));
}

class Pieces {
  private readonly pool: Array<Phaser.GameObjects.Image> = [];
  private used = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
    private readonly depth: number = DEPTH,
  ) {}

  begin(): void {
    this.used = 0;
  }

  put(
    key: string,
    frame: number,
    x: number,
    y: number,
    rot: number,
    scale: number,
  ): Phaser.GameObjects.Image | null {
    if (!services.art.has(key)) {
      return null;
    }
    const art = services.art.get(key);
    let img = this.pool[this.used];
    if (!img) {
      img = this.scene.add.image(0, 0, art.tex, 0);
      this.layer.add(img);
      this.pool.push(img);
    }
    this.used++;
    img
      .setTexture(art.tex, Math.max(0, Math.min(art.frames - 1, frame)))
      .setOrigin(art.originX, art.originY)
      .setPosition(x, y)
      .setRotation(rot)
      .setScale(scale)
      .setDepth(this.depth)
      .setFlip(false, false)
      .setAlpha(1)
      .setVisible(true);
    img.setCrop();
    return img;
  }

  end(): void {
    for (let i = this.used; i < this.pool.length; i++) {
      this.pool[i].setVisible(false);
    }
  }
}

const LASH_KEY = {
  base: "fx.colony.lash.base",
  slack: "fx.colony.lash.slack",
  taut: "fx.colony.lash.taut",
  tip: "fx.colony.lash.tip",
} as const;

const LASH = {
  repeat: 62,
  crop: [1, 1, 62, 30] as const,
  tipCrop: [1, 5, 46, 30] as const,
  tipLen: 46,
  sub: 8,
  baseTexels: 78,
  baseRatio: 180,
  baseCss: [16, 24] as const,
  baseAt: [0.1, 0.22, 0.36] as const,
  tipAt: [0.28, 0.55] as const,
  slackAt: 0.45,
  slack: 0.7,
  minCss: 0.75,
  rise: 0.7,
  lead: 0.55,
  trail: 0.5,
  shade: {
    curl: [0xd8, 0x8c],
    lock: [0xb4, 0x6e],
    live: [0xff, 0x9a],
    reel: [0x88, 0x66],
  } as const,
  buckleCss: 5.6,
  pattern: [1, 2, 1, 1, 2] as const,
  beat: 0.15,
  dim: 0.6,
  edgeCss: 24,
} as const;

interface StripFrame {
  u0: number;
  v0: number;
  du: number;
  dv: number;
}

class Strip {
  private rope: Phaser.GameObjects.Rope | null = null;
  private key = "";
  private cap = 0;
  private used = 0;
  private readonly frames = new Map<string, Array<StripFrame>>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
    private readonly depth: number,
  ) {}

  begin(key: string, count: number): boolean {
    if (!services.art.has(key)) {
      this.hide();
      return false;
    }
    const art = services.art.get(key);
    if (art.placeholder) {
      this.hide();
      return false;
    }
    let rope = this.rope;
    if (!rope) {
      rope = this.scene.add.rope(0, 0, art.tex, 0, [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ]);
      this.layer.add(rope);
      this.rope = rope;
      this.cap = 2;
    }
    if (this.key !== art.tex) {
      rope.setTexture(art.tex, 0);
      this.key = art.tex;
    }
    if (this.cap < count) {
      this.cap = Math.max(count, Math.ceil(this.cap * 1.5));
      rope.setPoints(this.cap);
    }
    this.used = 0;
    rope.setPosition(0, 0).setRotation(0).setScale(1).setDepth(this.depth).setVisible(true);
    return true;
  }

  frame(key: string, i: number): StripFrame {
    let list = this.frames.get(key);
    if (!list) {
      list = [];
      const art = services.art.get(key);
      const tex = this.scene.textures.get(art.tex);
      for (let f = 0; f < art.frames; f++) {
        const fr = tex.get(f);
        const w = fr.source.width;
        const h = fr.source.height;
        list.push({ u0: fr.cutX / w, v0: fr.v0, du: 1 / w, dv: -1 / h });
      }
      this.frames.set(key, list);
    }
    return list[Math.max(0, Math.min(list.length - 1, i))];
  }

  push(
    x: number,
    y: number,
    nx: number,
    ny: number,
    edge: LashEdgeAt,
    u: number,
    f: StripFrame,
    v: readonly [number, number],
    flip: boolean,
  ): void {
    const rope = this.rope;
    if (!rope || this.used >= this.cap) {
      return;
    }
    const i = this.used * 4;
    const vx = rope.vertices;
    const uv = rope.uv;
    const c = rope.colors;
    vx[i] = x + nx * edge.hp;
    vx[i + 1] = y + ny * edge.hp;
    vx[i + 2] = x - nx * edge.hm;
    vx[i + 3] = y - ny * edge.hm;
    c[this.used * 2] = edge.cp;
    c[this.used * 2 + 1] = edge.cm;
    const top = f.v0 + v[0] * f.dv;
    const bottom = f.v0 + v[1] * f.dv;
    uv[i] = f.u0 + u * f.du;
    uv[i + 1] = flip ? top : bottom;
    uv[i + 2] = uv[i];
    uv[i + 3] = flip ? bottom : top;
    this.used++;
  }

  end(alpha: number): void {
    const rope = this.rope;
    if (!rope) {
      return;
    }
    if (this.used < 2) {
      this.hide();
      return;
    }
    const vx = rope.vertices;
    const uv = rope.uv;
    const c = rope.colors;
    const last = (this.used - 1) * 4;
    for (let i = this.used * 4; i < this.cap * 4; i += 4) {
      for (let k = 0; k < 4; k++) {
        vx[i + k] = vx[last + k];
        uv[i + k] = uv[last + k];
      }
      c[i / 2] = c[last / 2];
      c[i / 2 + 1] = c[last / 2 + 1];
    }
    rope.dirty = false;
    rope.setAlpha(alpha);
  }

  hide(): void {
    this.rope?.setVisible(false);
  }
}

function lashKey(l: ColonyLashView): string {
  return l.phase === "lock" || l.phase === "live" ? LASH_KEY.taut : LASH_KEY.slack;
}

interface LashEdgeAt {
  hp: number;
  hm: number;
  cp: number;
  cm: number;
}

class LashPath {
  z: Array<number> = [];
  x: Array<number> = [];
  y: Array<number> = [];
  nx: Array<number> = [];
  ny: Array<number> = [];
  e: Array<LashEdgeAt> = [];

  clear(): void {
    this.z.length = 0;
    this.x.length = 0;
    this.y.length = 0;
    this.nx.length = 0;
    this.ny.length = 0;
    this.e.length = 0;
  }
}

function gray(g: number): number {
  const k = Math.round(clamp(g, 0, 255));
  return (k << 16) | (k << 8) | k;
}

function lashAt(l: ColonyLashView, z: number, out: Pt): number {
  let lo = 1;
  let hi = l.n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (l.z[mid] < z) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const i = lo;
  const k = clamp((z - l.z[i - 1]) / Math.max(1e-6, l.z[i] - l.z[i - 1]), 0, 1);
  out.x = lerp(l.px[i - 1], l.px[i], k);
  out.y = lerp(l.py[i - 1], l.py[i], k);
  return lerp(l.hw[i - 1], l.hw[i], k);
}

export class ColonyFx {
  private readonly rail: Phaser.GameObjects.Graphics;
  private readonly pieces: Pieces;
  private readonly marks: Pieces;
  private readonly shaft: Strip;
  private readonly tip: Strip;
  private readonly path = new LashPath();
  private time = 0;

  constructor(
    scene: Phaser.Scene,
    world: Phaser.GameObjects.Layer,
    overlay: Phaser.GameObjects.Layer,
  ) {
    this.rail = scene.add.graphics().setDepth(56);
    overlay.add(this.rail);
    this.pieces = new Pieces(scene, world);
    this.marks = new Pieces(scene, overlay, 57);
    this.shaft = new Strip(scene, world, DEPTH + 0.002);
    this.tip = new Strip(scene, world, DEPTH + 0.003);
  }

  draw(sim: Sim, zoom: number): void {
    const P = this.pieces;
    P.begin();
    const col = colonyOf(sim.boss);
    const m = sim.bossCreature();
    if (!col || !m || !m.alive) {
      this.shaft.hide();
      this.tip.hide();
    }
    if (col && m && m.alive) {
      const css = services.layout.dpr / Math.max(zoom, 1e-3);
      const pose = poseIn(col, sim, m);
      this.drawSurge(col, sim, m, pose, css);
      const v = col.volleyView(sim.time);
      if (v) {
        this.drawPorts(v, m, pose, css);
      }
      const l = col.lashView(sim.time);
      if (l) {
        this.drawLash(l, m, pose, css);
      } else {
        this.shaft.hide();
        this.tip.hide();
      }
      for (const c of sim.creatures) {
        if (c.alive && c.parentId === col.id) {
          this.drawLean(col, sim, c);
        }
      }
      for (const f of col.fanViews(sim, sim.time)) {
        const f0 = frameAt(f.el, PIECE.cheekStep, 3);
        P.put(
          KEY.cheek,
          f0,
          f.x + Math.cos(f.aim) * f.r * PIECE.cheekAt,
          f.y + Math.sin(f.aim) * f.r * PIECE.cheekAt,
          f.aim,
          f.r / PIECE.cheekRatio,
        );
        const out = lerp(PIECE.tipFrom, PIECE.tipTo, Math.min(1, f.el / PIECE.tipMove)) * f.r;
        const tip = clamp((PIECE.tipRatio * f.r) / css, PIECE.tipCss[0], PIECE.tipCss[1]) * css;
        for (const a of f.angles) {
          P.put(KEY.tip, f0, f.x + Math.cos(a) * out, f.y + Math.sin(a) * out, a, tip);
        }
      }
    }
    P.end();
  }

  private drawSurge(
    col: ColonyBoss,
    sim: Sim,
    m: Creature,
    pose: CreaturePose | undefined,
    css: number,
  ): void {
    const s = col.surgeView(sim.time, m);
    if (!s || !pose) {
      return;
    }
    const frame = s.phase === "tell" ? frameAt((4 * s.el) / COLONY.surgeTelegraph, 1, 3) : 3;
    const p = skin(m.x, m.y, m.r, pose, s.aim, 1);
    const scale = Math.max(m.r / PIECE.shoulderMother, PIECE.shoulderFloor * css);
    this.pieces.put(KEY.shoulder, frame, p.x, p.y, s.aim, scale);
  }

  private drawLean(col: ColonyBoss, sim: Sim, c: Creature): void {
    const l = col.leanOf(c.id, sim.time);
    if (!l || l.after >= LEAN.recoil) {
      return;
    }
    const r = c.r * poseScale(c);
    const pose = leanPose(l, r);
    const frame = l.after >= 0 ? 3 : frameAt(4 * l.u, 1, 3);
    const p = skin(c.x, c.y, r, pose, l.aim, 1);
    this.pieces.put(KEY.shoulder, frame, p.x, p.y, l.aim, r / PIECE.shoulderChild);
  }

  private drawPorts(
    v: ColonyVolleyView,
    m: Creature,
    pose: CreaturePose | undefined,
    css: number,
  ): void {
    const frame = frameAt(v.u * 4, 1, 3);
    const scale = Math.max(PIECE.portFloor * css, m.r / PIECE.portRatio);
    for (const a of v.angles) {
      const p = skin(m.x, m.y, m.r, pose, a, PIECE.portAt);
      this.pieces.put(KEY.port, frame, p.x, p.y, a, scale);
    }
  }

  private drawLash(
    l: ColonyLashView,
    m: Creature,
    pose: CreaturePose | undefined,
    css: number,
  ): void {
    const full = l.z[Math.max(0, l.n - 1)];
    const zEnd =
      l.phase === "payout"
        ? full * smoothstep(l.el / COLONY.lashPayout)
        : l.phase === "reel"
          ? full * (1 - l.reel)
          : full;
    if (l.n < 2 || zEnd < 2) {
      this.shaft.hide();
      this.tip.hide();
      return;
    }
    const P = this.path;
    P.clear();
    const shaftEnd = Math.max(0, zEnd - Math.min(LASH.tipLen, zEnd / 2));
    const marks: Array<number> = [];
    for (let i = 0; i < l.n && l.z[i] < zEnd; i++) {
      marks.push(l.z[i]);
    }
    for (let b = LASH.repeat; b < shaftEnd; b += LASH.repeat) {
      marks.push(b);
    }
    marks.push(shaftEnd, zEnd);
    marks.sort((a, b) => a - b);
    let prev = -1;
    for (const z of marks) {
      if (z - prev < 1e-3) {
        continue;
      }
      if (prev >= 0) {
        const k = Math.ceil((z - prev) / LASH.sub);
        for (let j = 1; j < k; j++) {
          P.z.push(prev + ((z - prev) * j) / k);
        }
      }
      P.z.push(z);
      prev = z;
    }
    const count = P.z.length;
    const tight = smoothstep((l.el - (l.lead - COLONY.lashLock)) / COLONY.lashSettle);
    const grow = smoothstep((l.el - COLONY.lashFoldFrom) / COLONY.lashFoldFor);
    const S0 = LASH.shade;
    const shade =
      l.phase === "live"
        ? S0.live
        : l.phase === "reel"
          ? S0.reel
          : l.phase === "lock"
            ? ([lerp(S0.curl[0], S0.lock[0], tight), lerp(S0.curl[1], S0.lock[1], tight)] as const)
            : S0.curl;
    const lit = gray(shade[0]);
    const dark = gray(shade[1]);
    const ahead = l.sign > 0;
    const floor = LASH.minCss * css;
    const fold: Array<number> = [];
    for (const z of P.z) {
      const hw = lashAt(l, z, PT);
      P.x.push(PT.x);
      P.y.push(PT.y);
      const q = z / LASH.repeat - Math.floor(z / LASH.repeat);
      const bump =
        q < LASH.rise
          ? smoothstep(q / LASH.rise)
          : 1 - smoothstep((q - LASH.rise) / (1 - LASH.rise));
      const curl = LASH.lead + (1 - LASH.lead) * bump;
      let lead = hw;
      let trail = hw;
      if (l.phase === "payout" || l.phase === "curl") {
        lead = hw * lerp(LASH.lead, curl, grow);
        trail = hw * LASH.trail;
      } else if (l.phase === "lock") {
        lead = hw * curl;
        trail = hw * lerp(LASH.trail, 1, tight);
      } else if (l.phase !== "live") {
        lead = hw * LASH.slack;
        trail = lead;
      }
      lead = Math.min(hw, Math.max(lead, floor));
      trail = Math.min(hw, Math.max(trail, floor));
      P.e.push({
        hp: ahead ? lead : trail,
        hm: ahead ? trail : lead,
        cp: ahead ? lit : dark,
        cm: ahead ? dark : lit,
      });
      fold.push(l.phase === "reel" ? this.buckleAt(l, z, zEnd, css) : 0);
    }
    const shiftX = l.phase === "reel" ? m.x - l.x : 0;
    const shiftY = l.phase === "reel" ? m.y - l.y : 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < count; j++) {
        const a = Math.max(0, j - 1);
        const b = Math.min(count - 1, j + 1);
        const tx = P.x[b] - P.x[a];
        const ty = P.y[b] - P.y[a];
        const tl = Math.hypot(tx, ty) || 1;
        P.nx[j] = -ty / tl;
        P.ny[j] = tx / tl;
      }
      if (pass === 0) {
        for (let j = 0; j < count; j++) {
          P.x[j] += P.nx[j] * fold[j] + shiftX;
          P.y[j] += P.ny[j] * fold[j] + shiftY;
        }
      }
    }
    const alpha = l.cancelled ? LASH.dim : 1;
    const flip = l.sign < 0;
    const key = lashKey(l);
    const S = this.shaft;
    if (S.begin(key, count * 2 + 2)) {
      const R = LASH.repeat;
      const c = LASH.crop;
      const v = [c[1], c[1] + c[3]] as const;
      const frameOf = (t: number): number => {
        if (l.phase === "live") {
          const shift = Math.floor((l.el - l.lead) / LASH.beat);
          const n = LASH.pattern.length;
          return LASH.pattern[(((t - shift) % n) + n) % n];
        }
        if (l.phase === "lock" || l.phase === "reel") {
          return 0;
        }
        return l.el >= LASH.slackAt ? 1 : 0;
      };
      for (let j = 0; j < count && P.z[j] <= shaftEnd + 1e-6; j++) {
        const z = P.z[j];
        const t = Math.max(0, Math.ceil(z / R - 1e-9) - 1);
        S.push(
          P.x[j],
          P.y[j],
          P.nx[j],
          P.ny[j],
          P.e[j],
          c[0] + z - t * R,
          S.frame(key, frameOf(t)),
          v,
          flip,
        );
        if (z > 0 && Math.abs(z / R - Math.round(z / R)) < 1e-9 && z < shaftEnd - 1e-6) {
          S.push(
            P.x[j],
            P.y[j],
            P.nx[j],
            P.ny[j],
            P.e[j],
            c[0],
            S.frame(key, frameOf(t + 1)),
            v,
            flip,
          );
        }
      }
      S.end(alpha);
    }
    const T = this.tip;
    if (T.begin(LASH_KEY.tip, count + 2)) {
      const c = LASH.tipCrop;
      const v = [c[1], c[1] + c[3]] as const;
      const span = Math.max(1e-3, zEnd - shaftEnd);
      const frame = T.frame(LASH_KEY.tip, this.tipFrame(l));
      for (let j = 0; j < count; j++) {
        const z = P.z[j];
        if (z < shaftEnd - 1e-6) {
          continue;
        }
        T.push(
          P.x[j],
          P.y[j],
          P.nx[j],
          P.ny[j],
          P.e[j],
          c[0] + ((z - shaftEnd) / span) * c[2],
          frame,
          v,
          flip,
        );
      }
      T.end(alpha);
    }
    const rCss = m.r / css;
    const baseCss = clamp(
      (LASH.baseTexels * rCss) / LASH.baseRatio,
      LASH.baseCss[0],
      LASH.baseCss[1],
    );
    const root = skin(m.x, m.y, m.r, pose, Math.atan2(l.py[0] - l.y, l.px[0] - l.x), 1);
    const img = this.pieces.put(
      LASH_KEY.base,
      this.baseFrame(l),
      root.x,
      root.y,
      Math.atan2(P.y[1] - P.y[0], P.x[1] - P.x[0]),
      (baseCss / LASH.baseTexels) * css,
    );
    img?.setFlipY(flip).setAlpha(alpha);
  }

  private buckleAt(l: ColonyLashView, z: number, zEnd: number, css: number): number {
    const bend = Math.sin((Math.PI * z) / Math.max(1, zEnd));
    return LASH.buckleCss * css * l.sign * bend * smoothstep(l.reel / 0.3);
  }

  private tipFrame(l: ColonyLashView): number {
    switch (l.phase) {
      case "payout":
      case "curl":
        return l.el < LASH.tipAt[0] ? 0 : l.el < LASH.tipAt[1] ? 1 : 2;
      case "lock":
        return 3;
      case "live":
        return 4;
      case "reel":
        return l.reel < 1 / 3 ? 2 : l.reel < 2 / 3 ? 1 : 0;
    }
  }

  private baseFrame(l: ColonyLashView): number {
    switch (l.phase) {
      case "payout":
      case "curl": {
        let f = 0;
        for (const at of LASH.baseAt) {
          f += l.el >= at ? 1 : 0;
        }
        return f;
      }
      case "lock":
      case "live":
        return 4;
      case "reel":
        return 5;
    }
  }

  updateRail(sim: Sim, view: ViewRect, dt: number, visible: boolean): void {
    this.marks.begin();
    this.railMarks(sim, view, dt, visible);
    this.marks.end();
  }

  private railMarks(sim: Sim, view: ViewRect, dt: number, visible: boolean): void {
    const g = this.rail;
    g.clear();
    this.time += dt;
    const col = colonyOf(sim.boss);
    if (!col || !visible || !sim.player.alive || sim.phase !== "boss") {
      return;
    }
    const sources = col.railSources({
      view,
      time: sim.time,
      creatureById: (id) => sim.creatureById(id),
    });
    if (sources.length === 0) {
      return;
    }
    const s = railScreen(view);
    const edge = col.lashEdge(view, sim.time);
    const own = edge ? (q: PlacedMark): boolean => this.edgeMark(q, edge, s.dpr) : undefined;
    drawRail(g, railRect(s), colonyRailMarks(sources, view), this.time, s.dpr, RAIL_COLORS, own);
  }

  private edgeMark(q: PlacedMark, e: ColonyLashEdge, dpr: number): boolean {
    if (q.kind !== "sweep" || !q.keys.includes(e.id)) {
      return false;
    }
    const frame = e.phase === "live" ? 4 : e.phase === "lock" ? 3 : 2;
    const scale = (LASH.edgeCss * dpr) / LASH.tipLen;
    const img = this.marks.put(LASH_KEY.tip, frame, q.x, q.y, e.heading, scale);
    img?.setFlipY(e.sign < 0);
    return img !== null;
  }
}
