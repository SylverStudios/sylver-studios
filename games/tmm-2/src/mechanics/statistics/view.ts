import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import { emit } from "../../economy/mechanics.ts";
import { dockButton } from "../../layout.ts";
import type { MakeView } from "../../stage/stage.ts";
import { between } from "../../ui/typography.ts";
import { cite, rows, TABS } from "./rows.ts";
import type { Tab } from "./rows.ts";

const TAB = 18;
const HEAD = 13;
const ROW = 16;
/** Room for the last column. */
const EVER = 66;

/** Two columns of numbers, and something he did that puts the chosen one in proportion. */
const view: MakeView = (stage) => {
  const { scene } = stage;
  let tab: Tab = TABS[0];
  let row = 0;
  let button = { x: 0, y: 0, width: 0, height: 0 };

  stage.overlays.fill("statistics", (card, area) => {
    stage.note((state) => emit(state, { type: "mechanic", from: "statistics", what: "opened" }));
    const right = area.x + area.width;
    const add = <T extends Phaser.GameObjects.GameObject>(thing: T): T => {
      card.add(thing);
      return thing;
    };
    const text = (x: number, y: number, words: string, tint: number) =>
      add(scene.add.bitmapText(x, y, "label", words).setTint(tint));
    const press = (x: number, y: number, width: number, height: number, then: () => void) =>
      add(
        scene.add
          .zone(x, y, width, height)
          .setOrigin(0)
          .setInteractive({ useHandCursor: true })
          .on("pointerdown", () => {
            stage.audio.play("ui-press", 0.4);
            then();
          }),
      );

    const wide = area.width / TABS.length;
    TABS.forEach((name, i) => {
      const x = area.x + i * wide;
      add(
        scene.add
          .rectangle(x + 1, area.y, wide - 2, TAB - 2, name === tab ? PALETTE.gold : PALETTE.ink)
          .setOrigin(0),
      );
      text(Math.round(x + wide / 2), area.y + 4, name, 0xff_ff_ff)
        .setOrigin(0.5, 0)
        .setFont(name === tab ? "label-plain" : "label", FONT_SIZE.label)
        .setTint(name === tab ? PALETTE.brown : PALETTE.dim);
      press(x, area.y, wide, TAB, () => {
        tab = name;
        row = 0;
        stage.overlays.build();
      });
    });

    const top = area.y + TAB + HEAD;
    text(right - EVER, area.y + TAB + 2, "THIS RUN", PALETTE.dim).setOrigin(1, 0);
    text(right - 4, area.y + TAB + 2, "ALL TIME", PALETTE.dim).setOrigin(1, 0);
    const first = rows(tab, stage.state);
    const mark = add(
      scene.add
        .rectangle(area.x, top, area.width, ROW, PALETTE.crimson, 0.55)
        .setOrigin(0)
        .setStrokeStyle(1, PALETTE.goldDark),
    );
    const values = first.map(({ label }, i) => {
      const y = top + i * ROW + 4;
      press(area.x, top + i * ROW, area.width, ROW, () => {
        row = i;
      });
      return {
        label: text(area.x + 4, y, label, PALETTE.dim),
        run: text(right - EVER, y, "", 0xff_ff_ff).setOrigin(1, 0),
        ever: text(right - 4, y, "", PALETTE.gold).setOrigin(1, 0),
      };
    });

    const foot = top + first.length * ROW + between("paragraph", "label", "title");
    const bottom = area.y + area.height;
    const line = (tint: number) =>
      add(
        scene.add
          .bitmapText(area.x + 4, foot, "title", "")
          .setMaxWidth(area.width - 8)
          .setLineSpacing(-6)
          .setTint(tint),
      );
    const remark = line(PALETTE.gold);
    const fact = line(0xff_ff_ff);
    const source = text(area.x + 4, bottom - 9, "", PALETTE.dim);

    const draw = (): void => {
      const now = rows(tab, stage.state);
      now.forEach(({ run, ever }, i) => {
        values[i]?.run.setText(run ?? "");
        values[i]?.ever.setText(ever);
        values[i]?.label.setTint(i === row ? 0xff_ff_ff : PALETTE.dim);
      });
      const chosen = now[row] ?? now[0]!;
      mark.setY(top + row * ROW);
      remark.setText(chosen.remark);
      fact
        .setFont("title", FONT_SIZE.title)
        .setLineSpacing(-6)
        .setText(chosen.fact.text)
        .setY(Math.round(remark.y + remark.height) + between("paragraph", "title", "title"));
      if (fact.y + fact.height + between("tied", "title", "label") > source.y) {
        fact.setFont("label", FONT_SIZE.label).setLineSpacing(2);
        fact
          .setText(chosen.fact.text.toUpperCase())
          .setY(Math.round(remark.y + remark.height) + between("paragraph", "title", "label"));
      }
      source.setText(cite(chosen.fact));
    };
    draw();
    return draw;
  });

  stage.tips.add({
    bounds: () => button,
    tip: () => ({
      title: "Statistics",
      body: "What you have done here, and what you did for real.",
    }),
    press: true,
  });
  return {
    place({ dock }) {
      button = dockButton(dock, "statistics");
    },
  };
};

export default view;
