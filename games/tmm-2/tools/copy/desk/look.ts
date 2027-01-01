import type Phaser from "phaser";
import { lingerOf } from "../../../src/audio/linger.ts";
import { layout } from "../../../src/layout.ts";
import type { Rect } from "../../../src/layout.ts";
import type { GameScene } from "../../../src/scene.ts";
import { Roll } from "../../../src/ui/roll.ts";
import { GOES_ON } from "../../../src/mechanics/reading/sheet.ts";
import { Scroller } from "../../../src/ui/scroller.ts";
import { ENOUGH, sightOf } from "./cover.ts";
import { PIECES } from "./given-pieces.ts";
import { before, hook } from "./hook.ts";
import type { Asked } from "./stage.ts";

type Things = Pick<
  typeof Phaser.GameObjects,
  "BitmapText" | "Container" | "Graphics" | "Image" | "Rectangle" | "Sprite" | "Text" | "Zone"
>;
/** Whether something on the screen is of one of these kinds. */
export const isA = <K extends keyof Things>(
  thing: Phaser.GameObjects.GameObject,
  ...kinds: ReadonlyArray<K>
): thing is InstanceType<Things[K]> => kinds.some((kind) => kind === thing.type);

/** How much of the card is out of sight. Only the card itself knows, and it says so here. */
let rolls = 0;
before(Roll.prototype, "fit", (_, last: number) => {
  rolls = last;
});

/** The page of RECEIPTS that is up, if it is one of those that scroll. */
let pages: Scroller | null = null;
before(Scroller.prototype, "show", (self, ..._: Parameters<Scroller["show"]>) => {
  pages = self;
});
export const pageOf = (): Scroller | null => (pages?.window ? pages : null);

/** What became of the words on the screen. Every place is in the game's own pixels. */
export interface Seen {
  /** Where they are in full view. None if they did not come up, or are behind something. */
  places: ReadonlyArray<Rect>;
  /** What is in front of them, wherever they are. Empty if they can be read somewhere. */
  under: ReadonlyArray<string>;
  /** How many other places have the same words in something that is not about them. They are not marked. */
  strays: number;
  /** The game's own pixels, across and down. */
  width: number;
  height: number;
  lines: number;
  /** Some of it is past the edge of the screen. */
  cut: boolean;
  /** Its card is as tall as it may be, and the rest is reached by scrolling. */
  scrolls: boolean;
  /** It is on a page that is meant to scroll. */
  onPage: boolean;
  /** Of the height that a card may have here, how much it takes, from 0 to 1. Null where it is on no card. */
  fills: number | null;
  /** How long the game leaves it up, in milliseconds, and how long it gives anybody to read as much once. Null where it stays. */
  staysMs: number | null;
  readMs: number;
}

/** Without what the game does to words as it prints them: capitals, quotation marks, breaks and the years of sums. */
const plainly = (text: string, years = false): string =>
  text
    .replaceAll(/ \((?:c\. |from )?\d{4}s?(?:[–-]\d{4})?\)/g, years ? "$&" : "")
    .replaceAll(/[“”"]/g, "")
    .replaceAll(/\s+/g, " ")
    .trim()
    .toUpperCase();

const sound = (text: string): string => text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

/** Whether something printed has a piece in it, as whole words and whatever has been filled in. */
export function hasWords(printed: string, piece: string): boolean {
  const parts = plainly(piece.replaceAll(/\{\w+\}/g, "\u0000")).split("\u0000");
  if (!parts.some((part) => /[A-Z0-9$?]/.test(part))) {
    return false;
  }
  const words = parts.map(sound).join("[^]*?");
  const [first = "", last = ""] = [parts[0], parts.at(-1)];
  const [before, after] = [
    /^\w/.test(first) ? String.raw`\b` : "",
    /\w$/.test(last) ? String.raw`\b` : "",
  ];
  // A year may be that of a sum.
  const found = new RegExp(before + words + after);
  return found.test(plainly(printed)) || found.test(plainly(printed, true));
}

export interface Printed {
  /** What prints it. Null for a box made of HTML, which is over all of the game. */
  thing: Phaser.GameObjects.BitmapText | Phaser.GameObjects.Text | null;
  text: string;
  rect: Rect;
  lines: number;
}

/** Everything that is printed on the screen now, what is in front last. */
export function textsOf(scene: GameScene): ReadonlyArray<Printed> {
  const all: Array<Printed> = [];
  const visit = (list: ReadonlyArray<Phaser.GameObjects.GameObject>, alpha: number): void => {
    for (const each of list) {
      if (isA(each, "Container")) {
        if (each.visible && each.alpha > 0) {
          visit(each.list, alpha * each.alpha);
        }
      } else if (
        isA(each, "BitmapText", "Text") &&
        each.visible &&
        each.alpha * alpha > 0.05 &&
        each.text !== ""
      ) {
        const { tx, ty, scaleX, scaleY } = each.getWorldTransformMatrix();
        const wide = (each.width / Math.abs(each.scaleX || 1)) * Math.abs(scaleX);
        const tall = (each.height / Math.abs(each.scaleY || 1)) * Math.abs(scaleY);
        const lines = isA(each, "BitmapText")
          ? each.getTextBounds().wrappedText.split("\n").length
          : each.getWrappedText().length;
        const rect = {
          x: tx - wide * each.originX,
          y: ty - tall * each.originY,
          width: wide,
          height: tall,
        };
        const first = each.name === GOES_ON ? all.pop() : undefined;
        all.push(
          first
            ? {
                thing: first.thing,
                text: `${first.text} ${each.text}`,
                rect: {
                  x: Math.min(first.rect.x, rect.x),
                  y: first.rect.y,
                  width: Math.max(first.rect.width, rect.width),
                  height: rect.y + rect.height - first.rect.y,
                },
                lines: first.lines + lines,
              }
            : { thing: each, text: each.text, rect, lines },
        );
      }
    }
  };
  scene.children.depthSort();
  visit(scene.children.list, 1);
  return all;
}

/** Whether something sticks out of a box. */
const past = ({ x, y, width: wide, height: tall }: Rect, box: Rect): boolean =>
  x < box.x - 1 ||
  y < box.y - 1 ||
  x + wide > box.x + box.width + 1 ||
  y + tall > box.y + box.height + 1;

const isIn = (x: number, y: number, box: Rect): boolean =>
  x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;

/** What cuts off words that stand here: the shop's list, unless they are on something over it, or else the screen. */
function frameOf({ x, y }: Rect, scene: GameScene): Rect {
  const { width, height } = scene.scale;
  const { shop } = layout(width, height);
  const { root, plate } = { root: scene["guide"]["root"], plate: scene["guide"]["plate"] };
  const over = [scene["tips"].card(), root.visible ? plate.getBounds() : null];
  const inShop =
    isIn(x, y, shop) && !scene["covered"] && !over.some((each) => each && isIn(x, y, each));
  return inShop ? { ...shop, y: 0, height } : { x: 0, y: 0, width, height };
}

/** What boxes made of HTML say over the game, in the game's own pixels. */
function boxed({ scale, game }: GameScene): ReadonlyArray<Printed> {
  const zoom = game.canvas.getBoundingClientRect().width / scale.width;
  return boxesOf().map((each) => {
    const { x, y, width, height } = each.getBoundingClientRect();
    const high = Number.parseFloat(getComputedStyle(each).lineHeight) || height;
    return {
      thing: null,
      text: each.textContent ?? "",
      rect: { x: x / zoom, y: y / zoom, width: width / zoom, height: height / zoom },
      lines: Math.max(1, Math.round(height / high)),
    };
  });
}

/** Everything that is printed, on the screen of the game or over it. */
export const printedOn = (scene: GameScene): ReadonlyArray<Printed> => [
  ...textsOf(scene),
  ...boxed(scene),
];

/** Those that have some words because they are about them. For each of the others that says the same, the one nearest to it is not. */
export function aboutIt(
  all: ReadonlyArray<Printed>,
  text: string,
  others: ReadonlyArray<Printed> = [],
): ReadonlyArray<Printed> {
  const left = all.filter((each) => hasWords(each.text, text));
  for (const other of others) {
    const far = ({ rect }: Printed): number =>
      Math.hypot(rect.x - other.rect.x, rect.y - other.rect.y);
    const [nearest] = left
      .filter((each) => each.text === other.text)
      .toSorted((a, b) => far(a) - far(b));
    if (nearest) {
      left.splice(left.indexOf(nearest), 1);
    }
  }
  return left;
}

/** Says what became of some words. */
export function look(scene: GameScene, { text, others }: Asked, staysMs: number | null): Seen {
  const { width, height } = scene.scale;
  const printed = textsOf(scene);
  const everything = [...printed, ...boxed(scene)];
  const found = aboutIt(everything, text, others);
  const all = everything.filter((each) => hasWords(each.text, text));
  const { floor, bubble } = { floor: scene["floor"].bounds, bubble: scene["bubble"] };
  const card = floor ?? scene["tips"].card();
  const most = floor ? bubble.clear.height : height;
  const screen = { x: 0, y: 0, width, height };
  const page = pageOf()?.window ?? null;
  // Where the rest of it is behind something else on the same card, that is as far as it is seen.
  const seen = found.map((one) => {
    const { rect } = one;
    const at = floor ? printed.indexOf(one) : -1;
    const under = (at < 0 ? [] : printed.slice(at + 1))
      .map(({ rect: each }) => each)
      .filter(
        (each) =>
          each.y > rect.y + 4 &&
          each.y < rect.y + rect.height - 3 &&
          each.x < rect.x + rect.width &&
          each.x + each.width > rect.x &&
          !past(each, floor ?? screen),
      );
    const top = Math.max(rect.y, page?.y ?? rect.y);
    const ends = [
      rect.y + rect.height,
      ...(page ? [page.y + page.height] : []),
      ...under.map(({ y }) => y - 4),
    ];
    return { ...rect, y: top, height: Math.max(0, Math.min(...ends) - top) };
  });
  const sights = found.map(({ thing, rect }, i) =>
    seen[i]!.height < 4
      ? { share: 0, under: ["the edge of its own page"] }
      : thing
        ? sightOf(scene, thing, rect)
        : { share: 1, under: [] },
  );
  const places = seen.filter((_, i) => sights[i]!.share >= ENOUGH);
  return {
    places,
    under: places.length > 0 ? [] : [...new Set(sights.flatMap(({ under }) => under))],
    strays: all.length - found.length,
    width,
    height,
    lines: Math.max(0, ...found.map(({ lines }) => lines)),
    cut:
      found.length > 0 &&
      !floor &&
      !page &&
      // A box made of HTML is over all of the game.
      found.every((one) =>
        past(one.rect, printed.includes(one) ? frameOf(one.rect, scene) : screen),
      ),
    scrolls: floor !== null && rolls > 0,
    onPage: page !== null,
    fills: card ? Math.min(1, card.height / most) : null,
    staysMs,
    readMs: lingerOf(text) / 2,
  };
}

/** What a box made of HTML says, a part at a time. */
export const boxesOf = (): ReadonlyArray<HTMLElement> => [
  ...document.querySelectorAll<HTMLElement>("dialog :is(h2, p, button, output, span), #loading p"),
];

const CODE = PIECES.filter(({ id, lock }) => id.startsWith("code/") && lock === undefined);
/** What is said once, as the game loads, and not each time it is printed. */
const once = ({ id }: { id: string }): boolean => hook.atLoad.has(id);

/** Which pieces of the code are on the screen now, or in an explanation of something on it. */
export function survey(scene: GameScene): ReadonlyArray<string> {
  const said = new Set(hook.said);
  const printed = [
    ...textsOf(scene),
    ...boxesOf().map(({ textContent }) => ({ text: textContent ?? "" })),
  ];
  const up = CODE.filter(
    (each) =>
      (once(each) || said.has(each.id)) && printed.some(({ text }) => hasWords(text, each.text)),
  );
  const { enabled, spots } = { enabled: scene["tips"].enabled, spots: scene["tips"]["spots"] };
  const explained = spots.flatMap((spot) => {
    if (!enabled || spot.find || !spot.bounds()) {
      return [];
    }
    hook.said.clear();
    const { title, body, running } = spot.tip();
    const all = [title, body, running?.amount, running?.left, running?.from].join("\n");
    return CODE.filter(
      (each) =>
        (once(each) || said.has(each.id) || hook.said.has(each.id)) && hasWords(all, each.text),
    );
  });
  return [...new Set([...up, ...explained].map(({ id }) => id))];
}
