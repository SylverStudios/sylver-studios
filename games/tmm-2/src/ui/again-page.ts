import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { fit } from "./fit.ts";
import type { Opening, Page } from "./overlays.ts";
import { GAP } from "./typography.ts";

const GOES =
  "You go back to the first era with nothing but the trust fund. The money, the buildings and the cronies of this game are gone for good.";
const STAYS =
  "You keep your achievements, your receipts, your all-time statistics and your settings.";
/** The least a finger should have to hit, in pixels of the screen. */
const FINGER = 44;
/** Between the two answers. */
const APART = 8;
/** A press this soon was still meant for the page before. */
const DEAF_MS = 400;

/** Asks once whether to start over. Enter gives the answer that is lit, which is to keep the game until an arrow says otherwise. */
export function againPage(
  scene: Phaser.Scene,
  keepGame: () => void,
  startOver: () => void,
): { page: Page } & Opening {
  const answers = [
    { words: "KEEP MY GAME", press: keepGame },
    { words: "START OVER", press: startOver },
  ];
  let lit = 0;
  let asked = 0;
  const hears = (): boolean => scene.time.now - asked > DEAF_MS;
  let light: (() => void) | null = null;
  return {
    opens: () => {
      lit = 0;
      asked = scene.time.now;
    },
    page: (card, area) => {
      const tall = Math.max(28, Math.ceil(FINGER / scene.scale.zoom));
      const gaps = [GAP.paragraph, GAP.section] as const;
      const most = Math.floor((area.height - tall - gaps[0] - gaps[1]) / 2);
      const texts = [
        { words: GOES, tint: 0xff_ff_ff },
        { words: STAYS, tint: PALETTE.gold },
      ].map(({ words, tint }) => {
        const text = scene.add.bitmapText(area.x, 0, "body", "").setMaxWidth(area.width);
        fit(text, words, most);
        return text.setTint(tint);
      });
      card.add(texts);
      const used = texts.reduce((sum, { height }) => sum + height, tall + gaps[0] + gaps[1]);
      let foot = area.y + Math.max(0, Math.round((area.height - used) / 2));
      texts.forEach((text, i) => {
        text.setY(foot);
        foot += text.height + gaps[i]!;
      });
      const wide = Math.floor((area.width - APART) / 2);
      const plates = answers.map(({ words, press }, i) => {
        let down = false;
        const plate = scene.add
          .rectangle(area.x + i * (wide + APART), foot, wide, tall)
          .setOrigin(0)
          .setInteractive({ useHandCursor: true })
          .on("pointerdown", () => {
            down = hears();
          })
          .on("pointerup", () => down && press());
        const name = scene.add
          .bitmapText(Math.round(plate.x + wide / 2), foot + tall / 2, "label", words)
          .setOrigin(0.5);
        card.add([plate, name]);
        return { plate, name };
      });
      light = () =>
        plates.forEach(({ plate, name }, i) => {
          const on = i === lit;
          plate
            .setFillStyle(on ? PALETTE.gold : PALETTE.ink)
            .setStrokeStyle(1, on ? PALETTE.ink : PALETTE.goldDark);
          name
            .setFont(on ? "label-plain" : "label", name.fontSize)
            .setTint(on ? PALETTE.brown : 0xff_ff_ff);
        });
      light();
    },
    key: (key, repeat) => {
      if (repeat || !hears()) {
        return;
      }
      if (key === "Enter") {
        answers[lit]!.press();
      } else if (key === "ArrowLeft" || key === "ArrowRight") {
        lit = key === "ArrowLeft" ? 0 : 1;
        light?.();
      }
    },
  };
}
