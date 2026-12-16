import Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import { biteTargets, MACROPHAGE } from "../../sim/macrophage.ts";
import type { Sim } from "../../sim/sim.ts";
import { CURRENT } from "../../sim/vein.ts";
import { SPECIES } from "../../sim/species.ts";
import type { Vec2 } from "../../sim/twists.ts";
import type { Creature, ViewRect } from "../../sim/types.ts";
import { veinTellState } from "../../sim/veinBehaviors.ts";
import { VEIN_TELEGRAPH } from "../../sim/veinTelegraph.ts";
import type { CreatureRenderer } from "./creatures.ts";
import type { Particles, Rings } from "../fx/particles.ts";
import { hud } from "../scenes/hudBus.ts";
import { flickerRate, haptic, services } from "../services.ts";
import type { PlayHandle, PlayOptions } from "../audio/audio.ts";
import { COLORS } from "../ui/widgets.ts";
import { sacArrow } from "./sacCue.ts";
import type { SacArrow } from "./sacCue.ts";
import { pickStreakSpot, rideLane } from "./veinLanes.ts";
import type { LaneSpot } from "./veinLanes.ts";
import { veinStrip } from "./veinPoses.ts";
import type { VeinStrip } from "./veinPoses.ts";

const STREAM_TINTS = [0xff_e8_c8, 0xff_c8_8a, 0xff_9a_7a, 0xff_f4_e8];
const HAZARD = COLORS.hazard;
const DANGER = COLORS.danger;
const AMBER = 0xff_a8_3a;
const AQUA = COLORS.aqua;
const INK = 0x02_0b_0c;

interface WindUp {
  strip: VeinStrip;
  handle: PlayHandle | null;
}

interface Streak extends LaneSpot {
  img: Phaser.GameObjects.Image;
  age: number;
  life: number;
  dot: boolean;
  alpha: number;
  size: number;
}

export interface VeinFxDeps {
  particles: Particles;
  rings: Rings;
  creatures: CreatureRenderer;
  trauma(amount: number): void;
  flash(amount: number, color: number): void;
}

function playOr(
  key: string,
  fallback: string,
  options: PlayOptions = {},
  fbOptions = options,
): void {
  if (services.audio.has(key)) {
    services.audio.play(key, options);
  } else {
    services.audio.play(fallback, fbOptions);
  }
}

export class VeinFx {
  private readonly scene: Phaser.Scene;
  private readonly layer: Phaser.GameObjects.Layer;
  private readonly deps: VeinFxDeps;
  private readonly streaks: Array<Streak> = [];
  private readonly flow: Vec2 = { x: 0, y: 0 };
  private readonly spot: LaneSpot = { lane: -1, theta: 0, offset: 0, x: 0, y: 0 };
  private spawnAcc = 0;
  private readonly maxStreaks: number;
  private readonly targets: Array<Creature> = [];
  private readonly arrow: SacArrow = { tipX: 0, tipY: 0, dirX: 1, dirY: 0 };
  private zoom = 1;
  private readonly windUps = new Map<number, WindUp>();

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, deps: VeinFxDeps) {
    this.scene = scene;
    this.layer = layer;
    this.deps = deps;
    this.maxStreaks = services.layout.touch ? 90 : 130;
    services.audio.duckEats(false);
  }

  private sim: Sim | null = null;

  update(dt: number, sim: Sim, view: ViewRect, zoom: number): void {
    this.sim = sim;
    this.zoom = zoom;
    this.trackWindUps(sim);
    if (!sim.twist?.flowAt) {
      return;
    }
    const dpr = services.layout.dpr;
    const margin = 40 / Math.max(zoom, 1e-3);
    const peak = CURRENT.peak * sim.flowScale();
    let alive = 0;
    for (const s of this.streaks) {
      if (s.life <= 0) {
        continue;
      }
      s.age += dt;
      const out =
        s.x < view.x - margin * 3 ||
        s.x > view.x + view.w + margin * 3 ||
        s.y < view.y - margin * 3 ||
        s.y > view.y + view.h + margin * 3;
      if (s.age >= s.life || out) {
        s.life = 0;
        s.img.setVisible(false);
        continue;
      }
      alive++;
      const f = sim.flowAt(s.x, s.y, this.flow);
      const sp = Math.hypot(f.x, f.y);
      if (s.lane >= 0) {
        rideLane(s, sp, dt, sim.time, sim.arenaR);
      } else {
        s.x += f.x * dt;
        s.y += f.y * dt;
      }
      const strength = Math.min(1, sp / Math.max(1, peak));
      const k = s.age / s.life;
      const fade = Math.sin(Math.PI * Math.min(1, k)) * s.alpha * (0.15 + 0.85 * strength);
      s.img.setPosition(s.x, s.y);
      s.img.setAlpha(fade);
      if (s.dot) {
        const px = (s.size * dpr) / zoom;
        s.img.setScale(px / 2);
      } else {
        s.img.setRotation(Math.atan2(f.y, f.x));
        const lenW = Math.max((3 * dpr) / zoom, sp * 0.32 * s.size);
        const thick = ((s.lane >= 0 ? 1.5 : 1.1) * dpr) / zoom;
        s.img.setScale(lenW / 16, thick);
      }
    }
    const want = this.maxStreaks;
    this.spawnAcc += dt * want * 0.7;
    while (this.spawnAcc >= 1 && alive < want) {
      this.spawnAcc -= 1;
      if (this.spawnOne(sim, view)) {
        alive++;
      }
    }
    if (this.spawnAcc > 4) {
      this.spawnAcc = 4;
    }
  }

  private spawnOne(sim: Sim, view: ViewRect): boolean {
    const spot = this.spot;
    if (!pickStreakSpot(view, sim.time, sim.arenaR, Math.random, spot)) {
      return false;
    }
    const inLane = spot.lane >= 0;
    let s = this.streaks.find((q) => q.life <= 0);
    const dot = Math.random() < (inLane ? 0.12 : 0.3);
    const tex = dot ? "fx.dot2" : "fx.line";
    if (!s) {
      if (this.streaks.length >= this.maxStreaks) {
        return false;
      }
      const img = this.scene.add.image(0, 0, tex);
      img.setBlendMode(Phaser.BlendModes.ADD);
      img.setDepth(120);
      this.layer.add(img);
      s = { ...spot, img, age: 0, life: 0, dot, alpha: 0, size: 1 };
      this.streaks.push(s);
    } else {
      s.img.setTexture(tex);
    }
    s.lane = spot.lane;
    s.theta = spot.theta;
    s.offset = spot.offset;
    s.x = spot.x;
    s.y = spot.y;
    s.age = 0;
    s.life = 1.1 + Math.random() * 1.6;
    s.dot = dot;
    s.alpha = dot ? 0.35 + Math.random() * 0.3 : (inLane ? 0.32 : 0.16) + Math.random() * 0.2;
    s.size = dot ? 1.4 + Math.random() * 1.4 : 0.7 + Math.random() * 0.7;
    s.img.setTint(STREAM_TINTS[Math.floor(Math.random() * STREAM_TINTS.length)] ?? 0xff_ff_ff);
    s.img.setVisible(true);
    s.img.setAlpha(0);
    return true;
  }

  posed(c: Creature): VeinStrip | undefined {
    const strip = veinStrip(c);
    return strip && services.art.has(strip.key) ? strip : undefined;
  }

  tell(id: number): boolean {
    const c = this.sim?.creatureById(id);
    const strip = c ? this.posed(c) : undefined;
    if (!strip) {
      return false;
    }
    this.windUps.get(id)?.handle?.stop();
    const handle = services.audio.play(strip.windUp, { volume: strip.windUpVolume, jitter: 0 });
    this.windUps.set(id, { strip, handle });
    services.audio.duckEats(true);
    return true;
  }

  cancel(id: number): void {
    const w = this.windUps.get(id);
    if (!w) {
      return;
    }
    w.handle?.stop();
    this.windUps.delete(id);
    services.audio.duckEats(this.windUps.size > 0);
  }

  stopWindUps(): void {
    for (const w of this.windUps.values()) {
      w.handle?.stop();
    }
    this.windUps.clear();
    services.audio.duckEats(false);
  }

  private fire(id: number): void {
    const w = this.windUps.get(id);
    if (!w) {
      return;
    }
    this.windUps.delete(id);
    services.audio.play(w.strip.fire, { volume: w.strip.fireVolume });
    services.audio.duckEats(this.windUps.size > 0);
  }

  private trackWindUps(sim: Sim): void {
    for (const id of this.windUps.keys()) {
      const c = sim.creatureById(id);
      const state = c?.alive ? veinTellState(c) : undefined;
      if (!state) {
        this.cancel(id);
      } else if (state.phase !== "tell") {
        this.fire(id);
      }
    }
  }

  handle(e: SimEvent): void {
    const sim = this.sim;
    const d = this.deps;
    switch (e.type) {
      case "enemyWindup": {
        const boss = sim?.boss?.id === e.id;
        if (boss) {
          services.audio.play("sfx.enemy.alert", { rate: e.kind === "lunge" ? 0.7 : 0.9 });
          d.trauma(0.12);
        } else if (!this.tell(e.id)) {
          services.audio.play("sfx.enemy.alert", {
            rate: e.kind === "lunge" ? 1.12 : 1.4,
            volume: 0.6,
          });
          hud().alertMark(e.id);
        }
        break;
      }
      case "enemyLunge": {
        const c = sim?.creatureById(e.id);
        if (this.windUps.has(e.id)) {
          this.fire(e.id);
        } else if (!c || !this.posed(c)) {
          playOr("sfx.enemy.lunge", "sfx.lunge", { volume: 0.75 }, { volume: 0.6, rate: 0.72 });
        }
        if (c) {
          this.speedLines(c, 8, 0xff_d8_c0);
        }
        break;
      }
      case "antibodyFire": {
        playOr(
          "sfx.antibody.fire",
          "sfx.mote",
          { volume: e.boss ? 0.9 : 0.7 },
          { volume: e.boss ? 0.8 : 0.6, rate: e.boss ? 1.35 : 1.7 },
        );
        const c = sim?.creatureById(e.id);
        if (c) {
          const mx = c.x + Math.cos(c.heading) * c.r;
          const my = c.y + Math.sin(c.heading) * c.r;
          d.particles.burst(
            mx,
            my,
            e.boss ? 18 : 7,
            [HAZARD, 0xff_ff_ff, AMBER],
            120,
            Math.max(1.5, c.r * 0.05),
            0.35,
            {
              additive: true,
            },
          );
        }
        if (e.boss) {
          d.trauma(0.22);
        }
        break;
      }
      case "bossEngulf": {
        const boss = sim?.creatureById(e.id);
        if (boss) {
          d.creatures.eaten(e.preyId, () => {
            const b = this.sim?.creatureById(e.id);
            return b ? { x: b.x, y: b.y } : { x: e.x, y: e.y };
          });
        } else {
          d.creatures.dissolve(e.preyId);
        }
        services.audio.play("sfx.eat", { rate: 0.55, volume: 0.45 });
        break;
      }
      case "bossOverextend": {
        services.audio.play("sfx.apex.shrink", { rate: 0.85 });
        services.audio.play("sfx.flip", { rate: 0.8, volume: 0.8 });
        d.trauma(0.3);
        const boss = sim?.creatureById(e.id);
        const r = boss?.r ?? MACROPHAGE.radius;
        d.rings.add({
          x: e.x,
          y: e.y,
          r0: r,
          r1: r * 1.45,
          width: r * 0.06,
          color: COLORS.aqua,
          alpha: 0.8,
          life: 0.45,
          follow: () => this.sim?.creatureById(e.id) ?? { x: e.x, y: e.y },
        });
        d.particles.burst(e.x, e.y, 24, SPECIES.macrophage.colors, 200, 4, 0.6);
        hud().callout("OVEREXTENDED!", COLORS.aqua, 1, "flip");
        haptic(20);
        break;
      }
      case "bossRetract": {
        services.audio.play("sfx.flip", { rate: 0.55, volume: 0.5 });
        break;
      }
      case "bossEnrage": {
        services.audio.play("sfx.apex.roar", { rate: 1.15 });
        d.flash(0.22, DANGER);
        d.trauma(0.55);
        hud().callout("IT'S DESPERATE!", DANGER, 1.1, "survival");
        haptic([40, 30, 60]);
        break;
      }
      default:
        break;
    }
  }

  private speedLines(c: Creature, n: number, color: number): void {
    const dx = Math.cos(c.heading);
    const dy = Math.sin(c.heading);
    for (let i = 0; i < n; i++) {
      const side = (Math.random() - 0.5) * c.r * 1.8;
      this.deps.particles.spawn({
        x: c.x - dx * c.r * (0.8 + Math.random()) - dy * side,
        y: c.y - dy * c.r * (0.8 + Math.random()) + dx * side,
        vx: -dx * (200 + c.r * 4),
        vy: -dy * (200 + c.r * 4),
        life: 0.25,
        size: Math.max(1, c.r * 0.08),
        color,
        alpha: 0.6,
        tex: "fx.line",
        stretch: 0.004,
        drag: 2,
        additive: true,
      });
    }
  }

  drawTelegraphs(g: Phaser.GameObjects.Graphics, sim: Sim, nowMs: number): void {
    for (const c of sim.creatures) {
      if (!c.alive || c.telegraph <= 0) {
        continue;
      }
      switch (c.telegraphKind) {
        case VEIN_TELEGRAPH.lunge: {
          if (this.posed(c)) {
            break;
          }
          const p = c.species.params;
          const total = p.windup ?? 0.75;
          const k = 1 - c.telegraph / total;
          const reach = (p.dashSpeed ?? 480) * (p.dashTime ?? 0.4) + c.r;
          this.aimBand(g, c, reach, c.r * 1.5, k, nowMs);
          break;
        }
        case VEIN_TELEGRAPH.charge: {
          const total = c.species.params.windup ?? 0.8;
          const k = 1 - c.telegraph / total;
          const mx = c.x + Math.cos(c.heading) * c.r * 1.05;
          const my = c.y + Math.sin(c.heading) * c.r * 1.05;
          const flick = Math.sin((nowMs / 1000) * flickerRate(28.6)) > -0.2 ? 1 : 0.45;
          for (let i = 0; i < 3; i++) {
            const a = nowMs / 160 + (i / 3) * Math.PI * 2;
            const rr = c.r * (0.5 - 0.38 * k);
            g.fillStyle(HAZARD, (0.35 + 0.55 * k) * flick);
            g.fillCircle(
              mx + Math.cos(a) * rr,
              my + Math.sin(a) * rr,
              Math.max(1.5, c.r * (0.05 + 0.05 * k)),
            );
          }
          g.lineStyle(Math.max(1, c.r * 0.03), HAZARD, 0.12 + 0.25 * k);
          g.lineBetween(
            mx,
            my,
            mx + Math.cos(c.heading) * c.r * 4,
            my + Math.sin(c.heading) * c.r * 4,
          );
          break;
        }
        case VEIN_TELEGRAPH.engulf: {
          const enraged = c.mode === 1;
          const total = c.timer2 > 0 ? c.timer2 : MACROPHAGE.lungeTelegraph;
          const k = 1 - c.telegraph / total;
          const speed = enraged ? MACROPHAGE.lungeSpeedEnraged : MACROPHAGE.lungeSpeed;
          const reach = speed * MACROPHAGE.lungeTime + c.r;
          this.aimBand(g, c, reach, c.r * 1.7, k, nowMs);
          const pulse = 0.5 + 0.5 * Math.sin((nowMs / 1000) * flickerRate(22.2));
          g.lineStyle(Math.max(2, c.r * 0.05), DANGER, 0.35 + 0.45 * pulse * k);
          g.beginPath();
          g.arc(c.x, c.y, c.r * 1.08, c.heading - 0.9, c.heading + 0.9);
          g.strokePath();
          break;
        }
        case VEIN_TELEGRAPH.volley: {
          const k = 1 - c.telegraph / MACROPHAGE.volleyTelegraph;
          const shots = c.mode === 1 ? MACROPHAGE.volleyShotsEnraged : MACROPHAGE.volleyShots;
          const flick = Math.sin((nowMs / 1000) * flickerRate(33.3)) > -0.3 ? 1 : 0.4;
          for (let i = 0; i < shots; i++) {
            const a = c.heading + (i / (shots - 1) - 0.5) * MACROPHAGE.volleySpread;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            const base = c.r * 1.02;
            const len = c.r * (0.08 + 0.16 * k);
            const x0 = c.x + ca * base;
            const y0 = c.y + sa * base;
            const x1 = x0 + ca * len;
            const y1 = y0 + sa * len;
            g.lineStyle(Math.max(1.5, c.r * 0.025), HAZARD, (0.35 + 0.6 * k) * flick);
            g.lineBetween(x0, y0, x1, y1);
            const arm = len * 0.6;
            for (const side of [-0.55, 0.55]) {
              g.lineBetween(x1, y1, x1 + Math.cos(a + side) * arm, y1 + Math.sin(a + side) * arm);
            }
          }
          break;
        }
        case VEIN_TELEGRAPH.recruit: {
          const k = 1 - c.telegraph / MACROPHAGE.recruitTelegraph;
          for (let i = 0; i < 2; i++) {
            const q = (k + i * 0.5) % 1;
            g.lineStyle(Math.max(1.5, c.r * 0.03), AMBER, 0.5 * (1 - q));
            g.strokeCircle(c.x, c.y, c.r * (1 + q * 0.6));
          }
          break;
        }
        default:
          break;
      }
    }
    this.drawSacCues(g, sim, nowMs);
  }

  private drawSacCues(g: Phaser.GameObjects.Graphics, sim: Sim, nowMs: number): void {
    const boss = sim.bossCreature();
    const p = sim.player;
    if (!boss || !p.alive) {
      return;
    }
    const sacs = biteTargets(sim.creatures, boss, p.x, p.y, this.targets);
    const nearest = sacs[0];
    if (!nearest) {
      return;
    }
    const css = services.layout.dpr / Math.max(this.zoom, 1e-3);
    for (const s of sacs) {
      for (let i = 0; i < 2; i++) {
        const q = (nowMs / 650 + i * 0.5) % 1;
        g.lineStyle(Math.max(3.5 * css, s.r * 0.3), AQUA, 1 - q);
        g.strokeCircle(s.x, s.y, s.r * (1.2 + 1.6 * q));
      }
    }
    const bob = 0.4 * (0.5 + 0.5 * Math.sin(nowMs / 110));
    const sr = Math.max(nearest.r, 6 * css);
    const a = this.arrow;
    if (!sacArrow(p.x, p.y, p.r, nearest.x, nearest.y, sr, bob, a)) {
      return;
    }
    const size = Math.max(nearest.r * 1.6, 18 * css);
    const edge = Math.max(1.5 * css, size * 0.12);
    const bx = a.tipX - a.dirX * size;
    const by = a.tipY - a.dirY * size;
    const nx = -a.dirY * size * 0.62;
    const ny = a.dirX * size * 0.62;
    const o = 1 + (edge * 2) / size;
    const ox = bx - a.dirX * edge;
    const oy = by - a.dirY * edge;
    g.fillStyle(INK, 0.85);
    g.fillTriangle(
      a.tipX + a.dirX * edge * 1.6,
      a.tipY + a.dirY * edge * 1.6,
      ox + nx * o,
      oy + ny * o,
      ox - nx * o,
      oy - ny * o,
    );
    g.fillStyle(AQUA, 1);
    g.fillTriangle(a.tipX, a.tipY, bx + nx, by + ny, bx - nx, by - ny);
    const from = p.r + size * 0.8;
    const span = (bx - p.x) * a.dirX + (by - p.y) * a.dirY - from - size * 0.4;
    if (span < size * 1.5) {
      return;
    }
    const steps = Math.min(4, Math.max(1, Math.floor(span / (size * 2.2))));
    const arm = size * 0.62;
    for (let i = 0; i < steps; i++) {
      const t = ((nowMs / 450 + i / steps) % 1) * span;
      const fade = Math.sin((t / span) * Math.PI);
      const cx = p.x + a.dirX * (from + t);
      const cy = p.y + a.dirY * (from + t);
      this.chevron(g, cx, cy, a.dirX, a.dirY, arm, edge * 2 + size * 0.26, INK, 0.7 * fade);
      this.chevron(g, cx, cy, a.dirX, a.dirY, arm, size * 0.26, AQUA, fade);
    }
  }

  private chevron(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    ux: number,
    uy: number,
    arm: number,
    width: number,
    color: number,
    alpha: number,
  ): void {
    g.lineStyle(width, color, alpha);
    g.lineBetween(x, y, x - (ux + uy * 0.7) * arm, y - (uy - ux * 0.7) * arm);
    g.lineBetween(x, y, x - (ux - uy * 0.7) * arm, y - (uy + ux * 0.7) * arm);
  }

  private aimBand(
    g: Phaser.GameObjects.Graphics,
    c: Creature,
    reach: number,
    width: number,
    k: number,
    nowMs: number,
  ): void {
    const dx = Math.cos(c.heading);
    const dy = Math.sin(c.heading);
    const ex = c.x + dx * reach;
    const ey = c.y + dy * reach;
    const pulse = 0.4 + 0.4 * Math.sin((nowMs / 1000) * flickerRate(25));
    g.lineStyle(width, DANGER, 0.05 + 0.09 * k + pulse * 0.05);
    g.lineBetween(c.x + dx * c.r, c.y + dy * c.r, ex, ey);
    g.lineStyle(Math.max(1.5, c.r * 0.06), DANGER, 0.35 + 0.5 * k * (0.6 + pulse));
    g.lineBetween(c.x + dx * c.r, c.y + dy * c.r, ex, ey);
    const chev = Math.max(3, width * 0.22);
    const steps = 3;
    for (let i = 0; i < steps; i++) {
      const t = ((nowMs / 380 + i / steps) % 1) * (reach - c.r) + c.r;
      const px = c.x + dx * t;
      const py = c.y + dy * t;
      g.lineStyle(
        Math.max(1.5, c.r * 0.05),
        DANGER,
        (0.25 + 0.5 * k) * Math.sin((t / reach) * Math.PI),
      );
      g.lineBetween(px, py, px - dx * chev - dy * chev, py - dy * chev + dx * chev);
      g.lineBetween(px, py, px - dx * chev + dy * chev, py - dy * chev - dx * chev);
    }
    g.lineStyle(Math.max(1.5, c.r * 0.05), DANGER, 0.3 + 0.5 * k);
    g.strokeCircle(ex, ey, Math.max(4, width * 0.25) * (1 + (1 - k) * 0.6));
  }

  destroy(): void {
    for (const s of this.streaks) {
      s.img.destroy();
    }
    this.streaks.length = 0;
  }
}
