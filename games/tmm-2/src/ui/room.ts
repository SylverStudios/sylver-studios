import type Phaser from "phaser";
import { roomKey } from "../art/art.ts";
import { wallpaper } from "../art/drawn.ts";
import { look, tableKey } from "../art/looks.ts";
import { CEILING, floorLine, hang, isThere, partKey, settle } from "../art/rooms.ts";
import type { Parts, Piece } from "../art/rooms.ts";
import type { EraId } from "../economy/eras.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import type { Layout, Rect } from "../layout.ts";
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
  /** What he has that belongs in the room. */
  private has: ReadonlySet<string> = new Set();
  /** What has just come, and where it was put. */
  private fresh: ReadonlySet<string> = new Set();
  private arrived: Array<Point> = [];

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

  /** Brings in whatever he has that is not there yet. Returns the middle of each new piece, if anybody is looking. */
  furnish(has: ReadonlySet<string>, watched: boolean): ReadonlyArray<Point> {
    const { spots } = this;
    const fresh = new Set([...has].filter((each) => !this.has.has(each)));
    if (fresh.size === 0 && has.size === this.has.size) {
      return [];
    }
    this.has = has;
    const { room } = look(this.dressed);
    if (!spots || !("parts" in room)) {
      return [];
    }
    this.fresh = watched ? fresh : new Set();
    this.arrived = [];
    this.place(spots);
    this.fresh = new Set();
    return this.arrived;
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

  /** Puts a piece in the room, if he has it by now, and notes it if it has just come. */
  private stand(
    parts: Parts,
    piece: Pick<Piece, "art" | "needs">,
    { x, y, width, height }: Rect,
  ): void {
    this.backdrop.push(this.scene.add.image(x, y, partKey(parts, piece.art)));
    if (piece.needs !== undefined && this.fresh.has(piece.needs)) {
      this.arrived.push({ x: x + width / 2, y: y + height / 2 });
    }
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

    this.cover(key(parts.wall), -BLEED, -BLEED, line + BLEED, { x: 0, y: line });
    strip(parts.floor, line);
    strip(parts.skirting, line - sizeOf(parts.skirting).height);
    if (line > CEILING.over) {
      strip(parts.cornice, CEILING.down - sizeOf(parts.cornice).height);
    }
    const here = { ...parts, hung: parts.hung.filter((piece) => isThere(piece, this.has)) };
    for (const piece of hang(here, spots, scale, sizeOf)) {
      this.stand(parts, piece, piece.at);
    }
    for (const piece of parts.aloft ?? []) {
      const at = settle(piece, spots, scale, sizeOf(piece.art));
      if (at) {
        this.stand(parts, piece, at);
      }
    }
    const start = settle(row, spots, scale, { ...sizeOf(row.art), width: 0 });
    if (start) {
      const post = row.end ? sizeOf(row.end).width : 0;
      const from = row.by === "left" ? -BLEED : start.x;
      this.cover(key(row.art), from, start.y, start.height, start);
      if (row.end) {
        this.stand(parts, { art: row.end }, { ...start, x: start.x - post });
      }
    }
    for (const piece of pieces.filter((each) => isThere(each, this.has))) {
      const at = settle(piece, spots, scale, sizeOf(piece.art));
      if (at) {
        this.stand(parts, piece, at);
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
