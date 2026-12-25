import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import type { Stage } from "../stage/stage.ts";
import type { Page } from "../ui/overlays.ts";
import { pager } from "../ui/pager.ts";
import { reading } from "./pile.ts";
import { isAbout, readingOf } from "./readings.ts";
import { print } from "./sheet.ts";

const HEAD = 16;
const ROW = 21;
const ROOMY = 300;

export interface Scrapbook {
  /** Opens it at the list. */
  show: () => void;
  /** Opens it at what it has about one of his things. False if that has not been read yet. */
  showThing: (thing: string) => boolean;
}

/** Everything he has read, newest first: a list, and then whichever one is pressed. */
export function scrapbook(stage: Stage): Scrapbook {
  const { scene, audio, overlays } = stage;
  let open: number | null = null;
  let sheet = 0;

  const page: Page = (card, area) => {
    const all = reading
      .of(stage.state)
      .book.toReversed()
      .flatMap((item) => readingOf(item) ?? []);
    const add = <T extends Phaser.GameObjects.GameObject>(thing: T): T => {
      card.add(thing);
      return thing;
    };
    const say = (x: number, y: number, words: string, tint: number) =>
      add(scene.add.bitmapText(x, y, "label", words).setTint(tint));
    const go = (where: number | null): void => {
      open = where;
      audio.play("ui-press", 0.4);
      overlays.build();
    };
    const right = area.x + area.width;
    const one = open === null ? undefined : all[open];

    if (open !== null && one) {
      say(area.x, area.y, "< ALL OF THEM", PALETTE.gold);
      add(
        scene.add
          .zone(area.x - 6, area.y - 8, 110, 26)
          .setOrigin(0)
          .setInteractive({ useHandCursor: true })
          .on("pointerdown", () => go(null)),
      );
      pager(scene, card, { right, y: area.y }, { page: open, pages: all.length }, go);
      const tall = area.height - HEAD;
      const { root, height } = print(scene, one, area.width, tall);
      add(root.setPosition(area.x, area.y + HEAD + Math.max(0, Math.round((tall - height) / 2))));
      return;
    }

    const columns = area.width >= ROOMY ? 2 : 1;
    const lines = Math.floor((area.height - HEAD) / ROW);
    const each = columns * lines;
    const sheets = Math.max(1, Math.ceil(all.length / each));
    sheet = Math.min(sheet, sheets - 1);
    say(area.x, area.y, `${all.length} KEPT, NEWEST FIRST`, PALETTE.gold);
    if (sheets > 1) {
      pager(scene, card, { right, y: area.y }, { page: sheet, pages: sheets }, (turned) => {
        sheet = turned;
        go(null);
      });
    }
    const wide = (area.width - (columns - 1) * 6) / columns;
    all.slice(sheet * each, (sheet + 1) * each).forEach(({ kicker, title }, k) => {
      const x = area.x + Math.floor(k / lines) * (wide + 6);
      const y = area.y + HEAD + (k % lines) * ROW;
      const plate = add(
        scene.add
          .rectangle(x, y, wide, ROW - 2, PALETTE.ink)
          .setOrigin(0)
          .setInteractive({ useHandCursor: true })
          .on("pointerover", () => plate.setFillStyle(PALETTE.crimson))
          .on("pointerout", () => plate.setFillStyle(PALETTE.ink))
          .on("pointerdown", () => go(sheet * each + k)),
      );
      const most = Math.floor((wide - 8) / 7);
      const short = (words: string): string =>
        words.length > most ? `${words.slice(0, most - 2).trimEnd()}..` : words;
      say(x + 4, y + 1, short(title.toUpperCase()), 0xff_ff_ff);
      say(x + 4, y + 10, short(kicker), PALETTE.dim);
    });
  };
  overlays.fill("scrapbook", page);
  return {
    show: () => {
      open = null;
      sheet = 0;
      overlays.show("scrapbook");
    },
    showThing: (thing) => {
      const { book } = reading.of(stage.state);
      const at = book.toReversed().findIndex(({ id }) => isAbout(id, thing));
      if (at < 0) {
        return false;
      }
      open = at;
      overlays.show("scrapbook");
      return true;
    },
  };
}
