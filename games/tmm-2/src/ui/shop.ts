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
import { ARROW, drawSign } from "./arrow.ts";
import { ShopButton } from "./button.ts";
import type { ButtonFace, ButtonOptions } from "./button.ts";
import { FINGER, NEWS, shelve } from "./shelves.ts";
import type { Shelves } from "./shelves.ts";
import type { Tips } from "./tips.ts";

/** One thing on a list. The same thing keeps its id for as long as it keeps its row. */
export interface Row {
  id: string;
  ready: boolean;
}

/** One of the lists: what its tab is called, what that means, and what is on it now, from the top. */
export interface TabDef {
  label: string;
  tip: Tip;
  rows: ReadonlyArray<Row>;
}

export interface ShopDefs {
  /** From the left. A list that is alone has no tab. */
  tabs: (state: GameState) => ReadonlyArray<TabDef>;
  /** What a tab says once nothing is left on it. */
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
/** Above the rows, from the bottom up: what hides the ones that have gone by, the tabs, the arrows. */
const OVER = { back: 0.2, tab: 0.3, arrow: 0.4 };
/** Turns to the next tab. */
const TURN_KEY = "0";
/** Under the news, and under whatever is over the shop. */
const CUT_OFF = DEPTH.hud - 1;
/** How tall the tabs are for a mouse, and how far they are from what is on them. */
const TAB = { height: 17, gap: 2 };
const MOST_TABS = 3;
/** A line of words over the first row. */
const LINE = 13;
const TOUCH = matchMedia("(hover: none)").matches;

export interface ShopItem extends ButtonOptions {
  /** Whether it is always first on the first tab. If not it sells whatever is in its place on the tab that is open: see `first`. */
  fixed?: boolean;
  /** What the button says now. Null keeps it off the shelf. */
  face: (state: GameState) => ButtonFace | null;
}

interface Shelved {
  item: ShopItem;
  button: ShopButton;
  onShelf: boolean;
}

/** Everything for sale, on up to three tabs. Each is one list, and works the same. */
export class Shop {
  private readonly scene: Phaser.Scene;
  private readonly audio: AudioDirector;
  private readonly tips: Tips;
  private readonly items: Array<Shelved> = [];
  private readonly defs: ShopDefs;
  private readonly tabs: ReadonlyArray<{
    plate: Phaser.GameObjects.Rectangle;
    label: Phaser.GameObjects.BitmapText;
    pip: Phaser.GameObjects.Arc;
  }>;
  private readonly hint: {
    plate: Phaser.GameObjects.Rectangle;
    label: Phaser.GameObjects.BitmapText;
  };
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
    pip: Phaser.GameObjects.Arc;
    zone: Phaser.GameObjects.Zone;
  }>;
  /** How far the list has moved up, and where it is gliding to. */
  private scroll = 0;
  private goal: number | null = null;
  /** Lets go of the list, if a finger has it. */
  private drop: () => void = () => {};
  /** How its rows are set out, and where it begins and ends on the screen. */
  private list: Shelves & { y: number; foot: number } = {
    tall: 0,
    gap: 0,
    stops: [0],
    y: 0,
    foot: 0,
  };
  /** What is on the tab that is open: first what is always there, and then its list. */
  private rows: ReadonlyArray<Row> = [];
  /** How many rows of its list are above the first in sight. */
  private from = 0;
  private locked = false;
  private area: Rect = { x: 0, y: 0, width: 150, height: 200 };
  private table: Rect = this.area;
  private state: GameState;
  private shelfKey = "";
  private look: EraId = FIRST_LOOK;
  private stone: string | undefined;
  /** Which tab, from the left. */
  private open = 0;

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
    const dot = () => scene.add.circle(0, 0, 3, PALETTE.green).setStrokeStyle(1, PALETTE.ink);
    this.tabs = Array.from({ length: MOST_TABS }, (_, i) => {
      const { plate, label } = plated("");
      plate.setDepth(DEPTH.shop + OVER.tab);
      label.setDepth(DEPTH.shop + OVER.tab);
      label.setOrigin(0.5).setCenterAlign();
      const spot = {
        bounds: () => (plate.visible ? plate.getBounds() : null),
        tip: () => this.defs.tabs(this.state)[i]!.tip,
        press: true,
      };
      tips.add(spot);
      plate
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
          tips.tap(pointer, () => this.show(i), spot);
        });
      const pip = dot().setDepth(DEPTH.shop + OVER.tab);
      return { plate, label, pip };
    });
    this.hint = plated("HOLD TO READ");
    this.hint.label.setOrigin(0.5);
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
      pip: dot().setDepth(DEPTH.shop + OVER.arrow),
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

  /** While there is something to decide nothing moves. */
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

  /** The button that sells a row of the list on the open tab, while it is in sight. */
  at(row: number): ShopButton | undefined {
    const button = this.slots[row - this.from]?.button;
    return button?.visible ? button : undefined;
  }

  /** Where to press to get at something on a tab, by its row or its button: there, or first the tab. Null when it is not for sale, or not all in sight. */
  way(tab: number, what: number | ShopButton): { at: Rect; to: "button" | "tab" } | null {
    if (tab !== this.open) {
      return { at: this.tabs[tab]!.plate.getBounds(), to: "tab" };
    }
    const button = typeof what === "number" ? this.at(what) : what;
    return button?.whole ? { at: button.area, to: "button" } : null;
  }

  /** The tab that is open already goes back to the top of its list. */
  private show(tab: number): void {
    if (tab !== this.open) {
      this.halt();
      this.open = tab;
      this.scroll = 0;
      this.audio.play("ui-press", 0.5);
      this.refresh(this.state);
    } else if (this.scroll > 0) {
      this.audio.play("ui-press", 0.5);
      this.goal = 0;
    }
  }

  /** Which tab is open, from the left. */
  get tab(): number {
    return this.open;
  }

  /** Which row of its list the first button sells that is not always there. */
  get first(): number {
    return this.from;
  }

  /** What is always first, while it is for sale. */
  private get fixed(): ReadonlyArray<Shelved> {
    return this.items.filter(({ item, onShelf }) => onShelf && item.fixed && this.open === 0);
  }

  private get slots(): ReadonlyArray<Shelved> {
    return this.items.filter(({ item }) => !item.fixed);
  }

  /** The rows of a list that are all in sight, from one to before another. Null while it is not the open one. */
  sight(tab: number): { from: number; to: number } | null {
    if (tab !== this.open) {
      return null;
    }
    const whole = this.slots.map(({ button }) => button.whole);
    return whole.includes(true)
      ? { from: this.from + whole.indexOf(true), to: this.from + whole.lastIndexOf(true) + 1 }
      : { from: 0, to: 0 };
  }

  /** Moves the list no further than it takes for one row to be all in sight. Not while a finger or the mouse is on it, and then it returns false. */
  bring(tab: number, row: number): boolean {
    const { mousePointer, isOver, manager } = this.scene.input;
    const pointed =
      isOver && !mousePointer.wasTouch && this.isOver(mousePointer.worldX, mousePointer.worldY);
    if (this.open !== tab || pointed || manager.pointers.some(({ isDown }) => isDown)) {
      return false;
    }
    const { stops, tall, gap, y, foot } = this.list;
    const top = (this.fixed.length + row) * (tall + gap);
    const under = top + tall - (foot - y);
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
    const { y, foot, gap, tall } = this.list;
    const whole = Math.floor((foot - y) / (tall + gap));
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
    this.items.push({ item, button, onShelf: false });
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
    [this.hint, this.empty].forEach(({ plate, label }) => {
      plate.setFillStyle(tab.open).setStrokeStyle(1, sign.trim);
      label.setTint(plate === this.hint.plate ? PALETTE.gold : 0xff_ff_ff);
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
      this.open = 0;
      this.rows = [];
      this.from = 0;
    }
    this.state = state;
    const print = (entry: Shelved): void => {
      const face = entry.item.face(state);
      entry.onShelf = face !== null;
      if (face) {
        entry.button.show(face);
      }
    };
    this.items.filter(({ item }) => item.fixed).forEach(print);
    const rows = [
      ...this.fixed.map(({ button }) => ({ id: button.name, ready: button.ready })),
      ...this.defs.tabs(state)[this.open]!.rows,
    ];
    const key = [state.era, this.open, this.defs.lesson(), ...rows.map(({ id }) => id)].join();
    const was = this.rows;
    this.rows = rows;
    if (key !== this.shelfKey) {
      this.arrange(was);
      this.shelfKey = key;
    }
    this.slots.forEach(print);
    this.mark();
  }

  /** Puts a dot wherever there is something that he can pay for and cannot see: on the tab that is not open, and on an arrow. */
  private mark(): void {
    const defs = this.defs.tabs(this.state);
    this.tabs.forEach(({ pip }, i) => {
      const always = this.items.filter(({ item, onShelf }) => item.fixed && onShelf && i === 0);
      pip.setVisible(
        i !== this.open &&
          (defs[i]?.rows.some(({ ready }) => ready) === true ||
            always.some(({ button }) => button.ready)),
      );
    });
    const { y, foot, tall, gap } = this.list;
    const start = y - Math.round(this.scroll);
    for (const { way, art, pip } of this.arrows) {
      const past = (i: number): boolean => {
        const top = start + i * (tall + gap);
        return way < 0 ? top < y : top + tall > foot;
      };
      pip.setVisible(art.visible && this.rows.some(({ ready }, i) => ready && past(i)));
    }
  }

  /** Presses whatever is for sale under a key: what is always there on any tab, and the rest where it is in sight. */
  key(key: string, repeat: boolean): boolean {
    if (key === TURN_KEY) {
      const { length } = this.defs.tabs(this.state);
      if (!repeat && length > 1) {
        this.show((this.open + 1) % length);
      }
      return true;
    }
    const entry = this.items.find(
      ({ item, button, onShelf }) =>
        onShelf && item.key?.toLowerCase() === key && (item.fixed || button.visible),
    );
    // On its way past, a row may have been meant for another.
    if (entry && (entry.item.fixed || !this.isMoving)) {
      entry.button.press(repeat);
    }
    return entry !== undefined;
  }

  update(deltaMs: number): void {
    if (this.goal !== null) {
      const left = this.goal - this.scroll;
      const near = Math.abs(left) < 0.6;
      this.moveTo(near ? this.goal : this.scroll + left * (1 - Math.exp(-deltaMs / GLIDE)));
      this.goal = near ? null : this.goal;
    }
    for (const { button, onShelf } of this.items) {
      if (onShelf) {
        button.update(deltaMs);
      }
    }
  }

  /** How big a pixel is on the page for a finger. Null on a screen that is used with a mouse. */
  private get touch(): number | null {
    return this.tall || TOUCH ? this.scene.scale.zoom : null;
  }

  /** Sets out the tab that is open. `was` is what was on it before. */
  private arrange(was: ReadonlyArray<Row>): void {
    const { x, width } = this.area;
    const foot = this.area.y + this.area.height;
    const top = this.arrangeTabs();
    const lesson = this.defs.lesson();
    const across = Math.round(x + width / 2);
    const y = top + (lesson ? LINE : 0);
    const before = this.list;
    this.list = { ...shelve(width, foot - y, this.rows.length, this.touch), y, foot };
    this.follow(was, before);

    this.hint.plate
      .setPosition(x, top)
      .setSize(width - 1, LINE - 2)
      .setVisible(lesson);
    this.hint.label.setPosition(across, top + LINE / 2 - 1).setVisible(lesson);
    const bare = this.rows.length === 0;
    this.empty.plate
      .setPosition(x, y)
      .setSize(width - 1, LINE)
      .setVisible(bare);
    this.empty.label.setPosition(across, y + LINE / 2).setVisible(bare);
    const end = y + Math.max(LINE, this.rows.length * (this.list.tall + this.list.gap));
    this.logo.setPosition(across, foot - 2).setVisible(foot - end > this.logo.height + 6);
    this.settle();
  }

  /** Whatever was at the top stays there when rows come or go. At the very top, what is new comes in over it. */
  private follow(was: ReadonlyArray<Row>, before: Shelves): void {
    const step = this.list.tall + this.list.gap;
    const each = Math.max(1, before.tall + before.gap);
    const top = Math.floor(this.scroll / each);
    const now = this.rows.findIndex(({ id }) => id === was[top]?.id);
    const by = now < 0 ? 0 : now - top;
    const moved = (at: number): number => Math.max(0, Math.min(this.last, (at / each + by) * step));
    if (this.scroll === 0 && this.goal === null) {
      this.scroll = this.locked ? 0 : moved(0);
      this.goal = this.scroll > 0 ? 0 : null;
      return;
    }
    this.goal = this.goal ? this.restNear(moved(this.goal)) : this.goal;
    this.scroll = moved(this.scroll);
  }

  /** All in one line, each as wide as its name needs. Returns where what is on them starts. */
  private arrangeTabs(): number {
    const { x, y, width } = this.area;
    const { tab: colors } = look(this.look);
    const defs = this.defs.tabs(this.state);
    const count = defs.length > 1 ? defs.length : 0;
    const zoom = this.touch;
    const tall = zoom === null ? TAB.height : Math.ceil(FINGER.good / zoom);
    this.tabs.forEach(({ label }, i) => label.setText(i < count ? defs[i]!.label : ""));
    const words = this.tabs.reduce((sum, { label }) => sum + label.width, 0);
    const spare = (width - words) / Math.max(1, count);
    let left = x;
    this.tabs.forEach(({ plate, label, pip }, i) => {
      const there = i < count;
      plate.setVisible(there);
      label.setVisible(there);
      if (!there) {
        return;
      }
      const current = i === this.open;
      const wide = i === count - 1 ? x + width - 1 - left : Math.round(label.width + spare) - 1;
      plate
        .setPosition(left, y)
        .setSize(wide, tall)
        .setFillStyle(current ? colors.open : colors.fill);
      label
        .setPosition(Math.round(left + wide / 2), Math.round(y + tall / 2) - 1)
        .setTint(current ? 0xff_ff_ff : colors.text);
      pip.setPosition(left + wide - 4, y + 3);
      left += wide + 1;
    });
    const gap = zoom === null ? TAB.gap : 1;
    this.back
      .setPosition(x, y + 2)
      .setSize(width - 1, tall + gap - 2)
      .setVisible(count > 0);
    return count > 0 ? y + tall + gap : y;
  }

  /** Puts the rows and the arrows where the list has moved to. */
  private settle(): void {
    const { x, width } = this.area;
    const { y, foot, tall, gap } = this.list;
    const step = tall + gap;
    const start = y - Math.round(this.scroll);
    const { fixed, slots } = this;
    this.from = Math.max(0, Math.floor((y - start) / step) - fixed.length);
    const put = ({ button }: Shelved, row: number): void => {
      const top = start + row * step;
      const seen = row < this.rows.length && top < foot && top + tall > y;
      button.setVisible(seen);
      if (seen) {
        button.place({ x, y: top, width, height: tall }, this.touch !== null);
        button.cutOff(
          y,
          foot + NEWS,
          top < y || top + tall > foot ? CUT_OFF : DEPTH.shop,
          this.scene.scale.zoom,
        );
      }
    };
    for (const each of this.items) {
      if (each.item.fixed && !fixed.includes(each)) {
        each.button.setVisible(false);
      }
    }
    fixed.forEach(put);
    slots.forEach((entry, i) => put(entry, fixed.length + this.from + i));
    this.point();
  }

  /** Draws an arrow for each way that has more of the list past it. They stand side by side on the news, so that neither covers what is new. */
  private point(): void {
    const { x, width } = this.area;
    const { foot } = this.list;
    const tall = this.touch === null ? 18 : Math.ceil(FINGER.good / this.touch);
    const news = foot + NEWS;
    const step = ARROW.width + 2;
    for (const { way, art, pip, zone } of this.arrows) {
      const more = way < 0 ? this.scroll > 0.5 : this.scroll < this.last - 0.5;
      const there = !this.locked && more;
      art.clear().setVisible(there);
      zone.setVisible(there);
      const left = x + width - 1 - ARROW.width - (way < 0 ? step : 0);
      if (there) {
        drawSign(art, left, news - ARROW.height - 1, way, look(this.look));
        pip.setPosition(left, news - ARROW.height - 1);
      }
      zone.setPosition(left - 1, news - tall).setSize(step, tall);
    }
    this.mark();
  }
}
