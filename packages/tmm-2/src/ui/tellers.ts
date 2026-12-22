import type Phaser from "phaser";
import { PALETTE, TELLER_FRAMES } from "../art/art.ts";
import { TELLER } from "../economy/balance.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";

const COUNTER = 20;
const SPACING = 40;
const STAMP_MS = 260;

interface Booth {
  sprite: Phaser.GameObjects.Image;
  nextMs: number;
  stampMs: number;
}

/** The counter. Shows as many tellers as fit; each stands for a share of the whole staff. */
export class Tellers {
  onStamp: ((at: Point, share: number) => void) | null = null;
  private readonly scene: Phaser.Scene;
  private readonly lip: Phaser.GameObjects.TileSprite;
  private readonly counter: Phaser.GameObjects.TileSprite;
  private readonly label: Phaser.GameObjects.BitmapText;
  private readonly booths: Array<Booth> = [];
  private rect: Rect = { x: 0, y: 0, width: 100, height: 50 };
  private staffFrom = 0;
  private staff = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.counter = scene.add
      .tileSprite(0, 0, 10, COUNTER, "marble")
      .setOrigin(0, 1)
      .setDepth(DEPTH.counter);
    this.lip = scene.add.tileSprite(0, 0, 10, 7, "lip").setOrigin(0).setDepth(DEPTH.counter);
    this.label = scene.add
      .bitmapText(0, 0, "label-plain", "")
      .setOrigin(1, 0.5)
      .setTint(PALETTE.crimson)
      .setDepth(DEPTH.hud);
  }

  place(rect: Rect, staffFrom: number): void {
    this.rect = rect;
    this.staffFrom = staffFrom;
    const bottom = rect.y + rect.height;
    this.counter.setPosition(rect.x, bottom).setSize(rect.width, COUNTER);
    this.lip.setPosition(rect.x, bottom - COUNTER - 3).setSize(rect.width, 7);
    this.label.setPosition(rect.x + rect.width - 6, bottom - 8);
    for (const booth of this.booths.splice(0)) {
      booth.sprite.destroy();
    }
    this.setStaff(this.staff, false);
  }

  setStaff(staff: number, announce: boolean): void {
    this.staff = staff;
    this.label.setText(staff === 0 ? "NOW HIRING" : `${staff} ON STAFF`);
    const room = Math.floor((this.rect.x + this.rect.width - this.staffFrom - 16) / SPACING);
    while (this.booths.length < Math.min(staff, room)) {
      const sprite = this.scene.add
        .image(this.boothX(this.booths.length), this.boothY, "teller")
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.tellers);
      this.booths.push({
        sprite,
        nextMs: Math.random() * TELLER.secondsPerClick * 1000,
        stampMs: 0,
      });
      if (announce) {
        sprite.y += 44;
        this.scene.tweens.add({
          targets: sprite,
          y: this.boothY,
          duration: 380,
          ease: "Back.easeOut",
        });
      }
    }
  }

  /** Where the newest hire is standing. */
  get newest(): Point {
    return { x: this.boothX(Math.max(0, this.booths.length - 1)), y: this.boothY - 34 };
  }

  update(deltaMs: number): void {
    for (const booth of this.booths) {
      booth.nextMs -= deltaMs;
      if (booth.nextMs <= 0) {
        booth.nextMs += TELLER.secondsPerClick * 1000;
        booth.stampMs = STAMP_MS;
        this.onStamp?.(
          { x: booth.sprite.x - 14, y: this.boothY - 18 },
          this.staff / this.booths.length,
        );
      }
      booth.stampMs = Math.max(0, booth.stampMs - deltaMs);
      const hit = booth.stampMs / STAMP_MS;
      const { raised, halfway, down } = TELLER_FRAMES;
      booth.sprite
        .setFrame(hit > 0.45 ? down : hit > 0 ? halfway : raised)
        .setScale(1 + hit * 0.06, 1 - hit * 0.08);
    }
  }

  private get boothY(): number {
    return this.rect.y + this.rect.height - COUNTER + 14;
  }

  private boothX(slot: number): number {
    return this.staffFrom + 30 + slot * SPACING;
  }
}
