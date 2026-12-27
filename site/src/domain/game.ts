/** A published game: what its game.json says, and the address _data/games.json serves its build from. */
export interface Game {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  /** The day it could first be played in public, as YYYY-MM-DD, or null while it has none. */
  readonly published: string | null;
  readonly alpha: boolean;
  readonly era: "modern" | "archive";
  readonly controls: ReadonlyArray<Control>;
  /** Where the game's own build is served, such as /play/tmm-2/. */
  readonly address: string;
  /**
   * The picture the game made for link previews, when its build has a share.png. The site serves a
   * copy at /games/<slug>/share.png, the address the games name in their own pages.
   */
  readonly share?: { readonly src: string; readonly width: number; readonly height: number };
  /** How the game's card looks. A game that says nothing still gets a plain card. */
  readonly card: Card;
  /** An archive game: the day its page went up on this site. It is the page's address, and is not shown. */
  readonly posted?: string;
  /** A game made at one fixed size, in pixels. Its frame is scaled to fit the screen. */
  readonly size?: readonly [number, number];
  /** The controls listed under the game's frame: on a wide screen, and on a phone. */
  readonly keys?: ReadonlyArray<Line>;
  readonly touch?: ReadonlyArray<Line>;
  /** The slug of the game that remakes this one. */
  readonly remake?: string;
}

export type Control = "keyboard" | "mouse" | "touch";

/** A game's card, as its game.json describes it. Each picture is the address the site serves it from. */
export interface Card {
  /** The symbol on the back of the card, a picture used as a shape, and the line under the title there. */
  readonly glyph?: string;
  readonly hint?: string;
  /** The card's text when the game's description is too long for it. A line break is kept. */
  readonly blurb?: string;
  /** A modern game's figure, cut out, or a 2019 game's screenshot. */
  readonly picture?: string;
  readonly sky?: "sunburst" | "deep";
  /** The piece drawn twice in front of the figure, and the one scattered behind it. */
  readonly token?: string;
  readonly scatter?: string;
  /** How big the figure is drawn in the card's window, how far it sits below the middle, and how much it slides. */
  readonly placement?: {
    readonly width: number;
    readonly height: number;
    readonly down: number;
    readonly slide: number;
  };
}

/** One line of a game's controls, as shown under its frame. A key to press is written [in brackets]. */
export interface Line {
  readonly icon?: "mouse-pointer-click" | "hand";
  readonly text: string;
}
