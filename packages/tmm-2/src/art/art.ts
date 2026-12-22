import type Phaser from "phaser";
import { DENOMINATIONS } from "../economy/balance.ts";

export interface Sheet {
  width: number;
  height: number;
  frames: number;
}

/** Every drawn texture in the game, at art-pixel size. Placeholders and final art share these. */
export const SHEETS = {
  money: { width: 24, height: 24, frames: DENOMINATIONS.length },
  trump: { width: 128, height: 160, frames: 10 },
  teller: { width: 28, height: 34, frames: 2 },
  tenement: { width: 20, height: 24, frames: 1 },
  marble: { width: 64, height: 64, frames: 1 },
  sea: { width: 32, height: 32, frames: 1 },
  counter: { width: 32, height: 16, frames: 1 },
  panel: { width: 24, height: 24, frames: 1 },
  button: { width: 24, height: 24, frames: 3 },
  toggles: { width: 16, height: 16, frames: 4 },
} satisfies Record<string, Sheet>;
export type SheetKey = keyof typeof SHEETS;

export const SHEET_KEYS: ReadonlyArray<SheetKey> = [
  "money",
  "trump",
  "teller",
  "tenement",
  "marble",
  "sea",
  "counter",
  "panel",
  "button",
  "toggles",
];

/** Sheets that exist as files in public/art. Anything not listed is drawn by placeholders.ts. */
export const FINAL_ART: ReadonlyArray<SheetKey> = [];

export const TRUMP_FRAMES = {
  idle: { frames: [0, 1, 2, 3], fps: 4, repeat: -1 },
  grab: { frames: [4, 5], fps: 14, repeat: 0 },
  cheer: { frames: [6, 7, 8, 9], fps: 10, repeat: -1 },
};

/** Native size of each bitmap font. They are pixel fonts, so other sizes blur the grid. */
export const FONT_SIZE = { label: 8, title: 20, cash: 40 };
export type FontKey = keyof typeof FONT_SIZE;

/** Colours the game paints with in code: the map, the text tints and the light show. */
export const PALETTE = {
  gold: 0xff_d5_4a,
  goldDark: 0xa8_69_0f,
  green: 0x8d_ff_7a,
  red: 0xff_5a_4a,
  ink: 0x26_0e_14,
  dim: 0xc9_a9_8f,
  rays: 0xff_c8_3a,
  map: {
    land: ["#6f8f5a", "#7a9a5f", "#668554", "#83a268"],
    border: "#4b653f",
    shore: "#e9d8a6",
    cliff: "#3a2a24",
    gilded: ["#f2b632", "#ffc94a", "#e8a724", "#ffd766"],
    gildedBorder: "#a8690f",
  },
};

export function preloadArt(scene: Phaser.Scene): void {
  scene.load.image("us-states", "art/us-states.png");
  for (const key of FINAL_ART) {
    scene.load.spritesheet(key, `art/${key}.png`, {
      frameWidth: SHEETS[key].width,
      frameHeight: SHEETS[key].height,
    });
  }
  for (const font of Object.keys(FONT_SIZE)) {
    scene.load.bitmapFont(font, `fonts/${font}.png`, `fonts/${font}.xml`);
  }
}
