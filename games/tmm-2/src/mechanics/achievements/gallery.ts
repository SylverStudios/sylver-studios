import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import { dated } from "../../economy/format.ts";
import { emit } from "../../economy/mechanics.ts";
import type { Stage } from "../../stage/stage.ts";
import { fit } from "../../ui/fit.ts";
import { markAt } from "../../ui/mark.ts";
import type { Page } from "../../ui/overlays.ts";
import { pager } from "../../ui/pager.ts";
import { cite } from "../statistics/rows.ts";
import { ACHIEVEMENTS } from "./list.ts";
import type { Achievement } from "./list.ts";
import { earnedCount, isEarned, read } from "./model.ts";
import { achievements } from "./slot.ts";

const CELL = 29;
const HEAD = 14;
const SHADOW = 0x1c_07_0b;
const PLATE = { earned: 0x7c_28_34, locked: 0x5a_1c_28 };
const PICTURE = { width: 84, height: 74 };
/** On a phone the picture is the small one, twice the size. */
const SMALL = 60;
const MOTH = { afterMs: 3500, size: 28 };

const two = (part: number): string => String(part).padStart(2, "0");

/** "Dec 23, 2026". Zero is from before anybody was counting. */
const day = (time: number): string => {
  const at = new Date(time);
  return dated(`${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`);
};

/** A wall of small pictures. The one you press tells its story underneath, and is not new after that. */
export function gallery(stage: Stage): void {
  const { scene } = stage;
  /** The one whose story is open. */
  let chosen: number | null = null;
  /** One that has to be on the sheet he sees, until he turns it. */
  let wanted: number | null = null;
  let sheet = 0;

  const page: Page = (card, area) => {
    const { unopened } = achievements.of(stage.state);
    const isNew = ({ id }: Achievement): boolean => unopened.includes(id);
    const add = <T extends Phaser.GameObjects.GameObject>(thing: T): T => {
      card.add(thing);
      return thing;
    };
    const right = area.x + area.width;
    const columns = Math.floor(area.width / CELL);
    const lines = columns * 5 >= ACHIEVEMENTS.length ? 5 : 4;
    const each = columns * lines;
    const sheets = Math.ceil(ACHIEVEMENTS.length / each);
    if (wanted !== null) {
      sheet = Math.floor(wanted / each);
    }
    sheet = Math.min(sheet, sheets - 1);

    add(
      scene.add
        .bitmapText(
          area.x,
          area.y,
          "label",
          `${earnedCount(stage.state)} OF ${ACHIEVEMENTS.length}. CASH VALUE: $0`,
        )
        .setTint(PALETTE.gold),
    );
    if (sheets > 1) {
      const isNewOn = {
        before: ACHIEVEMENTS.slice(0, sheet * each).some(isNew),
        after: ACHIEVEMENTS.slice((sheet + 1) * each).some(isNew),
      };
      const now = { page: sheet, pages: sheets, isNew: isNewOn };
      pager(scene, card, { right, y: area.y }, now, (turned) => {
        sheet = turned;
        wanted = null;
        stage.audio.play("ui-press", 0.4);
        stage.overlays.build();
      });
    }

    const left = area.x + Math.floor((area.width - columns * CELL) / 2);
    const top = area.y + HEAD;
    const spot = (i: number) => ({
      x: left + (i % columns) * CELL + CELL / 2 - 0.5,
      y: top + Math.floor((i % each) / columns) * CELL + CELL / 2 - 0.5,
    });
    const ring = scene.add
      .rectangle(0, 0, CELL - 1, CELL - 1)
      .setStrokeStyle(2, PALETTE.gold)
      .setVisible(false);
    const story = scene.add.container(0, 0);
    const pane = { y: top + lines * CELL + 5, height: 0 };
    pane.height = area.y + area.height - pane.y;

    const marks = new Map<string, Phaser.GameObjects.Rectangle>();

    const tell = (): void => {
      story.removeAll(true);
      if (chosen === null) {
        story.add(
          scene.add
            .bitmapText(
              area.x + area.width / 2,
              pane.y + pane.height / 2,
              "label",
              "PRESS ONE FOR ITS STORY.",
            )
            .setOrigin(0.5)
            .setTint(PALETTE.dim),
        );
        return;
      }
      const { x, y } = spot(chosen);
      ring.setVisible(Math.floor(chosen / each) === sheet).setPosition(x, y);
      story.add(describe(stage, ACHIEVEMENTS[chosen]!, chosen, { ...area, ...pane }, sheets > 1));
    };
    ACHIEVEMENTS.slice(sheet * each, (sheet + 1) * each).forEach((it, k) => {
      const i = sheet * each + k;
      const { x, y } = spot(i);
      const earned = isEarned(stage.state, it.id);
      add(
        scene.add
          .rectangle(x, y, CELL - 2, CELL - 2, earned ? PLATE.earned : PLATE.locked)
          .setInteractive({ useHandCursor: true })
          .on("pointerdown", () => {
            chosen = i;
            wanted = i;
            stage.note((state) => read(state, it.id));
            marks.get(it.id)?.setVisible(false);
            stage.audio.play("ui-press", 0.35, earned ? 1.1 : 0.9);
            tell();
          }),
      );
      add(
        it.hidden && !earned
          ? scene.add.bitmapText(x, y, "title", "?").setOrigin(0.5).setTint(PALETTE.goldDark)
          : scene.add.image(x, y, "achievements/icons", i).setTint(earned ? 0xff_ff_ff : SHADOW),
      );
      if (isNew(it)) {
        marks.set(it.id, add(markAt(scene, x + 10, y - 10)));
      }
    });
    add(ring);
    add(story);
    tell();
    return isEarned(stage.state, "smallest-of-its-kind")
      ? undefined
      : moth(stage, card, area, () => {
          stage.note((state) =>
            emit(state, { type: "mechanic", from: "achievements", what: "moth" }),
          );
          stage.audio.play("achievements/unlock", 0.6, 1.2);
          stage.overlays.build();
        });
  };
  stage.overlays.fill("achievements", page, {
    unread: () => achievements.of(stage.state).unopened.length,
    // At the sheet he looked at last, unless there is something new.
    opens: () => {
      const newest = achievements.of(stage.state).unopened.at(-1);
      chosen = null;
      wanted = newest === undefined ? null : ACHIEVEMENTS.findIndex(({ id }) => id === newest);
    },
  });
}

/** Its picture, its name, and what he really did. Or how to get it, if you have not. */
function describe(
  stage: Stage,
  it: Achievement,
  frame: number,
  area: { x: number; y: number; width: number; height: number },
  small: boolean,
): Array<Phaser.GameObjects.GameObject> {
  const { scene } = stage;
  const time = achievements.of(stage.state).earned[it.id];
  const earned = time !== undefined;
  const secret = it.hidden === true && !earned;
  const box = small ? { width: SMALL, height: SMALL } : PICTURE;
  const middle = { x: area.x + box.width / 2, y: area.y + box.height / 2 };

  const picture = (): Phaser.GameObjects.GameObject => {
    if (secret) {
      return scene.add
        .bitmapText(middle.x, middle.y, "cash", "?")
        .setOrigin(0.5)
        .setTint(PALETTE.goldDark);
    }
    const big = scene.add.image(middle.x, middle.y, it.art, 0);
    if (big.width > box.width || big.height > box.height) {
      big.setTexture("achievements/icons", frame).setScale(2);
    }
    return big.setTint(earned ? 0xff_ff_ff : SHADOW);
  };

  const x = area.x + box.width + 8;
  const width = area.width - box.width - 8;
  const bottom = area.y + area.height;
  const name = scene.add
    .bitmapText(x, area.y - 3, "title", secret ? "Classified" : it.name)
    .setTint(earned ? PALETTE.gold : PALETTE.dim);
  if (name.width > width) {
    name.setFont("label", FONT_SIZE.label).setMaxWidth(width).setLineSpacing(3);
    name.setText(name.text.toUpperCase()).setY(area.y + 1);
  }
  const body = scene.add
    .bitmapText(x, 0, "body", "")
    .setMaxWidth(width)
    .setY(Math.round(name.y + name.height) - (name.fontSize === FONT_SIZE.label ? 0 : 1));
  const words = earned ? it.fact : secret ? "It may be in a box in the bathroom." : it.hint;
  // Clear of the source, which is on the last line.
  fit(body, words, bottom - 12 - body.y);
  const note = (at: number, words: string) =>
    scene.add
      .bitmapText(at, bottom, "label", words)
      .setOrigin(0, 1)
      .setLineSpacing(3)
      .setTint(PALETTE.dim);
  const cited = (words: string) => {
    const line = note(x, words);
    return line.setX(Math.min(x, area.x + area.width - line.width));
  };
  const won = time ? `SINCE ${day(time).toUpperCase()}` : "ALREADY";
  const notes = small
    ? [
        cited(earned ? cite(it) : "NOT YET"),
        ...(earned
          ? [note(area.x, `YOURS ${won}`.replaceAll(/ (?=[A-Z]{3} |ALREADY)|, /g, "\n"))]
          : []),
      ]
    : [cited(earned ? `${cite(it)}. YOURS ${won}.` : "NOT YET")];
  return [picture(), name, body, ...notes];
}

/** Something has got into the velvet. */
function moth(
  stage: Stage,
  card: Phaser.GameObjects.Container,
  area: { x: number; y: number; width: number; height: number },
  caught: () => void,
): (deltaMs: number) => void {
  const { scene } = stage;
  const wing = scene.add
    .image(
      0,
      0,
      "achievements/icons",
      ACHIEVEMENTS.findIndex(({ id }) => id === "smallest-of-its-kind"),
    )
    .setVisible(false)
    .setInteractive({ useHandCursor: true })
    .on("pointerdown", caught);
  card.add(wing);
  let age = 0;
  const across = area.width - MOTH.size;
  return (deltaMs) => {
    age += deltaMs;
    const flown = (age - MOTH.afterMs) / 1000;
    if (flown < 0) {
      return;
    }
    wing.setVisible(true);
    if (stage.settings.reducedMotion) {
      wing.setPosition(area.x + area.width - MOTH.size / 2, area.y + area.height - MOTH.size / 2);
      return;
    }
    wing
      .setPosition(
        Math.round(area.x + MOTH.size / 2 + across * (0.5 - 0.5 * Math.cos(flown * 0.45))),
        Math.round(
          area.y + area.height * (0.55 + 0.3 * Math.sin(flown * 1.3)) + Math.sin(flown * 9) * 4,
        ),
      )
      .setScale(0.55 + 0.45 * Math.abs(Math.cos(flown * 14)), 1);
  };
}
