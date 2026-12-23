import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import type { Stage } from "../../stage/stage.ts";
import type { Page } from "../../ui/overlays.ts";
import { bankruptcy } from "./model.ts";
import { filingFact, filingFor, filingLine, filingTitle, terms } from "./words.ts";

const ROW = 13;
const BUTTON = 26;

/** The form he signs. It says what he loses and what he gets for it before he presses anything. */
export const petition =
  (stage: Stage, sign: () => void): Page =>
  (card, area) => {
    const { scene } = stage;
    const { filings } = bankruptcy.of(stage.state);
    const line = (y: number, font: "label" | "title", words: string, tint: number) => {
      const text = scene.add
        .bitmapText(0, y, font, words)
        .setOrigin(0.5, 0)
        .setCenterAlign()
        .setMaxWidth(area.width)
        .setTint(tint);
      card.add(text);
      return text;
    };
    const roomy = area.height > 215;
    const number = line(area.y + (roomy ? 6 : 0), "label", filingLine(filings), PALETTE.dim);
    const name = line(number.y + 11, "title", filingTitle(filings), PALETTE.gold);
    name.setLineSpacing(-6);
    const fact = line(name.y + name.height + 1, "title", filingFact(filings), 0xff_ff_ff);
    fact.setLineSpacing(-6);

    const said = filingFor(filings)?.quote;
    const quote = said
      ? line(0, "label", `"${said.text.toUpperCase()}"\n- DONALD TRUMP, ${said.when}`, PALETTE.dim)
      : null;
    quote?.setLineSpacing(3);
    const foot = area.y + area.height;
    const rows = terms(stage.state);
    const top = foot - BUTTON - 10 - rows.length * ROW;
    if (fact.y + fact.height > top - 4) {
      fact.setFont("label", FONT_SIZE.label).setLineSpacing(3).setText(fact.text.toUpperCase());
    }
    quote?.setY(Math.round(fact.y + fact.height + 6));
    if (quote && quote.y + quote.height > top - 4) {
      quote.setVisible(false);
    }
    const values = rows.map(([label, value], i) => {
      const y = top + i * ROW;
      const words = scene.add.bitmapText(area.x, y, "label", label).setTint(PALETTE.dim);
      const amount = scene.add
        .bitmapText(area.x + area.width, y, "label", value)
        .setOrigin(1, 0)
        .setTint(PALETTE.gold);
      card.add([words, amount]);
      return amount;
    });

    const width = Math.min(200, area.width);
    const button = scene.add
      .rectangle(0, foot - BUTTON / 2, width, BUTTON, PALETTE.crimson)
      .setStrokeStyle(2, PALETTE.gold)
      .setInteractive({ useHandCursor: true })
      .on("pointerover", () => button.setFillStyle(0xd0_1c_2a))
      .on("pointerout", () => button.setFillStyle(PALETTE.crimson))
      .on("pointerdown", sign);
    const label = scene.add
      .bitmapText(0, foot - BUTTON / 2, "label", "DECLARE BANKRUPTCY")
      .setOrigin(0.5);
    card.add([button, label]);
    return () => terms(stage.state).forEach(([, value], i) => values[i]!.setText(value));
  };
