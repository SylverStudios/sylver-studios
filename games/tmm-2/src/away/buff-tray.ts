import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import type { GameState } from "../economy/economy.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import type { Tips } from "../ui/tips.ts";
import { BUFFS, isGood, running } from "./buffs.ts";
import type { Running } from "./buffs.ts";
import { buffTip } from "./words.ts";

const SIDE = 28;
const LARGE = 34;
const STEP = 34;
/** As many as can be asked about at once. */
const MOST = 6;
/** The last seconds of it blink. */
const ENDS = 10;

interface Medallion {
  root: Phaser.GameObjects.Container;
  plate: Phaser.GameObjects.Graphics;
  icon: Phaser.GameObjects.Image;
}

/** Its picture on a plate. What helps him is green and points up, what does not is red and points down. */
export function medallion(
  scene: Phaser.Scene,
  frame: number,
  good: boolean,
  large = false,
): Medallion {
  const plate = scene.add.graphics();
  const icon = scene.add.image(0, 0, large ? "buffs" : "buffs-small", frame);
  const root = scene.add.container(0, 0, [plate, icon]);
  face(plate, large ? LARGE : SIDE, good, 1);
  return { root, plate, icon };
}

/** The rim is how much of it is left, and runs out clockwise from the top. */
function face(plate: Phaser.GameObjects.Graphics, side: number, good: boolean, left: number): void {
  const half = side / 2;
  const lit = good ? 0x3c_c8_4a : 0xf0_3a_2c;
  plate
    .clear()
    .fillStyle(PALETTE.ink)
    .fillRect(-half - 1, -half, side + 2, side)
    .fillRect(-half, -half - 1, side, side + 2)
    .fillStyle(0x6a_5a_54)
    .fillRect(-half, -half, side, side);
  const round = side * 4;
  plate.fillStyle(lit);
  for (let i = 0; i < Math.round(left * round); i++) {
    const at = (i + half) % round;
    const [edge, along] = [Math.floor(at / side), at % side];
    const [x, y] = [
      [along, 0],
      [side - 2, along],
      [side - 1 - along, side - 2],
      [0, side - 1 - along],
    ][edge]!;
    plate.fillRect(-half + x!, -half + y!, edge % 2 === 0 ? 1 : 2, edge % 2 === 0 ? 2 : 1);
  }
  plate
    .fillStyle(good ? 0xe6_f6_dc : 0xfb_e2_da)
    .fillRect(-half + 2, -half + 2, side - 4, side - 4)
    .fillStyle(PALETTE.ink);
  for (let i = 0; i < 4; i++) {
    const y = good ? -half - 4 + i : half + 3 - i;
    plate.fillRect(-i - 1, y, i * 2 + 2, 1);
  }
  plate.fillStyle(lit);
  for (let i = 0; i < 3; i++) {
    const y = good ? -half - 2 + i : half + 1 - i;
    plate.fillRect(-i - 1, y, i * 2 + 2, 1);
  }
}

/** Whatever his decisions have left him with, beside his head for as long as it lasts. */
export class Tray {
  private readonly scene: Phaser.Scene;
  private readonly shown = new Map<
    string,
    Medallion & {
      time: Phaser.GameObjects.BitmapText;
      from: { x: number; y: number } | null;
      ms: number;
    }
  >();
  private list: ReadonlyArray<Running> = [];
  private at = { x: 0, y: 0 };

  constructor(scene: Phaser.Scene, tips: Tips, now: () => GameState) {
    this.scene = scene;
    for (let i = 0; i < MOST; i++) {
      tips.add({
        bounds: () => this.boundsOf(i),
        tip: () => buffTip(now(), this.list[i]!),
        clickToAsk: true,
      });
    }
  }

  place({ x, y, width }: Rect): void {
    this.at = { x: Math.round(x + width - SIDE / 2 - 1), y: y + SIDE / 2 + 4 };
  }

  private boundsOf(i: number): Rect | null {
    return this.list[i]
      ? { x: this.at.x - SIDE / 2, y: this.at.y + i * STEP - SIDE / 2, width: SIDE, height: SIDE }
      : null;
  }

  /** `from` is where a new one flies in from: the card that gave it. */
  update(deltaMs: number, state: GameState, from: { x: number; y: number }, calm: boolean): void {
    this.list = running(state);
    const keys = new Set(this.list.map(({ key }) => key));
    for (const [key, { root }] of this.shown) {
      if (!keys.has(key)) {
        root.destroy();
        this.shown.delete(key);
      }
    }
    this.list.forEach(({ key, buff, left, seconds }, i) => {
      let each = this.shown.get(key);
      if (!each) {
        const made = medallion(this.scene, BUFFS.indexOf(buff), isGood(buff));
        const time = this.scene.add.bitmapText(0, SIDE / 2 - 1, "label", "").setOrigin(0.5);
        // A finger on it is not a finger on him.
        const zone = this.scene.add.zone(0, 0, SIDE, SIDE + 6).setInteractive();
        made.root.add([time, zone]).setDepth(DEPTH.words - 1);
        each = { ...made, time, from: calm || left < seconds - 1 ? null : from, ms: 0 };
        this.shown.set(key, each);
      }
      each.ms += deltaMs;
      const t = each.from ? Math.min(1, each.ms / 450) : 1;
      const eased = 1 - (1 - t) ** 3;
      const y = this.at.y + i * STEP;
      const start = each.from ?? { x: this.at.x, y };
      each.root
        .setPosition(
          Math.round(start.x + (this.at.x - start.x) * eased),
          Math.round(start.y + (y - start.y) * eased),
        )
        .setScale(t < 1 ? 2 - eased : 1)
        .setAlpha(left < ENDS && Math.floor(left * 3) % 2 === 1 ? 0.6 : 1);
      face(each.plate, SIDE, isGood(buff), Math.min(1, left / seconds));
      each.time.setText(String(Math.ceil(left)));
    });
  }
}
