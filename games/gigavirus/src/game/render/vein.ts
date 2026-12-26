import Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import { MACROPHAGE, macrophageOf } from "../../sim/macrophage.ts";
import { len } from "../../sim/math.ts";
import type { Sim } from "../../sim/sim.ts";
import { CURRENT } from "../../sim/vein.ts";
import { SPECIES } from "../../sim/species.ts";
import type { Vec2 } from "../../sim/twists.ts";
import type { Creature, ViewRect } from "../../sim/types.ts";
import { VEIN_LOCK, veinDamPose, veinPursuitPose } from "../../sim/veinBehaviors.ts";
import { VEIN_TELEGRAPH } from "../../sim/veinTelegraph.ts";
import { SEPARATE } from "./creatures.ts";
import type { CreatureRenderer, CreatureSkin } from "./creatures.ts";
import type { Particles } from "../fx/particles.ts";
import { hud } from "../scenes/hudBus.ts";
import { flickerRate, haptic, services } from "../services.ts";
import type { PlayHandle, PlayOptions } from "../audio/audio.ts";
import { COLORS } from "../ui/widgets.ts";
import { pickStreakSpot, rideLane } from "./veinLanes.ts";
import type { LaneSpot } from "./veinLanes.ts";

const STREAM_TINTS = [0xff_e8_c8, 0xff_c8_8a, 0xff_9a_7a, 0xff_f4_e8];
const HAZARD = COLORS.hazard;
const DANGER = COLORS.danger;
const AMBER = 0xff_a8_3a;
/** Fallback for a missing fx.macrophage.pinch: the desaturated shoulder that stretches into the dodged bank. */
const PINCH = 0xb8_96_8f;
const PINCH_EDGE = 0x3a_0d_16;
/** Stand-in Reach arm: her crimson flesh, a wine separator and a warm membrane highlight. */
const ARM_FLESH = 0x9a_22_34;
const ARM_EDGE = 0x2a_08_10;
const ARM_LIGHT = 0xd8_5a_52;
const ENGULF = "boss.macrophage.engulf";
const EXPOSE = "boss.macrophage.expose";
const VOLLEY = "boss.macrophage.volley";
const ENRAGE = "boss.macrophage.enrage";
const CALL_WALL = "mob.vein.neutrophil";
const CALL_LOAD = "fx.macrophage.call.load";
const CALL_PUFF = "fx.macrophage.call.puff";
/** How far along her shoulder's line to the wall source the puff drifts over its frames. */
const CALL_PUFF_REACH = 0.35;
const CALL_CHARGE = "sfx.macrophage.call";
const CALL_FIRE = "sfx.macrophage.call.net";
/** The loading mesh's dark plum edge, in CSS pixels, drawn as offset silhouettes behind it. */
const CALL_EDGE_PX = 1.15;
const CALL_EDGE = 0x3a_1a_4a;
const CALL_EDGE_DIRS = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4);
const PINCH_KEY = "fx.macrophage.pinch";
const REACH = "boss.macrophage.reach";
const PORT = "boss.macrophage.port";
const BURST_CORE = 0x3a_1a_4a;
const BURST_GLINT = 0x9a_7a_d8;
/** Pocket center line (share of her radius) and visual scale for climbing, swelling, taut and emptied. */
const PORT_AT = [0.71, 0.85, 0.96, 0.96] as const;
const PORT_SCALE = [0.82, 1, 1.26, 1] as const;
const ARM_ROOT = "fx.macrophage.reach.root";
const ARM_SPAN = "fx.macrophage.reach.span";
const ARM_TIP = "fx.macrophage.reach.tip";
/** Texels from the root's pivot to where the span starts, and the span's full height. */
const ROOT_SPAN = 48;
const SPAN_H = 32;
/** The tip's rounded end: center and radius in texels along +X from its pivot. */
const TIP_CX = 20;
const TIP_R = 24;
/** Share of the arm the tell shows as a loaded stub, crook clear of her rim, before it straightens. */
const STUB = 0.42;
/** fx.macrophage.pinch cells start at these miss ages (s); the neck hides at the last. */
const PINCH_AT = [0, 0.07, 0.14, 0.21, 0.28, 0.34, 0.4, 0.46] as const;
/** The sheet's root and the tip that reaches the first drop, in texels along +X. */
const PINCH_ROOT = 6;
const PINCH_TIP = 122;
const CLOSE = 0.3;
const EXPOSE_OPEN = 0.62;
const ENRAGE_FPS = 6;

/** The neck tip swells with the first drop as it separates, the same pulse the drop shows. */
function separateSwell(age: number): number {
  const u = (age - MACROPHAGE.splitAt + SEPARATE.time / 2) / SEPARATE.time;
  return u > 0 && u < 1 ? 1 + SEPARATE.gain * Math.sin(Math.PI * u) : 1;
}

function frameAt(u: number, frames: number): number {
  return Math.min(frames - 1, Math.max(0, Math.floor(u * frames)));
}

/**
 * The Macrophage's shipped poses: the jaw gapes through the engulf tell, snaps on the
 * rush and closes in recovery; the flanks split to spit the sacs and seal as she
 * retracts; granules gather to the rim through a burst tell; the enraged body otherwise.
 */
export function macrophageSkin(sim: Sim, c: Creature): CreatureSkin | undefined {
  const mac = macrophageOf(sim.boss);
  if (!mac || c.id !== mac.id) {
    return undefined;
  }
  const left = mac.stateLeft();
  switch (mac.stateName()) {
    case "lunge-telegraph": {
      const tell = mac.isEnraged() ? MACROPHAGE.lungeTelegraphEnraged : MACROPHAGE.lungeTelegraph;
      return { key: ENGULF, frame: frameAt(1 - left / tell, 6) };
    }
    case "lunge":
      return { key: ENGULF, frame: 6 };
    case "recover":
      if ((mac.burstPose(sim)?.spent ?? -1) >= 0) {
        return { key: VOLLEY, frame: 0 };
      }
      return mac.armPose(sim)?.phase === "withdraw"
        ? { key: REACH, frame: 6, mirror: mac.armMirror() }
        : { key: ENGULF, frame: 7 };
    case "overextend": {
      if (mac.armPose(sim)?.phase === "withdraw") {
        return { key: REACH, frame: 6, mirror: mac.armMirror() };
      }
      if (left < CLOSE) {
        return { key: EXPOSE, frame: left < CLOSE / 2 ? 0 : 1 };
      }
      const open = (MACROPHAGE.overextendTime - left) / EXPOSE_OPEN;
      return { key: EXPOSE, frame: frameAt(open, 5) };
    }
    case "reach-telegraph": {
      const k = 1 - left / MACROPHAGE.reachTell;
      const load = 1 - MACROPHAGE.reachLock / MACROPHAGE.reachTell;
      const frame = k < load ? frameAt(k / load, 4) : 4;
      return { key: REACH, frame, mirror: mac.armMirror() };
    }
    case "reach":
      return { key: REACH, frame: 5, mirror: mac.armMirror() };
    case "burst-telegraph": {
      const k = 1 - left / MACROPHAGE.burstTell;
      const load = 1 - MACROPHAGE.burstLock / MACROPHAGE.burstTell;
      return { key: VOLLEY, frame: k < load ? frameAt(k / load, 4) : 4 };
    }
    case "flee":
      return undefined;
    default:
      if (mac.armPose(sim)?.phase === "fold") {
        return { key: REACH, frame: 6, mirror: mac.armMirror() };
      }
      return mac.isEnraged()
        ? { key: ENRAGE, frame: Math.floor(sim.time * ENRAGE_FPS) % 4 }
        : undefined;
  }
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
  creatures: CreatureRenderer;
  trauma(amount: number): void;
  flash(amount: number, color: number): void;
}

const DAM_KEY = "fx.vein.monocyte.reach";
export const PURSUIT_KEY = "fx.vein.lymphocyte.pursuit";
export const CUTOFF_KEY = "fx.vein.neutrophil.cutoff";

/** Dedicated wind-up cues for ordinary Vein tells; the rest keep the generic alert. */
const WIND_UP: Partial<Record<Extract<SimEvent, { type: "enemyWindup" }>["kind"], string>> = {
  charge: "sfx.bcell.bristle",
  dam: "sfx.monocyte.brace",
  lunge: "sfx.neutrophil.bunch",
};

/** The monocyte's dam pose from the generated strip: frames 0-4 brace, 5 reach and hold, 6 retract. */
export function monocyteSkin(c: Creature): CreatureSkin | undefined {
  const pose = veinDamPose(c);
  if (!pose) {
    return undefined;
  }
  const frame =
    pose.phase === "brace" ? Math.min(4, Math.floor(pose.k * 5)) : pose.phase === "reach" ? 5 : 6;
  return { key: DAM_KEY, frame };
}

/**
 * The lymphocyte's pursuit and the neutrophil's cut-off from the generated strips. Pursuit:
 * frames 0-3 slide the nucleus forward through the alert, 4 chases. Cut-off: frames 0-3 bunch
 * the lobes up to the lock, the pointed peak 4 holds from the lock (or a held lock) to the cut,
 * 5 cuts, 6 recoils.
 */
export function pursuitSkin(c: Creature): CreatureSkin | undefined {
  const pose = veinPursuitPose(c);
  if (!pose) {
    return undefined;
  }
  switch (pose.phase) {
    case "gather":
      return { key: PURSUIT_KEY, frame: Math.min(3, Math.floor(pose.k * 4)) };
    case "chase":
      return { key: PURSUIT_KEY, frame: 4 };
    case "bunch":
      return { key: CUTOFF_KEY, frame: pose.k >= 1 ? 4 : Math.min(3, Math.floor(pose.k * 4)) };
    case "cut":
      return { key: CUTOFF_KEY, frame: 5 };
    case "recoil":
      return { key: CUTOFF_KEY, frame: 6 };
  }
}

export function playOr(
  key: string,
  fallback: string,
  options: PlayOptions = {},
  fbOptions = options,
): PlayHandle | null {
  return services.audio.has(key)
    ? services.audio.play(key, options)
    : services.audio.play(fallback, fbOptions);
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
  private bossWindup: PlayHandle | null = null;
  private callWall: Phaser.GameObjects.Image | null = null;
  private callNet: Phaser.GameObjects.Image | null = null;
  private readonly callEdge: Array<Phaser.GameObjects.Image> = [];
  private puff: {
    img: Phaser.GameObjects.Image;
    t: number;
    sx: number;
    sy: number;
    tx: number;
    ty: number;
  } | null = null;
  private zoom = 1;
  private pinch: Phaser.GameObjects.Image | null = null;
  private pinchBearing = 0;
  private pinchAim = 0;
  private pinchReach = 0;
  /** The shed shoulder's bearing off her heading, where uncaught residue goes back in. */
  private shedOffset = 0;
  private readonly windups = new Map<number, PlayHandle>();
  /** The arm's pieces, and their danger-red silhouettes drawn just behind. */
  private readonly armImgs: Array<Phaser.GameObjects.Image> = [];
  /** The occupied rim pockets of a Burst, one per launch bearing. */
  private readonly ports: Array<Phaser.GameObjects.Image> = [];

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, deps: VeinFxDeps) {
    this.scene = scene;
    this.layer = layer;
    this.deps = deps;
    this.maxStreaks = services.layout.touch ? 90 : 130;
  }

  private sim: Sim | null = null;

  update(dt: number, sim: Sim, view: ViewRect, zoom: number): void {
    this.sim = sim;
    this.zoom = zoom;
    this.placePuff(dt);
    this.placeCall(sim);
    this.placePinch(sim);
    this.placeArm(sim);
    this.placePorts(sim);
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

  handle(e: SimEvent): void {
    const sim = this.sim;
    const d = this.deps;
    switch (e.type) {
      case "enemyWindup": {
        const boss = sim?.boss?.id === e.id;
        if (boss) {
          this.bossWindup?.stop();
          this.bossWindup = playOr(
            e.kind === "lunge"
              ? "sfx.macrophage.jaw.charge"
              : e.kind === "reach"
                ? "sfx.macrophage.reach.charge"
                : e.kind === "burst" && services.audio.has("sfx.macrophage.burst.charge")
                  ? "sfx.macrophage.burst.charge"
                  : e.kind === "call"
                    ? CALL_CHARGE
                    : "sfx.macrophage.volley.charge",
            "sfx.enemy.alert",
            {},
            { rate: e.kind === "lunge" ? 0.7 : e.kind === "reach" ? 0.8 : 0.9 },
          );
          d.trauma(0.12);
          const c = e.kind === "call" ? sim?.creatureById(e.id) : undefined;
          if (c) {
            this.startPuff(c, e.x, e.y);
          }
        } else {
          const tell = WIND_UP[e.kind];
          const endIn = e.kind === "lunge" ? sim?.creatureById(e.id)?.timer : undefined;
          const h =
            tell && services.audio.has(tell)
              ? services.audio.play(tell, { jitter: 0, endIn })
              : services.audio.play("sfx.enemy.alert", {
                  rate: e.kind === "lunge" ? 1.12 : 1.4,
                  volume: 0.6,
                });
          if (h) {
            this.windups.set(e.id, h);
          }
          hud().alertMark(e.id);
        }
        break;
      }
      case "tellCancel": {
        if (sim?.boss?.id === e.id) {
          this.bossWindup?.stop();
          this.bossWindup = null;
        }
        this.windups.get(e.id)?.stop();
        this.windups.delete(e.id);
        break;
      }
      case "damReach": {
        this.windups.delete(e.id);
        playOr("sfx.monocyte.reach", "sfx.lunge", {}, { volume: 0.6, rate: 0.55 });
        const c = sim?.creatureById(e.id);
        if (c) {
          this.speedLines(c, 5, 0xff_d8_c0);
        }
        break;
      }
      case "bossSurge": {
        this.bossWindup?.stop();
        this.bossWindup = null;
        if (e.kind === "reach") {
          playOr("sfx.macrophage.reach.sweep", "sfx.enemy.lunge", {}, { rate: 0.6, volume: 0.8 });
        } else {
          playOr("sfx.macrophage.jaw.snap", "sfx.enemy.lunge");
        }
        break;
      }
      case "enemyLunge": {
        this.windups.delete(e.id);
        const c = sim?.creatureById(e.id);
        const cut = c?.species.id === "neutrophil" && services.audio.has("sfx.neutrophil.cut");
        if (cut) {
          services.audio.play("sfx.neutrophil.cut");
        } else {
          playOr("sfx.enemy.lunge", "sfx.lunge", { volume: 0.75 }, { volume: 0.6, rate: 0.72 });
        }
        if (c) {
          this.speedLines(c, 8, 0xff_d8_c0);
        }
        break;
      }
      case "antibodyFire": {
        if (e.boss) {
          this.bossWindup?.stop();
          this.bossWindup = null;
        }
        const burstFire = e.kind === "burst" && services.audio.has("sfx.macrophage.burst.fire");
        if (e.kind === "call") {
          playOr(CALL_FIRE, "sfx.mote", {}, { rate: 1.3, volume: 0.85 });
          d.particles.burst(e.x, e.y, 10, SPECIES.callNet.colors, 110, 2, 0.4);
          break;
        }
        playOr(
          burstFire
            ? "sfx.macrophage.burst.fire"
            : e.boss && services.audio.has("sfx.macrophage.volley.fire")
              ? "sfx.macrophage.volley.fire"
              : "sfx.antibody.fire",
          "sfx.mote",
          { volume: e.boss ? 0.9 : 0.7 },
          { volume: e.boss ? 0.8 : 0.6, rate: e.boss ? 1.35 : 1.7 },
        );
        const c = sim?.creatureById(e.id);
        const salvo = e.kind === "burst" && sim ? macrophageOf(sim.boss)?.burstPose(sim) : null;
        if (c && salvo) {
          for (const a of salvo.bearings) {
            d.particles.burst(
              c.x + Math.cos(a) * c.r,
              c.y + Math.sin(a) * c.r,
              4,
              [BURST_CORE, BURST_GLINT, DANGER],
              110,
              Math.max(1.5, c.r * 0.04),
              0.3,
            );
          }
        } else if (c) {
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
        if (services.audio.has("sfx.macrophage.expose")) {
          services.audio.play("sfx.macrophage.expose");
        } else {
          services.audio.play("sfx.apex.shrink", { rate: 0.85 });
          services.audio.play("sfx.flip", { rate: 0.8, volume: 0.8 });
        }
        d.trauma(0.3);
        d.particles.burst(e.x, e.y, 24, SPECIES.macrophage.colors, 200, 4, 0.6);
        hud().callout("OVEREXTENDED!", COLORS.aqua, 1, "flip");
        haptic(20);
        const boss = sim?.creatureById(e.id);
        this.shedOffset = e.bearing !== undefined && boss ? e.bearing - boss.heading : 0;
        const first = e.ids?.[0];
        if (first !== undefined) {
          d.creatures.swellOnSight(first);
        }
        break;
      }
      case "bossRetract": {
        playOr("sfx.macrophage.retract", "sfx.flip", {}, { rate: 0.55, volume: 0.5 });
        const off = this.shedOffset;
        for (const id of e.ids ?? []) {
          d.creatures.drawBack(id, () => {
            const b = this.sim?.creatureById(e.id);
            if (!b?.alive) {
              return null;
            }
            const a = b.heading + off;
            return { x: b.x + Math.cos(a) * b.r * 0.92, y: b.y + Math.sin(a) * b.r * 0.92 };
          });
        }
        break;
      }
      case "bossEnrage": {
        playOr("sfx.macrophage.enrage", "sfx.apex.roar", {}, { rate: 1.15 });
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

  /**
   * fx.macrophage.call.puff: one short cytokine puff leaving her shoulder toward the wall
   * source when a Call starts, +X along that line, drifting a little way out over its frames.
   */
  private startPuff(c: Creature, tx: number, ty: number): void {
    if (!services.art.has(CALL_PUFF)) {
      return;
    }
    const art = services.art.get(CALL_PUFF);
    const a = Math.atan2(ty - c.y, tx - c.x);
    const sx = c.x + Math.cos(a) * c.r;
    const sy = c.y + Math.sin(a) * c.r;
    this.puff?.img.destroy();
    const img = this.scene.add.image(sx, sy, art.tex, 0);
    img.setOrigin(art.originX, art.originY);
    img.setRotation(a);
    img.setScale((c.r * 0.35) / Math.max(1, art.fw / 2));
    img.setDepth(999);
    this.layer.add(img);
    this.puff = { img, t: 0, sx, sy, tx, ty };
  }

  private placePuff(dt: number): void {
    const q = this.puff;
    if (!q) {
      return;
    }
    const art = services.art.get(CALL_PUFF);
    q.t += dt;
    const f = Math.floor(q.t * art.fps);
    if (f >= art.frames) {
      q.img.destroy();
      this.puff = null;
      return;
    }
    const k = (q.t * art.fps) / art.frames;
    q.img.setFrame(f);
    q.img.setPosition(
      q.sx + (q.tx - q.sx) * CALL_PUFF_REACH * k,
      q.sy + (q.ty - q.sy) * CALL_PUFF_REACH * k,
    );
  }

  /**
   * Call's source: the shipped mob.vein.neutrophil sunk in the wall outside the play surface,
   * swelling through the tell and drawn back opposite the bend by up to one net radius, while
   * the net loads at the launch point curling and leaning into the side it will turn to, with
   * a dark plum edge so the bend reads at phone size. Launch point and hitbox are the sim's.
   */
  private placeCall(sim: Sim): void {
    const mac = macrophageOf(sim.boss);
    const q = mac && services.art.has(CALL_WALL) ? mac.callPose() : null;
    if (!q) {
      this.callWall?.setVisible(false);
      this.callNet?.setVisible(false);
      for (const e of this.callEdge) {
        e.setVisible(false);
      }
      return;
    }
    const art = services.art.get(CALL_WALL);
    let img = this.callWall;
    if (!img) {
      img = this.scene.add.image(0, 0, art.tex, 0);
      img.setOrigin(art.originX, art.originY);
      this.layer.add(img);
      this.callWall = img;
    }
    const load = 1 - MACROPHAGE.callLock / MACROPHAGE.callTell;
    const u = Math.min(1, q.k / load);
    const side = Math.sign(q.turn) || 1;
    const hit = sim.player.r * MACROPHAGE.callR;
    const r = sim.player.r * (0.75 + 0.35 * u);
    const d = len(q.wx, q.wy) || 1;
    const out = r * (0.85 - 0.45 * u);
    const back = hit * u;
    const px = -Math.sin(q.h0) * side;
    const py = Math.cos(q.h0) * side;
    img.setPosition(q.wx + (q.wx / d) * out - px * back, q.wy + (q.wy / d) * out - py * back);
    img.setRotation(q.h0 - side * 0.35 * u);
    img.setScale(r / art.bodyRadius);
    img.setDepth(999);
    img.setVisible(true);
    if (!services.art.has(CALL_LOAD)) {
      return;
    }
    const nart = services.art.get(CALL_LOAD);
    let net = this.callNet;
    if (!net) {
      net = this.scene.add.image(0, 0, nart.tex, 0);
      net.setOrigin(nart.originX, nart.originY);
      this.layer.add(net);
      this.callNet = net;
    }
    const nr = hit * (0.5 + 0.5 * u);
    const lean = side * 0.45 * u;
    const nx = q.wx + Math.cos(q.h0 + lean) * nr * 0.6 * u;
    const ny = q.wy + Math.sin(q.h0 + lean) * nr * 0.6 * u;
    const frame = q.k >= load ? 2 : q.k >= load / 2 ? 1 : 0;
    const edge = CALL_EDGE_PX / Math.max(1e-3, this.zoom / services.layout.dpr);
    for (let i = 0; i < CALL_EDGE_DIRS.length; i++) {
      let e = this.callEdge[i];
      if (!e) {
        e = this.scene.add.image(0, 0, nart.tex, 0);
        e.setOrigin(nart.originX, nart.originY);
        e.setTintMode(Phaser.TintModes.FILL).setTint(CALL_EDGE);
        this.layer.add(e);
        this.callEdge[i] = e;
      }
      const a = CALL_EDGE_DIRS[i];
      e.setFrame(frame);
      e.setFlipY(q.turn < 0);
      e.setPosition(nx + Math.cos(a) * edge, ny + Math.sin(a) * edge);
      e.setRotation(q.h0 + lean);
      e.setScale(nr / nart.bodyRadius);
      e.setDepth(999.4);
      e.setVisible(true);
    }
    net.setFrame(frame);
    net.setFlipY(q.turn < 0);
    net.setPosition(nx, ny);
    net.setRotation(q.h0 + lean);
    net.setScale(nr / nart.bodyRadius);
    net.setDepth(999.5);
    net.setVisible(true);
  }

  /**
   * fx.macrophage.pinch after a clean miss: under her skin at .92R on the dodged shoulder,
   * aimed and stretched from there so its tip meets the first drop as she slides, snapping
   * at the split and withdrawn by .46 s on the last aim it had.
   */
  private placePinch(sim: Sim): void {
    const mac = macrophageOf(sim.boss);
    const c = sim.bossCreature();
    const age = mac?.missAge() ?? 0;
    const trail = mac?.pendingTrail();
    if (mac && c && trail && trail.points.length > 0) {
      const q = trail.points[0];
      const ox = c.x + Math.cos(trail.bearing) * c.r * 0.92;
      const oy = c.y + Math.sin(trail.bearing) * c.r * 0.92;
      this.pinchBearing = trail.bearing;
      this.pinchAim = Math.atan2(q.y - oy, q.x - ox);
      this.pinchReach = len(q.x - ox, q.y - oy);
    }
    const cell = PINCH_AT.findIndex((t, i) => age >= t && age < (PINCH_AT[i + 1] ?? t));
    if (
      !mac ||
      !c ||
      age <= 0 ||
      cell < 0 ||
      this.pinchReach <= 0 ||
      !services.art.has(PINCH_KEY)
    ) {
      this.pinch?.setVisible(false);
      return;
    }
    const art = services.art.get(PINCH_KEY);
    let img = this.pinch;
    if (!img) {
      img = this.scene.add.image(0, 0, art.tex, 0);
      img.setOrigin(art.originX, art.originY);
      this.layer.add(img);
      this.pinch = img;
    }
    const a = this.pinchBearing;
    img.setFrame(cell);
    img.setPosition(c.x + Math.cos(a) * c.r * 0.92, c.y + Math.sin(a) * c.r * 0.92);
    img.setRotation(this.pinchAim);
    img.setScale(
      this.pinchReach / (PINCH_TIP - PINCH_ROOT),
      (c.r / art.bodyRadius) * separateSwell(age),
    );
    img.setDepth(1000 - c.r - 0.004);
    img.setVisible(true);
  }

  /**
   * Burst's pockets at the occupied launch bearings only, +X outward: they climb and swell
   * through the load, hold taut from the lock, and show emptied for the spent beat. The
   * bare sector has none.
   */
  private placePorts(sim: Sim): void {
    const mac = macrophageOf(sim.boss);
    const c = sim.bossCreature();
    const q = mac && c && services.art.has(PORT) ? mac.burstPose(sim) : null;
    let used = 0;
    if (q && c) {
      const art = services.art.get(PORT);
      const k = c.r / services.art.get(VOLLEY).bodyRadius;
      const load = 1 - MACROPHAGE.burstLock / MACROPHAGE.burstTell;
      const frame = q.spent >= 0 ? 3 : q.locked ? 2 : q.k < load / 2 ? 0 : 1;
      for (const a of q.bearings) {
        let img = this.ports[used];
        if (!img) {
          img = this.scene.add.image(0, 0, art.tex, 0);
          this.layer.add(img);
          this.ports[used] = img;
        }
        used++;
        img.setFrame(frame);
        img.setOrigin(0.5, 0.5);
        img.setPosition(
          c.x + Math.cos(a) * c.r * PORT_AT[frame],
          c.y + Math.sin(a) * c.r * PORT_AT[frame],
        );
        img.setRotation(a);
        img.setScale(k * PORT_SCALE[frame]);
        img.setDepth(1000 - c.r + 0.01);
        img.setAlpha(q.spent >= 0 ? 1 - q.spent / MACROPHAGE.burstHold : 1);
        img.setVisible(true);
      }
    }
    for (let i = used; i < this.ports.length; i++) {
      this.ports[i].setVisible(false);
    }
  }

  private armImg(i: number, key: string): Phaser.GameObjects.Image {
    const art = services.art.get(key);
    let img = this.armImgs[i];
    if (!img) {
      img = this.scene.add.image(0, 0, art.tex, 0);
      this.layer.add(img);
      this.armImgs[i] = img;
    } else if (img.texture.key !== art.tex) {
      img.setTexture(art.tex, 0);
    }
    img.setOrigin(art.originX, art.originY);
    img.setVisible(true);
    img.setAlpha(1);
    return img;
  }

  /**
   * The generated Reach arm on the sim's own geometry: root sunk in the loaded shoulder,
   * span tiles laid edge to edge along the arm at the sim's width, the paddle tip's rounded
   * end on the sim's tip disk, crook toward the scoop. Through the tell only a loaded stub
   * shows; while it can hurt, each piece has a danger-red silhouette behind it; the spent
   * arm withdraws desaturated with no rim.
   */
  private placeArm(sim: Sim): void {
    const mac = macrophageOf(sim.boss);
    const c = sim.bossCreature();
    const q = mac && c ? mac.armPose(sim) : null;
    let used = 0;
    if (
      q &&
      c &&
      services.art.has(ARM_ROOT) &&
      services.art.has(ARM_SPAN) &&
      services.art.has(ARM_TIP)
    ) {
      const k = c.r / services.art.get(REACH).bodyRadius;
      const aim = q.aim;
      const full = Math.hypot(q.bx - q.ax, q.by - q.ay);
      const load = 1 - MACROPHAGE.reachLock / MACROPHAGE.reachTell;
      const stub =
        q.phase === "tell"
          ? STUB * Math.min(1, q.k / load)
          : q.phase === "fold"
            ? STUB * Math.min(1, (q.from ?? 1) / load)
            : 1;
      const back = q.phase === "withdraw" || q.phase === "fold" ? 1 - q.k : 1;
      const l = Math.max(ROOT_SPAN * k, full * stub * back);
      const flip = q.side < 0 ? -1 : 1;
      const tipS = q.tip / TIP_R;
      const spanS = (q.half * 2) / SPAN_H;
      const ux = Math.cos(aim);
      const uy = Math.sin(aim);
      const ex = q.ax + ux * l;
      const ey = q.ay + uy * l;
      const tipFrame =
        q.phase === "tell"
          ? q.k < 1 - MACROPHAGE.reachLock / MACROPHAGE.reachTell
            ? 0
            : 1
          : q.phase === "reach"
            ? 2
            : 3;
      const live = q.phase === "tell" || q.phase === "reach";
      const depth = 1000 - c.r;
      const pieces: Array<[string, number, number, number, number, number, number]> = [];
      pieces.push([ARM_ROOT, 0, q.ax, q.ay, k, k * flip, depth + 0.011]);
      const from = ROOT_SPAN * k;
      const tile = 64 * spanS;
      const spanEnd = l - (TIP_CX - 16) * tipS;
      for (let s = from; s < spanEnd - 1; s += tile) {
        const at = Math.min(s, spanEnd - tile);
        pieces.push([
          ARM_SPAN,
          q.phase === "reach" ? 0 : 1,
          q.ax + ux * Math.max(at, from * 0.5),
          q.ay + uy * Math.max(at, from * 0.5),
          spanS,
          spanS * flip,
          depth + 0.012,
        ]);
      }
      pieces.push([
        ARM_TIP,
        tipFrame,
        ex - ux * TIP_CX * tipS,
        ey - uy * TIP_CX * tipS,
        tipS,
        tipS * flip,
        depth + 0.013,
      ]);
      for (const [key, frame, x, y, sx, sy, dep] of pieces) {
        if (live && q.phase === "reach") {
          const rim = this.armImg(used++, key);
          rim.setFrame(frame);
          rim.setPosition(x, y);
          rim.setRotation(aim);
          rim.setScale(sx * 1.14, sy * 1.18);
          rim.setTintMode(Phaser.TintModes.FILL);
          rim.setTint(DANGER);
          rim.setDepth(depth - 0.02);
        }
        const img = this.armImg(used++, key);
        img.setFrame(frame);
        img.setPosition(x, y);
        img.setRotation(aim);
        img.setScale(sx, sy);
        img.setDepth(dep);
        img.setTintMode(Phaser.TintModes.MULTIPLY);
        if (live) {
          img.clearTint();
        } else {
          img.setTint(PINCH);
          img.setAlpha(0.35 + 0.65 * back);
        }
      }
    }
    for (let i = used; i < this.armImgs.length; i++) {
      this.armImgs[i].setVisible(false);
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
          const p = c.species.params;
          if (c.species.id === "neutrophil" && services.art.has(CUTOFF_KEY)) {
            if (c.telegraph <= VEIN_LOCK + 1 / 30) {
              this.lockedLane(g, c, (p.dashSpeed ?? 480) * (p.dashTime ?? 0.4) + c.r);
            }
            break;
          }
          const total = p.windup ?? 0.75;
          const k = 1 - c.telegraph / total;
          const reach = (p.dashSpeed ?? 480) * (p.dashTime ?? 0.4) + c.r;
          this.aimBand(g, c, reach, c.r * 1.5, k, nowMs);
          break;
        }
        case VEIN_TELEGRAPH.charge: {
          const p = c.species.params;
          const k = 1 - c.telegraph / (p.windup ?? 0.9);
          const flick =
            c.telegraph <= VEIN_LOCK || Math.sin((nowMs / 1000) * flickerRate(28.6)) > -0.2
              ? 1
              : 0.45;
          const half = (p.spread ?? 0.6) / 2;
          g.lineStyle(Math.max(2, c.r * 0.08), HAZARD, (0.5 + 0.5 * k) * flick);
          for (const side of [-1, 1]) {
            for (let i = 0; i < 5; i++) {
              const a = c.heading + side * half + (i / 4 - 0.5) * 0.3;
              const ca = Math.cos(a);
              const sa = Math.sin(a);
              const spike = c.r * (0.12 + 0.38 * k) * (i === 2 ? 1.3 : 1);
              g.lineBetween(
                c.x + ca * c.r * 0.96,
                c.y + sa * c.r * 0.96,
                c.x + ca * (c.r + spike),
                c.y + sa * (c.r + spike),
              );
            }
          }
          break;
        }
        default:
          break;
      }
    }
    if (!services.art.has(PINCH_KEY)) {
      this.drawPinch(g, sim);
    }
    if (!services.art.has(ARM_TIP)) {
      this.drawArm(g, sim);
    }
  }

  /**
   * Stand-in for the fx.macrophage.reach strips until they ship: through the tell a broad
   * shoulder swells where the arm will root and curls a heavy blunt end toward the side it
   * will scoop; then the arm is a tapered run of her crimson flesh with the danger rim; the
   * spent arm flows back desaturated and harmless.
   */
  private drawArm(g: Phaser.GameObjects.Graphics, sim: Sim): void {
    const mac = macrophageOf(sim.boss);
    const c = sim.bossCreature();
    const q = mac && c ? mac.armPose(sim) : null;
    if (!q || !c) {
      return;
    }
    const out = Math.atan2(q.ay - c.y, q.ax - c.x);
    if (q.phase === "tell") {
      const lock = 1 - MACROPHAGE.reachLock / MACROPHAGE.reachTell;
      const grow = Math.min(1, q.k / lock);
      const s = grow * grow * (3 - 2 * grow);
      const reach = q.half * (0.6 + 1.6 * s);
      const aim = q.aim;
      const ex = q.ax + Math.cos(aim) * reach * 0.6 + Math.cos(out) * reach * 0.6;
      const ey = q.ay + Math.sin(aim) * reach * 0.6 + Math.sin(out) * reach * 0.6;
      const curl = q.k >= lock ? 1 : 0;
      const pts: Array<[number, number, number]> = [];
      for (let i = 0; i <= 6; i++) {
        const u = i / 6;
        pts.push([
          q.ax + (ex - q.ax) * u,
          q.ay + (ey - q.ay) * u,
          q.half * (1.5 - 0.3 * u) * (0.7 + 0.3 * s),
        ]);
      }
      for (let i = 1; i <= 3 * curl; i++) {
        const a = aim + q.side * (0.5 * i);
        pts.push([
          ex + Math.cos(a) * q.half * 0.5 * i,
          ey + Math.sin(a) * q.half * 0.5 * i,
          q.tip * (1 - 0.1 * i),
        ]);
      }
      this.fleshRun(g, pts, ARM_FLESH, DANGER, 0.85 + 0.15 * s);
      return;
    }
    const dull = q.phase === "withdraw" || q.phase === "fold";
    const k = q.phase === "withdraw" ? 1 - q.k : q.phase === "fold" ? (1 - q.k) * STUB : 1;
    const pts: Array<[number, number, number]> = [];
    const n = 12;
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * k;
      const w =
        u < 0.85 ? q.half * (1.35 - 0.45 * u) : q.half + (q.tip - q.half) * ((u - 0.85) / 0.15);
      pts.push([
        q.ax + (q.bx - q.ax) * u,
        q.ay + (q.by - q.ay) * u,
        w * (dull ? 0.6 + 0.4 * k : 1),
      ]);
    }
    if (dull) {
      this.fleshRun(g, pts, PINCH, PINCH_EDGE, 0.8 * k);
    } else {
      this.fleshRun(g, pts, ARM_FLESH, DANGER, 1);
    }
  }

  private fleshRun(
    g: Phaser.GameObjects.Graphics,
    pts: ReadonlyArray<[number, number, number]>,
    fill: number,
    rim: number,
    alpha: number,
  ): void {
    const pad = Math.max(3, (pts[0]?.[2] ?? 10) * 0.12);
    g.fillStyle(rim, alpha);
    for (const [x, y, r] of pts) {
      g.fillCircle(x, y, r + pad);
    }
    g.fillStyle(ARM_EDGE, alpha);
    for (const [x, y, r] of pts) {
      g.fillCircle(x, y, r + pad * 0.4);
    }
    g.fillStyle(fill, alpha);
    for (const [x, y, r] of pts) {
      g.fillCircle(x, y, r);
    }
    g.fillStyle(ARM_LIGHT, alpha * 0.55);
    for (const [x, y, r] of pts) {
      g.fillCircle(x - r * 0.25, y - r * 0.25, r * 0.45);
    }
  }

  /**
   * Fallback when fx.macrophage.pinch is missing: after a clean miss, a desaturated neck of her
   * shoulder reaches from her rim toward the first part of the trail, thinning as it
   * goes, until it breaks into the parts. It is art only: nothing to eat, nothing to hit.
   */
  private drawPinch(g: Phaser.GameObjects.Graphics, sim: Sim): void {
    const mac = macrophageOf(sim.boss);
    const c = sim.bossCreature();
    const trail = mac?.pendingTrail();
    if (!mac || !c || !trail || trail.points.length === 0) {
      return;
    }
    const k = Math.min(1, mac.missAge() / MACROPHAGE.splitAt);
    const ox = c.x + Math.cos(trail.bearing) * c.r * 0.92;
    const oy = c.y + Math.sin(trail.bearing) * c.r * 0.92;
    const q = trail.points[0];
    const ex = ox + (q.x - ox) * k;
    const ey = oy + (q.y - oy) * k;
    const root = c.r * 0.24 * (1 - 0.4 * k);
    const tip = Math.max(c.r * 0.04, root * (1 - k) * 0.7) * separateSwell(mac.missAge());
    const steps = 8;
    for (const [color, pad, alpha] of [
      [PINCH_EDGE, c.r * 0.03, 0.75],
      [PINCH, 0, 0.8],
    ] as const) {
      g.fillStyle(color, alpha);
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        g.fillCircle(ox + (ex - ox) * u, oy + (ey - oy) * u, root + (tip - root) * u + pad);
      }
    }
  }

  /** The neutrophil's locked lane, from its lock to its cut: a thin line out to its reach and a tick across the end. */
  private lockedLane(g: Phaser.GameObjects.Graphics, c: Creature, reach: number): void {
    const dx = Math.cos(c.heading);
    const dy = Math.sin(c.heading);
    const ex = c.x + dx * reach;
    const ey = c.y + dy * reach;
    const w = Math.max(1.5, c.r * 0.06);
    g.lineStyle(w, DANGER, 0.55);
    g.lineBetween(c.x + dx * c.r * 1.15, c.y + dy * c.r * 1.15, ex, ey);
    const tick = Math.max(4, c.r * 0.35);
    g.lineBetween(ex - dy * tick, ey + dx * tick, ex + dy * tick, ey - dx * tick);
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
    this.windups.clear();
  }
}
