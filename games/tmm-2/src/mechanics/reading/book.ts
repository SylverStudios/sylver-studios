import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import { exitOf, leavingOf, person } from "../../economy/cronies.ts";
import { ERAS } from "../../economy/eras.ts";
import type { Rect } from "../../layout.ts";
import type { Stage } from "../../stage/stage.ts";
import type { Page } from "../../ui/overlays.ts";
import { markAt } from "../../ui/mark.ts";
import { pager } from "../../ui/pager.ts";
import { dilemmaOf } from "../works/dilemmas.ts";
import { CHAPTERS, chapterOf, entryOf, readingOf } from "./readings.ts";
import type { Chapter, Item, Reading } from "./readings.ts";
import { read, reading } from "./model.ts";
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

/** Where it can be looked up, in one button for each site, and the row at the foot that turns the page. */
const LINK = { row: 19, tall: 18, head: 14, foot: 16 };
const siteOf = (url: string): string => new URL(url).hostname.replace(/^www\./, "");

export interface Book {
  /** Opens RECEIPTS at the page of something. */
  show: (id: string) => void;
}

/** RECEIPTS: everything he bought, everything he decided and what came of it, and how everybody left. `holds` is for what is still on its way there. */
export function receipts(stage: Stage, holds: (id: string) => boolean): Book {
  const { scene, audio, overlays } = stage;
  let chapter: Chapter = "bought";
  let open: number | null = null;
  let sheet = 0;
  /** Where one page does not hold a story with its sources, whether he is looking at those. */
  let turned = false;
  let wanted: string | null = null;
  const unreadNow = (): ReadonlyArray<string> =>
    reading.of(stage.state).unread.filter((id) => !holds(id));

  const page: Page = (card, area) => {
    const { book } = reading.of(stage.state);
    const unread = unreadNow();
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
      turned = false;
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

    const showPage = (words: Reading): void => {
      const { sources } = words;
      const sites = [...new Map(sources.map((url) => [url, siteOf(url)]))];
      const need = LINK.head + Math.ceil(sites.length / 2) * LINK.row;
      const room = inner.height - HEAD;
      const top = inner.y + HEAD;
      const foot = inner.y + inner.height - 12;
      const cite = (y: number): void => {
        say(inner.x + 8, y, "SOURCES", PALETTE.crimson, "label-plain");
        const wide = Math.floor((inner.width - 16) / 2);
        const most = Math.floor((wide - 20) / LETTER);
        sites.forEach(([url, site], i) => {
          const x = inner.x + 8 + (i % 2) * wide;
          const at = y + LINK.head - 2 + Math.floor(i / 2) * LINK.row;
          const name = site.length > most ? `${site.slice(0, most - 2)}..` : site;
          add(
            scene.add
              .rectangle(x, at, wide - 4, LINK.tall - 1, 0xe9_e0_ca)
              .setOrigin(0)
              .setStrokeStyle(1, 0xc9_bf_a6),
          );
          say(x + 4, at + 5, name.toUpperCase(), PALETTE.ink, "label-plain");
          say(x + wide - 13, at + 5, ">", PALETTE.crimson, "label-plain");
          // A browser opens a page only for a finger that has been lifted.
          add(
            scene.add
              .zone(x, at, wide - 4, LINK.tall)
              .setOrigin(0)
              .setInteractive({ useHandCursor: true })
              .on("pointerup", () => window.open(url, "_blank", "noopener")),
          );
        });
      };
      const flip = (label: Phaser.GameObjects.BitmapText, right: boolean): void => {
        const x = right ? edge - 8 : inner.x + 8;
        label.setPosition(x, foot).setOrigin(right ? 1 : 0, 0);
        press({ x: right ? edge - 100 : area.x, y: foot - 12, width: 100, height: 30 }, () => {
          turned = !turned;
          audio.play("ui-press", 0.4);
          overlays.build();
        });
      };
      const lay = (what: Reading, tallest: number) => {
        const sheet = print(scene, what, inner.width, tallest);
        if (sheet.height <= tallest) {
          add(sheet.root.setPosition(inner.x, top));
          return sheet.height;
        }
        sheet.root.destroy();
        return null;
      };
      const whole = turned ? null : lay(words, room - need);
      if (whole !== null) {
        cite(top + whole + 3);
        return;
      }
      // On two pages: the story and then its sources, or the end of the story with those.
      const least = room - LINK.foot;
      const { parts, kicker, title } = words;
      const { root, height } = print(scene, words, inner.width, least);
      root.destroy();
      const splits = height > least;
      if (turned) {
        const rest = { kicker, title, parts: parts.slice(-1), sources };
        cite(top + (splits ? (lay(rest, least - need) ?? 0) + 3 : 4));
        flip(say(0, 0, "< BACK", PALETTE.crimson, "label-plain"), false);
        return;
      }
      lay(splits ? { ...words, parts: parts.slice(0, -1) } : words, least);
      flip(say(0, 0, splits ? "MORE >" : "SOURCES >", PALETTE.crimson, "label-plain"), true);
    };
    const one = open === null ? undefined : all[open];
    if (open !== null && one) {
      say(inner.x, inner.y, `< ALL ${NAMES[chapter]}`, PALETTE.crimson, "label-plain");
      press({ x: area.x, y: top, width: 130, height: 26 }, () => go(null));
      if (all.length > 1) {
        turn(open, 1, go);
      }
      showPage(one.reading);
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
  overlays.fill("receipts", page, {
    unread: () => unreadNow().length,
    // At the list he looked at last, unless only another has something new.
    opens: () => {
      const chapters = unreadNow().map(chapterOf);
      if (!chapters.includes(chapter)) {
        chapter = chapters.at(-1) ?? chapter;
      }
      open = null;
      turned = false;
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
