import type Phaser from "phaser";
import { SHEETS } from "../art/art.ts";
import { TELLER } from "../economy/balance.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";

const TRIM = 7;
const STAMP_MS = 150;

interface Booth {
  sprite: Phaser.GameObjects.Image;
  nextMs: number;
  stampMs: number;
}

/** The counter. Shows as many tellers as fit; each stands for a share of the whole staff. */
export class Tellers {
  onStamp: ((at: Point, share: number) => void) | null = null;
  private readonly scene: Phaser.Scene;
  private readonly frame: Phaser.GameObjects.NineSlice;
  private readonly wall: Phaser.GameObjects.TileSprite;
  private readonly counter: Phaser.GameObjects.TileSprite;
  private readonly label: Phaser.GameObjects.BitmapText;
  private readonly booths: Array<Booth> = [];
  private rect: Rect = { x: 0, y: 0, width: 100, height: 50 };
  private staff = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.frame = scene.add
      .nineslice(0, 0, "panel", 0, 100, 50, 8, 8, 8, 8)
      .setOrigin(0)
      .setDepth(DEPTH.panel - 1);
    this.wall = scene.add
      .tileSprite(0, 0, 10, 10, "marble")
      .setOrigin(0)
      .setDepth(DEPTH.panel)
      .setTint(0xb0_a0_a0);
    this.counter = scene.add
      .tileSprite(0, 0, 10, SHEETS.counter.height, "counter")
      .setOrigin(0, 1)
      .setDepth(DEPTH.pins);
    this.label = scene.add.bitmapText(0, 0, "label", "").setOrigin(1, 1).setDepth(DEPTH.hud);
  }

  place(rect: Rect): void {
    this.rect = rect;
    const inner = { width: rect.width - TRIM * 2, height: rect.height - TRIM * 2 };
    this.frame.setPosition(rect.x, rect.y).setSize(rect.width, rect.height);
    this.wall.setPosition(rect.x + TRIM, rect.y + TRIM).setSize(inner.width, inner.height);
    this.counter
      .setPosition(rect.x + TRIM, rect.y + rect.height - TRIM)
      .setSize(inner.width, SHEETS.counter.height);
    this.label.setPosition(rect.x + rect.width - TRIM - 3, rect.y + rect.height - TRIM);
    for (const booth of this.booths.splice(0)) {
      booth.sprite.destroy();
    }
    this.setStaff(this.staff, false);
  }

  setStaff(staff: number, announce: boolean): void {
    this.staff = staff;
    this.label.setText(staff === 0 ? "NOW HIRING" : `${staff} ON STAFF`);
    const room = Math.floor((this.rect.width - TRIM * 2 - 6) / (SHEETS.teller.width + 2));
    while (this.booths.length < Math.min(staff, room)) {
      const sprite = this.scene.add
        .image(this.boothX(this.booths.length), this.boothY, "teller")
        .setOrigin(0.5, 1)
        .setDepth(DEPTH.map);
      this.booths.push({
        sprite,
        nextMs: Math.random() * TELLER.secondsPerClick * 1000,
        stampMs: 0,
      });
      if (announce) {
        sprite.y += 34;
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
    return { x: this.boothX(Math.max(0, this.booths.length - 1)), y: this.boothY - 24 };
  }

  update(deltaMs: number): void {
    for (const booth of this.booths) {
      booth.nextMs -= deltaMs;
      if (booth.nextMs <= 0) {
        booth.nextMs += TELLER.secondsPerClick * 1000;
        booth.stampMs = STAMP_MS;
        this.onStamp?.(
          { x: booth.sprite.x + 8, y: this.boothY - 14 },
          this.staff / this.booths.length,
        );
      }
      booth.stampMs = Math.max(0, booth.stampMs - deltaMs);
      const hit = booth.stampMs / STAMP_MS;
      booth.sprite.setFrame(hit > 0 ? 1 : 0).setScale(1 + hit * 0.12, 1 - hit * 0.12);
    }
  }

  private get boothY(): number {
    return this.rect.y + this.rect.height - TRIM - SHEETS.counter.height + 5;
  }

  private boothX(slot: number): number {
    return this.rect.x + TRIM + 18 + slot * (SHEETS.teller.width + 2);
  }
}
