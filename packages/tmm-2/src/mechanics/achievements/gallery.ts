import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import { dated } from "../../economy/format.ts";
import { emit } from "../../economy/mechanics.ts";
import type { Stage } from "../../stage/stage.ts";
import { flow } from "../../ui/flow.ts";
import type { Page } from "../../ui/overlays.ts";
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
/** From one line of a fact to the next. */
const LINE = 12;
const MOTH = { afterMs: 3500, size: 28 };

const two = (part: number): string => String(part).padStart(2, "0");

/** "Dec 23, 2026". Zero is from before anybody was counting. */
const day = (time: number): string => {
  const at = new Date(time);
  return dated(`${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`);
};

export interface Gallery {
  page: Page;
  /** Which one is open when the gallery is. */
  choose: (id: string) => void;
}

/** A wall of small pictures. The one you press tells its story underneath. */
export function gallery(stage: Stage): Gallery {
  const { scene } = stage;
  let chosen = 0;
  let sheet = 0;
  let fresh: ReadonlyArray<string> = [];
  let turned = false;

  const choose = (id: string): void => {
    chosen = Math.max(
      0,
      ACHIEVEMENTS.findIndex((each) => each.id === id),
    );
    turned = false;
  };

  const page: Page = (card, area) => {
    const { unread } = achievements.of(stage.state);
    if (unread.length > 0) {
      fresh = unread;
      choose(unread.at(-1)!);
      stage.act(read);
    }
    const add = <T extends Phaser.GameObjects.GameObject>(thing: T): T => {
      card.add(thing);
      return thing;
    };
    const right = area.x + area.width;
    const columns = Math.floor(area.width / CELL);
    const lines = columns * 5 >= ACHIEVEMENTS.length ? 5 : 4;
    const each = columns * lines;
    const sheets = Math.ceil(ACHIEVEMENTS.length / each);
    if (!turned) {
      sheet = Math.floor(chosen / each);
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
      const turn = (x: number, words: string, by: number): void => {
        add(
          scene.add.bitmapText(x, area.y, "label", words).setOrigin(0.5, 0).setTint(PALETTE.gold),
        );
        add(
          scene.add
            .zone(x, area.y + 2, 34, 24)
            .setInteractive({ useHandCursor: true })
            .on("pointerdown", () => {
              sheet = (sheet + by + sheets) % sheets;
              turned = true;
              stage.audio.play("ui-press", 0.4);
              stage.overlays.build();
            }),
        );
      };
      turn(right - 58, "<", -1);
      add(
        scene.add
          .bitmapText(right - 34, area.y, "label", `${sheet + 1}/${sheets}`)
          .setOrigin(0.5, 0)
          .setTint(PALETTE.dim),
      );
      turn(right - 10, ">", 1);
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

    const tell = (): void => {
      const on = Math.floor(chosen / each) === sheet;
      const { x, y } = spot(chosen);
      ring.setVisible(on).setPosition(x, y);
      story.removeAll(true);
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
            stage.audio.play("ui-press", 0.35, earned ? 1.1 : 0.9);
            tell();
          }),
      );
      add(
        it.hidden && !earned
          ? scene.add.bitmapText(x, y, "title", "?").setOrigin(0.5).setTint(PALETTE.goldDark)
          : scene.add.image(x, y, "achievements/icons", i).setTint(earned ? 0xff_ff_ff : SHADOW),
      );
      if (fresh.includes(it.id)) {
        add(scene.add.rectangle(x + 10, y - 10, 5, 5, PALETTE.red).setStrokeStyle(1, PALETTE.ink));
      }
    });
    add(ring);
    add(story);
    tell();
    return isEarned(stage.state, "smallest-of-its-kind")
      ? undefined
      : moth(stage, card, area, () => {
          stage.act((state) =>
            emit(state, { type: "mechanic", from: "achievements", what: "moth" }),
          );
          stage.audio.play("achievements/unlock", 0.6, 1.2);
          stage.overlays.build();
        });
  };
  return { page, choose };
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
  const print = () => scene.add.bitmapText(0, 0, "body", "").setLineSpacing(1);
  const [beside, under] = [print(), print()];
  const top = Math.round(name.y + name.height) - (name.fontSize === FONT_SIZE.label ? 0 : 1);
  const lines = Math.ceil((area.y + box.height + 3 - top) / LINE);
  beside.setPosition(x, top);
  under.setPosition(area.x, top + lines * LINE);
  flow(beside, under, earned ? it.fact : secret ? "It may be in a box in the bathroom." : it.hint, {
    beside: width,
    under: area.width,
    lines,
  });
  const note = (at: number, words: string) =>
    scene.add
      .bitmapText(at, bottom, "label", words)
      .setOrigin(0, 1)
      .setLineSpacing(1)
      .setTint(PALETTE.dim);
  const won = time ? `SINCE ${day(time).toUpperCase()}` : "ALREADY";
  const about = earned ? `${cite(it)}. YOURS ${won}.` : "NOT YET";
  const line = note(x, about);
  if (small || line.width > width) {
    line.setX(area.x);
  }
  if (line.width > area.width) {
    line.setText(about.replace(". YOURS", ".\nYOURS"));
  }
  return [picture(), name, beside, under, line];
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
