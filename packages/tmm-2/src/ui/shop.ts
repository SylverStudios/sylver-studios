import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { look, FIRST_LOOK } from "../art/looks.ts";
import type { AudioDirector } from "../audio/director.ts";
import { TIPS } from "../content/tips.ts";
import type { GameState } from "../economy/economy.ts";
import { reached } from "../economy/eras.ts";
import type { EraId } from "../economy/eras.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import { ShopButton } from "./button.ts";
import type { ButtonFace, ButtonOptions } from "./button.ts";
import type { Tips } from "./tips.ts";

export type TabId = "build" | "upgrades" | "grifts";

/** The era a tab opens in, and what it says while there is nothing in it. */
export interface TabDef {
  id: TabId;
  label: string;
  opens: EraId;
  empty: string;
}

const TABS: ReadonlyArray<TabDef> = [
  { id: "build", label: "BUILD", opens: "trust-fund-kid", empty: "" },
  {
    id: "upgrades",
    label: "UPGRADES",
    opens: "trust-fund-kid",
    empty: "NOTHING TO IMPROVE.\nIT IS ALL PERFECT.",
  },
  {
    id: "grifts",
    label: "GRIFTS",
    opens: "apprentice",
    empty: "NOTHING FOR SALE.\nEVERYTHING IS FOR SALE.",
  },
];

export interface ShopItem extends ButtonOptions {
  tab: TabId;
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

const GAP = 3;
const ROW = { least: 49, most: 54 };
/** Where there is little room, a shorter button beats another page to turn. */
const CROWDED = { below: 200, least: 34 };
const PAGER = 16;

/** Everything for sale, one tab at a time and one page at a time. */
export class Shop {
  private readonly scene: Phaser.Scene;
  private readonly audio: AudioDirector;
  private readonly tips: Tips;
  private readonly items: Array<Shelved> = [];
  private readonly defs: ReadonlyArray<TabDef>;
  private readonly tabs: ReadonlyArray<{
    id: TabId;
    plate: Phaser.GameObjects.Rectangle;
    label: Phaser.GameObjects.BitmapText;
    pip: Phaser.GameObjects.Arc;
  }>;
  private readonly empty: Phaser.GameObjects.BitmapText;
  private readonly logo: Phaser.GameObjects.Image;
  private readonly pager: Phaser.GameObjects.BitmapText;
  private readonly turners: ReadonlyArray<{
    zone: Phaser.GameObjects.Zone;
    arrow: Phaser.GameObjects.BitmapText;
  }>;
  private area: Rect = { x: 0, y: 0, width: 150, height: 200 };
  private open: TabId = "build";
  private page = 0;
  private perPage = 1;
  private state: GameState;
  private shelfKey = "";
  private look: EraId = FIRST_LOOK;
  private stone: string | undefined;

  constructor(
    scene: Phaser.Scene,
    audio: AudioDirector,
    tips: Tips,
    state: GameState,
    defs: ReadonlyArray<TabDef> = TABS,
  ) {
    this.scene = scene;
    this.defs = defs;
    this.audio = audio;
    this.tips = tips;
    this.state = state;
    const text = (label = "") =>
      scene.add.bitmapText(0, 0, "label", label).setOrigin(0.5).setDepth(DEPTH.shop);
    this.tabs = defs.map(({ id, label, opens }) => {
      const plate = scene.add
        .rectangle(0, 0, 10, 10)
        .setOrigin(0)
        .setStrokeStyle(1, PALETTE.ink)
        .setDepth(DEPTH.shop)
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
          if (this.unlocked(opens)) {
            tips.take(pointer);
            this.show(id);
          }
        });
      const words = text(label);
      tips.add({
        bounds: () => (this.unlocked(opens) ? null : plate.getBounds()),
        tip: () => TIPS.locked(opens),
      });
      const pip = scene.add
        .circle(0, 0, 2.5, PALETTE.green)
        .setStrokeStyle(1, PALETTE.ink)
        .setDepth(DEPTH.shop);
      return { id, plate, label: words, pip };
    });
    this.empty = text().setCenterAlign().setTint(PALETTE.dim);
    this.logo = scene.add.image(0, 0, "logo-small").setOrigin(0.5, 1).setDepth(DEPTH.hud);
    this.pager = text().setTint(PALETTE.gold);
    this.turners = [-1, 1].map((step) => ({
      arrow: text(step < 0 ? "<<" : ">>").setTint(PALETTE.gold),
      zone: scene.add
        .zone(0, 0, 10, 10)
        .setOrigin(0)
        .setDepth(DEPTH.shop + 0.5)
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", () => this.turn(step)),
    }));
    scene.input.on(
      "wheel",
      (pointer: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number) => {
        const { x, y, width, height } = this.area;
        const inside =
          pointer.worldX >= x &&
          pointer.worldX <= x + width &&
          pointer.worldY >= y &&
          pointer.worldY <= y + height;
        if (inside && dy !== 0) {
          this.turn(Math.sign(dy));
        }
      },
    );
  }

  /** Puts something up for sale and returns its button. */
  add(item: ShopItem): ShopButton {
    const button = new ShopButton(this.scene, this.audio, this.tips, item);
    button.setVisible(false);
    button.dress(this.look, this.stone);
    this.items.push({ item, button, onShelf: false });
    this.items.sort((a, b) => a.item.order - b.item.order);
    this.shelfKey = "";
    return button;
  }

  /** Changes what every button is made of, and optionally what is in the middle of it. */
  dress(id: EraId, stone?: string): void {
    if (stone !== this.stone || id !== this.look) {
      this.look = id;
      this.stone = stone;
      this.items.forEach(({ button }) => button.dress(id, stone));
    }
    this.pager.setTint(look(id).plate.text);
    this.turners.forEach(({ arrow }) => arrow.setTint(look(id).plate.text));
  }

  place(tabs: Rect, shop: Rect): void {
    this.area = shop;
    const spare = 6;
    const widths = this.tabs.map(({ label }) => label.width + spare);
    const stretch = (tabs.width - widths.reduce((sum, each) => sum + each, 0)) / widths.length;
    let x = tabs.x;
    this.tabs.forEach(({ plate, label, pip }, i) => {
      const width = Math.round(widths[i]! + stretch);
      plate.setPosition(x, tabs.y).setSize(width - 2, tabs.height);
      label.setPosition(Math.round(x + (width - 2) / 2), Math.round(tabs.y + tabs.height / 2));
      pip.setPosition(x + width - 5, tabs.y + 2);
      x += width;
    });
    this.shelfKey = "";
    this.refresh(this.state);
  }

  show(tab: TabId): void {
    const opens = this.defs.find(({ id }) => id === tab)!.opens;
    if (!this.unlocked(opens)) {
      this.audio.play("denied", 0.3);
      return;
    }
    if (tab !== this.open) {
      this.open = tab;
      this.page = 0;
      this.audio.play("ui-press", 0.5);
      this.refresh(this.state);
    }
  }

  refresh(state: GameState): void {
    this.state = state;
    const shelves = new Set<TabId>();
    for (const entry of this.items) {
      const face = entry.item.face(state);
      entry.onShelf = face !== null;
      if (face) {
        entry.button.show(face);
        if (entry.button.ready) {
          shelves.add(entry.item.tab);
        }
      }
    }
    const { tab: colours, plate: signs } = look(this.look);
    for (const { id, plate, label, pip } of this.tabs) {
      const open = this.unlocked(this.defs.find((tab) => tab.id === id)!.opens);
      const current = id === this.open;
      plate
        .setFillStyle(current ? colours.open : colours.fill, open ? 1 : 0.6)
        .setStrokeStyle(1, signs.trim);
      label
        .setTint(current ? 0xff_ff_ff : open ? colours.text : signs.dim)
        .setAlpha(open ? 1 : 0.45);
      pip.setVisible(!current && open && shelves.has(id));
    }
    const shelf = this.items.filter(({ item, onShelf }) => onShelf && item.tab === this.open);
    const key = `${this.open} ${this.page} ${shelf.map((entry) => this.items.indexOf(entry)).join()}`;
    if (key !== this.shelfKey) {
      this.arrange(shelf);
      this.shelfKey = key;
    }
  }

  /** Whether anything in a tab can be bought now. */
  offers(tab: TabId): boolean {
    return this.items.some(
      ({ item, onShelf, button }) => onShelf && item.tab === tab && button.ready,
    );
  }

  /** Where to press next to get at something: its button, its page or its tab. */
  way(tab: TabId, icon: string | null): { at: Rect; to: "button" | "page" | "tab" } | null {
    if (tab !== this.open) {
      return { at: this.tabs.find(({ id }) => id === tab)!.plate.getBounds(), to: "tab" };
    }
    const shelf = this.items.filter(({ item, onShelf }) => onShelf && item.tab === tab);
    const found = shelf.findIndex(({ item, button }) =>
      icon === null ? button.ready : item.icon === icon,
    );
    if (found < 0) {
      return null;
    }
    const { button } = shelf[found]!;
    return button.visible
      ? { at: button.area, to: "button" }
      : {
          at: this.turners[Math.floor(found / this.perPage) < this.page ? 0 : 1]!.zone.getBounds(),
          to: "page",
        };
  }

  /** Presses whatever is for sale under a key, whichever tab it is in. */
  key(key: string, repeat: boolean): boolean {
    const entry = this.items.find(
      ({ item, onShelf }) => onShelf && item.key?.toLowerCase() === key,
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

  private turn(step: number): void {
    const count = this.items.filter(
      ({ item, onShelf }) => onShelf && item.tab === this.open,
    ).length;
    const last = Math.max(0, Math.ceil(count / this.perPage) - 1);
    const page = Math.min(last, Math.max(0, this.page + step));
    if (page !== this.page) {
      this.page = page;
      this.audio.play("ui-press", 0.4);
      this.refresh(this.state);
    }
  }

  private unlocked(opens: EraId): boolean {
    return reached(this.state.era, opens);
  }

  private arrange(shelf: ReadonlyArray<Shelved>): void {
    const { x, y, width, height } = this.area;
    const least = height < CROWDED.below ? CROWDED.least : ROW.least;
    const fits = (room: number): number => Math.max(1, Math.floor((room + GAP) / (least + GAP)));
    const paged = shelf.length > fits(height);
    const room = paged ? height - PAGER : height;
    this.perPage = fits(room);
    const pages = Math.max(1, Math.ceil(shelf.length / this.perPage));
    this.page = Math.min(this.page, pages - 1);
    const rows = Math.max(1, Math.min(this.perPage, shelf.length));
    const tall = Math.min(ROW.most, Math.floor((room + GAP) / rows) - GAP);
    const from = this.page * this.perPage;
    const shown = shelf.slice(from, from + this.perPage);
    for (const { button } of this.items) {
      button.setVisible(false);
    }
    shown.forEach(({ button }, i) => {
      button.setVisible(true);
      button.place({ x, y: y + i * (tall + GAP), width, height: tall });
    });
    const middle = Math.round(x + width / 2);
    const foot = y + height;
    this.pager
      .setText(`${this.page + 1} / ${pages}`)
      .setPosition(middle, foot - 7)
      .setVisible(paged);
    this.turners.forEach(({ arrow, zone }, i) => {
      arrow
        .setPosition(i === 0 ? x + 16 : x + width - 16, foot - 7)
        .setAlpha((i === 0 ? this.page > 0 : this.page < pages - 1) ? 1 : 0.3)
        .setVisible(paged);
      zone
        .setPosition(i === 0 ? x : middle, foot - PAGER)
        .setSize(width / 2, PAGER)
        .setVisible(paged);
    });
    const used = shown.length * (tall + GAP);
    this.logo
      .setPosition(middle, foot - 2)
      .setVisible(!paged && height - used > this.logo.height + 6);
    this.empty
      .setText(shelf.length === 0 ? this.defs.find(({ id }) => id === this.open)!.empty : "")
      .setPosition(middle, y + Math.min(60, height / 2));
  }
}
