import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import { exitOf, leavingOf, person } from "../../economy/cronies.ts";
import { ERAS } from "../../economy/eras.ts";
import type { Rect } from "../../layout.ts";
import type { Stage } from "../../stage/stage.ts";
import type { Page } from "../../ui/overlays.ts";
import { BAR, Scroller } from "../../ui/scroller.ts";
import { markAt } from "../../ui/mark.ts";
import { pager } from "../../ui/pager.ts";
import { between } from "../../ui/typography.ts";
import { dilemmaOf } from "../works/dilemmas.ts";
import { CHAPTERS, chapterOf, entryOf, readingOf } from "./readings.ts";
import type { Chapter, Item, Reading } from "./readings.ts";
import { read, reading } from "./model.ts";
import { PAPER, print, strip, STRIP } from "./sheet.ts";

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
      ? ({ promoted: "PROMOTED", stiffed: "STIFFED" }[exitOf(person(who)) as string] ?? "FIRED")
      : kind === "goodbye"
        ? "GONE WITH THEIR ERA"
        : (word[0]?.word ?? "FLIPPED");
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
    const words = last && readingOf(last, true);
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

/** Where it can be looked up, in one button for each site. */
const LINK = { row: 19, tall: 18, head: 11 + between("tied", "label-plain", "body") };
/** They are a section of their own, under the story. */
const OVER = between("section", "body", "label-plain");
const siteOf = (url: string): string => new URL(url).hostname.replace(/^www\./, "");

export interface Book {
  /** Opens RECEIPTS at the page of something. */
  show: (id: string) => void;
}

/** RECEIPTS: everything he bought, everything he decided and what came of it, and how everybody left. `holds` is for what is still on its way there. */
export function receipts(stage: Stage, holds: (id: string) => boolean): Book {
  const { scene, audio, overlays, settings } = stage;
  const scroller = new Scroller(scene, { audio, settings, leaf: overlays.leaf });
  let chapter: Chapter = "bought";
  let open: number | null = null;
  let sheet = 0;
  let wanted: string | null = null;
  const unreadNow = (): ReadonlyArray<string> =>
    reading.of(stage.state).unread.filter((id) => !holds(id));

  const page: Page = (card, area) => {
    const { book } = reading.of(stage.state);
    const unread = unreadNow();
    const isNew = ({ id }: Entry): boolean => unread.includes(id);
    /** The card, and then what a finger swipes on it. */
    let on = card;
    const add = <T extends Phaser.GameObjects.GameObject>(thing: T): T => {
      on.add(thing);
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
      scroller.reset();
      const opened = where === null ? undefined : all[where];
      stage.reads((state) => (opened ? read(state, opened.id) : state));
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
    const mark = (x: number, y: number) => add(markAt(scene, x, y));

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
    const turn = (now: number, size: number, to: (page: number) => void): void => {
      pager(
        scene,
        card,
        { right: edge, y: top + 5 },
        {
          page: now,
          pages: Math.ceil(all.length / size),
          isNew: {
            before: all.slice(0, now * size).some(isNew),
            after: all.slice((now + 1) * size).some(isNew),
          },
          onPaper: true,
        },
        to,
      );
    };

    const swiped = {
      x: area.x,
      y: inner.y + HEAD - 1,
      width: right - area.x,
      height: tall - HEAD - 7,
    };

    const showPage = (words: Reading): void => {
      const sites = [...new Map(words.sources.map((url) => [url, siteOf(url)]))];
      const need = OVER + LINK.head + Math.ceil(sites.length / 2) * LINK.row;
      const view = {
        x: inner.x,
        y: inner.y + HEAD + STRIP,
        width: inner.width,
        height: inner.height - HEAD - STRIP,
      };
      const write = (x: number, y: number, says: string, tint: number) =>
        scene.add.bitmapText(x, y, "label-plain", says).setTint(tint);
      /** The links, from so far down the page. */
      const cite = (y: number, across: number) => {
        const wide = Math.floor((across - 16) / 2);
        const most = Math.floor((wide - 20) / LETTER);
        const links = sites.map(([url, site], i) => {
          const x = 8 + (i % 2) * wide;
          const at = y + LINK.head + Math.floor(i / 2) * LINK.row;
          const name = site.length > most ? `${site.slice(0, most - 2)}..` : site;
          return {
            art: [
              scene.add
                .rectangle(x, at, wide - 4, LINK.tall - 1, 0xe9_e0_ca)
                .setOrigin(0)
                .setStrokeStyle(1, 0xc9_bf_a6),
              write(x + 4, at + 5, name.toUpperCase(), PALETTE.ink),
              write(x + wide - 13, at + 5, ">", PALETTE.crimson),
            ],
            press: {
              x,
              y: at,
              width: wide - 4,
              height: LINK.tall,
              act: () => void window.open(url, "_blank", "noopener"),
            },
          };
        });
        return {
          art: [write(8, y, "SOURCES", PALETTE.crimson), ...links.flatMap(({ art }) => art)],
          presses: links.map(({ press }) => press),
        };
      };
      const most = view.height + STRIP - need;
      let across = inner.width;
      let story = print(scene, words, across, most);
      if (story.end > most) {
        // It has to be scrolled, so there is no need to crowd it.
        story.root.destroy();
        across -= BAR;
        story = print(scene, words, across, Infinity);
      }
      const end = story.end - STRIP;
      const { art, presses } = cite(end + OVER, across);
      const tall = across === inner.width ? view.height : end + need + 5;
      scroller.show(card, on, view, {
        parts: [story.root.setY(-STRIP), ...art],
        tall,
        presses,
      });
      add(strip(scene, words.kicker, inner.width).setPosition(inner.x, inner.y + HEAD));
    };
    const one = open === null ? undefined : all[open];
    if (open !== null && one) {
      say(inner.x, inner.y, `< ALL ${NAMES[chapter]}`, PALETTE.crimson, "label-plain");
      press({ x: area.x, y: top, width: 130, height: 26 }, () => go(null));
      if (all.length > 1) {
        turn(open, 1, go);
      }
      const here = open;
      on = overlays.leaf.add(card, swiped, (by) => (all[here + by] ? () => go(here + by) : null));
      showPage(one.reading);
      return (ms) => scroller.update(ms);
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
    on = overlays.leaf.add(card, swiped, (by) =>
      sheet + by >= 0 && sheet + by < sheets
        ? () => {
            sheet += by;
            go(null);
          }
        : null,
    );
    const rules = add(scene.add.graphics()).fillStyle(0xe2_d9_c2);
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
          .on("pointerdown", (pointer: Phaser.Input.Pointer) =>
            overlays.leaf.hold(pointer, () => go(sheet * each + k)),
          ),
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
        rules.fillRect(x, y + ROW - 1, across, 1);
      }
    });
  };
  overlays.fill("receipts", page, {
    key: (key) => scroller.key(key),
    unread: () => unreadNow().length,
    // At the list he looked at last, unless only another has something new.
    opens: () => {
      const chapters = unreadNow().map(chapterOf);
      if (!chapters.includes(chapter)) {
        chapter = chapters.at(-1) ?? chapter;
      }
      open = null;
      scroller.reset();
      sheet = 0;
      if (wanted !== null) {
        const line = entryOf(wanted);
        chapter = chapterOf(wanted) ?? chapter;
        const at = entriesOf(reading.of(stage.state).book, chapter).findIndex(
          ({ id }) => entryOf(id) === line,
        );
        open = at < 0 ? null : at;
        wanted = null;
      }
    },
  });
  return {
    show(id) {
      wanted = id;
      overlays.show("receipts");
    },
  };
}
