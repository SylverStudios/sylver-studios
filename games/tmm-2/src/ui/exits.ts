import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import type { AudioDirector } from "../audio/director.ts";
import { exitOf, person, TRANSITION } from "../economy/cronies.ts";
import type { Leaving } from "../economy/cronies.ts";
import { tightMoney } from "../economy/format.ts";
import type { Juice, Point } from "../juice/juice.ts";
import type { Banner } from "./banner.ts";
import type { Lineup, Way } from "./lineup.ts";
import type { Trump } from "./trump.ts";

interface Parts {
  scene: Phaser.Scene;
  audio: AudioDirector;
  juice: Juice;
  banner: Banner;
  lineup: Lineup;
  trump: Trump;
  /** Which bill or coin the money is, and where it goes. */
  money: () => { frame: number; till: Point };
}

/** The ways to leave that are not being fired out of a cannon. */
export class Exits {
  private readonly parts: Parts;

  constructor(parts: Parts) {
    this.parts = parts;
  }

  /** A compliment, and a title nobody has heard of. */
  promote(id: string, paid: number, first: boolean): void {
    const { audio, juice, banner, lineup, trump, money } = this.parts;
    const { x, y } = lineup.head(id);
    const { frame, till } = money();
    lineup.promote(id);
    audio.duck(3000);
    audio.play("cronies/medal", 0.8);
    banner.show("PROMOTED!");
    juice.flash(0xff_f2_b0, 0.6, 420);
    juice.ring(x, y, 110);
    juice.burst(x, y, { frame, count: 30, power: 1.1, spread: 1.4, target: till });
    // Beside him, for he goes straight up.
    const beside = x + (x > this.parts.scene.scale.width / 2 ? -76 : 76);
    this.pays(beside, y, paid, 1.4);
    juice.words(beside, y - 6, `OVER ${TRANSITION.seconds} SECONDS`, {
      font: "label",
      tint: PALETTE.green,
      ms: 1900,
      rise: 16,
    });
    trump.cheer(1800);
    this.remark(id, 2300, first);
  }

  /** You keep the money. He keeps working. */
  stiff(id: string, paid: number, first: boolean): void {
    const { audio, juice, banner, lineup, money } = this.parts;
    const { x, y } = lineup.head(id);
    const { frame, till } = money();
    lineup.act(id);
    audio.duck(2200);
    audio.play("cronies/stiffed", 0.9);
    banner.show("STIFFED!");
    juice.shake(0.4);
    juice.burst(x, y, { frame, count: 40, power: 1.2, spread: 1.4, target: till });
    this.pays(x, y, paid, 1.5);
    this.remark(id, 1700, first);
  }

  private pays(x: number, y: number, paid: number, scale: number): void {
    this.parts.juice.words(Math.max(x, 76), y - 24, `+${tightMoney(paid)}`, {
      tint: PALETTE.green,
      scale,
      ms: 1900,
      rise: 16,
    });
  }

  /** He waited too long. If this is the first time they go in the era in which they really left, they go the way they did. */
  leave(id: string, really: Leaving | undefined, cost: number, first: boolean): void {
    const { scene, audio, juice, banner, lineup, money } = this.parts;
    const name = person(id).first.toUpperCase();
    const exit = exitOf(person(id));
    const way: Way =
      exit === "fall" || really?.how === "jail" ? "jail" : exit === "stiffed" ? "sink" : "flip";
    const news = exit === "fall" ? "TOOK THE FALL" : exit === "stiffed" ? "COLLAPSED" : "FLIPPED!";
    lineup.leave(id, way);
    audio.duck(3000);
    banner.show(really?.news[0] ?? `${name} ${news}`);
    if (way === "jail") {
      scene.time.delayedCall(240, () => {
        audio.play("cronies/cell", 0.9);
        juice.hitPause(140);
        juice.shake(0.9);
        juice.flash(0xb8_c8_e0, 0.5, 300);
      });
    } else {
      audio.play(way === "sink" ? "cronies/collapse" : "flip", 0.9);
      juice.shake(way === "sink" ? 0.4 : 0.9);
    }
    if (cost > 0) {
      const { frame, till } = money();
      juice.flash(0xff_ff_ff, 0.8, 380);
      juice.burst(till.x, till.y, { frame, count: 34, power: 1.2, spread: 2.4 });
      // Under the shout, over the place they had.
      const shout = banner.bounds;
      const at = {
        x: Math.max(lineup.head(id).x, 76),
        y: shout ? shout.y + shout.height + 18 : till.y + 34,
      };
      juice.words(at.x, at.y, `-${tightMoney(cost)}`, {
        tint: PALETTE.red,
        scale: 1.6,
        ms: 2600,
        rise: 0,
      });
    }
    this.remark(id, 1900, first);
  }

  /** What he says about them out loud the first time they go, if he ever said anything about them. */
  remark(id: string, delayMs: number, first: boolean): void {
    const { scene, audio } = this.parts;
    const { farewell } = person(id);
    if (farewell && first) {
      scene.time.delayedCall(delayMs, () => audio.speak(farewell));
    }
  }
}
