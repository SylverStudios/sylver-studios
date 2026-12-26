import type Phaser from "phaser";
import { PALETTE } from "../art/art.ts";
import { keyList } from "../content/keys.ts";
import type { KeyRow } from "../content/keys.ts";
import type { EraId } from "../economy/eras.ts";
import type { Page } from "./overlays.ts";

/** Rows stand this far apart, or as far as lets the longest column fit. */
const ROW = 19;
const HEAD = 27;

/** Every key there is: what they do on the left, and who they hire or fire on the right. */
export const keysPage =
  (scene: Phaser.Scene, era: () => EraId): Page =>
  (card, area) => {
    const { does, people } = keyList(era());
    const longest = Math.max(does.length, people.length);
    const row = Math.min(ROW, Math.floor((area.height - HEAD + ROW / 2) / longest));
    const column = (
      rows: ReadonlyArray<KeyRow>,
      x: number,
      wide: number,
      heading: string,
    ): void => {
      card.add(scene.add.bitmapText(x, area.y + 2, "label", heading).setTint(PALETTE.gold));
      rows.forEach(([key, what], i) => {
        const y = area.y + HEAD + i * row;
        card.add([
          scene.add
            .rectangle(x, y, wide, row - 3, PALETTE.gold)
            .setOrigin(0, 0.5)
            .setStrokeStyle(1, PALETTE.ink),
          scene.add
            .bitmapText(x + wide / 2, y, "label-plain", key)
            .setOrigin(0.5)
            .setTint(PALETTE.brown),
          scene.add.bitmapText(x + wide + 7, y, "label", what.toUpperCase()).setOrigin(0, 0.5),
        ]);
      });
    };
    column(does, area.x, 50, "PRESS");
    column(people, area.x + Math.round(area.width * 0.56), 18, "HIRE OR FIRE");
  };
