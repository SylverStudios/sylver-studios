import { PALETTE } from "../art/art.ts";
import { look } from "../art/looks.ts";
import type { GameState } from "../economy/economy.ts";
import { person } from "../economy/cabinet.ts";
import { canAfford } from "../economy/economy.ts";
import { shortMoney, tightMoney } from "../economy/format.ts";
import { DEPTH } from "../juice/juice.ts";
import type { MakeView } from "../stage/stage.ts";
import { middleOf } from "../ui/tilt.ts";
import { boundsOf } from "../ui/tips.ts";
import { DELAY, FILINGS, PENALTY } from "./balance.ts";
import { Card } from "./card.ts";
import type { Answer, Live } from "./card.ts";
import { thingOf } from "./facts.ts";
import {
  caller,
  canDelay,
  canFile,
  canShout,
  delay,
  file,
  judgment,
  lawyerPrice,
  letThemFall,
  pay,
  priceOf,
  scapegoat,
  sendLawyers,
  shout,
  shoutsNeeded,
  startShouting,
  UNPAID,
  works,
} from "./model.ts";
import type { News, WayOut } from "./model.ts";
import { LastPage, petition } from "./papers.ts";
import { Queue } from "./queue.ts";
import {
  claimantFor,
  delayNote,
  fileTip,
  gotAway,
  landedNote,
  owing,
  owingTip,
  STAMPS,
} from "./words.ts";

const SIREN = [0xff_2a_2a, 0x2a_5a_ff];
const FILE_LABELS = (left: number): ReadonlyArray<string> => [
  `BANKRUPTCY (${left} LEFT)`,
  `CH. 11 (${left})`,
  `CH.11`,
];

const THEM = { he: "HIM", she: "HER", they: "THEM" };
const isStamped = (what: string): what is keyof typeof STAMPS => what in STAMPS;
const isUnpaid = (what: string): boolean => UNPAID.some((way) => way === what);

const live = (state: GameState): Live | null => {
  const due = caller(state);
  const { called, shouting, shouts, rest } = works.of(state);
  if (!due || !called) {
    return null;
  }
  const fall = scapegoat(state);
  const [bite, bill] = [lawyerPrice(state), priceOf(state, due)];
  return {
    seconds: called.left,
    shouting,
    shouted: shouts / shoutsNeeded(state),
    threat: `OR A JUDGE: ${tightMoney(judgment(due))}`,
    owed: `Wants ${shortMoney(due.owed)}`,
    answers: {
      shout: {
        label: "FAKE NEWS!",
        note: rest > 0 ? `WAIT ${Math.ceil(rest)}` : `${shoutsNeeded(state)} TIMES IN 5S`,
        ready: canShout(state),
      },
      lawyers: { label: "LAWYERS", note: tightMoney(bite), ready: canAfford(state, bite) },
      blame: fall
        ? {
            label: `BLAME ${person(fall).first.toUpperCase()}`,
            note: `YOU LOSE ${THEM[person(fall).they]}`,
            ready: true,
          }
        : null,
      delay: {
        label: "DELAY",
        note: canDelay(state) ? `X${DELAY.grows} WORSE` : "NOT AGAIN",
        ready: canDelay(state),
      },
      pay: {
        label: `PAY X${PENALTY.pay}`,
        note: tightMoney(bill),
        ready: canAfford(state, bill),
      },
    },
  };
};

/** The line at the door, whoever comes through it, and every way of being rid of them. */
const view: MakeView = (stage) => {
  const { scene, audio, juice, banner, tips, trump, overlays, settings } = stage;
  const calm = (): boolean => settings.reducedMotion;
  let { told } = works.of(stage.state);
  let last: GameState = stage.state;
  let screen = { width: scene.scale.width, height: scene.scale.height };
  let since = 0;
  let lastPage: LastPage | null = null;
  let colours = look(stage.look).plate;

  const refuse = (at: { x: number; y: number }, words: string): void => {
    audio.play("denied", 0.35);
    juice.words(at.x, at.y, words, { font: "label", tint: PALETTE.red, rise: 18, ms: 1300 });
  };

  const settle = (thing: string): void => {
    const { x, y } = queue.head(thing);
    const claim = works.of(stage.state).line.find((each) => each.thing === thing);
    if (!claim) {
      return;
    }
    const price = priceOf(stage.state, claim);
    if (stage.act((state) => pay(state, thing))) {
      audio.play("withdrawal", 0.6);
      const { till } = stage;
      juice.burst(till.x, till.y, {
        frame: stage.state.mintTier,
        count: 14,
        power: 0.7,
        target: { x, y },
      });
      juice.words(Math.max(till.x, 90), till.y + 34, `-${tightMoney(price)}`, {
        tint: PALETTE.red,
        rise: -14,
        ms: 1500,
      });
    } else {
      refuse({ x, y }, `YOU HAVE NOT GOT ${tightMoney(price)}`);
    }
  };

  const queue = new Queue(scene, tips, stage.state, calm, settle);

  const hammer = (): void => {
    const { shouting } = works.of(stage.state);
    if (shouting === 0) {
      if (!stage.act(startShouting)) {
        refuse(card.middle, "NOBODY IS LISTENING");
        return;
      }
      audio.duck(5000);
      audio.speak("heat/fake-news");
      trump.shout(4500);
    }
    if (!stage.act(shout)) {
      return;
    }
    const { shouts } = works.of(stage.state);
    const at = card.presses.shout.bounds;
    card.presses.shout.kick();
    audio.play("heat/shout", 0.5, 0.9 + Math.min(0.5, shouts * 0.02));
    juice.shake(0.22);
    if (at) {
      juice.words(
        at.x + at.width * (0.1 + Math.random() * 0.8),
        at.y - Math.random() * 40,
        "FAKE NEWS!",
        { font: calm() ? "label" : "title", tint: PALETTE.gold, rise: 34, ms: 700 },
      );
    }
  };

  const answers: Readonly<Record<Answer, () => void>> = {
    shout: hammer,
    lawyers: () => {
      const price = lawyerPrice(stage.state);
      if (stage.act(sendLawyers)) {
        audio.play("heat/lawyers", 0.7);
      } else {
        refuse(card.middle, `THEY WANT ${tightMoney(price)}`);
      }
    },
    blame: () => {
      if (!stage.act(letThemFall)) {
        refuse(card.middle, "THERE IS NOBODY LEFT TO BLAME");
      }
    },
    delay: () => {
      if (!stage.act(delay)) {
        refuse(card.middle, "NOT AGAIN");
      }
    },
    pay: () => {
      const due = caller(stage.state);
      if (due) {
        const price = priceOf(stage.state, due);
        if (stage.act((state) => pay(state, due.thing))) {
          audio.play("withdrawal", 0.6);
        } else {
          refuse(card.middle, `YOU HAVE NOT GOT ${tightMoney(price)}`);
        }
      }
    },
  };
  const card = new Card(scene, stage.floor, tips, (which) => answers[which]());

  /** What is owed, small, under what he has. */
  const strip = scene.add
    .rectangle(0, 0, 10, 11, PALETTE.ink, 0.78)
    .setOrigin(0.5, 0)
    .setDepth(DEPTH.hud);
  const owed = scene.add
    .bitmapText(0, 0, "label", "")
    .setOrigin(0.5, 0)
    .setTint(PALETTE.gold)
    .setDepth(DEPTH.hud);
  tips.add({ bounds: () => boundsOf(owed), tip: () => owingTip(stage.state) });

  const plate = scene.add.rectangle(0, 0, 10, 10, PALETTE.velvet).setDepth(DEPTH.hud);
  const label = scene.add.bitmapText(0, 0, "label", "").setOrigin(0.5).setDepth(DEPTH.hud);
  const zone = scene.add
    .zone(0, 0, 10, 10)
    .setInteractive({ useHandCursor: true })
    .on("pointerover", () => plate.setFillStyle(PALETTE.crimson))
    .on("pointerout", () => plate.setFillStyle(colours.fill))
    .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (canFile(stage.state) && !overlays.open) {
        tips.tap(pointer, () => overlays.show("petition"));
      }
    });
  tips.add({ bounds: () => boundsOf(label), tip: () => fileTip(stage.state), press: true });
  overlays.fill(
    "petition",
    petition(stage, () => {
      overlays.close();
      stage.act(file);
    }),
  );
  const writeFiling = (): void => {
    const open = canFile(stage.state);
    const left = FILINGS.most - works.of(stage.state).filings;
    const room = plate.width - 6;
    FILE_LABELS(left).some((words) => label.setText(words).width <= room);
    plate.setVisible(open);
    label.setVisible(open);
    if (zone.input) {
      zone.input.enabled = open;
    }
  };

  /** Everything that has happened to him since the last frame. */
  const hear = (news: ReadonlyArray<News>): void => {
    const sent = news.filter(({ what }) => what === "bankrupt" || what === "left");
    const total = sent.reduce((sum, { amount }) => sum + amount, 0);
    for (const { what, thing, amount } of news) {
      if (what === "called") {
        call(thing);
      } else if (isStamped(what)) {
        verdict(what, thing, amount);
      } else if (what === "gave-up" || what === "father" || what === "paid") {
        see(what, thing, amount);
      }
    }
    const filed = works.of(stage.state).filings > works.of(last).filings;
    if (filed) {
      audio.play("bankruptcy/stamp", 0.8);
      audio.duck(4000);
      audio.speak("bankruptcy/declared");
      juice.flash(0xff_ff_ff, 0.8, 400);
      juice.shake(0.7);
      banner.show(
        "BANKRUPT!",
        sent.length > 0
          ? `${sent.length} SENT HOME. YOU GOT AWAY WITH ${shortMoney(total).toUpperCase()}.`
          : "THERE WAS NOBODY AT THE DOOR. YOU DID IT ANYWAY.",
        { now: true },
      );
      trump.cheer(1800);
      writeFiling();
    } else if (sent.length > 0) {
      banner.show(
        "LEFT AT THE DOOR",
        `${sent.length} STILL OWED ${shortMoney(total).toUpperCase()}. THEY HAVE THE OLD ADDRESS.`,
        { fresh: Infinity },
      );
    }
  };

  /** Somebody in the line goes, without any help from a card. */
  const see = (what: WayOut, thing: string, amount: number): void => {
    const { x, y } = queue.head(thing);
    const { people = 0 } = works.of(stage.state).tally[what] ?? {};
    if (what === "paid") {
      juice.words(x, y, "PAID", { font: "label", tint: PALETTE.green, rise: 16, ms: 1000 });
      return;
    }
    if (what === "father") {
      audio.play("withdrawal", 0.5);
      juice.words(x, y, "FATHER PAID", { font: "label", tint: PALETTE.green, rise: 20, ms: 1800 });
      if (people === 1) {
        banner.show("FATHER PAID", `${shortMoney(amount).toUpperCase()}. DO NOT TELL ANYBODY.`);
      }
      return;
    }
    audio.play("crowd-cheer", 0.35);
    juice.burst(x, y, { frame: stage.state.mintTier, count: 10, power: 0.8, target: stage.till });
    juice.words(x, y, `GAVE UP. ${tightMoney(amount)}`, {
      font: "label",
      tint: PALETTE.gold,
      rise: 24,
      ms: 1900,
    });
    if (people === 1) {
      trump.cheer(1600);
      banner.show("YOU GOT AWAY WITH IT", "THEY WAITED. THEN THEY WENT HOME. NOBODY PAID ANYBODY.");
    }
  };

  const call = (thing: string): void => {
    audio.duck(3500);
    audio.play("heat/trial", 0.8);
    juice.hitPause(110);
    juice.shake(0.8);
    if (calm()) {
      juice.flash(SIREN[0], 0.4, 400);
    } else {
      [0, 1, 0].forEach((which, i) =>
        scene.time.delayedCall(i * 150, () => juice.flash(SIREN[which], 0.35, 150)),
      );
    }
    card.open(claimantFor(thing), calm());
  };

  const verdict = (what: keyof typeof STAMPS, thing: string, amount: number): void => {
    const good = what !== "landed" && what !== "settled";
    const text =
      what === "landed"
        ? landedNote(thingOf(thing))
        : what === "delayed"
          ? delayNote
          : what === "settled"
            ? `It cost you ${shortMoney(amount)}.`
            : gotAway(amount);
    card.close(claimantFor(thing), { stamp: STAMPS[what], good, text }, calm(), () => {
      const { x, y } = card.middle;
      audio.play(what === "delayed" ? "heat/delay" : "heat/gavel", 0.9);
      juice.shake(good ? 0.4 : 0.9);
      juice.ring(x, y, 150, good ? PALETTE.green : PALETTE.red);
      if (isUnpaid(what)) {
        audio.play("crowd-cheer", 0.6);
        juice.flash(0xff_f2_b0, 0.45, 260);
        juice.burst(x, y, {
          frame: stage.state.mintTier,
          count: 36,
          power: 1.4,
          spread: 3,
          target: stage.till,
        });
        trump.cheer(2200);
      } else if (what === "landed") {
        juice.flash(0xff_2a_2a, 0.7, 420);
        juice.words(Math.max(stage.till.x, 112), stage.till.y + 36, `-${tightMoney(amount)}`, {
          tint: PALETTE.red,
          scale: 1.5,
          ms: 2800,
          rise: -14,
        });
      }
    });
  };

  const opened = caller(stage.state);
  if (opened) {
    card.open(claimantFor(opened.thing), true);
  }

  return {
    dress(id) {
      queue.dress(id);
      colours = look(id).plate;
      plate.setFillStyle(colours.fill).setStrokeStyle(1, colours.trim);
      label.setTint(colours.text);
      writeFiling();
    },
    place(layout) {
      screen = { width: scene.scale.width, height: layout.ticker.y };
      const { map, bankruptcy: spot, cash, phone } = layout;
      const upright = scene.scale.height > scene.scale.width;
      const table = middleOf(map).y - 18;
      queue.place({ x: map.x, y: map.y, width: map.width, height: table - map.y });
      card.place(map, screen);
      const middle = Math.round(upright ? layout.trump.width / 2 : cash.x + cash.width / 2);
      strip.setPosition(middle, upright ? phone.y - 2 : cash.y + cash.height - 4);
      owed.setPosition(middle, strip.y + 1);
      const at = {
        x: Math.round(spot.x + spot.width / 2),
        y: Math.round(spot.y + spot.height / 2),
      };
      plate
        .setPosition(at.x, at.y)
        .setSize(spot.width, spot.height - 2)
        .setOrigin(0.5);
      zone.setPosition(at.x, at.y).setSize(spot.width, spot.height);
      label.setPosition(at.x, at.y);
      writeFiling();
      if (lastPage?.open) {
        lastPage.show();
      }
    },
    update(deltaMs) {
      const { state } = stage;
      since += deltaMs;
      queue.show(state, deltaMs);
      const slice = works.of(state);
      if (slice.told > told) {
        const fresh = slice.news.filter(({ n }) => n > told);
        ({ told } = slice);
        hear(fresh);
      }
      if (state.era !== last.era) {
        writeFiling();
      }
      last = state;
      card.update(deltaMs, live(state));
      owed.setText(owing(state));
      strip
        .setSize(owed.width + 8, 11)
        .setOrigin(0.5, 0)
        .setVisible(owed.text !== "");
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
      if (lastPage && !lastPage.open && since > 2600) {
        lastPage.show();
      }
    },
    covers: () => works.of(stage.state).won !== null,
    key(key, repeat) {
      if (lastPage) {
        if (lastPage.open && !repeat && key === "enter") {
          lastPage.again();
        }
        return true;
      }
      const keys = new Map<string, Answer>([
        ["x", "shout"],
        ["k", "lawyers"],
        ["b", "blame"],
        ["z", "delay"],
        ["p", "pay"],
      ]);
      const which = keys.get(key);
      if (!which || !caller(stage.state)) {
        return false;
      }
      if (!repeat) {
        answers[which]();
      }
      return true;
    },
  };
};

export default view;
