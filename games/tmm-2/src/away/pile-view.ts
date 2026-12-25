import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { person } from "../economy/cabinet.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import type { MakeView } from "../stage/stage.ts";
import { works } from "./model.ts";
import { putAside, reading } from "./pile.ts";
import { readingOf } from "./readings.ts";
import type { Scrapbook } from "./scrapbook.ts";
import { PAPER, print } from "./sheet.ts";

const HOVERS = !matchMedia("(hover: none)").matches;
const WIDEST = 276;
const FOOT = 24;
/** How many sheets show behind the one on top. */
const EDGES = 3;
/** Whatever put it there has its own moment first. */
const PATIENCE_MS = 1000;
/** So that a press meant for the last one does not put away the next unread. */
const LEAST_MS = 350;
const BOOK = 18;

/** Whatever is on top of the pile now. */
interface Top {
  id: string;
  root: Phaser.GameObjects.Container;
  /** What puts it away: along its foot, or by the thumb on a phone. */
  button: Phaser.GameObjects.Container;
  /** Drawn again as the pile behind it grows. */
  foot: Phaser.GameObjects.Graphics;
  label: Phaser.GameObjects.BitmapText;
  bounds: Rect;
  height: number;
  behind: number;
  age: number;
}

/** The pile of things to read, at the foot of the map, and the scrapbook they go into. */
export const pileView =
  (scrapbook: Scrapbook): MakeView =>
  (stage) => {
    const { scene, audio, tips, settings } = stage;
    let map: Rect = { x: 0, y: 0, width: 200, height: 150 };
    let thumb: Rect | undefined;
    let asked: string | null = null;
    let top: Top | null = null;
    let waited = 0;

    const book = scene.add.graphics().setDepth(DEPTH.hud).setVisible(false);
    book
      .fillStyle(PALETTE.ink)
      .fillRect(0, 0, BOOK, BOOK)
      .fillStyle(PALETTE.gold)
      .fillRect(1, 1, BOOK - 2, BOOK - 2)
      .fillStyle(PALETTE.ink)
      .fillRect(3, 3, 12, 12)
      .fillStyle(PALETTE.crimson)
      .fillRect(4, 4, 10, 10)
      .fillStyle(PALETTE.goldDark)
      .fillRect(4, 4, 2, 10)
      .fillStyle(PAPER)
      .fillRect(8, 6, 5, 6)
      .fillStyle(PALETTE.ink)
      .fillRect(9, 7, 3, 1)
      .fillRect(9, 9, 3, 1);
    const spot = (): Rect => ({ x: book.x, y: book.y, width: BOOK, height: BOOK });
    const press = scene.add
      .zone(0, 0, BOOK + 10, BOOK + 10)
      .setInteractive({ useHandCursor: true })
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => tips.tap(pointer, scrapbook.show));
    tips.add({
      bounds: () => (book.visible ? spot() : null),
      tip: () => ({
        title: "Scrapbook",
        body: `Everything you have read and put away is in here: ${reading.of(stage.state).book.length} so far.`,
      }),
      press: true,
    });

    const drawFoot = (it: Top): void => {
      const { width } = it.bounds;
      const sheets = Math.min(EDGES, it.behind);
      it.foot.clear();
      for (let i = sheets; i >= 0; i--) {
        const [x, y] = [i * 3, -i * 3];
        it.foot
          .fillStyle(0, i === sheets ? 0.45 : 0)
          .fillRect(x + 3, y + 4, width, it.height)
          .fillStyle(PALETTE.ink)
          .fillRect(x - 2, y - 2, width + 4, it.height + 4)
          .fillStyle(i === 0 ? PALETTE.gold : PAPER)
          .fillRect(x - 1, y - 1, width + 2, it.height + 2);
      }
      it.foot.fillStyle(PAPER).fillRect(0, 0, width, it.height);
      it.label.setText(
        it.behind === 0
          ? "PUT AWAY"
          : thumb
            ? `NEXT: ${it.behind} MORE`
            : `NEXT: ${it.behind} MORE TO READ`,
      );
    };

    const drawButton = (width: number, height: number) => {
      const plate = scene.add
        .graphics()
        .fillStyle(PALETTE.ink)
        .fillRect(0, 0, width, height)
        .fillStyle(PALETTE.gold)
        .fillRect(1, 1, width - 2, height - 2)
        .fillStyle(PALETTE.crimson)
        .fillRect(2, 2, width - 4, height - 4);
      const middle = height / 2;
      const label = scene.add.bitmapText(width / 2, middle, "label", "").setOrigin(0.5);
      const key = scene.add
        .bitmapText(width - 8, middle, "label", HOVERS && !thumb ? "ENTER" : "")
        .setOrigin(1, 0.5)
        .setTint(PALETTE.gold);
      return { button: scene.add.container(0, 0, [plate, label, key]).setDepth(DEPTH.card), label };
    };

    /** Not until it has been up long enough to be meant. */
    const putAway = (): void => {
      if (top && top.age >= LEAST_MS && reading.of(stage.state).pile[0]?.id === top.id) {
        audio.play("ui-press", 0.4);
        stage.act(putAside);
      }
    };

    const hide = (): void => {
      if (top) {
        scene.tweens.killTweensOf(top.root);
        top.root.destroy();
        top.button.destroy();
        top = null;
      }
    };

    /** It flies into the scrapbook, so that he knows where to find it. */
    const fileAway = (): void => {
      const gone = top;
      if (!gone || settings.reducedMotion || !gone.root.visible) {
        return;
      }
      top = null;
      gone.button.destroy();
      scene.tweens.killTweensOf(gone.root);
      gone.root.disableInteractive();
      scene.tweens.add({
        targets: gone.root,
        x: book.x + BOOK / 2,
        y: book.y + BOOK / 2,
        scale: 0.05,
        alpha: 0.6,
        duration: 220,
        ease: "Quad.easeIn",
        onComplete: () => gone.root.destroy(),
      });
    };

    const show = (id: string): void => {
      hide();
      const { pile } = reading.of(stage.state);
      const item = pile.find((each) => each.id === id);
      const words = item && readingOf(item);
      if (!words) {
        return;
      }
      const width = Math.min(WIDEST, map.width - 12);
      const foot = thumb ? 0 : FOOT;
      const sheet = print(scene, words, width, map.height - foot - 8);
      const height = sheet.height + foot;
      const bounds = {
        x: Math.round(map.x + (map.width - width) / 2),
        y: Math.round(map.y + map.height - height - 4),
        width,
        height,
      };
      const pressed = (wide: number, high: number) =>
        scene.add
          .zone(0, 0, wide, high)
          .setOrigin(0)
          .setInteractive({ useHandCursor: true })
          .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
            tips.take(pointer);
            putAway();
          });
      const back = scene.add.graphics();
      const root = scene.add
        .container(bounds.x, bounds.y, [back, sheet.root, pressed(width, height)])
        .setDepth(DEPTH.card);
      const { button, label } = drawButton(thumb?.width ?? width - 12, thumb?.height ?? FOOT - 6);
      if (thumb) {
        button.add(pressed(thumb.width, thumb.height)).setPosition(thumb.x, thumb.y);
      } else {
        root.addAt(button.setPosition(6, height - FOOT + 1), 2);
      }
      top = {
        id,
        root,
        button,
        foot: back,
        label,
        bounds,
        height,
        behind: pile.length - 1,
        age: 0,
      };
      drawFoot(top);
      if (!settings.reducedMotion) {
        root.setY(bounds.y + 24).setAlpha(0);
        scene.tweens.add({
          targets: root,
          y: bounds.y,
          alpha: 1,
          duration: 200,
          ease: "Back.easeOut",
        });
      }
    };

    /** Read out only the first time it comes up, and not after a decision has had its turn. */
    const announce = (id: string): void => {
      const [kind, who = ""] = id.split("/");
      if (kind === "achievement" || kind === "honors") {
        audio.play("achievements/unlock", 0.6);
      } else if (kind === "goodbye") {
        audio.play("cabinet/sendoff", 0.9);
        audio.speak(person(who).farewell);
      }
    };

    const ask = (id: string): void => {
      let heard = false;
      asked = id;
      stage.floor.ask({
        kind: id,
        rank: "chatter",
        lasts: Infinity,
        fresh: Infinity,
        show: () => {
          show(id);
          if (!heard) {
            heard = true;
            announce(id);
          }
        },
        hide,
        bounds: () => top?.bounds ?? map,
      });
    };

    return {
      place(layout) {
        ({ map, thumb } = layout);
        book.setPosition(Math.round(map.x + map.width - BOOK - 5), Math.round(map.y + 5));
        press.setPosition(book.x + BOOK / 2, book.y + BOOK / 2);
        if (top) {
          show(top.id);
        }
      },

      update(deltaMs) {
        const { pile, book: read } = reading.of(stage.state);
        const next = pile[0]?.id ?? null;
        // While the votes are counted he needs his map.
        const counting = works.of(stage.state).count !== null;
        book.setVisible(read.length > 0);
        press.input!.enabled = read.length > 0;
        if (asked !== null && (asked !== next || counting)) {
          if (!counting) {
            fileAway();
          }
          stage.floor.done(asked);
          asked = null;
        }
        waited = next === null ? 0 : waited + deltaMs;
        if (asked === null && next !== null && !counting && waited >= PATIENCE_MS) {
          ask(next);
        }
        if (top) {
          top.age += deltaMs;
          if (top.behind !== pile.length - 1) {
            top.behind = pile.length - 1;
            drawFoot(top);
          }
        }
      },

      firstKey(key, repeat) {
        if (!top || key !== "enter") {
          return false;
        }
        if (!repeat) {
          putAway();
        }
        return true;
      },
    };
  };
