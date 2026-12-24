import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import type { GameState } from "../economy/economy.ts";
import { clock, shortMoney } from "../economy/format.ts";
import { DEPTH } from "../juice/juice.ts";
import { filingFor } from "../mechanics/bankruptcy/words.ts";
import type { Stage } from "../stage/stage.ts";
import type { Page } from "../ui/overlays.ts";
import { FILINGS } from "./balance.ts";
import { gotAwayWith, owedAtTheDoor, works } from "./model.ts";
import type { WayOut } from "./model.ts";
import { filingLoss } from "./words.ts";

const ROW = 13;
const BUTTON = 26;

function button(
  scene: Phaser.Scene,
  words: string,
  y: number,
  width: number,
  press: () => void,
): ReadonlyArray<Phaser.GameObjects.GameObject> {
  const plate = scene.add
    .rectangle(0, y, width, BUTTON, PALETTE.crimson)
    .setStrokeStyle(2, PALETTE.gold)
    .setInteractive({ useHandCursor: true })
    .on("pointerover", () => plate.setFillStyle(0xd0_1c_2a))
    .on("pointerout", () => plate.setFillStyle(PALETTE.crimson))
    .on("pointerdown", press);
  return [plate, scene.add.bitmapText(0, y, "label", words).setOrigin(0.5)];
}

const terms = (state: GameState): ReadonlyArray<readonly [string, string]> => {
  const { length } = works.of(state).line;
  return [
    ["SENT HOME WITH NOTHING", `${length}, OWED ${shortMoney(owedAtTheDoor(state)).toUpperCase()}`],
    ["WHAT IT COSTS YOU", filingLoss(state)],
    ["FILINGS LEFT AFTER THIS", `${FILINGS.most - works.of(state).filings - 1}`],
  ];
};

/** The form he signs: which of his six it is, who goes home, and what it costs him. */
export const petition =
  (stage: Stage, sign: () => void): Page =>
  (card, area) => {
    const { scene } = stage;
    const { filings } = works.of(stage.state);
    const real = filingFor(filings);
    const line = (y: number, font: "label" | "title", words: string, tint: number) => {
      const text = scene.add
        .bitmapText(0, y, font, words)
        .setOrigin(0.5, 0)
        .setCenterAlign()
        .setMaxWidth(area.width)
        .setLineSpacing(font === "title" ? -6 : 3)
        .setTint(tint);
      card.add(text);
      return text;
    };
    const number = line(
      area.y,
      "label",
      `FILING NO. ${filings + 1} OF ${FILINGS.most}`,
      PALETTE.dim,
    );
    const name = line(
      number.y + 11,
      "title",
      real ? `${real.name}, ${real.year}` : "",
      PALETTE.gold,
    );
    const fact = line(name.y + name.height + 1, "title", real?.fact ?? "", 0xff_ff_ff);
    const foot = area.y + area.height;
    const rows = terms(stage.state);
    const top = foot - BUTTON - 10 - rows.length * ROW;
    if (fact.y + fact.height > top - 4) {
      fact.setFont("label", FONT_SIZE.label).setLineSpacing(3).setText(fact.text.toUpperCase());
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
    card.add([
      ...button(scene, "DECLARE BANKRUPTCY", foot - BUTTON / 2, Math.min(200, area.width), sign),
    ]);
    return () => terms(stage.state).forEach(([, value], i) => values[i]!.setText(value));
  };

const LEFT: ReadonlyArray<readonly [WayOut, string]> = [
  ["gave-up", "GAVE UP"],
  ["shouted", "SHOUTED DOWN"],
  ["lawyers", "SENT TO YOUR LAWYERS"],
  ["blamed", "BLAMED ON SOMEBODY ELSE"],
  ["bankrupt", "SENT HOME BY A BANKRUPTCY"],
  ["left", "LEFT STANDING THERE"],
];

/** The last page: how long it took, and what he got away with. */
export class LastPage {
  private readonly stage: Stage;
  private root: Phaser.GameObjects.Container | null = null;
  private left = false;

  constructor(stage: Stage) {
    this.stage = stage;
  }

  get open(): boolean {
    return this.root !== null;
  }

  show(): void {
    this.root?.destroy();
    const { scene, state } = this.stage;
    const { width: W, height: H } = scene.scale;
    const slice = works.of(state);
    const all = gotAwayWith(state);
    const width = Math.min(400, W - 12);
    const height = Math.min(296, H - 12);
    const [left, top] = [-Math.round(width / 2), -Math.round(height / 2)];
    const inner = width - 44;
    const add = (y: number, font: "label" | "title" | "cash", words: string, tint: number) =>
      scene.add
        .bitmapText(0, y, font, words)
        .setOrigin(0.5, 0)
        .setCenterAlign()
        .setMaxWidth(inner)
        .setTint(tint);
    const parts: Array<Phaser.GameObjects.GameObject> = [
      scene.add.rectangle(0, 0, W + 80, H + 80, 0x12_06_0a, 0.85).setInteractive(),
      scene.add.rectangle(0, 0, width - 12, height - 12, PALETTE.velvet),
      scene.add.nineslice(left, top, "frame", 0, width, height, 20, 20, 20, 20).setOrigin(0),
    ];
    const head = add(top + 18, "title", "YOU GOT AWAY WITH", PALETTE.dim);
    const sum = add(head.y + 17, "cash", shortMoney(all.amount).toUpperCase(), 0xff_ff_ff);
    if (sum.width > inner) {
      sum.setFont("title", FONT_SIZE.title);
    }
    const paid = slice.tally["paid"]?.people ?? 0;
    const settled = (slice.tally["settled"]?.people ?? 0) + (slice.tally["landed"]?.people ?? 0);
    const note = add(
      sum.y + sum.height + 1,
      "label",
      `FROM ${all.people} PEOPLE, IN ${clock(slice.won ?? state.seconds)}`,
      PALETTE.gold,
    );
    parts.push(head, sum, note);
    const rows: ReadonlyArray<readonly [string, number, number]> = [
      ...LEFT.map(
        ([how, label]) =>
          [label, slice.tally[how]?.people ?? 0, slice.tally[how]?.amount ?? 0] as const,
      ),
      ["GOT THEIR MONEY", paid, slice.tally["paid"]?.amount ?? 0] as const,
      [
        "PAID BY FATHER",
        slice.tally["father"]?.people ?? 0,
        slice.tally["father"]?.amount ?? 0,
      ] as const,
      [
        "GOT IT THE HARD WAY",
        settled,
        (slice.tally["settled"]?.amount ?? 0) + (slice.tally["landed"]?.amount ?? 0),
      ] as const,
    ];
    let y = Math.round(note.y + 18);
    for (const [label, people, amount] of rows.filter(([, count]) => count > 0)) {
      const words = (x: number, text: string, origin: number, tint: number) =>
        scene.add.bitmapText(x, y, "label", text).setOrigin(origin, 0).setTint(tint);
      parts.push(
        words(-inner / 2, label, 0, PALETTE.dim),
        words(inner / 2 - 84, `${people}`, 1, 0xff_ff_ff),
        words(inner / 2, shortMoney(amount).toUpperCase(), 1, PALETTE.gold),
      );
      y += ROW;
    }
    const { best } = slice;
    const closing =
      best && slice.won !== null && best.seconds < slice.won
        ? `YOUR BEST IS ${clock(best.seconds)}`
        : "THAT IS YOUR BEST TIME";
    const foot = top + height - 18 - BUTTON / 2;
    parts.push(
      add(foot - BUTTON / 2 - 14, "label", closing, PALETTE.green),
      ...button(scene, "DO IT ALL AGAIN", foot, Math.min(200, inner), () => this.again()),
    );
    this.root = scene.add
      .container(Math.round(W / 2), Math.round(H / 2), parts)
      .setDepth(DEPTH.overlay);
  }

  again(): void {
    if (!this.left) {
      this.left = true;
      this.stage.audio.play("ui-press", 0.5);
      this.stage.restart();
    }
  }
}
