import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { leavingOf, person } from "../economy/cronies.ts";
import { ERAS } from "../economy/eras.ts";
import type { Rect } from "../layout.ts";
import type { Stage } from "../stage/stage.ts";
import type { Page } from "../ui/overlays.ts";
import { pager } from "../ui/pager.ts";
import { dilemmaOf } from "./dilemmas.ts";
import { CHAPTERS, chapterOf, entryOf, readingOf } from "./readings.ts";
import type { Chapter, Item, Reading } from "./readings.ts";
import { read, reading } from "./receipts.ts";
import { PAPER, print } from "./sheet.ts";

const TAB = 17;
const HEAD = 15;
const ROW = 23;
const ROOMY = 300;
/** Small capitals, one after another. */
const LETTER = 5.2;
const TEETH = 6;

const NAMES: Readonly<Record<Chapter, string>> = {
  bought: "BOUGHT",
  decided: "DECIDED",
  cronies: "CRONIES",
  posted: "POSTED",
  news: "NEWS",
};
const EMPTY: Readonly<Record<Chapter, string>> = {
  bought: "NOTHING YET. SPEND SOMETHING.",
  decided: "NOBODY HAS ASKED YOU ANYTHING YET.",
  cronies: "NOBODY WORKS FOR YOU YET.",
  posted: "YOU HAVE NOT POSTED ANYTHING YET.",
  news: "NOTHING HAS CROSSED YOUR DESK YET.",
};

export interface Book {
  /** Opens RECEIPTS at the list he looked at last, unless only another has something new. */
  show: () => void;
}

interface Entry {
  /** The latest of what it is made of, which is what it tells. */
  id: string;
  reading: Reading;
  /** The small line under its name. */
  under: string;
  /** For somebody, whose page has a headline instead, and for a post, which is its own name. */
  name?: string;
}

/** How somebody went, in a word. */
function exit(id: string): string {
  const [kind, who = "", era] = id.split("/");
  const word = ERAS.flatMap((each) =>
    each.id === era ? (leavingOf(person(who), each.id) ?? []) : [],
  );
  return kind === "hired"
    ? "HIRED"
    : kind === "fired" || kind === "stiffed"
      ? "FIRED"
      : kind === "goodbye"
        ? "GONE WITH THEIR ERA"
        : (word[0]?.word ?? "WALKED OUT");
}

/** One line for each thing. Somebody he hired and lost is one person, and the last word on them comes first. */
function entriesOf(book: ReadonlyArray<Item>, chapter: Chapter): ReadonlyArray<Entry> {
  const mine = book.filter(({ id }) => chapterOf(id) === chapter).toReversed();
  const groups = new Map<string, Array<Item>>();
  for (const item of mine) {
    const key = entryOf(item.id);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.values()].flatMap((items) => {
    const [last] = items;
    const words = last && readingOf(last);
    if (!last || !words) {
      return [];
    }
    if (chapter === "cronies") {
      const { name } = person(last.id.split("/")[1]!);
      return { id: last.id, reading: words, under: exit(last.id), name };
    }
    if (chapter === "posted") {
      return { id: last.id, reading: words, under: words.kicker, name: words.parts[0]!.text };
    }
    const [, thing = "", which] = last.id.split("/");
    const under =
      chapter === "decided"
        ? `YOU: ${dilemmaOf(thing)?.answers[Number(which)]?.says.toUpperCase() ?? ""}`
        : words.kicker;
    return { id: last.id, reading: words, under };
  });
}

/** RECEIPTS: everything he bought, everything he decided and what came of it, and how everybody left. */
export function receipts(stage: Stage): Book {
  const { scene, audio, overlays } = stage;
  let chapter: Chapter = "bought";
  let open: number | null = null;
  let sheet = 0;

  const page: Page = (card, area) => {
    const { book, unread } = reading.of(stage.state);
    const isNew = ({ id }: Entry): boolean => unread.includes(id);
    const add = <T extends Phaser.GameObjects.GameObject>(thing: T): T => {
      card.add(thing);
      return thing;
    };
    const say = (
      x: number,
      y: number,
      words: string,
      tint: number,
      font: "label" | "label-plain",
    ) => add(scene.add.bitmapText(x, y, font, words).setTint(tint));
    const go = (where: number | null): void => {
      open = where;
      const opened = where === null ? undefined : all[where];
      if (opened) {
        stage.note((state) => read(state, opened.id));
      }
      audio.play("ui-press", 0.4);
      overlays.build();
    };
    const press = (at: Rect, act: () => void) =>
      add(
        scene.add
          .zone(at.x, at.y, at.width, at.height)
          .setOrigin(0)
          .setInteractive({ useHandCursor: true })
          .on("pointerdown", act),
      );
    const mark = (x: number, y: number) =>
      add(scene.add.rectangle(x, y, 5, 5, PALETTE.red).setStrokeStyle(1, PALETTE.ink));

    const wide = Math.floor(area.width / CHAPTERS.length);
    CHAPTERS.forEach((each, i) => {
      const x = area.x + i * wide;
      const on = each === chapter;
      add(
        scene.add
          .rectangle(x, area.y - 3, wide - 2, TAB, on ? PAPER : PALETTE.ink)
          .setOrigin(0)
          .setStrokeStyle(1, on ? PALETTE.ink : PALETTE.goldDark),
      );
      add(
        scene.add
          .bitmapText(x + wide / 2 - 1, area.y + 5, on ? "label-plain" : "label", NAMES[each])
          .setOrigin(0.5)
          .setTint(on ? PALETTE.crimson : PALETTE.gold),
      );
      if (entriesOf(book, each).some(isNew)) {
        mark(x + wide - 6, area.y);
      }
      press({ x, y: area.y - 8, width: wide - 2, height: TAB + 9 }, () => {
        chapter = each;
        sheet = 0;
        go(null);
      });
    });

    const top = area.y + TAB - 3;
    const right = area.x + wide * CHAPTERS.length - 2;
    const tall = area.y + area.height - top;
    const paper = add(scene.add.graphics());
    paper.fillStyle(PAPER).fillRect(area.x, top, right - area.x, tall - 3);
    for (let x = area.x; x < right; x += TEETH) {
      paper.fillTriangle(
        x,
        top + tall - 3,
        Math.min(right, x + TEETH),
        top + tall - 3,
        Math.min(right, x + TEETH / 2),
        top + tall + 1,
      );
    }
    const all = entriesOf(book, chapter);
    const inner = { x: area.x + 6, y: top + 5, width: right - area.x - 12, height: tall - 9 };
    const edge = inner.x + inner.width;
    const line = (y: number): void => {
      paper.fillStyle(0xc9_bf_a6);
      for (let x = inner.x; x < edge; x += 4) {
        paper.fillRect(x, y, 2, 1);
      }
    };
    /** The pager prints in the colors of the velvet, so it gets a strip of that. */
    const turn = (now: number, size: number, to: (page: number) => void): void => {
      add(scene.add.rectangle(edge - 70, top + 1, 74, HEAD, PALETTE.velvet).setOrigin(0));
      pager(
        scene,
        card,
        { right: edge, y: top + 5 },
        { page: now, pages: Math.ceil(all.length / size) },
        to,
      );
      // Which way there is something new.
      if (all.slice(0, now * size).some(isNew)) {
        mark(edge - 66, top + 5);
      }
      if (all.slice((now + 1) * size).some(isNew)) {
        mark(edge, top + 5);
      }
    };

    const one = open === null ? undefined : all[open];
    if (open !== null && one) {
      say(inner.x, inner.y, `< ALL ${NAMES[chapter]}`, PALETTE.crimson, "label-plain");
      press({ x: area.x, y: top, width: 130, height: 26 }, () => go(null));
      if (all.length > 1) {
        turn(open, 1, go);
      }
      const room = inner.height - HEAD;
      const { root } = print(scene, one.reading, inner.width, room);
      add(root.setPosition(inner.x, inner.y + HEAD));
      return;
    }

    if (all.length === 0) {
      add(
        scene.add
          .bitmapText(inner.x + inner.width / 2, top + tall / 2, "label-plain", EMPTY[chapter])
          .setOrigin(0.5)
          .setTint(PALETTE.brown),
      );
      return;
    }
    const columns = inner.width >= ROOMY ? 2 : 1;
    const lines = Math.floor((inner.height - HEAD) / ROW);
    const each = columns * lines;
    const sheets = Math.ceil(all.length / each);
    sheet = Math.min(sheet, sheets - 1);
    say(inner.x, inner.y, "NEWEST FIRST", PALETTE.brown, "label-plain");
    if (sheets > 1) {
      turn(sheet, each, (turned) => {
        sheet = turned;
        go(null);
      });
    }
    line(inner.y + HEAD - 3);
    const across = (inner.width - (columns - 1) * 10) / columns;
    all.slice(sheet * each, (sheet + 1) * each).forEach((entry, k) => {
      const x = inner.x + Math.floor(k / lines) * (across + 10);
      const y = inner.y + HEAD + (k % lines) * ROW;
      const plate = add(
        scene.add
          .rectangle(x - 2, y, across + 4, ROW - 1, 0xff_e9_a8, 0)
          .setOrigin(0)
          .setInteractive({ useHandCursor: true })
          .on("pointerover", () => plate.setFillStyle(0xff_e9_a8, 1))
          .on("pointerout", () => plate.setFillStyle(0xff_e9_a8, 0))
          .on("pointerdown", () => go(sheet * each + k)),
      );
      const most = Math.floor((across - 12) / LETTER);
      const short = (words: string): string =>
        words.length > most ? `${words.slice(0, most - 2).trimEnd()}..` : words;
      const name = entry.name ?? entry.reading.title;
      say(x + 2, y + 2, short(name.toUpperCase()), PALETTE.crimson, "label-plain");
      say(x + 2, y + 12, short(entry.under), PALETTE.ink, "label-plain");
      if (isNew(entry)) {
        mark(x + across - 5, y + 6);
      }
      if (k % lines < lines - 1) {
        paper.fillStyle(0xe2_d9_c2).fillRect(x, y + ROW - 1, across, 1);
      }
    });
  };
  overlays.fill("receipts", page);
  return {
    show: () => {
      const chapters = reading.of(stage.state).unread.map(chapterOf);
      if (!chapters.includes(chapter)) {
        chapter = chapters.at(-1) ?? chapter;
      }
      open = null;
      sheet = 0;
      overlays.show("receipts");
    },
  };
}
