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
import { FINGER, NARROW, NEWS, share, shelve } from "./shelves.ts";
import type { Shelves } from "./shelves.ts";
import { boundsOf } from "./tips.ts";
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

/** A finger that has moved this far is moving the list, not buying. */
const SLIP = 14;
/** How fast the list glides to where it is going, and how far a flick carries it, in milliseconds. */
const GLIDE = 70;
const FLICK = 160;
/** While it has this far to go, whatever is under a finger is on its way past. */
const MOVING = 4;
/** A finger that has stood still for so many milliseconds before it lifts is no flick. */
const FRESH = 80;
/** An arrow and the plate it is on, and how wide a press counts for it. */
const ARROW = { width: 20, height: 10, reach: 33 };
/** Above the rows, from the bottom up: the names of the lists, what hides the rows that have gone by, the tabs, the arrows. */
const OVER = { head: 0.1, back: 0.2, tab: 0.3, arrow: 0.4 };
/** Under the news. */
const CUT_OFF = DEPTH.hud - 1;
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
  /** Whether there is room for it on its tab. */
  fits: boolean;
}

/** Everything for sale, on two tabs: one list of what he can build and what he has, each under a name that stays in sight, and what happens only once. */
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
  /** Hides the rows that have gone by, behind the tabs. */
  private readonly back: Phaser.GameObjects.Rectangle;
  /** The way up and the way down, each there only while there is one. */
  private readonly arrows: ReadonlyArray<{
    way: -1 | 1;
    art: Phaser.GameObjects.Graphics;
    zone: Phaser.GameObjects.Zone;
  }>;
  /** How far the list has moved up, and where it is gliding to. */
  private scroll = 0;
  private goal: number | null = null;
  /** Lets go of the list, if a finger has it. */
  private drop: () => void = () => {};
  /** How its rows are set out, how many there are, and where it begins and ends on the screen. */
  private list: Shelves & { build: number; more: number; y: number; foot: number } = {
    head: 0,
    tall: 0,
    gap: 0,
    moreAt: 0,
    stops: [0],
    build: 0,
    more: 0,
    y: 0,
    foot: 0,
  };
  /** How many of the things he has are above the first in sight. */
  private from = 0;
  private total = 0;
  private locked = false;
  private area: Rect = { x: 0, y: 0, width: 150, height: 200 };
  private table: Rect = this.area;
  private state: GameState;
  private shelfKey = "";
  private look: EraId = FIRST_LOOK;
  private stone: string | undefined;
  private open: TabId = "build";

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
    const plated = (words: string) => ({
      plate: scene.add.rectangle(0, 0, 10, 10).setOrigin(0).setDepth(DEPTH.shop),
      label: scene.add.bitmapText(0, 0, "label", words).setDepth(DEPTH.shop),
    });
    this.tabs = (["build", "once"] as const).map((id) => {
      const { plate, label } = plated(defs.lists[id].label);
      plate.setDepth(DEPTH.shop + OVER.tab);
      label.setDepth(DEPTH.shop + OVER.tab);
      label.setOrigin(0.5).setCenterAlign();
      const { tip } = id === "once" ? defs.lists.once : {};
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
      const pip = scene.add
        .circle(0, 0, 3, PALETTE.green)
        .setStrokeStyle(1, PALETTE.ink)
        .setDepth(DEPTH.shop + OVER.tab);
      return { id, plate, label, pip };
    });
    this.heads = (["build", "more"] as const).map((id) => {
      const { label: words, tip } = defs.lists[id];
      const { plate, label } = plated(words);
      label.setOrigin(0, 0.5);
      // It takes the presses that would go to a row under it.
      plate.setInteractive().on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        if (!tip) {
          tips.take(pointer);
        }
      });
      if (tip) {
        tips.add({ bounds: () => (label.y < this.list.y ? null : boundsOf(label)), tip });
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
    this.back = scene.add
      .rectangle(0, 0, 10, 10, PALETTE.ink)
      .setOrigin(0)
      .setDepth(DEPTH.shop + OVER.back)
      .setInteractive();
    this.arrows = ([-1, 1] as const).map((way) => ({
      way,
      art: scene.add.graphics().setDepth(DEPTH.shop + OVER.arrow),
      zone: scene.add
        .zone(0, 0, 10, 10)
        .setOrigin(0)
        .setDepth(DEPTH.shop + OVER.arrow)
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
          tips.take(pointer);
          audio.play("ui-press", 0.4);
          this.page(way);
        }),
    }));
    this.listen();
    this.logo = scene.add.image(0, 0, "logo-small").setOrigin(0.5, 1).setDepth(DEPTH.hud);
  }

  /** Where the right-hand end of a few words fits: beside the first name on the tab, or under the last button. */
  get corner(): Point {
    return { x: this.area.x + this.area.width - 5, y: this.hint.y };
  }

  /** While there is something to decide nothing moves, and HOLD TO READ leaves its place to the words that say so. */
  lock(locked: boolean): void {
    this.locked = locked;
    this.halt();
    this.settle();
  }

  /** The list stops where it was going, and nobody holds it or anything on it. */
  halt(): void {
    this.drop();
    this.items.forEach(({ button }) => button.letGo());
    if (this.goal !== null) {
      this.moveTo(this.goal);
      this.goal = null;
    }
  }

  /** Where to press to get at a button: itself, or its tab. `under` is the name of what he has, if it is in that list. Null when it is not for sale, or not all in sight on the tab that is open. */
  way(
    button: ShopButton | undefined,
  ): { at: Rect; to: "button" | "tab"; under?: Rect | undefined } | null {
    const entry = this.items.find((each) => each.button === button);
    if (!entry?.fits) {
      return null;
    }
    const tab = tabOf(entry.item.list);
    if (tab !== this.open) {
      return { at: this.tabs.find(({ id }) => id === tab)!.plate.getBounds(), to: "tab" };
    }
    return entry.button.whole
      ? {
          at: entry.button.area,
          to: "button",
          under: entry.item.list === "more" ? this.heads[1]!.plate.getBounds() : undefined,
        }
      : null;
  }

  /** The tab that is open already goes back to the top of its list. */
  private show(tab: TabId): void {
    if (tab !== this.open) {
      this.halt();
      this.open = tab;
      this.audio.play("ui-press", 0.5);
      this.refresh(this.state);
    } else if (tab === "build" && this.scroll > 0) {
      this.audio.play("ui-press", 0.5);
      this.goal = 0;
    }
  }

  /** Which of the things he has the first button for them sells. */
  get first(): number {
    return this.from;
  }

  /** The things he has that are all in sight, from one to before another. Null while the other tab is open. */
  get sight(): { from: number; to: number } | null {
    if (this.open !== "build") {
      return null;
    }
    const slots = this.items.filter(({ item }) => item.list === "more");
    const whole = slots.map(({ button, fits }) => fits && button.whole);
    return whole.includes(true)
      ? { from: this.from + whole.indexOf(true), to: this.from + whole.lastIndexOf(true) + 1 }
      : { from: 0, to: 0 };
  }

  /** Moves the list no further than it takes for one row to be all in sight. Not while a finger or the mouse is on it, and then it returns false. */
  bring(list: "build" | "more", row: number): boolean {
    const { mousePointer, isOver, manager } = this.scene.input;
    const pointed =
      isOver && !mousePointer.wasTouch && this.isOver(mousePointer.worldX, mousePointer.worldY);
    if (this.open !== "build" || pointed || manager.pointers.some(({ isDown }) => isDown)) {
      return false;
    }
    const { stops, moreAt, head, tall, gap, y, foot } = this.list;
    const top = (list === "more" ? moreAt : 0) + row * (tall + gap);
    const under = top + head + gap + tall - (foot - y);
    const now = this.goal ?? this.scroll;
    if (now > top || now < under) {
      this.goal =
        now > top
          ? stops.findLast((stop) => stop <= top)!
          : (stops.find((stop) => stop >= under) ?? stops.at(-1)!);
    }
    return true;
  }

  /** How far the list can go. */
  private get last(): number {
    return this.list.stops.at(-1)!;
  }

  /** The place nearest to `at` where it can rest. */
  private restNear(at: number): number {
    return this.list.stops.reduce((best, each) =>
      Math.abs(each - at) < Math.abs(best - at) ? each : best,
    );
  }

  /** Goes so many rows down the list, or up. */
  private step(rows: number): void {
    const { stops } = this.list;
    const now = this.goal ?? this.scroll;
    const at =
      rows > 0
        ? stops.findLastIndex((each) => each <= now)
        : stops.findIndex((each) => each >= now);
    this.goal = stops[Math.max(0, Math.min(stops.length - 1, at + rows))]!;
  }

  /** An arrow leaves one of the rows that were in sight, so that he knows where he is. */
  private page(way: -1 | 1): void {
    const { y, foot, head, gap, tall } = this.list;
    const whole = Math.floor((foot - y - head - gap) / (tall + gap));
    this.step(way * Math.max(1, whole - 1));
  }

  private moveTo(to: number): void {
    this.scroll = Math.max(0, Math.min(this.last, to));
    const { from } = this;
    this.settle();
    if (from !== this.from) {
      this.refresh(this.state);
    }
  }

  /** Whether a place is on the list, when that can be moved. A page that covers the game has the wheel to itself. */
  private isOver(x: number, y: number): boolean {
    const { area, list } = this;
    return (
      this.tips.enabled &&
      !this.locked &&
      this.open === "build" &&
      this.last > 0 &&
      x >= area.x &&
      x <= area.x + area.width &&
      y >= list.y &&
      y <= list.foot
    );
  }

  /** A wheel or a finger moves the whole list. */
  private listen(): void {
    const { input } = this.scene;
    input.on(
      "wheel",
      ({ worldX, worldY }: Phaser.Input.Pointer, _: unknown, __: number, down: number) => {
        if (down !== 0 && this.isOver(worldX, worldY)) {
          this.step(Math.sign(down));
        }
      },
    );
    /** The finger that has the list: where that would be with the finger where it came down, and how fast it goes. */
    let hand: {
      id: number;
      from: number;
      slid: boolean;
      y: number;
      at: number;
      speed: number;
    } | null = null;
    this.drop = () => (hand = null);
    input.on("pointerdown", ({ id, wasTouch, worldX, worldY }: Phaser.Input.Pointer) => {
      const onArrow = this.arrows.some(
        ({ zone }) => zone.visible && zone.getBounds().contains(worldX, worldY),
      );
      if (wasTouch && hand === null && !onArrow && this.isOver(worldX, worldY)) {
        const caught = this.isMoving;
        this.goal = caught ? null : this.goal;
        hand = {
          id,
          from: this.scroll + (caught ? worldY : 0),
          slid: caught,
          y: worldY,
          at: this.scene.time.now,
          speed: 0,
        };
      }
    });
    input.on("pointermove", ({ id, downY, worldY }: Phaser.Input.Pointer) => {
      if (hand?.id !== id) {
        return;
      }
      if (!hand.slid) {
        if (Math.abs(downY - worldY) <= SLIP) {
          return;
        }
        hand.slid = true;
        hand.from = this.scroll + worldY;
        this.items.forEach(({ button }) => button.letGo());
      }
      const { now } = this.scene.time;
      if (now > hand.at) {
        hand.speed = (hand.y - worldY) / (now - hand.at);
        hand.y = worldY;
        hand.at = now;
      }
      this.goal = null;
      this.moveTo(hand.from - worldY);
    });
    const lift = ({ id }: Phaser.Input.Pointer): void => {
      if (hand?.id !== id) {
        return;
      }
      if (hand.slid) {
        const speed = this.scene.time.now - hand.at < FRESH ? hand.speed : 0;
        this.goal = this.restNear(this.scroll + speed * FLICK);
      }
      hand = null;
    };
    input.on("pointerup", lift);
    input.on("pointerupoutside", lift);
  }

  private get isMoving(): boolean {
    return this.goal !== null && Math.abs(this.goal - this.scroll) > MOVING;
  }

  /** Puts something up for sale and returns its button. */
  add(item: ShopItem): ShopButton {
    const button = new ShopButton(this.scene, this.audio, this.tips, item, {
      put: (size) => this.besides(button, size),
      across: () => (this.tall ? this.table.width : null),
      moves: () => this.isMoving,
    });
    button.setVisible(false);
    button.dress(this.look, this.stone);
    this.items.push({ item, button, onShelf: false, fits: false });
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
      this.scroll = 0;
      this.goal = null;
      this.open = "build";
    }
    this.state = state;
    this.total = this.defs.lists.more.count?.(state) ?? 0;
    for (const entry of this.items) {
      const face = entry.item.face(state);
      entry.onShelf = face !== null;
      if (face) {
        entry.button.show(face);
      }
    }
    const key = [
      ...this.items.map(({ onShelf }) => onShelf),
      this.defs.lesson(),
      this.total,
      this.open,
    ].join();
    if (key !== this.shelfKey) {
      this.arrange();
      this.shelfKey = key;
    }
    this.mark();
  }

  /** Puts a dot on each tab that is not open while he can pay for something there. */
  private mark(): void {
    for (const { id, pip } of this.tabs) {
      pip.setVisible(
        id !== this.open &&
          this.items.some(
            ({ item, button, fits }) => fits && button.ready && tabOf(item.list) === id,
          ),
      );
    }
  }

  /** Presses whatever is for sale under a key, whichever tab it is on. */
  key(key: string, repeat: boolean): boolean {
    const entry = this.items.find(({ item, fits }) => fits && item.key?.toLowerCase() === key);
    if (entry?.button.mystery && !repeat) {
      // What it explains is said beside it.
      this.show(tabOf(entry.item.list));
      if (!entry.button.whole) {
        this.goal = 0;
        this.halt();
      }
    }
    entry?.button.press(repeat);
    return entry !== undefined;
  }

  update(deltaMs: number): void {
    if (this.goal !== null) {
      const left = this.goal - this.scroll;
      const near = Math.abs(left) < 0.6;
      this.moveTo(near ? this.goal : this.scroll + left * (1 - Math.exp(-deltaMs / GLIDE)));
      this.goal = near ? null : this.goal;
    }
    for (const { button, fits } of this.items) {
      if (fits) {
        button.update(deltaMs);
      }
    }
  }

  /** How big a pixel is on the page for a finger. Null on a screen that is used with a mouse. */
  private get touch(): number | null {
    return this.tall || TOUCH ? this.scene.scale.zoom : null;
  }

  /** Sets out both tabs, from the top of each. */
  private arrange(): void {
    const { x, width } = this.area;
    const foot = this.area.y + this.area.height;
    const y = this.arrangeTabs();
    const count = (id: ListId): number =>
      this.items.filter(({ item, onShelf }) => onShelf && item.list === id).length;
    const [build, once] = [count("build"), count("once")];
    const more = Math.max(this.total, count("more"));
    const was = this.list;
    const now = shelve(width, foot - y, { build, more }, this.touch);
    this.list = { ...now, build, more, y, foot };
    this.scroll = this.moved(this.scroll, was);
    this.goal = this.goal === null ? null : this.moved(this.goal, was);

    const isOnce = this.open === "once";
    const bare = isOnce && once === 0;
    const second = this.arrangeSecond(y, foot);
    if (isOnce) {
      this.hint
        .setPosition(x + width - 5, second - LINE / 2)
        .setVisible(!bare && this.defs.lesson() && !this.locked)
        .setLetterSpacing(0);
    }
    const { plate, label } = this.empty;
    plate
      .setPosition(x, y)
      .setSize(width - 1, LINE - 1)
      .setVisible(bare);
    label.setPosition(Math.round(x + width / 2), y + LINE / 2).setVisible(bare);
    const heads = [build, more].filter((each) => each > 0).length;
    const end = isOnce
      ? second
      : y + heads * (now.head + now.gap) + (build + more) * (now.tall + now.gap);
    this.logo
      .setPosition(Math.round(x + width / 2), foot - 2)
      .setVisible(foot - end > this.logo.height + 6);
    this.settle();
  }

  /** Where the list has to be for the same row to be at the top as before, when `was` is how it was set out then. */
  private moved(at: number, was: Shelves & { more: number }): number {
    const { list } = this;
    if (at === 0) {
      return 0;
    }
    const lower = was.more > 0 && at >= was.moreAt;
    const rows = (at - (lower ? was.moreAt : 0)) / Math.max(1, was.tall + was.gap);
    const to = (lower ? list.moreAt : 0) + rows * (list.tall + list.gap);
    return Math.max(0, Math.min(this.last, to));
  }

  /** Two halves of one line. Returns where what is on them starts. */
  private arrangeTabs(): number {
    const { x, y, width } = this.area;
    const { tab: colors } = look(this.look);
    const zoom = this.touch;
    const tall = zoom === null ? TAB.height : Math.ceil(FINGER.good / zoom);
    const half = Math.floor(width / 2);
    this.tabs.forEach(({ id, plate, label, pip }, i) => {
      const current = id === this.open;
      const left = x + i * half;
      const wide = i === 0 ? half : width - 1 - half;
      plate
        .setPosition(left, y)
        .setSize(wide - (i === 0 ? 1 : 0), tall)
        .setFillStyle(current ? colors.open : colors.fill);
      label
        .setPosition(Math.round(left + wide / 2), Math.round(y + tall / 2) - 1)
        .setTint(current ? 0xff_ff_ff : colors.text);
      pip.setPosition(left + wide - 5, y + 4);
    });
    const gap = zoom === null ? TAB.gap : 1;
    this.back.setPosition(x, y + 2).setSize(width - 1, tall + gap - 2);
    return y + tall + gap;
  }

  /** Puts the rows, the names of the lists and the arrows where the list has moved to. A name stops at the top while its rows go by, and the next one pushes it out. */
  private settle(): void {
    const { x, width } = this.area;
    const { y, foot, head, tall, gap, build, more, moreAt } = this.list;
    const open = this.open === "build";
    const step = tall + gap;
    const start = y - Math.round(this.scroll);
    const put = ({ button }: Shelved, at: number): void => {
      const top = start + at + head + gap;
      const seen = open && top < foot && top + tall > y + head;
      button.setVisible(seen);
      if (seen) {
        button.place({ x, y: top, width, height: tall }, this.touch !== null);
        button.cutOff(
          y + head,
          foot + NEWS,
          top + tall > foot ? CUT_OFF : DEPTH.shop,
          this.scene.scale.zoom,
        );
      }
    };
    const slots = this.items.filter(({ item }) => item.list === "more");
    this.from = Math.max(0, Math.min(Math.floor((y - start - moreAt) / step), more - slots.length));
    slots.forEach((entry, slot) => {
      const row = this.from + slot;
      entry.fits = row < more;
      if (entry.fits) {
        put(entry, moreAt + row * step);
      } else {
        entry.button.setVisible(false);
      }
    });
    let row = 0;
    for (const entry of this.items) {
      if (entry.item.list === "build") {
        entry.fits = entry.onShelf;
        if (entry.fits) {
          put(entry, row * step);
          row += 1;
        } else {
          entry.button.setVisible(false);
        }
      }
    }

    const second = Math.max(y, start + moreAt);
    const tops = { build: more > 0 ? Math.min(y, second - head - gap) : y, more: second };
    const there = { build: build > 0 && tops.build > y - head, more: more > 0 && second < foot };
    const host = there.build ? "build" : "more";
    for (const { id, plate, label } of this.heads) {
      const top = tops[id];
      const depth = top + head > foot ? CUT_OFF : DEPTH.shop + OVER.head;
      const line = Math.round(top + head / 2) - 2;
      plate
        .setPosition(x, top)
        .setSize(width - 1, head - 1)
        .setVisible(open && there[id])
        .setDepth(depth);
      label
        .setPosition(x + 6, line)
        .setVisible(open && there[id])
        .setDepth(depth);
      if (open && id === host) {
        // The place at the end is for the way up.
        const spare = this.last > 0 ? ARROW.width - 4 : 0;
        this.hint
          .setLetterSpacing(spare > 0 && width < NARROW ? -1 : 0)
          .setPosition(x + width - 5 - spare, line)
          .setVisible(this.defs.lesson() && !this.locked)
          .setDepth(depth);
      }
    }
    if (!open) {
      this.hint.setDepth(DEPTH.shop);
    }
    this.point();
  }

  /** Draws the arrow at each end that has more of the list past it. */
  private point(): void {
    const { x, width } = this.area;
    const { y, foot, head } = this.list;
    const reach = this.touch === null ? 18 : Math.ceil(FINGER.good / this.touch);
    const { tab, plate: sign } = look(this.look);
    const news = foot + NEWS;
    const left = x + width - 1 - ARROW.width;
    for (const { way, art, zone } of this.arrows) {
      const more = way < 0 ? this.scroll > 0.5 : this.scroll < this.last - 0.5;
      const there = this.open === "build" && !this.locked && more;
      art.clear().setVisible(there);
      zone.setVisible(there);
      if (!there) {
        continue;
      }
      const top = way < 0 ? y : news - ARROW.height - 1;
      if (way > 0) {
        art.fillStyle(sign.trim).fillRect(left - 1, top - 1, ARROW.width + 2, ARROW.height + 2);
        art.fillStyle(tab.open).fillRect(left, top, ARROW.width, ARROW.height + 1);
      }
      const middle = left + ARROW.width / 2;
      const high = top + (way < 0 ? Math.floor((head - 6) / 2) : 3);
      for (const [color, rim] of [
        [PALETTE.ink, 1],
        [PALETTE.gold, 0],
      ] as const) {
        art.fillStyle(color);
        for (let row = 0; row < 5; row++) {
          const half = (way < 0 ? row : 4 - row) + 1;
          art.fillRect(middle - half - rim, high + row - rim, (half + rim) * 2, 1 + rim * 2);
        }
      }
      zone
        .setPosition(x + width - ARROW.reach, way < 0 ? y - 1 : news - reach)
        .setSize(ARROW.reach, reach);
    }
  }

  /** What happens once, with a line of words to spare under it. Returns where it ends. */
  private arrangeSecond(y: number, foot: number): number {
    const { x, width } = this.area;
    const shelf = this.items.filter(({ item }) => item.list === "once");
    const there = shelf.filter(({ onShelf }) => onShelf);
    const { tall, gap } = share(width, foot - y - LINE, there.length, 0, this.touch);
    shelf.forEach((entry) => {
      entry.fits = entry.onShelf;
      entry.button.setVisible(entry.onShelf && this.open === "once");
    });
    there.forEach(({ button }, i) => {
      button.place({ x, y: y + i * (tall + gap), width, height: tall }, this.touch !== null);
      button.cutOff(y, foot + NEWS, DEPTH.shop, this.scene.scale.zoom);
    });
    return y + (there.length > 0 ? there.length * (tall + gap) : LINE) + LINE;
  }
}
