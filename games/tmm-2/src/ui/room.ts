import type Phaser from "phaser";
import { roomKey } from "../art/art.ts";
import { wallpaper } from "../art/drawn.ts";
import { look, tableKey } from "../art/looks.ts";
import { CEILING, floorLine, hang, partKey, settle } from "../art/rooms.ts";
import type { Parts } from "../art/rooms.ts";
import type { EraId } from "../economy/eras.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Layout } from "../layout.ts";
import { middleOf, TABLE } from "./tilt.ts";

/** Half as wide as the picture of a room. */
const HALF = 160;
/** It reaches past the screen, which shakes. */
const BLEED = 20;

type Backdrop = Phaser.GameObjects.TileSprite | Phaser.GameObjects.Image;

/**
 * The room he is in, and the table in it. What lies on the table looks after itself. A room is
 * built from parts (`src/art/rooms.ts`), or is still one picture that repeats. The middle of a
 * picture is behind the table, so that what it is known by shows on both sides of it. On a phone
 * the table is under him, and the picture starts again behind it.
 */
export class Room {
  private readonly scene: Phaser.Scene;
  private readonly table: Phaser.GameObjects.Image;
  private backdrop: Array<Backdrop> = [];
  private dressed: EraId;
  private spots: Layout | null = null;

  constructor(scene: Phaser.Scene, id: EraId) {
    this.scene = scene;
    this.dressed = id;
    this.table = scene.add.image(0, 0, tableKey(id)).setOrigin(0.5, 0).setDepth(DEPTH.panel);
  }

  dress(id: EraId): void {
    this.dressed = id;
    this.table.setTexture(tableKey(id));
    if (this.spots) {
      this.place(this.spots);
    }
  }

  place(spots: Layout): void {
    this.spots = spots;
    const land = middleOf(spots.map);
    this.table.setPosition(land.x, land.y - TABLE.land.top);
    for (const part of this.backdrop) {
      part.destroy();
    }
    this.backdrop = [];
    const { room } = look(this.dressed);
    if ("parts" in room) {
      this.build(room.parts, spots);
    } else {
      this.paper(room, spots);
    }
    this.backdrop.forEach((part, i) => {
      part
        .setOrigin(0)
        .setDepth(DEPTH.backdrop + i / 1000)
        .setTint(room.tint);
    });
  }

  /** Covers part of the screen with a picture that repeats. The picture starts at `from`. */
  private cover(key: string, x: number, y: number, height: number, from = { x, y }): void {
    const width = this.scene.scale.width + BLEED - x;
    this.backdrop.push(
      this.scene.add.tileSprite(x, y, width, height, key).setTilePosition(x - from.x, y - from.y),
    );
  }

  private build(parts: Parts, spots: Layout): void {
    const { scale, textures } = this.scene;
    const { width, height } = scale;
    const { row, pieces } = width >= height ? parts.wide : parts.tall;
    const line = floorLine(spots);
    const key = (art: string) => partKey(parts, art);
    const sizeOf = (art: string) => {
      const { width: across, height: tall } = textures.getFrame(key(art));
      return { width: across, height: tall };
    };
    const strip = (art: string, y: number) => this.cover(key(art), -BLEED, y, sizeOf(art).height);
    const stand = (art: string, x: number, y: number) =>
      this.backdrop.push(this.scene.add.image(x, y, key(art)));

    this.cover(key(parts.wall), -BLEED, -BLEED, line + BLEED, { x: 0, y: line });
    strip(parts.floor, line);
    strip(parts.skirting, line - sizeOf(parts.skirting).height);
    if (line > CEILING.over) {
      strip(parts.cornice, CEILING.down - sizeOf(parts.cornice).height);
    }
    for (const { art, at } of hang(parts, spots, scale, sizeOf)) {
      stand(art, at.x, at.y);
    }
    for (const piece of parts.aloft ?? []) {
      const at = settle(piece, spots, scale, sizeOf(piece.art));
      if (at) {
        stand(piece.art, at.x, at.y);
      }
    }
    const start = settle(row, spots, scale, { ...sizeOf(row.art), width: 0 });
    if (start) {
      const post = row.end ? sizeOf(row.end).width : 0;
      const from = row.by === "left" ? -BLEED : start.x;
      this.cover(key(row.art), from, start.y, start.height, start);
      if (row.end) {
        stand(row.end, start.x - post, start.y);
      }
    }
    for (const piece of pieces) {
      const at = settle(piece, spots, scale, sizeOf(piece.art));
      if (at) {
        stand(piece.art, at.x, at.y);
      }
    }
  }

  private paper({ top, low }: { top: number; low: number }, { map, era }: Layout): void {
    const { width, height } = this.scene.scale;
    const upright = height > width;
    const middle = Math.round(upright ? width / 2 : map.x + map.width / 2);
    const key = wallpaper(roomKey(this.dressed));
    const left = middle - HALF;
    this.cover(key, -BLEED, -BLEED, height + BLEED * 2, { x: left, y: upright ? 0 : -top });
    if (upright) {
      this.cover(key, -BLEED, era.y, height + BLEED - era.y, { x: left, y: era.y - low });
    }
  }
}
