import type Phaser from "phaser";
import { look, FIRST_LOOK } from "../art/looks.ts";
import type { AudioDirector } from "../audio/director.ts";
import type { Tip } from "../content/tips.ts";
import type { GameState } from "../economy/economy.ts";
import type { EraId } from "../economy/eras.ts";
import { PALETTE } from "../art/art.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import { ShopButton } from "./button.ts";
import type { ButtonFace, ButtonOptions } from "./button.ts";
import { share } from "./shelves.ts";
import { boundsOf } from "./tips.ts";
import { Turner } from "./turner.ts";
import type { Tips } from "./tips.ts";

/** What is new, what he can put more into, and what happens only once. */
export type ListId = "build" | "more" | "once";
export type TabId = "build" | "once";
const tabOf = (list: ListId): TabId => (list === "once" ? "once" : "build");

/** One of the lists: what it is called, and what that means. */
export interface ListDef {
  label: string;
  tip?: () => Tip;
  /** How many there are in all, if there can be more than there are buttons for. */
  count?: (state: GameState) => number;
}

export interface ShopDefs {
  lists: Readonly<Record<ListId, ListDef>>;
  /** What the second tab says once nothing is left on it. */
  empty: string;
  /** Whether to say that a finger can be held on what is for sale. */
  lesson: () => boolean;
}

/** A finger that has moved this far is turning the list over, not buying. */
const SLIP = 14;
/** What a finger can hit, in pixels of the page. */
const FINGER = 44;
/** How tall the tabs are for a mouse, and how far they are from what is on them. */
const TAB = { height: 17, gap: 2 };
/** A line of words under the last button. */
const LINE = 14;
const TOUCH = matchMedia("(hover: none)").matches;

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
  /** Whether it goes before another row does. */
  yields: boolean;
  /** Whether there is room for it on its tab. */
  fits: boolean;
}

/** Everything for sale, on two tabs: what he builds and expands, and what happens once. */
export class Shop {
  private readonly scene: Phaser.Scene;
  private readonly audio: AudioDirector;
  private readonly tips: Tips;
  private readonly items: Array<Shelved> = [];
  private readonly defs: ShopDefs;
  private readonly tabs: ReadonlyArray<{
    id: TabId;
    plate: Phaser.GameObjects.Rectangle;
    label: Phaser.GameObjects.BitmapText;
    pip: Phaser.GameObjects.Arc;
  }>;
  private readonly heads: ReadonlyArray<{
    id: "build" | "more";
    plate: Phaser.GameObjects.Rectangle;
    label: Phaser.GameObjects.BitmapText;
  }>;
  private readonly hint: Phaser.GameObjects.BitmapText;
  /** Stands where the first button would. */
  private readonly empty: {
    plate: Phaser.GameObjects.Rectangle;
    label: Phaser.GameObjects.BitmapText;
  };
  private readonly logo: Phaser.GameObjects.Image;
  /** Under what he has, when there is more of it than fits: how far down the list he is, and the way up and down. */
  private readonly turner: Turner;
  /** How many of the things he has are above the first in sight. */
  private from = 0;
  private shown = 0;
  private total = 0;
  private more: Rect | null = null;
  private area: Rect = { x: 0, y: 0, width: 150, height: 200 };
  private table: Rect = this.area;
  private state: GameState;
  private shelfKey = "";
  private look: EraId = FIRST_LOOK;
  private stone: string | undefined;
  private open: TabId = "build";
  /** Everything that has been for sale on a tab while it was open. */
  private readonly seen = new Set<string>();

  constructor(
    scene: Phaser.Scene,
    audio: AudioDirector,
    tips: Tips,
    state: GameState,
    defs: ShopDefs,
  ) {
    this.scene = scene;
    this.audio = audio;
    this.tips = tips;
    this.state = state;
    this.defs = defs;
    const { build, more, once } = defs.lists;
    const plated = (words: string) => ({
      plate: scene.add.rectangle(0, 0, 10, 10).setOrigin(0).setDepth(DEPTH.shop),
      label: scene.add.bitmapText(0, 0, "label", words).setDepth(DEPTH.shop),
    });
    this.tabs = (["build", "once"] as const).map((id) => {
      const { plate, label } = plated(
        id === "build" ? `${build.label} + ${more.label}` : once.label,
      );
      label.setOrigin(0.5).setCenterAlign();
      const { tip } = id === "once" ? once : {};
      const spot = tip ? { bounds: () => plate.getBounds(), tip, press: true } : null;
      if (spot) {
        tips.add(spot);
      }
      plate
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
          if (spot) {
            tips.tap(pointer, () => this.show(id), spot);
          } else {
            tips.take(pointer);
            this.show(id);
          }
        });
      const pip = scene.add.circle(0, 0, 3).setStrokeStyle(1, PALETTE.ink).setDepth(DEPTH.shop);
      return { id, plate, label, pip };
    });
    this.heads = (["build", "more"] as const).map((id) => {
      const { label: words, tip } = defs.lists[id];
      const { plate, label } = plated(words);
      label.setOrigin(0, 0.5);
      if (tip) {
        tips.add({ bounds: () => boundsOf(label) ?? this.turner.name, tip });
      }
      return { id, plate, label };
    });
    this.hint = scene.add
      .bitmapText(0, 0, "label", "HOLD TO READ")
      .setOrigin(1, 0.5)
      .setTint(PALETTE.gold)
      .setDepth(DEPTH.shop);
    this.empty = plated(defs.empty);
    this.empty.label.setOrigin(0.5);
    this.turner = new Turner(scene, tips, (pages) => {
      audio.play("ui-press", 0.4);
      this.turn(pages * this.shown);
    });
    this.listen();
    this.logo = scene.add.image(0, 0, "logo-small").setOrigin(0.5, 1).setDepth(DEPTH.hud);
  }

  /** Where the right-hand end of a few words fits: beside the first name on the tab, or under the last button. */
  get corner(): Point {
    const { x, y } = this.hint;
    return { x, y };
  }

  /** How many of the things he has are in sight while their tab is open. */
  get rows(): number {
    return this.shown;
  }

  /** Where to press to get at a button: itself, or its tab. `under` is the name of what he has, if it is in that list. Null when it is not for sale. */
  way(
    button: ShopButton | undefined,
  ): { at: Rect; to: "button" | "tab"; under?: Rect | undefined } | null {
    const entry = this.items.find((each) => each.button === button);
    if (!entry?.fits) {
      return null;
    }
    const tab = tabOf(entry.item.list);
    return tab === this.open
      ? {
          at: entry.button.area,
          to: "button",
          under: entry.item.list === "more" ? this.heads[1]!.plate.getBounds() : undefined,
        }
      : { at: this.tabs.find(({ id }) => id === tab)!.plate.getBounds(), to: "tab" };
  }

  private show(tab: TabId): void {
    if (tab !== this.open) {
      this.open = tab;
      this.audio.play("ui-press", 0.5);
      this.refresh(this.state);
    }
  }

  /** Which of the things he has is the first in sight. */
  get first(): number {
    return this.from;
  }

  /** Goes up or down the list of what he has. */
  private turn(by: number): void {
    const to = Math.max(0, Math.min(this.total - this.shown, this.from + by));
    if (to !== this.from) {
      this.from = to;
      this.refresh(this.state);
    }
  }

  /** A wheel or a finger moves the list of what he has. */
  private listen(): void {
    const over = (x: number, y: number): boolean => {
      const { more } = this;
      // A page that covers the game has the wheel to itself.
      return (
        this.tips.enabled &&
        more !== null &&
        x >= more.x &&
        x <= more.x + more.width &&
        y >= more.y &&
        y <= more.y + more.height
      );
    };
    const { input } = this.scene;
    input.on(
      "wheel",
      ({ worldX, worldY }: Phaser.Input.Pointer, _: unknown, __: number, down: number) => {
        if (over(worldX, worldY)) {
          this.turn(Math.sign(down));
        }
      },
    );
    let began = 0;
    input.on("pointerdown", () => (began = this.from));
    input.on("pointermove", ({ isDown, wasTouch, downX, downY, worldY }: Phaser.Input.Pointer) => {
      const moved = downY - worldY;
      if (isDown && wasTouch && this.more && over(downX, downY) && Math.abs(moved) > SLIP) {
        this.turn(began + Math.round((moved * this.shown) / this.more.height) - this.from);
      }
    });
  }

  /** Puts something up for sale and returns its button. */
  add(item: ShopItem): ShopButton {
    const button = new ShopButton(this.scene, this.audio, this.tips, item, {
      put: (size) => this.besides(button, size),
      across: () => (this.tall ? this.table.width : null),
    });
    button.setVisible(false);
    button.dress(this.look, this.stone);
    this.items.push({ item, button, onShelf: false, yields: false, fits: false });
    this.items.sort((a, b) => a.item.order - b.item.order);
    this.shelfKey = "";
    return button;
  }

  /** A story goes on the table: beside the shop, or over it on a tall screen. It never covers what is for sale, or half of a crony. */
  private besides(
    { center }: ShopButton,
    { width, height }: { width: number; height: number },
  ): Point {
    const { table, area, tall } = this;
    const foot = table.y + table.height - 3;
    return tall
      ? { x: table.x, y: Math.max(table.y + 3, foot - height) }
      : {
          x: area.x - width - 6,
          y: Math.min(foot - height, Math.max(table.y + 5, center.y - height / 2)),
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
    this.tabs.forEach(({ plate }) => plate.setStrokeStyle(1, sign.trim));
    [...this.heads, this.empty].forEach(({ plate, label }) => {
      plate.setFillStyle(tab.open).setStrokeStyle(1, sign.trim);
      label.setTint(0xff_ff_ff);
    });
    this.turner.dress(tab.open, sign.trim);
    this.shelfKey = "";
  }

  /** `table` is where its stories may go. */
  place(area: Rect, table: Rect): void {
    this.area = area;
    this.table = table;
    this.shelfKey = "";
    this.refresh(this.state);
  }

  refresh(state: GameState): void {
    if (state.era !== this.state.era) {
      this.from = 0;
      this.open = "build";
    }
    this.state = state;
    this.total = this.defs.lists.more.count?.(state) ?? 0;
    this.from = Math.max(0, Math.min(this.from, this.total - this.shown));
    for (const entry of this.items) {
      const face = entry.item.face(state);
      entry.onShelf = face !== null;
      entry.yields = face?.yields ?? false;
      if (face) {
        entry.button.show(face);
      }
    }
    const key = [
      ...this.items.map(({ onShelf, yields }) => onShelf && !yields),
      this.items.some(({ yields }) => yields),
      this.defs.lesson(),
      this.total,
      this.open,
    ].join();
    if (key !== this.shelfKey) {
      this.arrange();
      this.shelfKey = key;
    }
    this.turner.say(this.from, this.shown, this.total);
    this.mark();
  }

  /** Puts a dot on the tab that is not open: green when he can pay for something there, red when something there is new. */
  private mark(): void {
    let [ready, fresh] = [false, false];
    for (const { item, button, fits } of this.items) {
      if (!fits) {
        continue;
      }
      if (tabOf(item.list) === this.open) {
        this.seen.add(button.name);
      } else {
        ready ||= button.ready;
        fresh ||= !this.seen.has(button.name);
      }
    }
    for (const { id, pip } of this.tabs) {
      pip
        .setFillStyle(ready ? PALETTE.green : PALETTE.red)
        .setVisible(id !== this.open && (ready || fresh));
    }
  }

  /** Presses whatever is for sale under a key, whichever tab it is on. */
  key(key: string, repeat: boolean): boolean {
    const entry = this.items.find(({ item, fits }) => fits && item.key?.toLowerCase() === key);
    if (entry?.button.mystery && !repeat) {
      // What it explains is said beside it.
      this.show(tabOf(entry.item.list));
    }
    entry?.button.press(repeat);
    return entry !== undefined;
  }

  update(deltaMs: number): void {
    for (const { button, fits } of this.items) {
      if (fits) {
        button.update(deltaMs);
      }
    }
  }

  /** How tall something must be for a finger to hit it, on a screen that is used with one. */
  private get finger(): number {
    return this.tall || TOUCH ? Math.ceil(FINGER / this.scene.scale.zoom) : 0;
  }

  /** Sets out both tabs, with as many of each list as there is room for, from the top of each. */
  private arrange(): void {
    const { x, width } = this.area;
    const foot = this.area.y + this.area.height;
    const y = this.arrangeTabs();
    const shelf = (id: ListId) =>
      this.items.filter(({ item, onShelf }) => onShelf && item.list === id);
    const shelves = { build: shelf("build"), more: shelf("more"), once: shelf("once") };
    for (const entry of this.items) {
      entry.fits = false;
      entry.button.setVisible(false);
    }
    const first = this.arrangeFirst(y, foot, shelves);
    const second = this.arrangeSecond(y, foot, shelves.once);
    const once = this.open === "once";
    const end = once ? second : first;
    const bare = once && shelves.once.length === 0;
    this.hint.setVisible(!bare && this.defs.lesson());
    const { plate, label } = this.empty;
    plate
      .setPosition(x, y)
      .setSize(width - 1, LINE - 1)
      .setVisible(bare);
    label.setPosition(Math.round(x + width / 2), y + LINE / 2).setVisible(bare);
    this.logo
      .setPosition(Math.round(x + width / 2), foot - 2)
      .setVisible(foot - end > this.logo.height + 6);
  }

  /** Each tab is as wide as its name needs, and the two of them fill the shop. Returns where what is on them starts. */
  private arrangeTabs(): number {
    const { x, y, width, height } = this.area;
    const { tab: colors } = look(this.look);
    const tall = Math.max(TAB.height, Math.min(this.finger, Math.round(height / 5)));
    const { build, more } = this.defs.lists;
    const [first, second] = this.tabs;
    const two = tall >= TAB.height + 10;
    first!.label.setText(`${build.label} +${two ? "\n" : " "}${more.label}`);
    const spare = (width - 1 - first!.label.width - second!.label.width) / 2;
    let left = x;
    for (const { id, plate, label, pip } of this.tabs) {
      const current = id === this.open;
      const wide = id === "build" ? Math.round(label.width + spare) : x + width - 1 - left;
      plate
        .setPosition(left, y)
        .setSize(wide - (id === "build" ? 1 : 0), tall)
        .setFillStyle(current ? colors.open : colors.fill);
      label
        .setPosition(Math.round(left + wide / 2), Math.round(y + tall / 2))
        .setTint(current ? 0xff_ff_ff : colors.text);
      pip.setPosition(left + wide - 5, y + 4);
      left += wide;
    }
    return y + tall + TAB.gap;
  }

  /** BUILD, and EXPAND under it. Returns where they end. */
  private arrangeFirst(y: number, foot: number, shelves: Record<ListId, Array<Shelved>>): number {
    const { x, width } = this.area;
    const open = this.open === "build";
    const more = Math.max(this.total, shelves.more.length);
    const shareFor = (build: number) =>
      share(width, foot - y, { build, more, once: 0 }, this.finger);
    const firm = shelves.build.filter(({ yields }) => !yields);
    const [all, without] = [shareFor(shelves.build.length), shareFor(firm.length)];
    const roomy = all.shown.build === shelves.build.length && all.shown.more === without.shown.more;
    const { shown, head, tall, gap, turner, bar } = roomy ? all : without;
    const rows = { build: roomy ? shelves.build : firm, more: shelves.more };
    this.shown = shown.more;
    this.from = Math.max(0, Math.min(this.from, this.total - this.shown));
    this.more = null;
    this.turner.hide();
    let top = y;
    for (const { id, plate, label } of this.heads) {
      const there = shown[id] > 0;
      const folded = id === "more" && bar > 0;
      plate
        .setPosition(x, top)
        .setSize(width - 1, head - 1)
        .setVisible(open && there && !folded);
      const line = Math.round(top + head / 2);
      label.setPosition(x + 6, line).setVisible(open && there && !folded);
      if (open && top === y) {
        this.hint.setPosition(x + width - 5, line);
      }
      if (!there) {
        continue;
      }
      if (folded && open) {
        this.turner.place({ x, y: top, width: width - 1, height: bar }, label.text);
      }
      top += (folded ? bar : head) + gap;
      const under = top;
      top = this.stack(rows[id].slice(0, shown[id]), top, tall, gap);
      if (id === "more" && open) {
        this.more = { x, y: under, width, height: top - under };
        if (turner > 0) {
          this.turner.place({ x, y: top, width: width - 1, height: turner });
          top += turner + gap;
        }
      }
    }
    return top;
  }

  /** What happens once, with a line of words to spare under it. Returns where it ends. */
  private arrangeSecond(y: number, foot: number, shelf: ReadonlyArray<Shelved>): number {
    const { x, width } = this.area;
    const { shown, tall, gap } = share(
      width,
      foot - y - LINE,
      { build: 0, more: 0, once: shelf.length },
      this.finger,
    );
    const top = shelf.length > 0 ? this.stack(shelf.slice(0, shown.once), y, tall, gap) : y + LINE;
    if (this.open === "once") {
      this.hint.setPosition(x + width - 5, top + LINE / 2);
    }
    return top + LINE;
  }

  /** Puts buttons one under the other, and returns where they end. */
  private stack(shelf: ReadonlyArray<Shelved>, y: number, tall: number, gap: number): number {
    const { x, width } = this.area;
    shelf.forEach((entry, i) => {
      entry.fits = true;
      entry.button.setVisible(tabOf(entry.item.list) === this.open);
      entry.button.place({ x, y: y + i * (tall + gap), width, height: tall });
    });
    return y + shelf.length * (tall + gap);
  }
}
