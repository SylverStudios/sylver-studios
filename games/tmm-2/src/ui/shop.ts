import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { look, FIRST_LOOK } from "../art/looks.ts";
import type { AudioDirector } from "../audio/director.ts";
import type { Tip } from "../content/tips.ts";
import type { GameState } from "../economy/economy.ts";
import type { EraId } from "../economy/eras.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import { ShopButton } from "./button.ts";
import type { ButtonFace, ButtonOptions } from "./button.ts";
import { share } from "./shelves.ts";
import { boundsOf } from "./tips.ts";
import type { Tips } from "./tips.ts";

export type ListId = "build" | "once";

/** One of the two lists: what is printed over it, and what that means. */
export interface ListDef {
  id: ListId;
  label: string;
  tip?: () => Tip;
  /** Whether to say beside its name that a finger can be held on what is in it. */
  lesson?: () => boolean;
}

export interface ShopItem extends ButtonOptions {
  list: ListId;
  /** Lower comes first. Items with the same order stay in the order they were added. */
  order: number;
  /** What the button says now. Null keeps it off the shelf. */
  face: (state: GameState) => ButtonFace | null;
}

interface Shelved {
  item: ShopItem;
  button: ShopButton;
  onShelf: boolean;
}

/** Everything for sale, in two lists, one under the other. Both can always be seen. */
export class Shop {
  private readonly scene: Phaser.Scene;
  private readonly audio: AudioDirector;
  private readonly tips: Tips;
  private readonly items: Array<Shelved> = [];
  private readonly heads: ReadonlyArray<{
    id: ListId;
    plate: Phaser.GameObjects.Rectangle;
    label: Phaser.GameObjects.BitmapText;
    lesson: () => boolean;
    hint: Phaser.GameObjects.BitmapText;
  }>;
  private readonly logo: Phaser.GameObjects.Image;
  private area: Rect = { x: 0, y: 0, width: 150, height: 200 };
  private table: Rect = this.area;
  private state: GameState;
  private shelfKey = "";
  private look: EraId = FIRST_LOOK;
  private stone: string | undefined;

  constructor(
    scene: Phaser.Scene,
    audio: AudioDirector,
    tips: Tips,
    state: GameState,
    lists: Readonly<Record<ListId, Omit<ListDef, "id">>>,
  ) {
    this.scene = scene;
    this.audio = audio;
    this.tips = tips;
    this.state = state;
    this.heads = (["build", "once"] as const).map((id) => {
      const plate = scene.add.rectangle(0, 0, 10, 10).setOrigin(0).setDepth(DEPTH.shop);
      const label = scene.add
        .bitmapText(0, 0, "label", lists[id].label)
        .setOrigin(0.5)
        .setDepth(DEPTH.shop);
      const hint = scene.add
        .bitmapText(0, 0, "label", "HOLD TO READ")
        .setOrigin(1, 0.5)
        .setTint(PALETTE.gold)
        .setDepth(DEPTH.shop);
      const { tip, lesson = () => false } = lists[id];
      if (tip) {
        tips.add({ bounds: () => boundsOf(label), tip });
      }
      return { id, plate, label, lesson, hint };
    });
    this.logo = scene.add.image(0, 0, "logo-small").setOrigin(0.5, 1).setDepth(DEPTH.hud);
  }

  /** Puts something up for sale and returns its button. */
  add(item: ShopItem): ShopButton {
    const button = new ShopButton(this.scene, this.audio, this.tips, item, {
      put: (size) => this.besides(button, size),
      across: () => (this.tall ? this.table.width : null),
    });
    button.setVisible(false);
    button.dress(this.look, this.stone);
    this.items.push({ item, button, onShelf: false });
    this.items.sort((a, b) => a.item.order - b.item.order);
    this.shelfKey = "";
    return button;
  }

  /** A story goes on the table: beside the shop, or over it on a tall screen. It never covers what is for sale, or half of a crony. */
  private besides(
    { centre }: ShopButton,
    { width, height }: { width: number; height: number },
  ): Point {
    const { table, area, tall } = this;
    const foot = table.y + table.height - 3;
    return tall
      ? { x: table.x, y: Math.max(table.y + 3, foot - height) }
      : {
          x: area.x - width - 6,
          y: Math.min(foot - height, Math.max(table.y + 5, centre.y - height / 2)),
        };
  }

  private get tall(): boolean {
    return this.scene.scale.width < this.scene.scale.height;
  }

  /** Changes what every button is made of, and optionally what is in the middle of it. */
  dress(id: EraId, stone?: string): void {
    if (stone !== this.stone || id !== this.look) {
      this.look = id;
      this.stone = stone;
      this.items.forEach(({ button }) => button.dress(id, stone));
    }
    const { tab, plate: sign } = look(id);
    this.heads.forEach(({ plate, label }) => {
      plate.setFillStyle(tab.open).setStrokeStyle(1, sign.trim);
      label.setTint(0xff_ff_ff);
    });
  }

  /** `table` is where its stories may go. */
  place(area: Rect, table: Rect): void {
    this.area = area;
    this.table = table;
    this.shelfKey = "";
    this.refresh(this.state);
  }

  refresh(state: GameState): void {
    this.state = state;
    for (const entry of this.items) {
      const face = entry.item.face(state);
      entry.onShelf = face !== null;
      if (face) {
        entry.button.show(face);
      }
    }
    const key = [
      ...this.items.map(({ onShelf }) => onShelf),
      ...this.heads.map(({ lesson }) => lesson()),
    ].join();
    if (key !== this.shelfKey) {
      this.arrange();
      this.shelfKey = key;
    }
  }

  /** Presses whatever is for sale under a key. */
  key(key: string, repeat: boolean): boolean {
    const entry = this.items.find(
      ({ item, button }) => button.visible && item.key?.toLowerCase() === key,
    );
    entry?.button.press(repeat);
    return entry !== undefined;
  }

  update(deltaMs: number): void {
    for (const { button } of this.items) {
      if (button.visible) {
        button.update(deltaMs);
      }
    }
  }

  /** Shows as many of each list as there is room for, from the top of each. */
  private arrange(): void {
    const { x, y, width, height } = this.area;
    const shelf = (id: ListId) =>
      this.items.filter(({ item, onShelf }) => onShelf && item.list === id);
    const shelves = { build: shelf("build"), once: shelf("once") };
    const { shown, head, tall, gap } = share(width, height, {
      build: shelves.build.length,
      once: shelves.once.length,
    });
    for (const { button } of this.items) {
      button.setVisible(false);
    }
    const middle = Math.round(x + width / 2);
    let top = y;
    for (const { id, plate, label, lesson, hint } of this.heads) {
      const seen = shown[id] > 0;
      plate
        .setPosition(x, top)
        .setSize(width - 1, head - 1)
        .setVisible(seen);
      const taught = !lesson();
      const across = taught ? middle : Math.ceil(x + 5 + label.width / 2);
      label.setPosition(across, Math.round(top + head / 2)).setVisible(seen);
      hint.setPosition(x + width - 5, label.y).setVisible(seen && !taught);
      if (!seen) {
        continue;
      }
      top += head + gap;
      for (const { button } of shelves[id].slice(0, shown[id])) {
        button.setVisible(true);
        button.place({ x, y: top, width, height: tall });
        top += tall + gap;
      }
    }
    const foot = y + height;
    this.logo.setPosition(middle, foot - 2).setVisible(foot - top > this.logo.height + 6);
  }
}
