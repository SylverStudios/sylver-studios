import type { EraId } from "../economy/eras.ts";
import type { Point } from "../juice/juice.ts";

/** A small picture as rows of red, green, blue and alpha. `foot` is how much of it hangs below the ground. */
export interface Pixels {
  width: number;
  height: number;
  foot: number;
  data: Uint8ClampedArray;
}

/** How many times more he can put money into something and still see it grow. */
export const STEPS = 4;

type Colour = readonly [number, number, number, number?];
const INK: Colour = [38, 14, 20];
const WHITE: Colour = [255, 255, 255];

const blank = (width: number, height: number, foot = 0): Pixels => ({
  width,
  height,
  foot,
  data: new Uint8ClampedArray(width * height * 4),
});

const solid = ({ width, height, data }: Pixels, x: number, y: number): boolean =>
  x >= 0 && x < width && y >= 0 && y < height && data[(y * width + x) * 4 + 3]! > 0;

function dot({ width, height, data }: Pixels, x: number, y: number, colour: Colour): void {
  if (x >= 0 && x < width && y >= 0 && y < height) {
    const [red, green, blue, alpha = 255] = colour;
    data.set([red, green, blue, alpha], (y * width + x) * 4);
  }
}

const lightAt = ({ width, data }: Pixels, x: number, y: number): number => {
  const i = (y * width + x) * 4;
  return data[i]! * 0.3 + data[i + 1]! * 0.59 + data[i + 2]! * 0.11;
};

/** The same picture with room around it. */
function pad(from: Pixels, side: number, top: number, foot: number): Pixels {
  const to = blank(from.width + side * 2, from.height + top + foot, from.foot + foot);
  for (let y = 0; y < from.height; y++) {
    const row = from.data.subarray(y * from.width * 4, (y + 1) * from.width * 4);
    to.data.set(row, ((y + top) * to.width + side) * 4);
  }
  return to;
}

/** Paints around whatever is there, as high up as `from`. */
function outline(on: Pixels, from: number, colour: (x: number, y: number) => Colour): void {
  const edge: Array<readonly [number, number]> = [];
  for (let y = Math.max(0, from); y < on.height; y++) {
    for (let x = 0; x < on.width; x++) {
      const beside = [
        solid(on, x - 1, y),
        solid(on, x + 1, y),
        solid(on, x, y - 1),
        solid(on, x, y + 1),
      ];
      if (!solid(on, x, y) && beside.includes(true)) {
        edge.push([x, y]);
      }
    }
  }
  edge.forEach(([x, y]) => dot(on, x, y, colour(x, y)));
}

/** One floor of a building: where it starts and how tall it is. */
interface Band {
  at: number;
  tall: number;
}

/** How far apart the floors of a building are: where the middle of it repeats best. */
function storey(of: Pixels): Band {
  const at = Math.floor(of.height * 0.4);
  const unlike = (tall: number): number => {
    let sum = 0;
    for (let y = at; y < at + tall; y++) {
      for (let x = 0; x < of.width; x++) {
        sum += Math.abs(lightAt(of, x, y) - lightAt(of, x, y + tall));
      }
    }
    return sum / tall;
  };
  const [tall = 3] = [3, 4, 5].toSorted((a, b) => unlike(a) - unlike(b));
  return { at, tall };
}

/** More floors, all like the one in the middle. */
function raise(from: Pixels, floors: number): Pixels {
  const { at, tall } = storey(from);
  const to = blank(from.width, from.height + floors * tall);
  for (let y = 0; y < to.height; y++) {
    const source = y < at ? y : y < at + floors * tall ? at + ((y - at) % tall) : y - floors * tall;
    to.data.set(
      from.data.subarray(source * from.width * 4, (source + 1) * from.width * 4),
      y * to.width * 4,
    );
  }
  return to;
}

/** Turns lights on in this share of the windows: whatever stands out from the wall on both sides of it. */
function lightUp(on: Pixels, share: number): void {
  const found: Array<readonly [number, number]> = [];
  for (let y = 2; y < on.height - 3; y++) {
    for (let x = 1; x < on.width - 1; x++) {
      const inside = [-1, 0, 1].every((across) => solid(on, x + across, y));
      const [left, here, right] = [-1, 0, 1].map((across) => lightAt(on, x + across, y));
      if (inside && Math.abs(here! - left!) > 14 && Math.abs(here! - right!) > 14) {
        found.push([x, y]);
      }
    }
  }
  found
    .filter(([x, y]) => ((x * 7 + y * 13) % 10) / 10 < share)
    .forEach(([x, y]) => dot(on, x, y, (x + y) % 3 === 0 ? [255, 244, 190] : [255, 206, 92]));
}

/** The highest thing there is around the middle, to stand something on. */
function roof(of: Pixels): Point {
  const middle = Math.floor(of.width / 2);
  for (let y = 0; y < of.height; y++) {
    for (let off = 0; off < of.width * 0.3; off++) {
      const x = [middle - off, middle + off].find((each) => solid(of, each, y));
      if (x !== undefined) {
        return { x, y };
      }
    }
  }
  return { x: middle, y: 0 };
}

const print = (
  on: Pixels,
  rows: ReadonlyArray<string>,
  left: number,
  top: number,
  inks: Readonly<Record<string, Colour>>,
  size = 1,
): void =>
  rows.forEach((row, down) =>
    row.split("").forEach((each, across) => {
      const ink = inks[each];
      for (let i = 0; ink && i < size * size; i++) {
        dot(on, left + across * size + (i % size), top + down * size + Math.floor(i / size), ink);
      }
    }),
  );

const TRUMP = [
  "### ##  # # # # ## ",
  " #  # # # # ### # #",
  " #  ##  # # ### ## ",
  " #  # # # # # # #  ",
  " #  # # ### # # #  ",
];
const FLAG = ["|rrrr ", "|rrrrr", "|rrrr ", "|     ", "|     "];
const STAR = ["   #   ", "   #   ", "#######", " ##### ", "  ###  ", " ## ## ", " #   # "];

/** His name on a board of its own, over whatever it is. */
function board(
  from: Pixels,
  size: number,
  inks: { letters: Colour; plate: Colour; trim: Colour },
): Pixels {
  const [wide, tall] = [TRUMP[0]!.length * size + 4, TRUMP.length * size + 4];
  const side = Math.max(0, Math.ceil((wide - from.width) / 2));
  const to = pad(from, side, tall, 0);
  const left = Math.floor((to.width - wide) / 2);
  for (let y = 0; y < tall; y++) {
    for (let x = 0; x < wide; x++) {
      const rim = x === 0 || y === 0 || x === wide - 1 || y === tall - 1;
      dot(to, left + x, y, rim ? inks.trim : inks.plate);
    }
  }
  print(to, TRUMP, left + 2, 2, { "#": inks.letters }, size);
  return to;
}

/** The mark of an upgrade: the same star in every era, made of what that era is made of. */
function star(from: Pixels, ink: Colour, rim: Colour, size: number): Pixels {
  const tall = 7 * size + 2;
  const side = Math.max(0, Math.ceil((tall - from.width) / 2));
  const to = pad(from, side, tall, 0);
  const top = roof(from);
  const left = Math.min(to.width - tall, Math.max(0, top.x + side - Math.floor(tall / 2)));
  const alone = blank(tall, tall);
  print(alone, STAR, 1, 1, { "#": ink }, size);
  outline(alone, 0, () => rim);
  for (let y = 0; y < tall; y++) {
    for (let x = 0; x < tall; x++) {
      if (solid(alone, x, y)) {
        const i = (y * tall + x) * 4;
        dot(to, left + x, top.y + y + 1, [alone.data[i]!, alone.data[i + 1]!, alone.data[i + 2]!]);
      }
    }
  }
  return to;
}

const GILDING: ReadonlyArray<Colour> = [
  [90, 44, 8],
  [168, 105, 15],
  [232, 167, 36],
  [255, 215, 102],
  [255, 246, 200],
];

/** Lays gold leaf on it from the ground up. */
function gild(on: Pixels, share: number): void {
  for (let y = Math.floor(on.height * (1 - share)); y < on.height; y++) {
    for (let x = 0; x < on.width; x++) {
      if (solid(on, x, y)) {
        const tone = Math.floor((lightAt(on, x, y) / 256) * 1.25 * GILDING.length);
        dot(on, x, y, GILDING[Math.min(GILDING.length - 1, tone)]!);
      }
    }
  }
}

interface Look {
  grow: (from: Pixels, step: number, flat: boolean) => Pixels;
  star: { ink: Colour; rim: Colour; size: number };
}

const PINK: Colour = [255, 79, 200];
const CYAN: Colour = [92, 244, 255];

/** What more money looks like: brick, then neon, then his name, and gold only once he is the president. The second time, it is in a gold frame. */
const LOOKS: Readonly<Partial<Record<EraId, Look>>> = {
  "trust-fund-kid": {
    star: { ink: WHITE, rim: [176, 32, 38], size: 1 },
    grow: (from, step, flat) => {
      const taller = flat ? pad(from, 0, 0, 0) : raise(from, step);
      lightUp(taller, (step / STEPS) * 0.45);
      if (step < STEPS - 1) {
        return taller;
      }
      const to = pad(taller, 0, FLAG.length, 0);
      const { x, y } = roof(taller);
      print(to, FLAG, Math.min(x, to.width - 6), y, { "|": INK, r: [204, 40, 44] });
      return to;
    },
  },
  casinos: {
    star: { ink: [255, 150, 226], rim: CYAN, size: 1 },
    grow: (from, step) => {
      const to = pad(from, 3, 3, 2);
      const lit = Math.round(to.height * (1 - step / STEPS));
      outline(to, lit, (x, y) => ((x + y) % 4 === 0 ? WHITE : y > to.height * 0.55 ? PINK : CYAN));
      outline(to, lit, (_, y) =>
        y > to.height * 0.55 ? [255, 79, 200, 170] : [92, 244, 255, 170],
      );
      if (step === STEPS) {
        outline(to, 0, (_, y) => (y > to.height * 0.55 ? [255, 79, 200, 90] : [92, 244, 255, 90]));
      }
      return to;
    },
  },
  apprentice: {
    star: { ink: [226, 28, 40], rim: WHITE, size: 1 },
    grow: (from, step) => {
      const named =
        step < 2
          ? from
          : board(from, step < STEPS ? 1 : 2, {
              letters: step < STEPS - 1 ? INK : WHITE,
              plate: step < STEPS - 1 ? WHITE : [200, 22, 34],
              trim: step < STEPS - 1 ? [200, 22, 34] : WHITE,
            });
      const to = pad(named, 2, 2, 2);
      outline(to, 0, () => WHITE);
      outline(to, 0, () => [60, 50, 60, 150]);
      return to;
    },
  },
  "first-term": {
    star: { ink: [255, 215, 102], rim: INK, size: 1 },
    grow: (from, step) => {
      const to = pad(from, 0, 0, 0);
      gild(to, step / STEPS);
      return to;
    },
  },
  exile: {
    star: { ink: [255, 215, 102], rim: [168, 18, 30], size: 2 },
    grow: (from, step) => {
      const to = pad(from, 2, 2, 1);
      gild(to, step / STEPS);
      const lit = Math.round(to.height * (1 - step / STEPS));
      outline(to, lit, (x, y) => ((x * 3 + y) % 7 === 0 ? WHITE : [255, 215, 102]));
      outline(to, lit, () => [255, 200, 58, 110]);
      return to;
    },
  },
  "second-term": {
    star: { ink: WHITE, rim: [168, 105, 15], size: 2 },
    grow: (from, step) => {
      const frames = Math.ceil(step / 2);
      const to = pad(from, frames * 2, frames * 2, frames);
      gild(to, (step - 1) / STEPS);
      for (let i = 0; i < frames; i++) {
        outline(to, 0, (x, y) => ((x + y) % 3 === 0 ? [255, 246, 200] : [232, 167, 36]));
        outline(to, 0, () => [90, 44, 8]);
      }
      return to;
    },
  },
};

/** Has no floors to add to. */
const FLAT = new Set(["rail-yards"]);

/** The picture of something he has, once he has put money into it so many times more, and once it has its upgrade. */
export function grown(
  era: EraId,
  id: string,
  from: Pixels,
  step: number,
  upgraded: boolean,
): Pixels {
  const look = LOOKS[era]!;
  const seen = Math.min(STEPS, step);
  const bigger = seen > 0 ? look.grow(from, seen, FLAT.has(id)) : from;
  const { ink, rim, size } = look.star;
  return upgraded ? star(bigger, ink, rim, size) : bigger;
}
