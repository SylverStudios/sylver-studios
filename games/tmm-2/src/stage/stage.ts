import type Phaser from "phaser";
import type { EraId } from "../economy/eras.ts";
import type { AudioDirector } from "../audio/director.ts";
import type { GameState } from "../economy/economy.ts";
import type { Juice, Point } from "../juice/juice.ts";
import type { Layout, Rect } from "../layout.ts";
import type { Settings } from "../settings.ts";
import type { Banner } from "../ui/banner.ts";
import type { Dusk } from "../ui/dusk.ts";
import type { Floor } from "../ui/floor.ts";
import type { Hush } from "../ui/hush.ts";
import type { Overlays } from "../ui/overlays.ts";
import type { Shop } from "../ui/shop.ts";
import type { Tips } from "../ui/tips.ts";
import type { Trump } from "../ui/trump.ts";

/** Whatever map is lying on the table. */
export interface TableMap {
  readonly titleBounds: Rect | null;
  /** Takes its name away while something would cover part of it, and the name of each place that is covered. */
  hideNames: (title: boolean, isCovered: (place: Rect) => boolean) => void;
  /** What was last found under a finger or the mouse. */
  readonly pointed: { area: Rect } | null;
  dress: (id: EraId) => void;
  place: (rect: Rect) => void;
  restore: (state: GameState) => void;
  show: (state: GameState) => void;
  find: (point: Point, reach: number) => Rect | null;
  /** Bounces something as it pays up, and says where its money came from. */
  collect: () => { at: Point } | null;
  stamp: (id: string, texture: string, at: Point | string) => Point;
  locate: (at: Point | string) => Point;
  middle: (name: string) => Point;
}

/** One of his posts on the map. */
export interface Landed extends Rect {
  /** Its paper and the plate under it, each to the edge of its frame. */
  parts: ReadonlyArray<Rect>;
}

/** A clip of his, and when he said it. */
export interface Greeting {
  clip: string;
  at: number;
}

/** Everything a mechanic may use on screen. */
export interface Stage {
  scene: Phaser.Scene;
  audio: AudioDirector;
  juice: Juice;
  banner: Banner;
  /** Whose turn it is to be read. Every card asks it. */
  floor: Floor;
  tips: Tips;
  /** Whether he is asleep to a press, and the mouse, for whatever holds its time while it is pointed at. */
  hush: Pick<Hush, "asleep" | "mouse">;
  /** What it has to be told is open over the game. */
  dusk: Pick<Dusk, "covers">;
  shop: Shop;
  overlays: Overlays;
  map: TableMap;
  trump: Trump;
  settings: Readonly<Settings>;
  readonly state: GameState;
  /** How the room and everything in it looks now. It changes behind the curtain. */
  readonly look: EraId;
  /** Whether the letter that opens the game has been put away. */
  readonly started: boolean;
  /** Where the last thing to cross the screen was when it went. */
  crossed: Point;
  /** Where a post of his has landed on the map, until it leaves. Nothing is read from behind it. */
  landed: Landed | null;
  /** Where the card about somebody who has turned up is, while it is there. The same goes for that. */
  arrived: Rect | null;
  /** What he said as somebody turned up, by their id, so that he does not say it again as they are hired. */
  readonly greeted: Map<string, Greeting>;
  /** Where money lands. */
  readonly till: Point;
  /** Changes the game and saves it. False when the change returned null, as a bounced check does. */
  act: (change: (state: GameState) => GameState | null) => boolean;
  /** Writes down something that the player did not do, or only read, which does not keep Trump awake. */
  note: (change: (state: GameState) => GameState | null) => boolean;
  /** Clicks him, wherever the press was. */
  poke: (at: Point) => void;
  /** Throws the run away, except for what mechanics keep, and shows the new one. */
  restart: () => void;
}

export interface MechanicView {
  /** Called once at the start and again whenever the window changes size. */
  place?: (layout: Layout) => void;
  /** Called once at the start, and again when the era changes the furniture. */
  dress?: (look: EraId) => void;
  /** Every frame. `before` is the state one frame ago, so compare it with `stage.state`. */
  update?: (deltaMs: number, before: GameState, realMs: number) => void;
  /**
   * Whether it is covering the game now. While it is, the game counts as unwatched, nothing under it
   * can be pressed, and every key comes here.
   */
  covers?: () => boolean;
  /** What the letter at the start of a run says, for a mechanic that remembers earlier runs. */
  greeting?: () => string | null;
  /** A key while something has to be decided, before anybody else gets it. Return true to keep it. */
  firstKey?: (key: string, repeat: boolean) => boolean;
  /** A key nobody else wanted. Return true if it was yours. */
  key?: (key: string, repeat: boolean) => boolean;
}

/** The default export of a mechanic's `view.ts`. Runs once, when its era begins or the game loads. */
export type MakeView = (stage: Stage) => MechanicView;
