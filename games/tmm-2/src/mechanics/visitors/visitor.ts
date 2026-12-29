import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import { Spring } from "../../juice/spring.ts";
import { overlap } from "../../layout.ts";
import type { Rect } from "../../layout.ts";
import { boundsOf } from "../../ui/tips.ts";
import { makeBody } from "./body.ts";
import type { Body } from "./body.ts";
import { spotOn } from "./paths.ts";
import type { Ground, Path } from "./paths.ts";
import { RULES } from "./rules.ts";
import { tag } from "./words.ts";

/** Over anything there is to read, and under nothing but the dots of its own label. */
export const VISITOR_DEPTH = DEPTH.crossing;
/** Room for a finger around something small and moving. */
const REACH = 9;
const LEAST = 46;
const BUTTON = 20;

interface Reactions {
  /** `null` is the thing itself, rather than one of its buttons or targets. */
  press: (choice: number | null, pointer: Phaser.Input.Pointer) => void;
  release: () => void;
}

/** One visitor on its way across, with its label, its buttons and everything there is to press. */
export class Visitor {
  readonly id: string;
  private readonly root: Phaser.GameObjects.Container;
  private readonly picture: Phaser.GameObjects.Container;
  private readonly body: Body;
  private readonly label: Phaser.GameObjects.BitmapText;
  private readonly plate: Phaser.GameObjects.Rectangle;
  private readonly hop = new Spring(1, 480, 13);
  private readonly path: Path;
  private readonly calm: () => boolean;
  private turn = 0;

  constructor(
    scene: Phaser.Scene,
    id: string,
    path: Path,
    room: number,
    seed: number,
    calm: () => boolean,
    { press, release }: Reactions,
  ) {
    this.id = id;
    this.path = path;
    this.calm = calm;
    this.body = makeBody(scene, id, room, seed);
    const { pieces, targets, width, height } = this.body;
    this.picture = scene.add.container(0, 0, [...pieces]);
    const below = height / 2 + 9;
    this.plate = scene.add
      .rectangle(0, below, 10, 13, PALETTE.velvet)
      .setStrokeStyle(1, 0xa8_69_0f);
    this.label = scene.add.bitmapText(0, below, "label", "").setOrigin(0.5).setTint(PALETTE.gold);
    this.root = scene.add
      .container(0, 0, [this.picture, this.plate, this.label])
      .setDepth(VISITOR_DEPTH);
    const zone = (x: number, y: number, wide: number, tall: number): Phaser.GameObjects.Zone => {
      const made = scene.add.zone(x, y, wide, tall).setInteractive({ useHandCursor: true });
      this.root.add(made);
      return made;
    };
    const { options } = RULES.get(id)!;
    if (targets) {
      const wide = width / Math.min(targets.length, Math.round(width / 40));
      targets.forEach(({ x, y }, i) => {
        zone(x, y, Math.min(48, wide), 60).on("pointerdown", (pointer: Phaser.Input.Pointer) =>
          press(i, pointer),
        );
      });
    } else if (options) {
      const signs = options.map((text) =>
        scene.add.bitmapText(0, below + 19, "label", text).setOrigin(0.5),
      );
      const widths = signs.map((sign) => Math.max(74, sign.width + 12));
      const whole = widths[0]! + widths[1]! + 4;
      signs.forEach((sign, i) => {
        const x = i === 0 ? (widths[0]! - whole) / 2 : (whole - widths[1]!) / 2;
        const y = below + 19;
        const back = scene.add
          .rectangle(x, y, widths[i], BUTTON - 2, PALETTE.crimson)
          .setStrokeStyle(2, PALETTE.gold);
        this.root.add([back, sign.setX(x)]);
        zone(x, y, widths[i]! + 4, BUTTON + 8)
          .on("pointerdown", (pointer: Phaser.Input.Pointer) => press(i, pointer))
          .on("pointerover", () => back.setFillStyle(0xe8_1c_2a))
          .on("pointerout", () => back.setFillStyle(PALETTE.crimson));
      });
    } else {
      zone(0, 0, Math.max(LEAST, width + REACH * 2), Math.max(LEAST, height + REACH))
        .on("pointerdown", (pointer: Phaser.Input.Pointer) => press(null, pointer))
        .on("pointerup", release)
        .on("pointerout", release);
    }
  }

  get labelBounds(): Rect | null {
    return this.root.visible ? boundsOf(this.label) : null;
  }

  /** All of it, with its label and its buttons. */
  get bounds(): Rect {
    return this.root.getBounds();
  }

  get point(): Point {
    return { x: this.root.x, y: this.root.y };
  }

  /** Where one of its targets is. */
  target(choice: number): Point {
    const { x = 0, y = 0 } = this.body.targets?.[choice] ?? {};
    return { x: this.root.x + x, y: this.root.y + y };
  }

  hit(): void {
    this.hop.kick(6);
  }

  /** While he is asleep it waits in the dark, and out of sight where it would be over `him`. */
  rest(asleep: boolean, him: ReadonlyArray<Rect>): void {
    this.root
      .setDepth(asleep ? DEPTH.shop + 1 : VISITOR_DEPTH)
      .setVisible(!asleep || !him.some((each) => overlap(each, this.bounds)));
  }

  update(deltaMs: number, progress: number, hits: number, taken: number, ground: Ground): void {
    const calm = this.calm();
    this.turn += calm ? 0 : deltaMs / 1000;
    this.body.move?.(progress, hits, this.turn);
    this.body.targets?.forEach(({ pieces }, i) => {
      const gone = (taken & (1 << i)) !== 0;
      pieces.forEach((piece) => piece.setAlpha(gone ? 0.25 : 1));
    });
    const { x, y, angle } = spotOn(this.path, progress, ground, this.body, calm);
    this.root.setPosition(Math.round(x), Math.round(y));
    if (calm) {
      this.root.setAlpha(Math.min(1, progress * 25, (1 - progress) * 25));
    }
    this.picture.setAngle(angle).setScale(this.hop.update(deltaMs));
    const text = tag(this.id, progress, hits);
    if (this.label.text !== text) {
      this.label.setText(text);
      this.plate.setSize(this.label.width + 10, 13).setOrigin(0.5);
    }
  }

  destroy(): void {
    this.root.destroy();
  }
}
