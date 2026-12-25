import type Phaser from "phaser";
import type { AudioDirector } from "../audio/director.ts";
import { person } from "../economy/cabinet.ts";
import type { Leaving } from "../economy/cabinet.ts";
import type { Juice } from "../juice/juice.ts";
import { PALETTE } from "../art/art.ts";
import type { Banner } from "./banner.ts";
import type { Lineup } from "./lineup.ts";

interface Parts {
  scene: Phaser.Scene;
  audio: AudioDirector;
  juice: Juice;
  banner: Banner;
  lineup: Lineup;
}

/** The ways to leave that are not being fired out of a cannon. None of them pays anything. */
export class Exits {
  private readonly parts: Parts;

  constructor(parts: Parts) {
    this.parts = parts;
  }

  /** He waited too long, or they are family. If this is the era in which they really left, they go the way they did. */
  leave(id: string, really: Leaving | undefined): void {
    const { scene, audio, juice, banner, lineup } = this.parts;
    const { how = "walk", news } = really ?? {};
    const { x, y } = lineup.head(id);
    lineup.leave(id, how);
    audio.duck(2600);
    banner.show(news?.[0] ?? `${person(id).first.toUpperCase()} WALKED OUT`);
    if (!person(id).family) {
      juice.words(Math.max(x, 60), y - 18, "TOO SLOW! $0", {
        font: "label",
        tint: PALETTE.red,
        ms: 1800,
        rise: 16,
      });
    }
    if (how === "jail") {
      scene.time.delayedCall(240, () => {
        audio.play("cabinet/cell", 0.9);
        juice.hitPause(140);
        juice.shake(0.9);
        juice.flash(0xb8_c8_e0, 0.5, 300);
      });
    } else {
      audio.play(how === "sink" ? "cabinet/collapse" : "flip", 0.7);
      juice.shake(0.4);
    }
    this.remark(id, 1900);
  }

  /** What he says about them out loud, if he ever said anything about them. */
  remark(id: string, delayMs: number): void {
    const { scene, audio } = this.parts;
    const { farewell } = person(id);
    if (farewell) {
      scene.time.delayedCall(delayMs, () => audio.speak(farewell));
    }
  }
}
