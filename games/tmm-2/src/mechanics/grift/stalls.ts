import type Phaser from "phaser";
import { FRAME, PALETTE } from "../../art/art.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";
import { STALLS } from "./model.ts";

const SIZE = 26;
const TALL = 32;
/** Below this it is dying, and looks it. */
const DYING = 0.3;

export interface Stall {
  id: string;
  /** From 1 at the launch to 0. */
  hype: number;
}

/** What he is selling now, on the corner of the map, with how long anyone will go on buying it. */
export class Stalls {
  private readonly slots: ReadonlyArray<Phaser.GameObjects.Image>;
  private readonly plates: Phaser.GameObjects.Graphics;
  private corner: Point = { x: 0, y: 0 };
  private shown: ReadonlyArray<string | null> = Array.from({ length: STALLS }, () => null);
  private time = 0;

  constructor(scene: Phaser.Scene) {
    this.plates = scene.add.graphics().setDepth(DEPTH.pins + 0.85);
    this.slots = this.shown.map(() =>
      scene.add
        .image(0, 0, "grift/ties-small")
        .setDepth(DEPTH.pins + 0.9)
        .setVisible(false),
    );
  }

  place({ x, y }: Rect): void {
    this.corner = { x: x + FRAME.border + 3, y: y + FRAME.border + 3 };
  }

  /** The middle of the stall that sells this, or of the first one. */
  spot(id: string): Point {
    const { x, y } = this.box(Math.max(0, this.shown.indexOf(id)));
    return { x: x + SIZE / 2, y: y + SIZE / 2 };
  }

  bounds(slot: number): Rect | null {
    return this.shown[slot] ? this.box(slot) : null;
  }

  at(slot: number): string | null {
    return this.shown[slot] ?? null;
  }

  /** Each keeps its place until it is gone, so nothing jumps along when another collapses. */
  update(deltaMs: number, stalls: ReadonlyArray<Stall>, calm: boolean): void {
    this.time += deltaMs;
    const kept = this.shown.map((id) => (stalls.some((stall) => stall.id === id) ? id : null));
    for (const { id } of stalls) {
      if (!kept.includes(id)) {
        kept[kept.indexOf(null)] = id;
      }
    }
    this.shown = kept;
    this.plates.clear();
    this.slots.forEach((image, slot) => {
      const stall = stalls.find(({ id }) => id === kept[slot]);
      image.setVisible(stall !== undefined);
      if (!stall) {
        return;
      }
      const { x, y } = this.box(slot);
      const dying = stall.hype < DYING;
      const shiver = dying && !calm ? Math.round(Math.sin(this.time * 0.06)) : 0;
      image
        .setTexture(`grift/${stall.id}-small`)
        .setPosition(x + SIZE / 2 + shiver, y + SIZE / 2)
        .setTint(dying ? 0xd0_a0_98 : 0xff_ff_ff);
      const colour = dying ? PALETTE.red : PALETTE.green;
      this.plates
        .fillStyle(PALETTE.ink)
        .fillRect(x, y, SIZE, TALL)
        .fillStyle(dying ? 0x8a_53_10 : 0xe8_b4_3a)
        .fillRect(x + 1, y + 1, SIZE - 2, TALL - 2)
        .fillStyle(PALETTE.velvet)
        .fillRect(x + 2, y + 2, SIZE - 4, SIZE - 3)
        .fillStyle(PALETTE.ink)
        .fillRect(x + 2, y + SIZE, SIZE - 4, 4)
        .fillStyle(colour)
        .fillRect(x + 3, y + SIZE + 1, Math.max(1, (SIZE - 6) * stall.hype), 2);
    });
  }

  private box(slot: number): Rect {
    return { x: this.corner.x + slot * (SIZE + 1), y: this.corner.y, width: SIZE, height: TALL };
  }
}
