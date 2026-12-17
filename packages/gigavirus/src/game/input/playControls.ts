import type Phaser from "phaser";
import { len } from "../../sim/math.ts";
import type { Settings } from "../../sim/save.ts";
import type { Sim } from "../../sim/sim.ts";
import { run } from "../run.ts";
import { services } from "../services.ts";
import type { Controls } from "./controls.ts";
import { DragSteer } from "./dragSteer.ts";
import type { DragMove } from "./dragSteer.ts";
import { PAD_ART_R, TouchDash, padArtScale } from "./touchDash.ts";
import type { DashCharge, DashSide, DashSpot } from "./touchDash.ts";
import { playVariant, steerMode } from "./touchVariant.ts";
import type { SteerMode } from "./touchVariant.ts";

export interface PlayControlsHost {
  sim(): Sim;
  zoom(): number;
  blocked(): boolean;
}

function handSetting(s: Settings): DashSide | null {
  return s.lungeButton === "auto" ? null : s.lungeButton;
}

function screenToWorld(dx: number, dy: number): DragMove {
  return { x: dx, y: dy };
}

function padRadius(): number {
  const d = services.layout.dpr;
  return (padArtScale(d) * PAD_ART_R) / d;
}

function placePad(side: DashSide, r: number): DashSpot | null {
  const L = services.layout;
  if (!L.touch) {
    return null;
  }
  const margin = 28 * L.dpr + r;
  const x = side === "right" ? L.w - L.safe.right - margin : L.safe.left + margin;
  return { x, y: L.h - L.safe.bottom - margin };
}

export class PlayControls {
  readonly dash: TouchDash;
  readonly controls: Controls;
  private drag: DragSteer | null;
  private dragMove: DragMove = { x: 0, y: 0 };
  private lunged = false;

  constructor(
    scene: Phaser.Scene,
    private readonly host: PlayControlsHost,
  ) {
    const s = services.save.data.settings;
    this.dash = new TouchDash(
      scene,
      playVariant(s),
      {
        blocked: () => host.blocked(),
        simTime: () => host.sim().time,
        charge: () => this.charge(),
        place: placePad,
        padRadius,
      },
      1,
      handSetting(s),
    );
    this.dash.showLabel = false;
    this.controls = this.dash.controls;
    this.drag = this.dash.variant.drag ? new DragSteer(1) : null;
  }

  update(dt: number, bot: boolean): void {
    this.controls.update();
    if (run.frozen) {
      run.input.lungeQueued = false;
      run.input.lungeAtCursor = false;
    }
    this.dash.update(dt);
    if (!bot) {
      this.stepDrag(dt);
    }
  }

  applySettings(): void {
    const s = services.save.data.settings;
    const v = playVariant(s);
    this.dash.setVariant(v);
    this.dash.setHand(handSetting(s));
    if (Boolean(v.drag) !== (this.drag !== null)) {
      this.drag = v.drag ? new DragSteer(1) : null;
      this.dragMove = { x: 0, y: 0 };
    }
  }

  aim(cursorLunge: boolean): DragMove | null {
    const i = run.input;
    if (i.scheme === "touch") {
      if (!this.drag) {
        return null;
      }
      const p = this.host.sim().player;
      return len(p.vx, p.vy) > 5 ? { x: p.vx, y: p.vy } : null;
    }
    if (!cursorLunge || !this.controls.cursorSeen || !this.controls.devices.has("mouse+keys")) {
      return null;
    }
    const dx = i.mouseX - run.playerScreenX;
    const dy = i.mouseY - run.playerScreenY;
    return len(dx, dy) < 1 ? null : { x: dx, y: dy };
  }

  fixedBase(): DashSpot | null {
    return this.controls.fixedBase();
  }

  steerMode(): SteerMode {
    return steerMode(this.dash.variant);
  }

  dragMode(): boolean {
    return this.drag !== null && run.input.scheme === "touch";
  }

  dragRing(): DragMove | null {
    const d = this.drag;
    if (!d?.active) {
      return null;
    }
    const z = this.host.zoom();
    return { x: run.playerScreenX + d.ox * z, y: run.playerScreenY + d.oy * z };
  }

  schemeLabel(): string {
    const touch =
      run.input.scheme === "touch" ||
      (services.layout.touch && !this.controls.devices.has("mouse+keys"));
    if (!touch) {
      return "KEYS STEER, CLICK AIMS";
    }
    const v = playVariant(services.save.data.settings);
    return `TOUCH: ${steerMode(v).toUpperCase()}${v.retap ? " + LIFT-TAP" : ""}`;
  }

  private charge(): DashCharge {
    const sim = this.host.sim();
    const p = sim.player;
    const cd = sim.stats.lungeCooldown;
    return {
      charges: p.lungeCharges,
      max: sim.stats.lungeCharges,
      lungeT: p.lungeActive > 0 ? p.lungeActive : -1,
      rechargeT: Math.max(0, cd - p.lungeCd),
      recharge: cd,
    };
  }

  private stepDrag(dt: number): void {
    const drag = this.drag;
    if (!drag) {
      return;
    }
    const i = run.input;
    const p = this.host.sim().player;
    const L = services.layout;
    const lunging = p.lungeActive > 0;
    const carry = lunging || this.lunged;
    this.lunged = lunging;
    this.dragMove = drag.update(dt, {
      active: !this.host.blocked() && i.scheme === "touch" && i.stickActive,
      fingerX: i.stickX,
      fingerY: i.stickY,
      dpr: L.dpr,
      cssPerWorld: this.host.zoom() / L.dpr,
      playerX: p.x,
      playerY: p.y,
      carry,
      toWorld: screenToWorld,
    });
    if (drag.active) {
      i.moveX = this.dragMove.x;
      i.moveY = this.dragMove.y;
    }
  }
}
