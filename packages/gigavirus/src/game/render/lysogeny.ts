import Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import type { Sim } from "../../sim/sim.ts";
import type { ArtInfo } from "../assets/art.ts";
import { services } from "../services.ts";
import { FxShots } from "./fxShots.ts";
import {
  CUE_MARGIN,
  CUE_POP,
  CUE_PX,
  CUE_REACH,
  RAIL_PX,
  cueMetrics,
  placeCue,
} from "../ui/cuePlace.ts";
import type { CueSpot } from "../ui/cuePlace.ts";
import type { Box } from "../ui/fitPlan.ts";
import type { Disk } from "../ui/threatCard.ts";

/** Under threat marks (55), ripples (54) and every body, so a host never covers a warning. */
const HOST_DEPTH = 50;
/** The off-screen cue: over most bodies (1000 less their radius), under every tell (above 1000). */
const CUE_DEPTH = 990;
/** Pale lilac and near white: never a tier colour, amber, danger red or food aqua. */
const SHELL = 0xc8_a0_e0;
const PETAL = 0xff_c8_f6;
/** Each flower and one-shot's drawn width, in multiples of the host's shown radius (the plant's, of the event radius). */
const UNRIPE_W = 2.5;
const RIPE_W = 2.7;
const PLANT_W = 5;
const RIPEN_W = 7;
const CASH_W = 2.6;
/** The cue art's native size at scale 1, against the code-drawn cue's radius. */
const CUE_NATIVE = 7;
const CUE_INSET = RAIL_PX + CUE_MARGIN + CUE_PX * CUE_REACH;

/** What the cue keeps clear of, in screen px: the HUD's boxes, and the live touch controls and swimmer as disks. */
export interface CueKeep {
  avoid: ReadonlyArray<Box>;
  zones: ReadonlyArray<Disk>;
}

/** Lysogeny's own plant (one of two takes), opening and cash-in sounds at their manifest gains; a settle is silent. */
export function lysogenySound(e: SimEvent): void {
  const audio = services.audio;
  if (e.type === "hostPlant") {
    audio.play("sfx.lysogeny.plant");
  } else if (e.type === "hostOpen") {
    audio.play("sfx.lysogeny.ripen");
  } else if (e.type === "hostCash") {
    audio.play("sfx.lysogeny.cash");
  }
}

/**
 * Lysogeny on the field: an unripe host (or a ripe one you have not yet swum clear of) is the closed bud
 * (`fx.lysogeny.host.unripe`); once ripe and clear it opens into the flower (`fx.lysogeny.host.ripe`) over a soft glow.
 * Planting, opening and cashing in each play their one-shot (`fx.lysogeny.plant`, `.ripen`, `.cash`) once; while an
 * open flower is off screen, the return cue (`fx.lysogeny.cue`) sits inside the screen edge pointing toward it, wholly
 * clear of the edge rail, the HUD and the live touch controls.
 */
export class LysogenyFx {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly bud: Phaser.GameObjects.Sprite;
  private readonly bloom: Phaser.GameObjects.Sprite;
  private readonly cue: Phaser.GameObjects.Sprite;
  private readonly shots: FxShots;
  private cuePop = 0;
  /** Where the cue sat last frame, in screen px; cleared whenever the cue is not shown. */
  private cueLast: CueSpot | undefined;
  private fade: { x: number; y: number; r: number; life: number } | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
  ) {
    this.glow = scene.add
      .image(0, 0, "fx.glow")
      .setDepth(HOST_DEPTH - 0.1)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(PETAL)
      .setVisible(false);
    this.bud = this.sprite("fx.lysogeny.host.unripe", HOST_DEPTH);
    this.bloom = this.sprite("fx.lysogeny.host.ripe", HOST_DEPTH);
    this.cue = this.sprite("fx.lysogeny.cue", CUE_DEPTH);
    const cue = services.art.get("fx.lysogeny.cue");
    this.cue.setOrigin(cue.originX, cue.originY);
    this.g = scene.add.graphics().setDepth(HOST_DEPTH);
    layer.add([this.glow, this.g]);
    this.shots = new FxShots(scene, layer);
  }

  private sprite(key: string, depth: number): Phaser.GameObjects.Sprite {
    const s = this.scene.add.sprite(0, 0, services.art.get(key).tex, 0);
    s.setDepth(depth).setVisible(false);
    this.layer.add(s);
    return s;
  }

  onEvent(e: SimEvent, sim: Sim): void {
    const r = Math.max(sim.host.r, sim.player.r * 0.45);
    if (e.type === "hostPlant") {
      this.shots.fire("fx.lysogeny.plant", e.x, e.y, e.r * PLANT_W, HOST_DEPTH + 0.2);
    } else if (e.type === "hostOpen") {
      this.shots.fire("fx.lysogeny.ripen", e.x, e.y, r * RIPEN_W, HOST_DEPTH + 0.2);
      this.cuePop = e.seen ? 0 : 1;
    } else if (e.type === "hostCash") {
      this.shots.fire("fx.lysogeny.cash", e.x, e.y, r * CASH_W, HOST_DEPTH + 0.2);
    } else if (e.type === "hostLost" || e.type === "hostSettle") {
      this.fade = { x: e.x, y: e.y, r, life: 0.4 };
    }
  }

  /** A looping sheet's frame at sim time `t`; frame 0 under reduced flashing. */
  private loopFrame(info: ArtInfo, t: number): number {
    return services.save.data.settings.reducedFlashing ? 0 : Math.floor(t * info.fps) % info.frames;
  }

  /** `px` is world units per CSS pixel. */
  update(sim: Sim, dt: number, visible: boolean, px: number, keep: () => CueKeep): void {
    const g = this.g;
    g.clear();
    this.glow.setVisible(false);
    this.bud.setVisible(false);
    this.bloom.setVisible(false);
    this.cuePop = Math.max(0, this.cuePop - dt * 2.5);
    const t = sim.time;
    const h = sim.host;
    const line = Math.max(1, 1.5 * px);
    const shown = Math.max(h.r, sim.player.r * 0.45);
    const open = h.state === "ripe" && h.away;
    if (visible && h.state !== "none" && !open) {
      const info = services.art.get("fx.lysogeny.host.unripe");
      this.bud
        .setVisible(true)
        .setPosition(h.x, h.y)
        .setFrame(this.loopFrame(info, t))
        .setScale((shown * UNRIPE_W) / info.fw);
    } else if (visible && open) {
      const info = services.art.get("fx.lysogeny.host.ripe");
      const beat = 0.5 + 0.5 * Math.sin(t * 15.7);
      this.glow
        .setVisible(true)
        .setPosition(h.x, h.y)
        .setScale((shown * 3.2) / 64)
        .setAlpha(0.2 + 0.1 * beat);
      this.bloom
        .setVisible(true)
        .setPosition(h.x, h.y)
        .setFrame(this.loopFrame(info, t))
        .setScale((shown * RIPE_W) / info.fw);
    }
    this.shots.update(dt, visible);
    if (this.fade) {
      const f = this.fade;
      f.life -= dt;
      if (f.life <= 0) {
        this.fade = null;
      } else if (visible) {
        g.lineStyle(line, SHELL, f.life / 0.4);
        g.strokeCircle(f.x, f.y, f.r * (1 - f.life));
      }
    }
    const cued = visible && open && this.edgeCue(sim, px, t, keep);
    this.cue.setVisible(cued);
    if (!cued) {
      this.cueLast = undefined;
    }
  }

  /**
   * A ripe host you cannot see: the return cue on the line toward it, as near the screen edge as the whole cue (at full
   * pop) stays clear of the edge rail, the HUD and the live controls, pointing along the swimmer's heading to it,
   * wherever the cue had to sit. Whether it drew.
   */
  private edgeCue(sim: Sim, px: number, t: number, keep: () => CueKeep): boolean {
    const v = sim.view;
    const h = sim.host;
    const inset = CUE_INSET * px;
    if (
      h.x + h.r > v.x + inset * 0.5 &&
      h.x - h.r < v.x + v.w - inset * 0.5 &&
      h.y + h.r > v.y + inset * 0.5 &&
      h.y - h.r < v.y + v.h - inset * 0.5
    ) {
      return false;
    }
    const scr = v.screen;
    const k = scr ? scr.w / v.w : 1 / px;
    const dpr = scr?.dpr ?? 1;
    const sw = v.w * k;
    const sh = v.h * k;
    const { avoid, zones } = keep();
    const spot = placeCue({
      ...cueMetrics(dpr, scr?.safe.top ?? 0),
      view: { x: 0, y: 0, w: sw, h: sh },
      from: { x: sw / 2, y: sh / 2 },
      dx: h.x - (v.x + v.w / 2),
      dy: h.y - (v.y + v.h / 2),
      avoid,
      zones,
      last: this.cueLast,
    });
    if (!spot) {
      return false;
    }
    this.cueLast = spot;
    const x = v.x + spot.x / k;
    const y = v.y + spot.y / k;
    const p = sim.player;
    const a = Math.atan2(h.y - p.y, h.x - p.x);
    const s = CUE_PX * px * (1 + CUE_POP * this.cuePop) * (1 + 0.08 * Math.sin(t * 15.7));
    const info = services.art.get("fx.lysogeny.cue");
    this.cue
      .setPosition(x, y)
      .setRotation(a)
      .setFrame(this.loopFrame(info, t))
      .setScale(s / CUE_NATIVE);
    return true;
  }
}
