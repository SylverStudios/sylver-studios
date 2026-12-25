import { colonyFocus } from "../../sim/colony.ts";
import { belowBand, frameBoss, keepInBox } from "../../sim/camera/frame.ts";
import type { BandBias, HeldKeep } from "../../sim/camera/frame.ts";
import { CAMERA_LEAD } from "../../sim/camera/reaction.ts";
import { lerp } from "../../sim/math.ts";
import { viewSpan } from "../../sim/stages.ts";
import type { StageDef } from "../../sim/types.ts";
import { services, shakeScale } from "../services.ts";

export interface CameraTarget {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export class CameraDirector {
  x = 0;
  y = 0;
  zoom = 4;
  private punch = 0;
  private kick = 0;
  private trauma = 0;
  private time = 0;
  shakeX = 0;
  shakeY = 0;
  overrideZoom: number | null = null;
  overrideX: number | null = null;
  overrideY: number | null = null;
  overrideBlend = 0;
  frame: { x: number; y: number; r: number } | null = null;
  fixedShort: number | null = null;
  duel: { ox: number; oy: number; k: number; x?: number; y?: number; keep?: HeldKeep } | null =
    null;
  keep: HeldKeep | null = null;
  band: BandBias | null = null;
  viewFloor: StageDef["viewFloor"];

  baseZoom(r: number, progress: number): number {
    const short = Math.min(services.layout.w, services.layout.h);
    return short / (r * viewSpan(progress, this.viewFloor));
  }

  snapTo(t: CameraTarget, progress: number): void {
    this.x = t.x;
    this.y = t.y;
    this.zoom = this.baseZoom(t.r, progress);
  }

  addPunch(v: number): void {
    this.punch = Math.min(0.08, this.punch + v);
  }

  addKick(v: number): void {
    this.kick = Math.min(0.12, this.kick + v);
  }

  addTrauma(v: number): void {
    this.trauma = Math.min(1, this.trauma + v * shakeScale());
  }

  update(dt: number, t: CameraTarget, progress: number): void {
    this.time += dt;
    let zoomTarget = this.baseZoom(t.r, progress);
    const lead = CAMERA_LEAD;
    let tx = t.x + t.vx * lead;
    let ty = t.y + t.vy * lead;
    if (this.frame && this.fixedShort !== null) {
      const { w, h } = services.layout;
      zoomTarget = Math.min(w, h) / this.fixedShort;
      const k = colonyFocus(t.x, t.y, this.frame.x, this.frame.y, this.frame.r, this.fixedShort);
      tx = lerp(tx, this.frame.x, k);
      ty = lerp(ty, this.frame.y, k);
    } else if (this.frame) {
      const { w, h } = services.layout;
      const f = frameBoss(t.x, t.y, tx, ty, zoomTarget, w, h, this.frame);
      zoomTarget = f.zoom;
      tx = f.x;
      ty = f.y;
    }
    if (this.duel && this.frame) {
      zoomTarget = this.baseZoom(t.r, progress) * this.duel.k;
      tx = this.duel.x ?? t.x + t.vx * lead + this.duel.ox;
      ty = this.duel.y ?? t.y + t.vy * lead + this.duel.oy;
    }
    if (this.band && this.frame && this.duel?.x === undefined) {
      const { w, h } = services.layout;
      ty = belowBand(tx, ty, w / zoomTarget, h / zoomTarget, this.band, t.y, t.r).y;
    }
    if (this.overrideBlend > 0 && this.duel?.x === undefined) {
      zoomTarget = lerp(zoomTarget, this.overrideZoom ?? zoomTarget, this.overrideBlend);
      tx = lerp(tx, this.overrideX ?? tx, this.overrideBlend);
      ty = lerp(ty, this.overrideY ?? ty, this.overrideBlend);
    }
    const posRate = this.overrideBlend > 0 ? 4 : 7;
    const kx = 1 - Math.exp(-posRate * dt);
    this.x += (tx - this.x) * kx;
    this.y += (ty - this.y) * kx;
    const zk = 1 - Math.exp(-(this.overrideBlend > 0 ? 3 : 2.4) * dt);
    this.zoom = Math.exp(Math.log(this.zoom) + (Math.log(zoomTarget) - Math.log(this.zoom)) * zk);
    const keep = this.frame ? (this.duel?.keep ?? this.keep ?? undefined) : undefined;
    if (keep) {
      const { w, h } = services.layout;
      const vw = w / this.effectiveZoom;
      const vh = h / this.effectiveZoom;
      const at = keepInBox(this.x, this.y, vw, vh, keep.box, t.x, t.y, t.r + keep.pad * vw);
      this.x = at.x;
      this.y = at.y;
    }
    this.punch *= Math.exp(-9 * dt);
    this.kick *= Math.exp(-5 * dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const shake = this.trauma * this.trauma;
    const amp = shake * Math.min(services.layout.w, services.layout.h) * 0.022;
    this.shakeX = (Math.sin(this.time * 63.1) + Math.sin(this.time * 37.7) * 0.6) * amp;
    this.shakeY = (Math.cos(this.time * 57.3) + Math.sin(this.time * 41.9) * 0.6) * amp;
  }

  get effectiveZoom(): number {
    return this.zoom * (1 + this.punch - this.kick);
  }
}
