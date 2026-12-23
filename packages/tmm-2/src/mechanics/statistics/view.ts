import { PALETTE } from "../../art/art.ts";
import { gildedCount } from "../../economy/territory.ts";
import { clock, money } from "../../economy/format.ts";
import type { MakeView } from "../../stage/stage.ts";
import { statistics } from "./model.ts";

const ROW = 15;

const whole = (count: number): string => count.toLocaleString("en-US");

const view: MakeView = (stage) => {
  const rows = (): ReadonlyArray<readonly [label: string, value: string]> => {
    const { state } = stage;
    const counts = statistics.of(state);
    return [
      ["TIME THIS RUN", clock(state.seconds)],
      ["EARNED THIS RUN", money(state.lifetimeEarned)],
      ["STATES GILDED", `${gildedCount(state.gilded)} OF 50`],
      ["CLICKS, EVER", whole(counts.clicks)],
      ["BILLS MINTED, EVER", whole(counts.minted)],
      ["PROPERTIES BOUGHT, EVER", whole(counts.bought)],
      ["PEOPLE HIRED, EVER", whole(counts.hired)],
      ["PEOPLE FIRED, EVER", whole(counts.fired)],
      ["PEOPLE WHO FLIPPED", whole(counts.flipped)],
    ];
  };
  stage.overlays.fill("statistics", (card, area) => {
    const text = (x: number, y: number, words: string) => {
      const label = stage.scene.add.bitmapText(x, y, "label", words);
      card.add(label);
      return label;
    };
    const values = rows().map(([label, value], i) => {
      const y = area.y + 6 + i * ROW;
      text(area.x, y, label).setTint(PALETTE.dim);
      return text(area.x + area.width, y, value)
        .setOrigin(1, 0)
        .setTint(PALETTE.gold);
    });
    return () => rows().forEach(([, value], i) => values[i]!.setText(value));
  });
  return {};
};

export default view;
