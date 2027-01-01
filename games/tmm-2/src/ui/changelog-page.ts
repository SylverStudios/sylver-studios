import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import type { AudioDirector } from "../audio/director.ts";
import changelog from "../content/changelog.json";
import { dated } from "../economy/format.ts";
import type { Leaf } from "./leaf.ts";
import type { Page } from "./overlays.ts";
import { pager } from "./pager.ts";
import { between } from "./typography.ts";

/** The name of a release stands this far over its place. */
const RISE = 3;
const HEADING = 23 - RISE + between("tied", "title", "body");
const INDENT = 10;
const LINE = between("paragraph", "body", "body");
const RELEASE = between("section", "body", "title") + RISE;

/** What has changed in how the game plays, newest first, on as many pages as it takes. */
export const changelogPage =
  (scene: Phaser.Scene, audio: AudioDirector, leaf: Leaf): Page =>
  (card, area) => {
    let shown = 0;
    let go: ((page: number) => void) | null = null;
    const on = leaf.add(card, area, (by) => {
      const to = shown + by;
      return sheets[to] ? () => go?.(to) : null;
    });
    const bottom = area.y + area.height;
    const sheets: Array<Phaser.GameObjects.Container> = [];
    let y = bottom;
    const turnOver = (): void => {
      const sheet = scene.add.container(0, 0).setVisible(sheets.length === 0);
      on.add(sheet);
      sheets.push(sheet);
      y = area.y;
    };
    const head = ({ version, date }: (typeof changelog)[number]): void => {
      const name = scene.add.bitmapText(area.x, y - RISE, "title", version).setTint(PALETTE.gold);
      const day = scene.add
        .bitmapText(name.x + name.width + 8, y + 5, "label", dated(date).toUpperCase())
        .setTint(PALETTE.dim);
      sheets.at(-1)!.add([name, day]);
      y += HEADING;
    };

    for (const release of changelog) {
      release.lines.forEach((words, i) => {
        const line = scene.add
          .bitmapText(area.x + INDENT, 0, "body", "")
          .setMaxWidth(area.width - INDENT)
          .setLineSpacing(1)
          .setText(words);
        const above = i === 0 ? HEADING : 0;
        if (y + above + line.height > bottom) {
          turnOver();
          head(release);
        } else if (i === 0) {
          head(release);
        }
        const dot = scene.add.rectangle(area.x + 3, y + 5, 3, 3, PALETTE.gold);
        sheets.at(-1)!.add([dot, line.setY(y)]);
        y += line.height + LINE;
      });
      y += RELEASE - LINE;
    }

    if (sheets.length > 1) {
      const at = { right: area.x + area.width, y: area.y };
      // A page on its way passes under the numbers, and not through them.
      card.add(scene.add.rectangle(at.right, at.y - 3, 76, 14, PALETTE.velvet).setOrigin(1, 0));
      go = pager(scene, card, at, { page: 0, pages: sheets.length }, (page) => {
        shown = page;
        audio.play("ui-press", 0.4);
        sheets.forEach((sheet, i) => sheet.setVisible(i === page));
      });
    }
  };
