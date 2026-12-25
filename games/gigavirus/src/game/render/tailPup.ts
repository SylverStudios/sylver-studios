import type Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import { MUTATION_TUNING as MT } from "../../sim/mutationTuning.ts";
import type { Sim } from "../../sim/sim.ts";
import { services } from "../services.ts";

/** Organic tail fibre: ivory to rose, never the Warden's line colours, never red or aqua. */
const FIBRE = 0xf4_d2_c8;
/** The pup is your own magenta family, never white. */
const PUP = 0xe0_3c_ff;
const PUP_CORE = 0xff_b0_f4;
/** A fork plays once: its fibres grow from the eaten cell to the targets while their roots retract. */
const FORK_S = 4 / 24;
/** Bezier pieces a travelling fibre is drawn in. */
const FORK_PIECES = 6;
const FIRED_S = 0.3;
/** The claim mark's on-screen size, in CSS pixels (12 at least; at 10 an edible rim hides its jaws). */
const CLAIM_CSS = 14;
/** The code-drawn spotter mark's alpha once your head start has run out and the pup still waits. */
const CLAIM_DIM = 0.35;
/** The drain ring's midline radius in its native frame, laid on the claimed cell's outer lip. */
const DRAIN_MID = 12.5;
/** In flight, off its tether, the pup is never drawn under this many CSS pixels across. */
const PUP_FLIGHT_CSS = 6;

const KEY = {
  tail: "body.mut.tail",
  fork: "fx.tail.fork",
  pup: "body.pup",
  tether: "fx.pup.tether",
  claim: "fx.pup.claim",
  drain: "fx.pup.claim.drain",
  dim: "fx.pup.claim.dim",
} as const;

interface Fork {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  bend: number;
  life: number;
  pieces: Array<Phaser.GameObjects.TileSprite>;
}

/** The pup's claim chirp and catch, on their own keys once delivered, else the stand-in sounds. */
export function tailPupSound(e: SimEvent): void {
  const audio = services.audio;
  if (e.type === "tailFork") {
    if (audio.has("sfx.tail.fork")) {
      audio.play("sfx.tail.fork");
    } else {
      audio.play("sfx.mote", { rate: 0.7, volume: 0.8 });
    }
  } else if (e.type === "pupClaim") {
    audio.play(audio.has("sfx.pup.claim") ? "sfx.pup.claim" : "sfx.draft.hover", { volume: 0.7 });
  } else if (e.type === "pupEat" || e.type === "pupScrap") {
    if (audio.has("sfx.pup.eat")) {
      audio.play("sfx.pup.eat");
    } else {
      audio.play("sfx.mote", { rate: 1.3, volume: 0.7 });
    }
  }
}

/**
 * Phage Tail and Phagocyte Pup on the field: the rear tail fibres (`body.mut.tail`), each fork
 * (`fx.tail.fork`), the pup and its tether (`body.pup`, `fx.pup.tether`) and the mark on the cell it
 * claimed (`fx.pup.claim`). Each piece draws its delivered art when its key is in the manifest, and a
 * code-drawn STAND-IN until then.
 */
/** How far the drawn pup stands out toward a DASH's first bite: out fast, a short hold, then home; the sim's pup never moves for it. */
function springReach(left: number): number {
  if (left <= 0) {
    return 0;
  }
  const u = 1 - left / MT.pup.springTime;
  return u < 0.25 ? u / 0.25 : u > 0.7 ? (1 - u) / 0.3 : 1;
}

export class TailPupFx {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly forks: Array<Fork> = [];
  private fired = 0;
  private readonly tail: Phaser.GameObjects.Sprite | null = null;
  private readonly pup: Phaser.GameObjects.Sprite | null = null;
  private readonly tether: Phaser.GameObjects.TileSprite | null = null;
  private readonly claim: Phaser.GameObjects.Sprite | null = null;
  private readonly drain: Phaser.GameObjects.Sprite | null = null;
  private readonly dim: Phaser.GameObjects.Sprite | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
  ) {
    this.g = scene.add.graphics().setDepth(9995);
    layer.add(this.g);
    const art = services.art;
    if (art.has(KEY.tail)) {
      this.tail = scene.add.sprite(0, 0, art.get(KEY.tail).tex, 0).setDepth(9996).setVisible(false);
      layer.add(this.tail);
    }
    if (art.has(KEY.tether)) {
      const t = art.get(KEY.tether);
      this.tether = scene.add.tileSprite(0, 0, t.fw, t.fh, t.tex).setOrigin(0, 0.5);
      this.tether.setDepth(9996).setVisible(false);
      layer.add(this.tether);
    }
    if (art.has(KEY.pup)) {
      this.pup = scene.add.sprite(0, 0, art.get(KEY.pup).tex, 0).setDepth(9997).setVisible(false);
      layer.add(this.pup);
    }
    if (art.has(KEY.claim)) {
      this.claim = scene.add
        .sprite(0, 0, art.get(KEY.claim).tex, 0)
        .setDepth(9997)
        .setVisible(false);
      layer.add(this.claim);
    }
    if (art.has(KEY.drain)) {
      this.drain = scene.add
        .sprite(0, 0, art.get(KEY.drain).tex, 0)
        .setDepth(9995)
        .setVisible(false);
      layer.add(this.drain);
    }
    if (art.has(KEY.dim)) {
      this.dim = scene.add.sprite(0, 0, art.get(KEY.dim).tex, 0).setDepth(9997).setVisible(false);
      layer.add(this.dim);
    }
  }

  onEvent(e: SimEvent): void {
    if (e.type !== "tailFork") {
      return;
    }
    this.fired = FIRED_S;
    const art = services.art;
    for (const [i, t] of e.targets.entries()) {
      const pieces: Array<Phaser.GameObjects.TileSprite> = [];
      if (art.has(KEY.fork)) {
        const f = art.get(KEY.fork);
        for (let k = 0; k < FORK_PIECES; k++) {
          const piece = this.scene.add.tileSprite(e.x, e.y, f.fw, f.fh, f.tex, 0).setOrigin(0, 0.5);
          piece.setDepth(9995);
          this.layer.add(piece);
          pieces.push(piece);
        }
      }
      this.forks.push({
        x0: e.x,
        y0: e.y,
        x1: t.x,
        y1: t.y,
        bend: i === 0 ? 0.22 : -0.22,
        life: FORK_S,
        pieces,
      });
    }
  }

  /** `toWorld` is world units per CSS pixel. */
  update(sim: Sim, dt: number, facing: number, visible: boolean, toWorld: number): void {
    const g = this.g;
    g.clear();
    this.fired = Math.max(0, this.fired - dt);
    for (const f of this.forks) {
      f.life -= dt;
    }
    while (this.forks.length > 0 && this.forks[0].life <= 0) {
      for (const piece of this.forks.shift()?.pieces ?? []) {
        piece.destroy();
      }
    }
    this.tail?.setVisible(false);
    this.pup?.setVisible(false);
    this.tether?.setVisible(false);
    this.claim?.setVisible(false);
    this.drain?.setVisible(false);
    this.dim?.setVisible(false);
    for (const f of this.forks) {
      for (const piece of f.pieces) {
        piece.setVisible(visible);
      }
    }
    if (!visible) {
      return;
    }
    const p = sim.player;
    this.drawTail(sim, facing);
    for (const f of this.forks) {
      this.drawFork(f, p.r);
    }
    if (sim.stats.pup) {
      this.drawPup(sim, facing, toWorld);
    }
  }

  private drawTail(sim: Sim, facing: number): void {
    const p = sim.player;
    const rank = sim.stats.tailRank;
    if (rank <= 0) {
      return;
    }
    if (this.tail) {
      const info = services.art.get(KEY.tail);
      this.tail.setVisible(true).setPosition(p.x, p.y).setRotation(facing);
      this.tail.setFrame(this.fired > 0 ? 2 : Math.min(rank, 2) - 1);
      this.tail.setScale(p.r / info.bodyRadius);
      return;
    }
    const g = this.g;
    const n = rank + 1;
    const splay = this.fired > 0 ? 0.55 : 0.32;
    const reach = p.r * (this.fired > 0 ? 0.75 : 0.5);
    g.lineStyle(Math.max(1, p.r * 0.08), FIBRE, 0.9);
    for (let i = 0; i < n; i++) {
      const a = facing + Math.PI + (n === 1 ? 0 : (i / (n - 1) - 0.5) * 2 * splay);
      const bx = p.x + Math.cos(a) * p.r;
      const by = p.y + Math.sin(a) * p.r;
      g.lineBetween(bx, by, bx + Math.cos(a) * reach, by + Math.sin(a) * reach);
    }
  }

  /** A travelling fibre: a bowed strand whose tip grows toward the target while its root retracts. */
  private drawFork(f: Fork, r: number): void {
    const run = FORK_S - f.life;
    const tip = Math.min(1, run / (FORK_S * 0.6));
    const root = Math.max(0, (run - FORK_S * 0.4) / (FORK_S * 0.6));
    const mx = (f.x0 + f.x1) / 2 - (f.y1 - f.y0) * f.bend;
    const my = (f.y0 + f.y1) / 2 + (f.x1 - f.x0) * f.bend;
    const at = (u: number): [number, number] => [
      (1 - u) * (1 - u) * f.x0 + 2 * (1 - u) * u * mx + u * u * f.x1,
      (1 - u) * (1 - u) * f.y0 + 2 * (1 - u) * u * my + u * u * f.y1,
    ];
    const n = FORK_PIECES;
    if (f.pieces.length > 0) {
      const info = services.art.get(KEY.fork);
      const frame = Math.min(info.frames - 1, Math.floor(run * info.fps));
      const thick = Math.max(1, r * 0.4);
      for (const [k, piece] of f.pieces.entries()) {
        const [ax, ay] = at(root + ((tip - root) * k) / n);
        const [bx, by] = at(root + ((tip - root) * (k + 1)) / n);
        const length = Math.hypot(bx - ax, by - ay);
        piece
          .setFrame(frame)
          .setPosition(ax, ay)
          .setRotation(Math.atan2(by - ay, bx - ax));
        piece.setSize(Math.max(1, (length / thick) * info.fh), info.fh).setScale(thick / info.fh);
        piece.setVisible(length > 0.01);
      }
      return;
    }
    const g = this.g;
    g.lineStyle(Math.max(1, r * 0.07), FIBRE, 1);
    g.beginPath();
    const [sx, sy] = at(root);
    g.moveTo(sx, sy);
    for (let k = 1; k <= n; k++) {
      const [x, y] = at(root + ((tip - root) * k) / n);
      g.lineTo(x, y);
    }
    g.strokePath();
  }

  private drawPup(sim: Sim, facing: number, toWorld: number): void {
    const g = this.g;
    const p = sim.player;
    const m = sim.mut;
    const spring = springReach(m.pupSpringT);
    const sx = p.x + m.pupSpringX;
    const sy = p.y + m.pupSpringY;
    const px = m.pupX + (sx - m.pupX) * spring;
    const py = m.pupY + (sy - m.pupY) * spring;
    const home = Math.hypot(px - sim.pupHome().x, py - sim.pupHome().y) < p.r * 0.5;
    const pr = home
      ? p.r * MT.pup.size
      : Math.max(p.r * MT.pup.size, (PUP_FLIGHT_CSS / 2) * toWorld);
    const rx = p.x - Math.cos(facing) * p.r;
    const ry = p.y - Math.sin(facing) * p.r;
    const span = Math.hypot(px - rx, py - ry);
    if (span < p.r * 2.5) {
      if (this.tether) {
        const t = services.art.get(KEY.tether);
        const thick = Math.max(1, p.r * 0.08);
        this.tether
          .setVisible(true)
          .setPosition(rx, ry)
          .setRotation(Math.atan2(py - ry, px - rx));
        this.tether.setSize(Math.max(1, (span / thick) * t.fh), t.fh).setScale(thick / t.fh);
      } else {
        g.lineStyle(Math.max(1, p.r * 0.05), PUP, 0.7);
        g.lineBetween(rx, ry, px, py);
      }
    }
    const c = m.pupClaim !== 0 ? sim.creatureById(m.pupClaim) : undefined;
    if (this.pup) {
      const info = services.art.get(KEY.pup);
      const heading = c
        ? Math.atan2(c.y - py, c.x - px)
        : m.pupScrapLife > 0
          ? Math.atan2(m.pupScrapY - py, m.pupScrapX - px)
          : spring > 0
            ? Math.atan2(sy - p.y, sx - p.x)
            : facing;
      this.pup.setVisible(true).setPosition(px, py).setRotation(heading);
      this.pup
        .setFrame(Math.floor(sim.time * info.fps) % info.frames)
        .setScale(pr / info.bodyRadius);
    } else {
      g.fillStyle(PUP, 1);
      g.fillCircle(px, py, pr);
      g.fillStyle(PUP_CORE, 1);
      g.fillCircle(px + pr * 0.15, py - pr * 0.1, pr * 0.45);
    }
    if (m.pupScrapLife > 0 && !c) {
      g.fillStyle(PUP_CORE, 0.9);
      g.fillCircle(m.pupScrapX, m.pupScrapY, Math.max(p.r * 0.12, 2 * toWorld));
    }
    if (!c) {
      return;
    }
    const left = Math.max(0, 1 - (sim.time - m.pupClaimAt) / MT.pup.headStart);
    const spotter = MT.pup.spotter && !m.pupGoing;
    const r = c.r + p.r * 0.25;
    if (this.claim) {
      const info = services.art.get(KEY.claim);
      const size = CLAIM_CSS * toWorld;
      if (spotter && left <= 0 && this.dim) {
        this.dim
          .setVisible(true)
          .setPosition(c.x, c.y)
          .setScale(size / services.art.get(KEY.dim).fw);
      } else {
        this.claim
          .setVisible(true)
          .setPosition(c.x, c.y)
          .setFrame(m.pupGoing ? 1 : 0)
          .setAlpha(spotter && left <= 0 ? CLAIM_DIM : 1);
        this.claim.setScale(size / info.fw);
      }
      if (spotter && left > 0 && this.drain) {
        const drain = services.art.get(KEY.drain);
        this.drain
          .setVisible(true)
          .setPosition(c.x, c.y)
          .setFrame(Math.min(drain.frames - 1, Math.floor((1 - left) * drain.frames)))
          .setScale(r / DRAIN_MID);
      } else if (spotter && left > 0) {
        g.lineStyle(Math.max(1, p.r * 0.07), PUP_CORE, 0.95);
        g.beginPath();
        g.arc(c.x, c.y, r, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2);
        g.strokePath();
      }
      return;
    }
    if (spotter && left <= 0) {
      g.lineStyle(Math.max(1, p.r * 0.07), PUP_CORE, CLAIM_DIM);
      g.strokeCircle(c.x, c.y, r);
      return;
    }
    g.lineStyle(Math.max(1, p.r * 0.07), m.pupGoing ? PUP : PUP_CORE, 0.95);
    if (m.pupGoing) {
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * Math.PI * 2;
        g.beginPath();
        g.arc(c.x, c.y, r, a0, a0 + Math.PI / 8);
        g.strokePath();
      }
      return;
    }
    g.beginPath();
    g.arc(c.x, c.y, r, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2);
    g.strokePath();
  }
}
