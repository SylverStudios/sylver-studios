import type Phaser from "phaser";
import type { AudioDirector } from "../audio/director.ts";
import { person, TRANSITION } from "../economy/cabinet.ts";
import { shortMoney } from "../economy/format.ts";
import { PALETTE } from "../art/art.ts";
import type { Juice, Point } from "../juice/juice.ts";
import type { Banner } from "./banner.ts";
import type { Cabinet } from "./cabinet.ts";
import type { Trump } from "./trump.ts";
import type { Verdict } from "./verdict.ts";

interface Parts {
  scene: Phaser.Scene;
  audio: AudioDirector;
  juice: Juice;
  banner: Banner;
  verdict: Verdict;
  cabinet: Cabinet;
  trump: Trump;
  /** Which bill or coin the money is, and where it goes. */
  money: () => { frame: number; till: Point };
}

/** The ways to leave that are not being fired out of a cannon. Each has a show of its own. */
export class Exits {
  private readonly parts: Parts;

  constructor(parts: Parts) {
    this.parts = parts;
  }

  /** The second-term way: a compliment, and a title nobody has heard of. */
  promote(id: string, seat: number, paid: number): void {
    const { audio, juice, banner, cabinet, trump, money } = this.parts;
    const def = person(id);
    const { x, y } = cabinet.head(id);
    const { frame, till } = money();
    cabinet.promote(id, seat);
    audio.duck(3000);
    audio.play("cabinet/medal", 0.8);
    banner.show("PROMOTED!", `${def.promotion}. ${def.fired}`);
    juice.flash(0xff_f2_b0, 0.6, 420);
    juice.ring(x, y, 110);
    juice.burst(x, y, { frame, count: 30, power: 1.1, spread: 1.4, target: till });
    juice.words(Math.max(x, 76), y - 24, `+${shortMoney(paid)}`, {
      tint: PALETTE.green,
      scale: 1.4,
      ms: 1900,
      rise: 16,
    });
    juice.words(Math.max(x, 76), y - 6, `OVER ${TRANSITION.seconds} SECONDS`, {
      font: "label",
      tint: PALETTE.green,
      ms: 1900,
      rise: 16,
    });
    trump.cheer(1800);
    this.remark(id, 2300);
  }

  /** You keep the money. He keeps working. */
  stiff(id: string, paid: number): void {
    const { audio, juice, banner, cabinet, money } = this.parts;
    const { x, y } = cabinet.head(id);
    const { frame, till } = money();
    cabinet.act(id);
    audio.duck(2200);
    audio.play("cabinet/stiffed", 0.9);
    banner.show("STIFFED!", person(id).fired);
    juice.shake(0.4);
    juice.burst(x, y, { frame, count: 40, power: 1.2, spread: 1.4, target: till });
    juice.words(Math.max(x, 76), y - 24, `+${shortMoney(paid)}`, {
      tint: PALETTE.green,
      scale: 1.5,
      ms: 1900,
      rise: 16,
    });
    this.remark(id, 1700);
  }

  /** He goes to jail, so you do not have to. */
  fall(id: string, seat: number): void {
    const { scene, audio, juice, banner, cabinet } = this.parts;
    cabinet.jail(id, seat);
    audio.duck(3000);
    banner.show(...person(id).flipped);
    scene.time.delayedCall(240, () => {
      audio.play("cabinet/cell", 0.9);
      juice.hitPause(140);
      juice.shake(0.9);
      juice.flash(0xb8_c8_e0, 0.5, 300);
    });
    this.remark(id, 1900);
  }

  collapse(id: string, seat: number): void {
    const { audio, banner, cabinet } = this.parts;
    cabinet.collapse(id, seat);
    audio.duck(2200);
    audio.play("cabinet/collapse", 0.8);
    banner.show(...person(id).flipped);
    const def = person(id);
    this.parts.scene.time.delayedCall(1700, () => this.parts.verdict.show(def));
  }

  /** What he says about them, out loud and in writing. */
  remark(id: string, delayMs: number): void {
    const { scene, audio, verdict } = this.parts;
    const def = person(id);
    scene.time.delayedCall(delayMs, () => {
      audio.speak(def.farewell);
      verdict.show(def, def.quote, def.later);
    });
  }
}
