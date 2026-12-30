import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import { isAsleep } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import type { Layout, Rect } from "../../layout.ts";
import { phoneSpot } from "../posting/spot.ts";
import type { Tips } from "../../ui/tips.ts";
import type { Trump } from "../../ui/trump.ts";
import { frameOf, isGood, PLACES, POSTED, running } from "./buffs.ts";
import type { Running } from "./buffs.ts";
import { buffTip } from "./words.ts";

/** Its picture, how wide it is with that, and how far apart they stand with the seconds under each. */
interface Size {
  sheet: string;
  side: number;
  step: number;
  /** Where the seconds go, from the middle of it. */
  time: number;
}
/** On a card, beside him, and beside him where there is less room or there are more of them. */
export const CARD: Size = { sheet: "buffs", side: 34, step: 0, time: 0 };
export const LARGE: Size = { sheet: "buffs-small", side: 28, step: 36, time: 13 };
const SMALL: Size = { sheet: "buffs-tiny", side: 18, step: 28, time: 13 };
/** The seconds are over the foot of each. */
const TIGHT: Size = { sheet: "buffs-tiny", side: 18, step: 21, time: 7 };
/** The last seconds of it blink, or the last quarter of one that is short. */
const ENDS = { most: 10, share: 0.25 };

interface Medallion {
  root: Phaser.GameObjects.Container;
  plate: Phaser.GameObjects.Graphics;
}

/** Its picture on a plate. What helps him is green and points up, what does not is red and points down. */
export function medallion(
  scene: Phaser.Scene,
  frame: number,
  good: boolean,
  { sheet, side }: Size = CARD,
): Medallion {
  const plate = scene.add.graphics();
  const icon = scene.add.image(0, 0, sheet, frame);
  const root = scene.add.container(0, 0, [plate, icon]);
  face(plate, side, good, 1);
  return { root, plate };
}

/** The rim is how much of it is left, and runs out clockwise from the top. */
function face(plate: Phaser.GameObjects.Graphics, side: number, good: boolean, left: number): void {
  const half = side / 2;
  const lit = good ? 0x3c_c8_4a : 0xf0_3a_2c;
  const thick = side > SMALL.side ? 2 : 1;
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
      [side - thick, along],
      [side - 1 - along, side - thick],
      [0, side - 1 - along],
    ][edge]!;
    const flat = edge % 2 === 0;
    plate.fillRect(-half + x!, -half + y!, flat ? 1 : thick, flat ? thick : 1);
  }
  plate
    .fillStyle(good ? 0xe6_f6_dc : 0xfb_e2_da)
    .fillRect(-half + thick, -half + thick, side - thick * 2, side - thick * 2);
  if (thick === 1) {
    return;
  }
  plate.fillStyle(PALETTE.ink);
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

/**
 * The middles of up to `PLACES` of one size, clear of his face and hands: down the side of him that has room,
 * and then down the other. `within` is the part of the screen that is his. While he has his phone they
 * are on the other side of him first, and only under it on that one.
 */
function spots(
  { side, step, time }: Size,
  within: Rect,
  him: Pick<Trump, "face" | "grasp" | "open">,
  phone: Rect | null,
): ReadonlyArray<Point> {
  const { face, grasp, open } = him;
  const air = side / 2 + (side > SMALL.side ? 5 : 2);
  const left = {
    from: within.x,
    to: face.x,
    top: phone ? phone.y + phone.height + air : within.y + air,
  };
  const right = {
    from: face.x + face.width,
    to: within.x + within.width + (phone && open < 0 ? LEDGE : 0),
    top: within.y + air,
  };
  return (open > 0 || phone ? [right, left] : [left, right])
    .filter(({ from, to }) => to - from >= side + 1)
    .flatMap(({ from, to, top }) =>
      Array.from(
        { length: Math.max(0, Math.floor((grasp.y - top - time - LABEL) / step) + 1) },
        (_, i) => ({ x: Math.round((from + to) / 2), y: Math.round(top + i * step) }),
      ),
    )
    .slice(0, PLACES);
}
/** How far over the edge of the table one may be. */
const LEDGE = 4;
/** Half of the height of the seconds. */
const LABEL = 4;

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
  private size = LARGE;
  private table: Rect = { x: 0, y: 0, width: 0, height: 0 };
  /** The table is over him, as on a phone. */
  private over = false;
  private within: Rect = this.table;
  private him: Trump | null = null;
  private hasPhone = false;
  private places: ReadonlyArray<{ size: Size; spots: ReadonlyArray<Point> }> = [];

  constructor(scene: Phaser.Scene, tips: Tips, now: () => GameState) {
    this.scene = scene;
    for (let i = 0; i < PLACES; i++) {
      tips.add({
        bounds: () => this.boundsOf(i),
        tip: () => buffTip(now(), this.list[i]!),
        put: (size) => this.beside(size),
        clickToAsk: true,
      });
    }
  }

  place({ trump, map }: Layout, him: Trump): void {
    this.table = map;
    this.over = map.y + map.height <= trump.y;
    this.within = trump;
    this.him = him;
    this.arrange();
  }

  private arrange(): void {
    const { within, him } = this;
    if (him) {
      const phone = this.hasPhone ? phoneSpot(within, him) : null;
      this.places = [LARGE, SMALL, TIGHT].map((size) => ({
        size,
        spots: spots(size, within, him, phone),
      }));
      this.clear();
    }
  }

  /** What one says goes on the table, in the corner by him, clear of him, his cronies and the nameplate. */
  private beside({ width, height }: { width: number; height: number }): Point {
    const { table } = this;
    return this.over
      ? {
          x: table.x + table.width - width - 2,
          y: Math.max(table.y + 3, table.y + table.height - height - 3),
        }
      : { x: table.x + 5, y: table.y + 5 };
  }

  private clear(): void {
    this.shown.forEach(({ root }) => root.destroy());
    this.shown.clear();
  }

  /** As large as there is room for with so many of them. */
  private get spots(): ReadonlyArray<Point> {
    const fits =
      this.places.find(({ spots: all }) => all.length >= this.list.length) ?? this.places.at(-1);
    if (fits && fits.size !== this.size) {
      this.size = fits.size;
      this.clear();
    }
    return fits?.spots ?? [];
  }

  private boundsOf(i: number): Rect | null {
    const { side } = this.size;
    const spot = this.list[i] && this.spots[i];
    return spot && this.shown.get(this.list[i]!.key)?.root.visible
      ? { x: spot.x - side / 2, y: spot.y - side / 2, width: side, height: side }
      : null;
  }

  /** `from` is where a new one flies in from: the card that gave it, or the post. */
  update(
    deltaMs: number,
    state: GameState,
    { card, post, phone }: { card: Point; post: Point; phone: boolean },
    calm: boolean,
  ): void {
    this.list = running(state);
    if (phone !== this.hasPhone) {
      this.hasPhone = phone;
      this.arrange();
    }
    const { spots: all, size } = this;
    const keys = new Set(this.list.map(({ key }) => key));
    for (const [key, { root }] of this.shown) {
      if (!keys.has(key)) {
        root.destroy();
        this.shown.delete(key);
      }
    }
    this.list.forEach(({ key, buff, left, seconds }, i) => {
      const spot = all[i];
      if (!spot) {
        return;
      }
      let each = this.shown.get(key);
      if (!each) {
        const made = medallion(this.scene, frameOf(buff), isGood(buff), size);
        const time = this.scene.add.bitmapText(0, size.time, "label", "").setOrigin(0.5);
        // A finger on it is not a finger on him.
        const zone = this.scene.add.zone(0, 3, size.side + 2, size.step - 1).setInteractive();
        made.root.add([time, zone]).setDepth(DEPTH.words - 1);
        const from = key === POSTED ? post : card;
        each = { ...made, time, from: calm || left < seconds - 1 ? null : from, ms: 0 };
        this.shown.set(key, each);
      }
      each.ms += deltaMs;
      const t = each.from ? Math.min(1, each.ms / 450) : 1;
      const eased = 1 - (1 - t) ** 3;
      const start = each.from ?? spot;
      each.root
        .setPosition(
          Math.round(start.x + (spot.x - start.x) * eased),
          Math.round(start.y + (spot.y - start.y) * eased),
        )
        // Nothing runs out while he is asleep, and his head may lie where these are.
        .setVisible(!isAsleep(state))
        .setScale(t < 1 ? 2 - eased : 1)
        .setAlpha(
          left < Math.min(ENDS.most, seconds * ENDS.share) && Math.floor(left * 3) % 2 === 1
            ? 0.6
            : 1,
        );
      face(each.plate, size.side, isGood(buff), Math.min(1, left / seconds));
      each.time.setText(String(Math.ceil(left)));
    });
  }
}
