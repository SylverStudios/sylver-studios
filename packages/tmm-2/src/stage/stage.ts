import type Phaser from "phaser";
import type { EraId } from "../economy/eras.ts";
import type { AudioDirector } from "../audio/director.ts";
import type { GameState } from "../economy/economy.ts";
import type { Juice, Point } from "../juice/juice.ts";
import type { Layout } from "../layout.ts";
import type { Settings } from "../settings.ts";
import type { Banner } from "../ui/banner.ts";
import type { Floor } from "../ui/floor.ts";
import type { Overlays } from "../ui/overlays.ts";
import type { Shop } from "../ui/shop.ts";
import type { Tips } from "../ui/tips.ts";
import type { Trump } from "../ui/trump.ts";
import type { UsMap } from "../ui/us-map.ts";

/** Everything a mechanic may use on screen. */
export interface Stage {
  scene: Phaser.Scene;
  audio: AudioDirector;
  juice: Juice;
  banner: Banner;
  /** Whose turn it is to be read. Every card asks it. */
  floor: Floor;
  tips: Tips;
  shop: Shop;
  overlays: Overlays;
  map: UsMap;
  trump: Trump;
  settings: Readonly<Settings>;
  readonly state: GameState;
  /** How the room and everything in it looks now. It changes behind the curtain. */
  readonly look: EraId;
  /** Whether the letter that opens the game has been put away. */
  readonly started: boolean;
  /** Where money lands. */
  readonly till: Point;
  /** Changes the game and saves it. False when the change returned null, as a bounced check does. */
  act: (change: (state: GameState) => GameState | null) => boolean;
  /** Throws the run away, except for what mechanics keep, and shows the new one. */
  restart: () => void;
}

export interface MechanicView {
  /** Called once at the start and again whenever the window changes size. */
  place?: (layout: Layout) => void;
  /** Called once at the start, and again when the era changes the furniture. */
  dress?: (look: EraId) => void;
  /** Every frame. `before` is the state one frame ago, so compare it with `stage.state`. */
  update?: (deltaMs: number, before: GameState) => void;
  /**
   * Whether it is covering the game now. While it is, the game counts as unwatched, nothing under it
   * can be pressed, and every key comes here.
   */
  covers?: () => boolean;
  /** What the letter at the start of a run says, for a mechanic that remembers earlier runs. */
  greeting?: () => string | null;
  /** A key nobody else wanted. Return true if it was yours. */
  key?: (key: string, repeat: boolean) => boolean;
}

/** The default export of a mechanic's `view.ts`. Runs once, when its era begins or the game loads. */
export type MakeView = (stage: Stage) => MechanicView;
