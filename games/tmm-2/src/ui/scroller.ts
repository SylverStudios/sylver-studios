import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import type { AudioDirector } from "../audio/director.ts";
import type { Rect } from "../layout.ts";
import type { Settings } from "../settings.ts";
import { cropped } from "./crop.ts";
import type { Leaf } from "./leaf.ts";
import { Roll } from "./roll.ts";

/** How wide the bar beside a long page is, and how tall the arrow at each of its ends. */
export const BAR = 18;
/** How far one press of a key moves it, and how much stays in sight when a whole page goes by. */
const STEP = 28;
const KEPT = 24;
const TROUGH = 0xe9_e0_ca;
const EDGE = 0xc9_bf_a6;

interface Shown {
  card: Phaser.GameObjects.Container;
  /** What is seen of it, on the card. */
  window: Rect;
  body: Phaser.GameObjects.Container;
  bar: Phaser.GameObjects.Graphics;
  presses: ReadonlyArray<Phaser.GameObjects.Zone>;
  tall: number;
}

/** What there is to press on a page, from the top of that. */
export interface Press extends Rect {
  act: () => void;
}

/** A page on paper that may be longer than there is room for. It moves under the wheel, a finger, the keys and a bar beside it. */
export class Scroller {
  private readonly scene: Phaser.Scene;
  private readonly audio: AudioDirector;
  private readonly settings: Readonly<Settings>;
  /** What it is on. A finger that goes across moves that. */
  private readonly leaf: Leaf;
  /** Whether something is in front of it, so that it stays where it is. */
  private readonly behind: () => boolean;
  private readonly roll = new Roll();
  private shown: Shown | null = null;
  /** The finger on the bar, and how far below the top of the thumb it is. */
  private thumb: { id: number; under: number } | null = null;

  constructor(
    scene: Phaser.Scene,
    {
      audio,
      settings,
      leaf,
      behind = () => false,
    }: {
      audio: AudioDirector;
      settings: Readonly<Settings>;
      leaf: Leaf;
      behind?: () => boolean;
    },
  ) {
    this.scene = scene;
    this.audio = audio;
    this.settings = settings;
    this.leaf = leaf;
    this.behind = behind;
    const { input, time } = scene;
    input.on("pointermove", ({ id, worldY, wasTouch }: Phaser.Input.Pointer) => {
      if (!this.live) {
        return;
      }
      this.slideThumb(id, worldY);
      if (leaf.way === "across") {
        this.roll.halt();
      } else if (!wasTouch || leaf.way !== null) {
        this.roll.drag(id, worldY, time.now);
      }
    });
    const lift = ({ id }: Phaser.Input.Pointer): void => {
      if (this.thumb?.id === id) {
        this.thumb = null;
      }
      if (this.live) {
        // A flick carries on after the finger, which is more movement than somebody may want.
        this.roll.lift(id, this.settings.reducedMotion ? Infinity : time.now);
      }
    };
    input.on("pointerup", lift);
    input.on("pointerupoutside", lift);
    input.on("wheel", ({ event }: Phaser.Input.Pointer) => {
      if (this.live && "deltaMode" in event) {
        this.roll.wheel(event, scene.scale.displayScale.y, time.now);
      }
    });
  }

  /** Where on the screen a page is that has more than is seen of it. */
  get window(): Rect | null {
    const { live } = this;
    if (!live || this.roll.last === 0) {
      return null;
    }
    const { card, window: seen } = live;
    return {
      x: card.x + seen.x * card.scale,
      y: card.y + seen.y * card.scale,
      width: seen.width * card.scale,
      height: seen.height * card.scale,
    };
  }

  private get live(): Shown | null {
    return this.shown?.body.active && !this.behind() ? this.shown : null;
  }

  /** Another page, from its top. */
  reset(): void {
    this.roll.reset();
    this.thumb = null;
  }

  /** Puts a page on a leaf of a card, `tall` from its top. If that is more than the window has, the bar takes the last of its width. */
  show(
    card: Phaser.GameObjects.Container,
    on: Phaser.GameObjects.Container,
    window: Rect,
    {
      parts,
      tall,
      presses,
    }: {
      parts: Array<Phaser.GameObjects.GameObject>;
      tall: number;
      presses: ReadonlyArray<Press>;
    },
  ): void {
    const { scene } = this;
    const over = Math.max(0, tall - window.height);
    const under = scene.add
      .zone(window.x, window.y, window.width, window.height)
      .setOrigin(0)
      .setInteractive()
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => this.grab(pointer));
    // A browser opens a page only for a finger that has been lifted, and that is when it acts.
    const zones = presses.map(({ x, y, width, height, act }) =>
      scene.add
        .zone(x, y, width, height)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true })
        .on("pointerdown", (pointer: Phaser.Input.Pointer) => this.grab(pointer, act)),
    );
    const body = cropped(scene, [...parts, ...zones], () =>
      over > 0
        ? {
            x: card.x + window.x * card.scale,
            y: card.y + window.y * card.scale,
            width: window.width * card.scale,
            height: window.height * card.scale,
          }
        : null,
    );
    body.setX(window.x);
    const bar = scene.add.graphics();
    on.add([under, body, bar]);
    this.shown = { card, window, body, bar, presses: zones, tall };
    this.roll.fit(over);
    if (over > 0) {
      this.addBar(card, on, window);
    }
    this.slide();
  }

  /** Whether that is a key that moves it. */
  key(key: string): boolean {
    const { live, roll } = this;
    if (!live) {
      return false;
    }
    const by = {
      arrowdown: STEP,
      arrowup: -STEP,
      pagedown: this.page,
      pageup: -this.page,
      " ": this.page,
      home: -roll.last,
      end: roll.last,
    }[key.toLowerCase()];
    if (by === undefined) {
      return false;
    }
    roll.by(by);
    return true;
  }

  update(deltaMs: number): void {
    if (this.live) {
      this.roll.update(this.settings.reducedMotion ? Infinity : deltaMs);
      this.slide();
    }
  }

  private get page(): number {
    return (this.shown?.window.height ?? 0) - KEPT;
  }

  private grab(pointer: Phaser.Input.Pointer, act?: () => void): void {
    this.leaf.hold(pointer);
    this.roll.grab(pointer.id, pointer.worldY, this.scene.time.now, act);
  }

  private addBar(
    card: Phaser.GameObjects.Container,
    on: Phaser.GameObjects.Container,
    { x, y, width, height }: Rect,
  ): void {
    const zone = (top: number, tall: number) => {
      const made = this.scene.add
        .zone(x + width - BAR, top, BAR, tall)
        .setOrigin(0)
        .setInteractive({ useHandCursor: true });
      on.add(made);
      return made;
    };
    for (const way of [-1, 1] as const) {
      zone(way < 0 ? y : y + height - BAR, BAR).on("pointerdown", () => {
        this.audio.play("ui-press", 0.4);
        this.roll.by(way * this.page);
      });
    }
    zone(y + BAR, height - BAR * 2).on("pointerdown", ({ id, worldY }: Phaser.Input.Pointer) => {
      const { top, tall } = this.thumbAt(this.shown!);
      const at = worldY - card.y - top;
      this.thumb = { id, under: at >= 0 && at <= tall ? at : tall / 2 };
      this.slideThumb(id, worldY);
    });
  }

  private slideThumb(id: number, worldY: number): void {
    const { live, thumb, roll } = this;
    if (live && thumb?.id === id) {
      const { from, room } = this.thumbAt(live);
      roll.to(((worldY - live.card.y - thumb.under - from) / room) * roll.last);
    }
  }

  /** The thumb says how far he is, and how much of the page he sees. */
  private thumbAt({ window, tall: all }: Shown) {
    const trough = window.height - BAR * 2;
    const tall = Math.max(BAR, Math.round((trough * window.height) / all));
    const from = window.y + BAR;
    const room = trough - tall;
    return { from, room, tall, top: from + Math.round((room * this.roll.at) / this.roll.last) };
  }

  private slide(): void {
    const { live, roll } = this;
    if (!live) {
      return;
    }
    const { window, body, bar, presses } = live;
    body.setY(window.y - roll.at);
    document.body.dataset["scrolled"] = `${roll.at}/${roll.last}`;
    presses.forEach((zone) => {
      const middle = zone.y + zone.height / 2 - roll.at;
      zone.input!.enabled = middle >= 0 && middle <= window.height;
    });
    bar.clear();
    if (roll.last === 0) {
      return;
    }
    const x = window.x + window.width - BAR;
    const { top, tall } = this.thumbAt(live);
    bar
      .fillStyle(EDGE)
      .fillRect(x + 4, window.y, BAR - 4, window.height)
      .fillStyle(TROUGH)
      .fillRect(x + 5, window.y, BAR - 6, window.height)
      .fillStyle(PALETTE.ink)
      .fillRect(x + 4, top, BAR - 4, tall)
      .fillStyle(PALETTE.crimson)
      .fillRect(x + 5, top + 1, BAR - 6, tall - 2);
    for (const way of [-1, 1] as const) {
      const at = way < 0 ? window.y : window.y + window.height - BAR;
      const more = way < 0 ? roll.at > 0 : roll.at < roll.last;
      bar
        .fillStyle(EDGE)
        .fillRect(x + 4, at, BAR - 4, BAR)
        .fillStyle(TROUGH)
        .fillRect(x + 5, at + 1, BAR - 6, BAR - 2)
        .fillStyle(more ? PALETTE.crimson : EDGE);
      for (let row = 0; row < 4; row++) {
        const half = (way < 0 ? row : 3 - row) + 1;
        bar.fillRect(x + 11 - half, at + 7 + row, half * 2, 1);
      }
    }
  }
}
