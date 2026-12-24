import { PALETTE } from "../art/art.ts";
import { has } from "../economy/economy.ts";
import { tightMoney } from "../economy/format.ts";
import type { Point } from "../juice/juice.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Rect } from "../layout.ts";
import { UNDRAWN } from "../mechanics/visitors/slot.ts";
import type { MakeView } from "../stage/stage.ts";
import { Card } from "./card.ts";
import type { Asked, Told } from "./card.ts";
import { dilemmaOf } from "./dilemmas.ts";
import { thingOf } from "./facts.ts";
import { LastPage } from "./last-page.ts";
import { answer, costOf, dollarsFor, onTheTable, putAway, works } from "./model.ts";
import { Showing } from "./showing.ts";
import { aboutOf, oddsOf } from "./words.ts";

/** How wide a card may be beside the map, depending on where the thing stands, and on a phone. */
const WIDE = { least: 226, beside: 284, above: 300 };
/** How much of the thing a card must leave in sight: most of it, or all of it. */
const CLEAR = { least: 10, all: 24 };
const LAST_PAGE_MS = 2600;

type OnTable = NonNullable<ReturnType<typeof onTheTable>>;

const verdict = (table: OnTable): Told => {
  const { stamp = "", good = true, result = "" } = table.outcome ?? {};
  const { after, byline } = table.dilemma;
  const onward = { says: "MOVE ON", odds: [], key: "", ready: true };
  return { stamp, good, result, after: `Really: ${after}`, byline, onward };
};

/** The cards about his things, and whatever is held up when there is nothing to decide. */
const view: MakeView = (stage) => {
  const { scene, audio, juice, trump, settings } = stage;
  const calm = (): boolean => settings.reducedMotion;
  let { told } = works.of(stage.state);
  let up = "";
  let since = 0;
  let lastPage: LastPage | null = null;
  let map: Rect = { x: 0, y: 0, width: 10, height: 10 };
  let shop: Rect = map;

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

  const card = new Card(scene, stage.floor, stage.tips, press);
  const showing = new Showing(scene, stage.floor);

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
    .setOrigin(0.5)
    .setTint(PALETTE.gold)
    .setDepth(DEPTH.shop + 0.7)
    .setVisible(false);

  /** The shop is locked while there is something to decide. */
  const lock = (locked: boolean): void => {
    veil.setVisible(locked);
    shut.setVisible(locked);
    if (locked) {
      veil.setInteractive();
    } else {
      veil.disableInteractive();
    }
  };

  /** On a phone it hangs above the map. On a wide screen it goes where it does not cover what it is about. */
  const settle = (thing: string): void => {
    const { width: across } = scene.scale;
    const foot = scene.scale.height - 24;
    if (scene.scale.height > across) {
      const width = Math.min(WIDE.above, across - 10);
      const lowest = map.y + 34;
      card.place({
        width,
        tallest: map.y + 34 - 5,
        middle: (height) => ({
          x: Math.round(across / 2),
          y: Math.round(Math.max(height / 2 + 5, Math.min(lowest - height / 2, 62 + height / 2))),
        }),
      });
      return;
    }
    const at = stage.map.locate(thingOf(thing).at);
    const room = across - 4 - at.x - CLEAR.least;
    const beside = room >= WIDE.least;
    const width = Math.min(WIDE.beside, beside ? room : at.x - CLEAR.all - 4);
    card.place({
      width,
      tallest: foot - 6,
      middle: (height) => ({
        x: Math.round(beside ? across - 4 - width / 2 : at.x - CLEAR.all - width / 2),
        y: Math.round(Math.max(height / 2 + 5, foot / 2)),
      }),
    });
  };

  const asked = ({ thing, dilemma }: OnTable): Asked => {
    const { state } = stage;
    const { heading, text, answers } = dilemma;
    return {
      art: thingOf(thing).art,
      about: aboutOf(thingOf(thing)),
      heading,
      text,
      offers: answers.map((each, i) => ({
        says: each.says,
        odds: oddsOf(state, each),
        key: `${i + 1}`,
        ready: has(state, costOf(state, each)),
      })),
    };
  };

  const open = (table: OnTable, quietly: boolean): void => {
    settle(table.thing);
    card.ask(asked(table), quietly || calm());
    if (!quietly) {
      audio.duck(2500);
      audio.play("heat/trial", 0.6);
      juice.shake(0.3);
    }
  };

  const conclude = (table: OnTable, quietly: boolean): void => {
    settle(table.thing);
    card.tell(asked(table), verdict(table), quietly || calm(), () => {
      const { outcome } = table;
      if (quietly || !outcome) {
        return;
      }
      const { good, effects } = outcome;
      const dollars = dollarsFor(stage.state, effects);
      const { till } = stage;
      const { x, y } = card.middle;
      if (effects.bankrupt) {
        audio.play("bankruptcy/stamp", 0.8);
        audio.duck(4000);
        audio.speak("bankruptcy/declared");
      } else {
        audio.play("heat/gavel", 0.9);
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
  const deal = (quietly: boolean): void => {
    const table = onTheTable(stage.state);
    const now = table ? `${table.thing} ${table.said ? "told" : "asked"}` : "";
    if (now === up) {
      return;
    }
    up = now;
    lock(table !== null);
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
      const { tabs } = layout;
      map = layout.map;
      shop = { ...tabs, height: layout.shop.y + layout.shop.height - tabs.y };
      veil.setPosition(shop.x, shop.y).setSize(shop.width, shop.height);
      shut.setPosition(Math.round(shop.x + shop.width / 2), shop.y + 9);
      showing.place(map);
      const { open: table } = works.of(stage.state);
      if (table) {
        settle(table.thing);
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
      for (const { n, thing } of slice.news) {
        const { era, at } = thingOf(thing);
        if (n > told && era === stage.look && !dilemmaOf(thing)) {
          showing.show(thingOf(thing), stage.map.locate(at).x, calm());
        }
      }
      ({ told } = slice);
      deal(false);
      const table = onTheTable(state);
      card.update(
        deltaMs,
        table?.dilemma.answers.map((each) => has(state, costOf(state, each))) ?? [],
      );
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
