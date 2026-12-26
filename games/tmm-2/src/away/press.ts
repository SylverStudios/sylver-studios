import type Phaser from "phaser";
import type { EraId } from "../economy/eras.ts";
import { DEPTH } from "../juice/juice.ts";
import { overlap } from "../layout.ts";
import type { Rect } from "../layout.ts";
import { Around } from "../ui/around.ts";
import type { Spot } from "../ui/around.ts";
import type { Trump } from "../ui/trump.ts";
import held from "./press.json";

/** Behind him and everything else in the room but its walls, and in front of him under his face and hands. */
const BACK = DEPTH.trump;
const FRONT = DEPTH.trumpInFront + 0.2;

type Kind = "mic" | "camera" | "boom";
interface Place {
  /** The Fame that brings it. */
  from: number;
  kind: Kind;
  /** Where his hands are out wide, and where he holds them near. */
  wide: Spot;
  near: Spot;
}

type At = readonly [x: number, up: number];
const place =
  (kind: Kind, front: number) =>
  (from: number, wide: At, near: At): Place => {
    const spot = ([x, up]: At): Spot => ({
      x,
      up,
      depth: front - up / 1000,
      turns: kind !== "mic",
    });
    return { from, kind, wide: spot(wide), near: spot(near) };
  };
const mic = place("mic", FRONT);
const camera = place("camera", BACK);
/** The pole comes in from the edge of the screen. */
const boom = place("boom", BACK + 1);

/**
 * Who comes, in the order in which they come. The first microphones stand tall enough to read. Later
 * ones fill in under them and behind them, never over their names, and cameras climb up beside his
 * head. On a phone there are 79 on each side of his middle, and the shop is beyond that on the left.
 */
export const PLACES: ReadonlyArray<Place> = [
  mic(1, [-8, 0], [-13, 0]),
  mic(20, [24, -6], [17, -7]),
  mic(30, [-42, -4], [2, -49]),
  mic(40, [57, -12], [-28, -51]),
  mic(40, [8, -54], [33, -47]),
  mic(50, [-25, -53], [58, -50]),
  mic(50, [41, -54], [-54, -50]),
  camera(60, [86, 96], [68, 92]),
  mic(70, [-59, -50], [2, 12]),
  camera(80, [-74, 100], [-70, 100]),
  mic(100, [88, -16], [76, -46]),
  camera(120, [104, 60], [70, 140]),
  mic(140, [73, -48], [-76, -48]),
  boom(170, [84, 146], [84, 165]),
  camera(200, [-66, 130], [-68, 146]),
  mic(240, [-92, -14], [-31, 11]),
  camera(280, [72, 146], [-96, 86]),
  mic(330, [104, -45], [34, 10]),
  mic(380, [-90, -48], [-14, -57]),
  camera(425, [108, 126], [72, 60]),
  mic(480, [9, 12], [18, -56]),
  camera(540, [92, 172], [-118, 56]),
  mic(600, [-25, 11], [46, -57]),
  boom(660, [102, 190], [88, 112]),
  mic(660, [41, 10], [-42, -58]),
  camera(720, [60, 178], [-98, 142]),
  camera(860, [-100, 62], [-118, 112]),
  boom(940, [-88, 168], [-84, 176]),
];

/** How many flashes a second there are on average, at each Fame. No two are closer than `apart`. */
export const FLASHES = {
  rates: [
    [60, 0.16],
    [140, 0.4],
    [425, 1],
    [775, 1.7],
  ],
  apart: 0.5,
  ms: 130,
} as const;
/** In the picture of each camera, from the middle of its foot. */
const BULBS = new Map<string, At>([
  ["press", [18, 78]],
  ["slr", [1, 83]],
  ["dslr-a", [1, 82]],
  ["dslr-b", [2, 81]],
  ["phone", [-1, 82]],
]);
const STAR = { key: "press-flash", size: 56 };
const SHUTTER = 0.1;

const MICS: ReadonlyArray<{ era: string; k: number }> = Object.entries(held.mics)
  .flatMap(([era, mics]) => mics.map(() => era))
  .map((era, k) => ({ era, k }));
const CAMERAS = [...new Set(Object.values(held.cameras).flat())];
const PRESS: Readonly<Record<string, ReadonlyArray<string>>> = held.cameras;

/** How many of them have come for him. */
export const turnout = (fame: number): number => PLACES.filter(({ from }) => fame >= from).length;

/** Flashes a second. None until the first camera is there. */
export function flashRate(fame: number): number {
  const { rates } = FLASHES;
  const next = rates.findIndex(([from]) => from > fame);
  if (next === 0) {
    return 0;
  }
  if (next === -1) {
    return rates.at(-1)![1];
  }
  const [[low, slow], [high, fast]] = [rates[next - 1]!, rates[next]!];
  return slow + ((fast - slow) * (fame - low)) / (high - low);
}

/** Seconds until the next flash. `chance` is from 0 to 1. */
export const flashAfter = (rate: number, chance: number): number =>
  Math.max(FLASHES.apart, (0.5 + chance) / rate);

/** Names come round again this much further along, so that no two of the same stand side by side. */
const SHIFT = 2;

/** Whoever followed him last still does, in an era with no press of its own. */
const LATEST = Object.keys(PRESS).at(-1)!;

/** What each of them holds in an era. */
function carried(now: EraId): Array<{ frame: number; camera: string | null }> {
  const era = now in PRESS ? now : LATEST;
  const mics = MICS.filter((each) => each.era === era);
  const cameras = PRESS[era];
  let [talks, shoots] = [0, 0];
  return PLACES.map(({ kind }) => {
    if (kind === "mic") {
      const again = Math.floor(talks / mics.length);
      return { frame: mics[(talks++ + again * SHIFT) % mics.length]!.k, camera: null };
    }
    if (kind === "boom") {
      return { frame: MICS.length + CAMERAS.length, camera: null };
    }
    const camera = cameras![shoots++ % cameras!.length]!;
    return { frame: MICS.length + CAMERAS.indexOf(camera), camera };
  });
}

function drawStar(scene: Phaser.Scene): void {
  if (scene.textures.exists(STAR.key)) {
    return;
  }
  const { key, size } = STAR;
  const half = size / 2;
  const pen = scene.textures.createCanvas(key, size, size)!;
  const { context } = pen;
  const dot = (x: number, y: number, colour: string): void => {
    context.fillStyle = colour;
    context.fillRect(half + x, half + y, 1, 1);
  };
  for (let y = -half; y < half; y++) {
    for (let x = -half; x < half; x++) {
      const [far, near] = [Math.max(Math.abs(x), Math.abs(y)), Math.min(Math.abs(x), Math.abs(y))];
      const round = Math.hypot(x, y);
      if (round < 7 || near < 2.6 * (1 - far / half)) {
        dot(x, y, "#ffffff");
      } else if (round < 10 || near < 4.4 * (1 - far / (half * 0.9))) {
        dot(x, y, "#fff3b0");
      } else if (round < 17 && (x + y) % 2 === 0) {
        dot(x, y, "rgba(255, 243, 176, 0.6)");
      }
    }
  }
  pen.refresh();
}

/** What is going on while they stand there. */
interface Now {
  fame: number;
  look: EraId;
  calm: boolean;
  /** Something is over the game, or the whole screen is flashing already. */
  hush: boolean;
  /** Where he has his phone, once he has one. */
  phone: Rect | null;
}

/** How far a camera or a boom reaches from the middle of its foot. */
const BODY = { side: 26, tall: 84 };
/** How much of one goes behind his phone, and how much further down each one after it stands. */
const BEHIND = 8;
const LOWER = 16;

/** Whoever would be behind his phone stands lower, so that all of them still see him and are seen. */
export function clearOf(
  phone: Rect | null,
  spots: ReadonlyArray<Spot>,
  { feet, open }: Pick<Trump, "feet" | "open">,
): ReadonlyArray<Spot> {
  let moved = 0;
  return spots.map((spot) => {
    const { x, up, depth, turns = false } = spot;
    const top = feet.y - up - BODY.tall;
    const area = {
      x: feet.x + open * x - BODY.side,
      y: top,
      width: BODY.side * 2,
      height: BODY.tall,
    };
    if (!phone || !turns || !overlap(area, phone)) {
      return spot;
    }
    const lower = feet.y - (phone.y + phone.height - BEHIND) - BODY.tall - moved * LOWER;
    if (lower >= up) {
      return spot;
    }
    moved += 1;
    return { ...spot, up: lower, depth: depth + (up - lower) / 1000 };
  });
}

/** The press, closing in on him as his Fame grows. It shows Fame and says no figure. */
export class Press {
  private readonly around: Around;
  private readonly star: Phaser.GameObjects.Image;
  private readonly him: Trump;
  private readonly click: (volume: number) => void;
  private look: EraId | null = null;
  private held: ReturnType<typeof carried> = [];
  private shown = 0;
  private wait = 1;
  private litMs = 0;
  private last = -1;

  constructor(scene: Phaser.Scene, him: Trump, click: (volume: number) => void) {
    drawStar(scene);
    this.him = him;
    this.click = click;
    this.around = new Around(scene, "press", PLACES.length);
    this.star = scene.add.image(0, 0, STAR.key).setVisible(false);
  }

  update(deltaMs: number, { fame, look, calm, hush, phone }: Now): void {
    if (look !== this.look) {
      this.look = look;
      this.held = carried(look);
      this.around.dress(this.held.map(({ frame }) => frame));
    }
    const shown = turnout(fame);
    if (shown > this.shown) {
      this.wait = Math.min(this.wait, FLASHES.apart);
    }
    this.shown = shown;
    const places = PLACES.map((place) => (this.him.near ? place.near : place.wide));
    const spots = clearOf(phone, places, this.him);
    this.around.update(deltaMs, { shown, spots, him: this.him, calm });
    this.litMs = Math.max(0, this.litMs - deltaMs);
    const rate = flashRate(fame);
    if (rate === 0 || calm || hush) {
      this.wait = Math.max(this.wait, FLASHES.apart);
    } else {
      this.wait -= deltaMs / 1000;
      if (this.wait <= 0) {
        this.wait = flashAfter(rate, Math.random());
        this.flash(spots);
      }
    }
    this.star.setVisible(this.litMs > 0 && !calm).setScale(this.litMs > FLASHES.ms / 2 ? 1 : 0.6);
  }

  /** One of the cameras goes off, and never the same one twice running if there is another. */
  private flash(spots: ReadonlyArray<Spot>): void {
    const ready = this.held.flatMap(({ camera }, i) =>
      camera !== null && i < this.shown ? [i] : [],
    );
    const others = ready.filter((i) => i !== this.last);
    const from = others.length > 0 ? others : ready;
    const i = from[Math.floor(Math.random() * from.length)];
    if (i === undefined) {
      return;
    }
    this.last = i;
    const [x, up] = BULBS.get(this.held[i]!.camera!)!;
    const at = this.around.at(i);
    this.star.setPosition(at.x + (at.flipped ? -x : x), at.y - up).setDepth(spots[i]!.depth + 0.5);
    this.litMs = FLASHES.ms;
    this.click(SHUTTER);
  }
}
