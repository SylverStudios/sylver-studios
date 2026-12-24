import type Phaser from "phaser";
import { PROPERTIES } from "../economy/balance.ts";
import type { PropertyId } from "../economy/balance.ts";
import { PEOPLE } from "../economy/cabinet.ts";
import { ERAS } from "../economy/eras.ts";
import type { EraId } from "../economy/eras.ts";
import { MECHANIC_ASSETS } from "../mechanics/assets.ts";
import { tableKey } from "./looks.ts";

/** The room behind Trump, one for each era. */
export const roomKey = (era: EraId): string => `room-${era}`;
/** A property on the map, and in the shop. */
export const shopArt = (id: PropertyId): string => `${id}-shop`;
export const upgradeArt = (id: PropertyId): string => `${id}-upgrade`;

/** Generated art in public/art, at art-pixel size. Sheets list their frame size. */
const IMAGES = ["marble", "frame", "logo", "logo-small", "us-land", "us-states"];
const SHEETS = {
  trump: { frameWidth: 256, frameHeight: 256 },
  "trump-small": { frameWidth: 160, frameHeight: 160 },
  "trump-talk": { frameWidth: 256, frameHeight: 256 },
  "trump-talk-small": { frameWidth: 160, frameHeight: 160 },
  money: { frameWidth: 80, frameHeight: 40 },
  "mint-small": { frameWidth: 48, frameHeight: 34 },
  mint: { frameWidth: 48, frameHeight: 44 },
};

/** Frame corners that keep their shape when a nine-slice stretches, and the border's thickness. */
export const FRAME = { corner: 20, border: 12 };

export const TRUMP_FRAMES = {
  idle: { frames: [0, 1, 2, 3, 4, 5], fps: 5, repeat: -1 },
  grab: { frames: [6, 7, 8, 9], fps: 16, repeat: 0 },
  cheer: { frames: [10, 11, 12, 13, 14], fps: 10, repeat: -1 },
};

/**
 * Him talking comes in two halves: a body for each width of his hands, nearest first, then a head
 * for each frame above, then his mouth half and wide open.
 */
export const TALK_FRAMES = { heads: 4, mouths: [4, 19, 20] };

/** Every person's sheet has the same frames: standing, doing their job, and being fired. */
export const PERSON_FRAMES = { stand: 0, act: [1, 2, 3, 4], shock: [5, 6, 7, 8] };
export const personSheet = (id: string): string => `person-${id}`;

/** Native size of each bitmap font. They are pixel fonts, so other sizes blur the grid. */
export const FONT_SIZE = {
  label: 8,
  "label-plain": 8,
  title: 20,
  "title-plain": 20,
  /** For anything longer than a line. */
  body: 10,
  /** For a long description that does not fit in `body`. */
  "body-small": 8,
  cash: 40,
};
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
  /** Print on marble. */
  brown: 0x4a_1a_12,
  crimson: 0xa8_12_1e,
  forest: 0x1c_6b_2a,
  faded: 0x4e_3a_36,
  velvet: 0x3a_0d_16,
  sea: 0x0f_2c_53,
  /** The gold a bought state turns, dark to light, and its border. */
  gilding: ["#5a2c08", "#a8690f", "#e8a724", "#ffd766", "#fff6c8"],
  gildedBorder: "#6b3a08",
};

export function preloadArt(scene: Phaser.Scene): void {
  const own = MECHANIC_ASSETS.flatMap(({ images = [] }) => images);
  const properties = Object.values(PROPERTIES).flatMap(({ id }) => [id, shopArt(id)]);
  const rooms = ERAS.map(({ id }) => roomKey(id));
  for (const key of [
    ...IMAGES,
    ...properties,
    ...rooms,
    ...ERAS.map(({ id }) => tableKey(id)),
    ...own,
  ]) {
    scene.load.image(key, `art/${key}.png`);
  }
  const sheets = MECHANIC_ASSETS.flatMap(({ sheets = {} }) => Object.entries(sheets));
  for (const [key, size] of [...Object.entries(SHEETS), ...sheets]) {
    scene.load.spritesheet(key, `art/${key}.png`, size);
  }
  for (const { id } of PEOPLE) {
    scene.load.spritesheet(personSheet(id), `art/${personSheet(id)}.png`, {
      frameWidth: 72,
      frameHeight: 72,
    });
  }
  for (const font of Object.keys(FONT_SIZE)) {
    scene.load.bitmapFont(font, `fonts/${font}.png`, `fonts/${font}.xml`);
  }
}
