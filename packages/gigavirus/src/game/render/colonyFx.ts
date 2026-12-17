import type Phaser from "phaser";
import { COLONY, colonyOf } from "../../sim/colony.ts";
import type {
  ColonyBandView,
  ColonyBoss,
  ColonyLean,
  ColonySurgeView,
  ColonyVolleyView,
} from "../../sim/colony.ts";
import { clamp, clamp01, lerp, smoothstep } from "../../sim/math.ts";
import type { Sim } from "../../sim/sim.ts";
import type { Creature, ViewRect } from "../../sim/types.ts";
import { drawRail } from "../camera/edgeRail.ts";
import type { RailMark, RailRect } from "../camera/edgeRail.ts";
import { services } from "../services.ts";
import { poseScale } from "./creatures.ts";
import type { CreaturePose } from "./creatures.ts";

const KEY = {
  shoulder: "fx.colony.shoulder",
  lip: "fx.colony.lip",
  pore: "fx.colony.pore",
  port: "fx.colony.port",
  cheek: "fx.colony.fan.cheek",
  tip: "fx.colony.fan.tip",
  jet: "boss.colony.scar",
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
  lipAt: 0.96,
  lipTexels: 78,
  lipRatio: 180,
  lipCss: [15, 24] as const,
  lipStep: 0.065,
  poreAt: 1.03,
  poreRatio: 162,
  poreTexels: 39,
  poreCss: [7, 11] as const,
  poreShrink: 0.16,
  poreFirst: 0.45,
  porePad: 2,
  poreGap: 9.4,
  poreMax: 5,
  poreOpen: 0.05,
  poreRipple: 0.28,
  poreStep: 0.04,
  cheekAt: 0.895,
  cheekRatio: 51,
  cheekStep: 0.1,
  tipFrom: 1.18,
  tipTo: 1.35,
  tipMove: 0.32,
  tipRatio: 0.016,
  tipCss: [0.315, 0.44] as const,
  jetFrame: 64,
  jetSeg: 62,
  jetBody: 30,
  jetOriginY: 0.5,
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
      .setDepth(DEPTH)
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

export class ColonyFx {
  private readonly rail: Phaser.GameObjects.Graphics;
  private readonly marks: Array<RailMark> = [];
  private readonly pieces: Pieces;
  private time = 0;

  constructor(
    scene: Phaser.Scene,
    world: Phaser.GameObjects.Layer,
    overlay: Phaser.GameObjects.Layer,
  ) {
    this.rail = scene.add.graphics().setDepth(56);
    overlay.add(this.rail);
    this.pieces = new Pieces(scene, world);
  }

  draw(sim: Sim, zoom: number): void {
    const P = this.pieces;
    P.begin();
    const col = colonyOf(sim.boss);
    const m = sim.bossCreature();
    if (col && m && m.alive) {
      const css = services.layout.dpr / Math.max(zoom, 1e-3);
      const pose = poseIn(col, sim, m);
      this.drawSurge(col, sim, m, pose, css);
      const v = col.volleyView(sim.time);
      if (v) {
        this.drawPorts(v, m, pose, css);
      }
      const b = col.bandView(sim.time, m);
      if (b) {
        this.drawScar(b, m, pose, css);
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

  private drawScar(
    b: ColonyBandView,
    m: Creature,
    pose: CreaturePose | undefined,
    css: number,
  ): void {
    const rCss = m.r / css;
    const lipCss = clamp(
      (PIECE.lipTexels * rCss) / PIECE.lipRatio,
      PIECE.lipCss[0],
      PIECE.lipCss[1],
    );
    const lipScale = (lipCss / PIECE.lipTexels) * css;
    if (b.phase === "live") {
      const p = skin(m.x, m.y, m.r, pose, b.angle, PIECE.lipAt);
      this.pieces.put(KEY.lip, 4, p.x, p.y, b.angle, lipScale);
      this.drawJet(b, m, pose);
      return;
    }
    const el = b.since;
    let p = skin(m.x, m.y, m.r, pose, b.a0, PIECE.lipAt);
    this.pieces.put(KEY.lip, frameAt(el, PIECE.lipStep, 4), p.x, p.y, b.a0, lipScale);
    const arc = rCss * Math.abs(b.sweep);
    const n = Math.max(
      1,
      Math.min(PIECE.poreMax, Math.round((arc - lipCss * PIECE.poreFirst) / PIECE.poreGap)),
    );
    const first = Math.min(1, (lipCss * PIECE.poreFirst + PIECE.porePad) / Math.max(1e-3, arc));
    for (let i = n - 1; i >= 0; i--) {
      const start = PIECE.poreOpen + (i / Math.max(1, n - 1)) * PIECE.poreRipple;
      if (el < start) {
        continue;
      }
      const pos = n === 1 ? 1 : Math.min(1, first + ((1 - first) * i) / (n - 1));
      const a = b.a0 + b.sweep * pos;
      const s = clamp(
        (rCss / PIECE.poreRatio) * (1 - PIECE.poreShrink * pos),
        PIECE.poreCss[0] / PIECE.poreTexels,
        PIECE.poreCss[1] / PIECE.poreTexels,
      );
      p = skin(m.x, m.y, m.r, pose, a, PIECE.poreAt);
      this.pieces.put(KEY.pore, frameAt(el - start, PIECE.poreStep, 3), p.x, p.y, a, s * css);
    }
  }

  private drawJet(b: ColonyBandView, m: Creature, pose: CreaturePose | undefined): void {
    const J = PIECE;
    const s = b.width / J.jetBody;
    const total = (b.outer - b.inner) / s;
    const a = b.angle;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const root = skin(m.x, m.y, m.r, pose, a, 1);
    const x0 = root.x;
    const y0 = root.y;
    const squeeze = Math.min(1, total / (2 * J.jetSeg));
    const ox = 1 / J.jetFrame;
    const seg = (frame: number, at: number, width: number): void => {
      const img = this.pieces.put(KEY.jet, frame, x0 + ca * at * s, y0 + sa * at * s, a, s);
      if (img) {
        img.setOrigin(ox, J.jetOriginY);
        img.setScale(s * squeeze, s);
        img.setCrop(1, 1, width, J.jetBody);
      }
    };
    const tipAt = Math.max(J.jetSeg * squeeze, total - J.jetSeg * squeeze);
    seg(0, 0, J.jetSeg);
    for (let x = J.jetSeg * squeeze; x < tipAt - 0.5; x += J.jetSeg) {
      seg(1, x, Math.min(J.jetSeg, tipAt - x));
    }
    seg(2, tipAt, J.jetSeg);
  }

  updateRail(sim: Sim, view: ViewRect, zoom: number, dt: number, visible: boolean): void {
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
    const L = services.layout;
    const dpr = L.dpr;
    const inset = 3 * dpr;
    const rect: RailRect = {
      left: L.safe.left + inset,
      top: L.safe.top + inset,
      right: L.w - L.safe.right - inset,
      bottom: L.h - L.safe.bottom - inset,
    };
    this.marks.length = 0;
    for (const s of sources) {
      this.marks.push({
        kind: s.kind,
        sx: (s.x - view.x) * zoom,
        sy: (s.y - view.y) * zoom,
        edible: false,
        key: s.id,
        sweep: s.kind === "sweep" ? s.heading : undefined,
        soon: s.eta === undefined ? undefined : clamp01(1 - s.eta / COLONY.railSoon),
      });
    }
    drawRail(g, rect, this.marks, this.time, dpr);
  }
}
