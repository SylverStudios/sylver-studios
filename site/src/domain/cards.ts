import type { Game } from "./game.ts";

/** One line of a game's controls, as shown under its frame. */
export interface Key {
  readonly icon?: "mouse-pointer-click" | "hand";
  /** Text, with the keys to press set apart. */
  readonly text: ReadonlyArray<string | { readonly key: string }>;
}

/** What the site adds to a game's game.json to draw its card and its page. */
export interface Art {
  /** The big character on the back of the card, and the line under the title there. */
  readonly glyph: string;
  readonly hint: string;
  /** The card's text when the game's description is too long for it. A line break is kept. */
  readonly blurb?: string;
  readonly sky?: "sunburst" | "deep";
  readonly figure?: string;
  readonly token?: string;
  readonly scatter?: string;
  /** How big the figure is drawn in the card's window, how far it sits below the middle, and how much it slides. */
  readonly frame?: readonly [number, number, number, number];
  /** A 2019 game: its screenshot, and the day its page went up, which is also the page's address. */
  readonly shot?: string;
  readonly posted?: string;
  /** A game made at one fixed size, in pixels. Its frame is scaled to fit the screen. */
  readonly fit?: readonly [number, number];
  readonly keys?: ReadonlyArray<Key>;
  readonly touch?: ReadonlyArray<Key>;
}

const key = (name: string) => ({ key: name });

export const art: Readonly<Record<string, Art>> = {
  "tmm-2": {
    glyph: "$",
    hint: "Click or tap to earn",
    figure: "/assets/cards/tmm-2/figure.webp",
    token: "/assets/cards/tmm-2/coin.webp",
    scatter: "/assets/cards/tmm-2/coin.webp",
    sky: "sunburst",
    frame: [336, 327, 7, 0.19],
    keys: [
      { icon: "mouse-pointer-click", text: ["Click or ", key("Space"), " to earn"] },
      { text: [key("M"), " Mint"] },
      { text: [key("← →"), " Choose"] },
    ],
    touch: [{ text: ["Tap to earn · Tap a building to buy"] }],
  },
  gigavirus: {
    glyph: "✳",
    hint: "Steer to eat and grow. Dash to pounce.",
    figure: "/assets/cards/gigavirus/figure.webp",
    token: "/assets/cards/gigavirus/powerup.webp",
    scatter: "/assets/cards/gigavirus/enemy.webp",
    sky: "deep",
    frame: [219, 219, 0, 0.18],
    keys: [
      { text: [key("WASD"), " or ", key("← ↑ ↓ →"), " Steer"] },
      { text: [key("Space"), " or click to dash"] },
    ],
    touch: [{ icon: "hand", text: ["Drag to steer · Tap DASH to pounce"] }],
  },
  ferryman: {
    glyph: "Φ",
    hint: "Run a bar by the Styx",
    shot: "/assets/cards/ferryman.webp",
    posted: "2019-04-10",
    fit: [960, 600],
  },
  tmm: {
    glyph: "$",
    hint: "Click to earn",
    blurb: "Build a property empire,\none coin at a time.",
    shot: "/assets/cards/tmm.webp",
    posted: "2019-03-16",
    fit: [1100, 842],
  },
  supervirus: {
    glyph: "✳",
    hint: "Arrow keys to steer",
    shot: "/assets/cards/supervirus.webp",
    posted: "2019-02-16",
    fit: [840, 808],
  },
  "circuit-simulator": {
    glyph: "ϟ",
    hint: "Switch inputs to route signals",
    blurb: "Flip inputs and logic gates and watch the signal change.",
    shot: "/assets/cards/circuit-simulator.webp",
    posted: "2019-01-21",
    fit: [1160, 716],
  },
};

/** A game nobody has drawn a card for yet still gets one: its initial on the back, and no picture. */
export const artOf = (game: Game): Art =>
  art[game.slug] ?? { glyph: game.title.charAt(0), hint: "" };
