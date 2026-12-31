import type Phaser from "phaser";
import type { Rect } from "../layout.ts";
import { cropped } from "./crop.ts";

/** A finger that has moved this far is moving something, and which way it went by then is the way it goes on. */
const SLIP = 6;
/** Let go of this far along it turns the page, or sooner if it was still moving this fast, in pixels a millisecond. */
const FAR = 0.25;
const FAST = 0.25;
/** A finger that has stood still for so many milliseconds before it lifts is no flick. */
const FRESH = 80;
/** How much of the way of the finger a page goes that has none next to it. */
const STIFF = 0.2;
/** How fast it goes to where it belongs, in milliseconds. */
const GLIDE = 45;

/** What turns to the page after this one, or the one before. Null where there is none. */
export type Turn = (by: -1 | 1) => (() => void) | null;

interface Shown {
  root: Phaser.GameObjects.Container;
  area: Rect;
  turn: Turn;
}

interface Hand {
  id: number;
  x: number;
  y: number;
  way: "across" | "along" | null;
  act: (() => void) | null;
  /** Where it was last, when, and how fast it went. */
  last: number;
  ms: number;
  speed: number;
}

/** The part of a page that a finger swipes to the next one. A swipe goes across or along from its start, and never both. */
export class Leaf {
  private readonly scene: Phaser.Scene;
  private readonly calm: () => boolean;
  private shown: Shown | null = null;
  private hand: Hand | null = null;
  private at = 0;
  /** What it does once it has gone out of sight, and to which side that is. */
  private going: { side: -1 | 1; act: () => void } | null = null;

  constructor(scene: Phaser.Scene, calm: () => boolean) {
    this.scene = scene;
    this.calm = calm;
    const { input, time } = scene;
    input.on("pointermove", ({ id, worldX, worldY }: Phaser.Input.Pointer) => {
      if (this.hand?.id === id) {
        this.move(this.hand, worldX, worldY, time.now);
      }
    });
    const lift = ({ id }: Phaser.Input.Pointer): void => {
      if (this.hand?.id === id) {
        this.lift(this.hand, time.now);
      }
    };
    input.on("pointerup", lift);
    input.on("pointerupoutside", lift);
  }

  /** Which way the finger moves things. Null until that is plain. */
  get way(): Hand["way"] {
    return this.hand?.way ?? null;
  }

  /** Where to put what is swiped. Only what is inside the area is drawn. */
  add(card: Phaser.GameObjects.Container, area: Rect, turn: Turn): Phaser.GameObjects.Container {
    const { scene } = this;
    const under = scene.add
      .zone(area.x, area.y, area.width, area.height)
      .setOrigin(0)
      .setInteractive()
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => this.hold(pointer));
    const root = cropped(scene, [], () =>
      this.at === 0
        ? null
        : {
            x: card.x + area.x * card.scale,
            y: card.y + area.y * card.scale,
            width: area.width * card.scale,
            height: area.height * card.scale,
          },
    );
    card.add([under, root]);
    this.shown = { root, area, turn };
    this.hand = null;
    root.setX(this.at);
    return root;
  }

  /** Nothing is there to be swiped anymore. */
  clear(): void {
    this.shown = null;
    this.hand = null;
  }

  /** The page is closed, so nothing is on its way. */
  reset(): void {
    this.clear();
    this.going = null;
    this.at = 0;
  }

  /** Something on it is pressed. The mouse does it at once, and a finger as it lifts, unless it has moved. */
  hold({ id, wasTouch, worldX, worldY }: Phaser.Input.Pointer, act: (() => void) | null = null) {
    if (!wasTouch) {
      act?.();
      return;
    }
    if (this.hand !== null) {
      return;
    }
    // What was on its way out is no longer there to be pressed.
    const pressed = this.going ? null : act;
    this.arrive();
    this.hand = {
      id,
      x: worldX,
      y: worldY,
      way: null,
      act: pressed,
      last: worldX,
      ms: this.scene.time.now,
      speed: 0,
    };
  }

  update(deltaMs: number): void {
    const { shown, going, hand } = this;
    if (!shown || (hand?.way === "across" && !going)) {
      return;
    }
    const goal = going ? going.side * shown.area.width : 0;
    this.at += (goal - this.at) * (1 - Math.exp(-deltaMs / GLIDE));
    if (Math.abs(goal - this.at) < (going ? shown.area.width * 0.1 : 0.5)) {
      this.at = 0;
      if (going) {
        this.going = null;
        // The next one comes in from the other side.
        this.at = -going.side * shown.area.width;
        going.act();
      }
    }
    this.shown?.root.setX(Math.round(this.at));
  }

  /** Whatever is on its way is there at once, for a finger that is already back. */
  private arrive(): void {
    const { going } = this;
    this.going = null;
    this.at = 0;
    going?.act();
    this.shown?.root.setX(0);
  }

  private move(hand: Hand, x: number, y: number, now: number): void {
    const [across, along] = [x - hand.x, y - hand.y];
    if (hand.way === null) {
      if (Math.hypot(across, along) <= SLIP) {
        return;
      }
      hand.way = Math.abs(across) > Math.abs(along) ? "across" : "along";
      hand.act = null;
    }
    if (now > hand.ms) {
      hand.speed = (x - hand.last) / (now - hand.ms);
      hand.last = x;
      hand.ms = now;
    }
    if (hand.way === "across" && this.shown && !this.calm()) {
      const next = this.shown.turn(across < 0 ? 1 : -1);
      this.at = across * (next ? 1 : STIFF);
      this.shown.root.setX(Math.round(this.at));
    }
  }

  private lift({ x, way, act, last, ms, speed }: Hand, now: number): void {
    this.hand = null;
    if (way === null) {
      act?.();
    }
    const { shown } = this;
    if (way !== "across" || !shown) {
      return;
    }
    const across = last - x;
    const side = across < 0 ? -1 : 1;
    const flicked = now - ms < FRESH && speed * side > FAST;
    const turned = flicked || (Math.abs(across) > shown.area.width * FAR && speed * side >= 0);
    const next = turned ? shown.turn(side < 0 ? 1 : -1) : null;
    if (next && this.calm()) {
      next();
    } else if (next) {
      this.going = { side, act: next };
    }
  }
}
