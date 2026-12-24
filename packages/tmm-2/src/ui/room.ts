import type Phaser from "phaser";
import { roomKey } from "../art/art.ts";
import { wallpaper } from "../art/drawn.ts";
import { look, tableKey } from "../art/looks.ts";
import type { LookId } from "../art/looks.ts";
import type { EraId } from "../economy/eras.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Layout } from "../layout.ts";
import { middleOf, TABLE } from "./tilt.ts";

/** Half as wide as the picture of a room. */
const HALF = 160;
/** It reaches past the screen, which shakes. */
const BLEED = 20;

/**
 * The room he is in, and the table in it. What lies on the table looks after itself. The room's middle is behind the table, so that what it is known by shows on both sides
 * of it. On a phone the table is under him, and the room starts again behind it.
 */
export class Room {
  private readonly scene: Phaser.Scene;
  private readonly wall: Phaser.GameObjects.TileSprite;
  private readonly low: Phaser.GameObjects.TileSprite;
  private readonly table: Phaser.GameObjects.Image;
  private dressed: LookId;
  private spots: Layout | null = null;

  constructor(scene: Phaser.Scene, era: EraId, id: LookId) {
    this.scene = scene;
    this.dressed = id;
    const hang = (depth: number) =>
      scene.add
        .tileSprite(-BLEED, -BLEED, 10, 10, wallpaper(roomKey(era)))
        .setOrigin(0)
        .setDepth(depth);
    this.wall = hang(DEPTH.backdrop);
    this.low = hang(DEPTH.backdrop + 0.1);
    this.table = scene.add.image(0, 0, tableKey(id)).setOrigin(0.5, 0).setDepth(DEPTH.panel);
    this.dress(era, id);
  }

  dress(era: EraId, id: LookId): void {
    this.dressed = id;
    this.table.setTexture(tableKey(id));
    for (const part of [this.wall, this.low]) {
      part.setTexture(wallpaper(roomKey(era))).setTint(look(id).room.tint);
    }
    if (this.spots) {
      this.place(this.spots);
    }
  }

  place(spots: Layout): void {
    this.spots = spots;
    const { width, height } = this.scene.scale;
    const { map, era } = spots;
    const { top, low } = look(this.dressed).room;
    const land = middleOf(map);
    this.table.setPosition(land.x, land.y - TABLE.land.top);
    const upright = height > width;
    const middle = Math.round(upright ? width / 2 : map.x + map.width / 2);
    const across = HALF - middle - BLEED;
    this.wall
      .setSize(width + BLEED * 2, height + BLEED * 2)
      .setTilePosition(across, (upright ? 0 : top) - BLEED);
    this.low
      .setVisible(upright)
      .setPosition(-BLEED, era.y)
      .setSize(width + BLEED * 2, height + BLEED - era.y)
      .setTilePosition(across, low);
  }
}
