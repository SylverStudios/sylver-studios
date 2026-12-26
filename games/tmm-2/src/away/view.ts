import { PALETTE } from "../art/art.ts";
import { transcriptOf } from "../audio/transcripts.ts";
import { has } from "../economy/economy.ts";
import type { GameState } from "../economy/economy.ts";
import { reached } from "../economy/eras.ts";
import { tightMoney } from "../economy/format.ts";
import type { Point } from "../juice/juice.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import { UNDRAWN } from "../mechanics/visitors/slot.ts";
import type { MakeView } from "../stage/stage.ts";
import { Card } from "./card.ts";
import type { Asked, Told } from "./card.ts";
import { isCase, withYears, subjectOf } from "./dilemmas.ts";
import { LastPage } from "./last-page.ts";
import { thingOf } from "./facts.ts";
import { answer, costOf, onTheTable, putAway, sellsAgain, works } from "./model.ts";
import { pictureOf } from "./readings.ts";
import { SPOKEN, spokenOn } from "./spoken.ts";
import { Tray } from "./buff-tray.ts";
import { aboutOf, changes, entails } from "./words.ts";

const LAST_PAGE_MS = 2600;
/** Long enough to see that he has been served, before he is asked about it. */
const SERVED_MS = 2000;

type OnTable = NonNullable<ReturnType<typeof onTheTable>>;

const outcomeName = ({ thing, said }: OnTable): string =>
  `outcome/${thing}/${said?.answer}/${said?.outcome}`;

/** What he says out loud goes under what is written. */
const withWords = (text: string, about: string): string => {
  const words = transcriptOf(SPOKEN[about]?.clip ?? "");
  return words ? `${text}\n“${words}”` : text;
};

const verdict = (state: GameState, table: OnTable): Told => {
  const { stamp = "", good = true, result = "" } = table.outcome ?? {};
  const { dilemma } = table;
  const { byline } = dilemma;
  const after = withYears(dilemma, dilemma.after);
  const onward = { says: "MOVE ON", lines: [], key: "", ready: true };
  const said = withYears(dilemma, dilemma.answers[table.said?.answer ?? 0]?.says ?? "");
  return {
    stamp: withYears(dilemma, stamp),
    good,
    result: withWords(withYears(dilemma, result), outcomeName(table)),
    said,
    changes: changes(state),
    after,
    byline,
    onward,
  };
};

/** The cards about his things, and the last page. */
const view: MakeView = (stage) => {
  const { scene, audio, juice, trump, settings } = stage;
  const calm = (): boolean => settings.reducedMotion;
  let up = "";
  let since = 0;
  let lastPage: LastPage | null = null;
  let shop: Rect = { x: 0, y: 0, width: 10, height: 10 };

  if (works.of(stage.state).seed === UNDRAWN) {
    const seed = 1 + Math.floor(Math.random() * 0xff_ff_ff_fe);
    stage.act((state) => works.put(state, { seed }));
  }

  const refuse = (at: Point, words: string): void => {
    audio.play("denied", 0.45);
    juice.words(at.x, at.y, words, { font: "label", tint: PALETTE.red, rise: 18, ms: 1300 });
  };

  const press = (which: number): void => {
    const card = onTheTable(stage.state);
    if (!card) {
      return;
    }
    if (card.said) {
      audio.play("ui-press", 0.5);
      stage.act(putAway);
      return;
    }
    const chosen = card.dilemma.answers[which];
    if (chosen && !stage.act((state) => answer(state, which))) {
      audio.play("denied", 0.45);
    }
  };

  /** The case that has come, and how long until its card does. */
  let serving = "";
  let servedMs = 0;
  const card = new Card(scene, stage.floor, stage.tips, press);
  const tray = new Tray(scene, stage.tips, () => stage.state);

  const veil = scene.add
    .rectangle(0, 0, 10, 10, PALETTE.ink, 0.6)
    .setOrigin(0)
    .setDepth(DEPTH.shop + 0.6)
    .setVisible(false)
    .on("pointerdown", ({ worldX: x, worldY: y }: Phaser.Input.Pointer) =>
      refuse({ x, y }, "NOT NOW"),
    );
  const shut = scene.add
    .bitmapText(0, 0, "label", "FIRST THINGS FIRST")
    .setOrigin(1, 0.5)
    .setTint(PALETTE.gold)
    .setDepth(DEPTH.shop + 0.7)
    .setVisible(false);

  /** The shop is locked while there is something to decide. */
  const lock = (locked: boolean): void => {
    veil.setVisible(locked);
    shut.setVisible(locked);
    if (locked) {
      shut.copyPosition(stage.shop.corner);
      veil.setInteractive();
    } else {
      veil.disableInteractive();
    }
  };

  const asked = ({ thing, dilemma }: OnTable): Asked => {
    const { state } = stage;
    const { heading, text, answers } = dilemma;
    return {
      picture: pictureOf(subjectOf(thing).art),
      about: aboutOf(subjectOf(thing)),
      heading,
      text: withWords(withYears(dilemma, text), `thing/${thing}`),
      era: stage.look,
      offers: answers.map((each, i) => {
        const ready = has(state, costOf(state, each));
        return {
          says: withYears(dilemma, each.says),
          lines: entails(state, thing, i),
          key: `${i + 1}`,
          ready,
        };
      }),
    };
  };

  const open = (table: OnTable, quietly: boolean): void => {
    card.ask(asked(table), quietly || calm());
    if (!quietly) {
      audio.duck(2500);
      audio.play("heat/trial", 0.6);
      juice.shake(0.3);
    }
  };

  const conclude = (table: OnTable, quietly: boolean): void => {
    card.tell(asked(table), verdict(stage.state, table), quietly || calm(), () => {
      const { outcome } = table;
      if (quietly || !outcome) {
        return;
      }
      const { good, effects } = outcome;
      const dollars = table.said?.cash ?? 0;
      const { till } = stage;
      const { x, y } = card.middle;
      if (effects.bankrupt) {
        audio.play("bankruptcy/stamp", 0.8);
        audio.duck(4000);
      } else {
        audio.play("heat/gavel", 0.9);
      }
      const line = spokenOn(outcomeName(table));
      if (line) {
        audio.duck(4000);
        audio.speak(line);
      } else if (effects.bankrupt) {
        audio.speak("bankruptcy/declared");
      }
      juice.shake(good ? 0.4 : 0.8);
      juice.ring(x, y, 150, good ? PALETTE.green : PALETTE.red);
      if (dollars !== 0) {
        juice.words(
          Math.max(till.x, 90),
          till.y + 34,
          `${dollars > 0 ? "+" : "-"}${tightMoney(Math.abs(dollars))}`,
          { tint: dollars > 0 ? PALETTE.green : PALETTE.red, rise: -14, ms: 2200 },
        );
      }
      if ((effects.infamy ?? 0) > 0 && works.of(stage.state).done.map(thingOf).some(sellsAgain)) {
        audio.play("crowd-cheer", 0.45);
        juice.words(Math.max(till.x, 90), till.y + 56, "MERCHANDISE SELLS AGAIN", {
          font: "label",
          tint: PALETTE.gold,
          rise: -14,
          ms: 2600,
        });
      }
      if (dollars > 0) {
        audio.play("withdrawal", 0.6);
        juice.burst(x, y, {
          frame: stage.state.mintTier,
          count: 30,
          power: 1.3,
          spread: 2.5,
          target: till,
        });
      }
      if (good) {
        audio.play("crowd-cheer", 0.45);
        trump.cheer(1800);
      }
    });
  };

  /** Shows whatever is on the table now, if it is not what was there a frame ago. */
  const deal = (quietly: boolean, deltaMs = 0): void => {
    const table = onTheTable(stage.state);
    const now = table ? `${table.thing} ${table.said ? "told" : "asked"}` : "";
    if (now === up) {
      return;
    }
    lock(table !== null);
    if (!quietly && table && !table.said && isCase(table.thing)) {
      if (serving !== now) {
        serving = now;
        servedMs = SERVED_MS;
      }
      servedMs -= deltaMs;
      if (servedMs > 0) {
        return;
      }
    }
    servedMs = 0;
    up = now;
    if (!table) {
      card.close();
    } else if (table.said) {
      conclude(table, quietly);
    } else {
      open(table, quietly);
    }
  };

  return {
    place(layout) {
      ({ shop } = layout);
      tray.place(layout, trump);
      veil.setPosition(shop.x, shop.y).setSize(shop.width, shop.height);
      shut.copyPosition(stage.shop.corner);
      const table = onTheTable(stage.state);
      if (table && servedMs <= 0) {
        card.rewrite(asked(table));
      }
      if (lastPage?.open) {
        lastPage.show();
      }
      deal(true);
    },

    update(deltaMs) {
      const { state } = stage;
      const slice = works.of(state);
      since += deltaMs;
      deal(false, deltaMs);
      const { landed } = stage;
      const post = landed
        ? { x: landed.x + landed.width / 2, y: landed.y + landed.height / 2 }
        : card.middle;
      const phone = reached(stage.look, "apprentice");
      tray.update(deltaMs, state, { card: card.middle, post, phone }, calm());
      const table = onTheTable(state);
      if (table && servedMs <= 0) {
        card.update(deltaMs, asked(table), table.said ? changes(state) : null);
      }
      if (slice.won !== null && !lastPage) {
        lastPage = new LastPage(stage);
        audio.play("mint-upgrade", 0.8);
        audio.play("fanfare", 0.7);
        audio.duck(6000);
        juice.flash(0xff_f2_b0, 0.9, 600);
        juice.rain([state.mintTier], 90);
        trump.cheer(4000);
        since = 0;
      }
      if (lastPage && !lastPage.open && since > LAST_PAGE_MS) {
        lastPage.show();
      }
    },

    covers: () => works.of(stage.state).won !== null,

    /** While a card is up the numbers answer it, and nothing else can be bought with a key either. */
    firstKey(key, repeat) {
      const table = onTheTable(stage.state);
      if (!table || key === " " || key === "?") {
        return false;
      }
      if (servedMs > 0) {
        return true;
      }
      if (table.said) {
        if (key === "enter" && !repeat) {
          press(0);
        }
        return true;
      }
      const which = ["1", "2", "3"].indexOf(key);
      if (which >= 0 && !repeat) {
        press(which);
      }
      return key !== "enter";
    },

    key(key, repeat) {
      if (lastPage?.open && !repeat && key === "enter") {
        lastPage.again();
      }
      return lastPage !== null;
    },
  };
};

export default view;
