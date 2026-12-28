import type Phaser from "phaser";
import { isAround, PEOPLE } from "../economy/cronies.ts";
import type { EraId } from "../economy/eras.ts";
import { ACHIEVEMENTS } from "../mechanics/achievements/list.ts";
import { loadedAssets } from "../mechanics/assets.ts";
import { look, tableKey } from "./looks.ts";
import { partKeys } from "./rooms.ts";

/** The room behind Trump while it is one picture. */
export const roomKey = (era: EraId): string => `room-${era}`;

/** The pictures an era's room is made of. */
export function roomKeys(era: EraId): ReadonlyArray<string> {
  const { room } = look(era);
  return "parts" in room ? partKeys(room.parts) : [roomKey(era)];
}

/** Generated art in public/art, at art-pixel size. Sheets list their frame size. */
const IMAGES = ["marble", "frame", "logo", "logo-small"];
const SHEETS = {
  trump: { frameWidth: 256, frameHeight: 256 },
  /** The same frames with his hands held in front of him, for a phone. tools/near-hands.mjs makes it. */
  "trump-near": { frameWidth: 256, frameHeight: 256 },
  "trump-talk": { frameWidth: 256, frameHeight: 256 },
  money: { frameWidth: 80, frameHeight: 40 },
  "mint-small": { frameWidth: 48, frameHeight: 34 },
  mint: { frameWidth: 48, frameHeight: 44 },
  buffs: { frameWidth: 32, frameHeight: 32 },
  "buffs-small": { frameWidth: 24, frameHeight: 24 },
  "buffs-tiny": { frameWidth: 16, frameHeight: 16 },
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

/** Every way he sleeps: A with his arms down, B with his hands laced, C with his arms crossed. */
export const NAPS = [
  "A-chin-down",
  "A-head-back",
  "B-chin-down",
  "B-head-back",
  "C-chin-down",
  "C-head-back",
] as const;
export type Nap = (typeof NAPS)[number];

/** Him nodding off that way, frame by frame as `DOZE_FRAMES` has them, and the same for a phone. */
export const napSheet = (nap: Nap, near: boolean): string =>
  `doze/${nap}/trump-doze${near ? "-near" : ""}`;

/** In the order they are in on their sheets. He no longer catches himself, so nothing shows `catch`. */
export const DOZE_FRAMES = [
  "droop",
  "low",
  "yawn",
  "nod",
  "dip",
  "catch",
  "asleep",
  "breath",
  "start",
] as const;
/** On a phone his laced or crossed arms are a picture of their own, after those, to be put wherever the news begins. */
export const FOLDED_ARMS = DOZE_FRAMES.length;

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

/** Colors the game paints with in code: the map, the text tints and the light show. */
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
  /** On paper, for what does nothing just now. */
  idle: 0xa8_9c_8c,
  velvet: 0x3a_0d_16,
  sea: 0x0f_2c_53,
  /** The gold a bought state turns, dark to light, and its border. */
  gilding: ["#5a2c08", "#a8690f", "#e8a724", "#ffd766", "#fff6c8"],
  gildedBorder: "#6b3a08",
};

/** Loads what these eras need, and every picture in the gallery, which shows them all from the start. */
export function preloadArt(scene: Phaser.Scene, eras: ReadonlyArray<EraId>): void {
  const gallery = new Set(ACHIEVEMENTS.map(({ art }) => art));
  const people = new Set(PEOPLE.map(({ id }) => personSheet(id)));
  const images = new Set([
    ...IMAGES,
    ...eras.flatMap((id) => [...roomKeys(id), tableKey(id)]),
    ...loadedAssets().flatMap(({ images: own = [] }) => own),
    ...[...gallery].filter((art) => !people.has(art)),
  ]);
  for (const key of images) {
    scene.load.image(key, `art/${key}.png`);
  }
  const sheets = loadedAssets().flatMap(({ sheets: own = {} }) => Object.entries(own));
  for (const [key, size] of [...Object.entries(SHEETS), ...sheets]) {
    scene.load.spritesheet(key, `art/${key}.png`, size);
  }
  for (const key of NAPS.flatMap((nap) => [napSheet(nap, false), napSheet(nap, true)])) {
    scene.load.spritesheet(key, `art/${key}.png`, SHEETS.trump);
  }
  for (const def of PEOPLE) {
    const key = personSheet(def.id);
    if (gallery.has(key) || eras.some((id) => isAround(def, id))) {
      scene.load.spritesheet(key, `art/${key}.png`, { frameWidth: 72, frameHeight: 72 });
    }
  }
  for (const font of Object.keys(FONT_SIZE)) {
    scene.load.bitmapFont(font, `fonts/${font}.png`, `fonts/${font}.xml`);
  }
}
