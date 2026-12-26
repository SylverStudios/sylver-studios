import { PALETTE } from "../../art/art.ts";
import type { GameState } from "../../economy/economy.ts";
import { canAfford } from "../../economy/economy.ts";
import { reached } from "../../economy/eras.ts";
import { shortMoney, tightMoney } from "../../economy/format.ts";
import type { MakeView } from "../../stage/stage.ts";
import { posting } from "../posting/model.ts";
import { phoneSpot } from "../posting/spot.ts";
import { Docket } from "./docket.ts";
import type { Live, Verdict } from "./docket.ts";
import { Gag } from "./gag.ts";
import { Marks } from "./marks.ts";
import { Meter } from "./meter.ts";
import {
  buyImmunity,
  canDelay,
  canShout,
  DELAY,
  dossier,
  frozenProperty,
  heat,
  IMMUNITY,
  judgment,
  lawyerPrice,
  LAWYERS,
  love,
  payLawyers,
  penaltyOf,
  postpone,
  SAFE,
  shout,
  shoutPower,
  startShouting,
} from "./model.ts";
import type { Penalty } from "./model.ts";
import {
  delayTip,
  immunityTip,
  LANDED,
  lawyersTip,
  meterTip,
  propertyName,
  shoutTip,
  tags,
  threat,
} from "./words.ts";

const SIREN = [0xff_2a_2a, 0x2a_5a_ff];
/** Heat at which the clock starts ticking under the music. */
const TICKING = 60;

/** What the case file says now. */
const live = (state: GameState): Live => {
  const { heat: now, trial, rest, shouting } = heat.of(state);
  const cost = lawyerPrice(state);
  return {
    heat: now,
    shouting,
    seconds: trial?.seconds ?? null,
    threat: trial ? threat(state, trial) : null,
    shout: {
      label: "FAKE NEWS!",
      note:
        rest > 0 && !trial ? `WAIT ${Math.ceil(rest)}` : `-${shoutPower(state).toFixed(1)} EACH`,
      ready: canShout(state),
    },
    lawyers: {
      label: "LAWYERS",
      note: now > 0 ? tightMoney(cost) : `-${LAWYERS.cools}`,
      ready: now > 0 && canAfford(state, cost),
    },
    delay: trial && {
      label: "DELAY",
      note: canDelay(state) ? `X${DELAY.grows} WORSE` : "NOT AGAIN",
      ready: canDelay(state),
    },
  };
};

const view: MakeView = (stage) => {
  const { scene, audio, juice, settings, tips, trump, banner } = stage;
  const calm = (): boolean => settings.reducedMotion;
  const meter = new Meter(scene);
  const marks = new Marks(scene, stage.map, tips);
  const gag = new Gag(scene);
  let last = stage.state;
  let hits = 0;
  let screen = { width: scene.scale.width, height: scene.scale.height };
  const began = last.eraStarts.at(-1) ?? 0;
  const { heard, landed, settled, buried } = heat.of(last);
  let greeting = last.era === "first-term" && heard.length + landed + settled + buried === 0;

  const refuse = (words: string): void => {
    const { x, y } = docket.middle;
    audio.play("denied", 0.35);
    juice.words(x, y, words, { font: "label", tint: PALETTE.red, rise: 18, ms: 1300 });
  };

  const hammer = (): void => {
    const { shouting, rest, trial, pending } = heat.of(stage.state);
    if (shouting === 0) {
      if (stage.act(startShouting)) {
        hits = 0;
        audio.duck(6000);
        audio.speak("heat/fake-news");
        trump.shout(5000);
      } else if (docket.visible) {
        refuse(
          pending && !trial ? "IT WILL KEEP" : rest > 0 ? "NOBODY IS LISTENING" : "NOTHING TO DENY",
        );
        return;
      }
    }
    const before = heat.of(stage.state);
    if (!stage.act(shout)) {
      return;
    }
    hits += 1;
    const after = heat.of(stage.state);
    const worse = (after.trial?.size ?? 0) > (before.trial?.size ?? 0);
    const at = docket.visible ? docket.shoutPress.bounds : meter.bounds;
    docket.shoutPress.kick();
    audio.play("heat/shout", 0.5, 0.9 + Math.min(0.5, hits * 0.015));
    juice.shake(0.22);
    if (at) {
      juice.words(
        at.x + at.width * (0.1 + Math.random() * 0.8),
        at.y - Math.random() * 40,
        worse ? "THEY WANT THE FILES" : `-${(before.heat - after.heat).toFixed(1)}`,
        {
          font: worse || calm() ? "label" : "title",
          tint: worse ? PALETTE.red : PALETTE.gold,
          rise: 34,
          ms: 700,
        },
      );
    }
  };

  const lawyers = (): void => {
    const { state } = stage;
    const { heat: now, trial, pending } = heat.of(state);
    const cost = lawyerPrice(state);
    if (!stage.act(payLawyers)) {
      if (now === 0) {
        refuse("FOR WHAT?");
      } else {
        refuse(`THEY WANT ${tightMoney(cost)}`);
      }
      return;
    }
    audio.play("heat/lawyers", 0.7);
    const { x, y } = stage.till;
    juice.burst(x, y, { frame: state.mintTier, count: 24, power: 0.9, target: docket.middle });
    juice.words(Math.max(x, 90), y + 34, `-${tightMoney(cost)}`, {
      tint: PALETTE.red,
      rise: -14,
      ms: 1800,
    });
    if (!trial && !pending) {
      docket.dismiss();
    }
  };

  const delay = (): void => {
    if (!stage.act(postpone)) {
      refuse("THE JUDGE HAS HEARD THAT ONE");
    }
  };

  const docket = new Docket(scene, stage.floor, tips, { shout: hammer, lawyers, delay });
  const { shoutPress, lawyersPress, delayPress } = docket;
  tips.add(
    { bounds: () => meter.bounds, tip: () => meterTip(stage.state), press: true },
    {
      bounds: () => shoutPress.bounds,
      tip: () => shoutTip(stage.state),
      press: true,
      onCard: true,
    },
    {
      bounds: () => lawyersPress.bounds,
      tip: () => lawyersTip(stage.state),
      press: true,
      onCard: true,
    },
    {
      bounds: () => delayPress.bounds,
      tip: () => delayTip(stage.state),
      press: true,
      onCard: true,
    },
    { bounds: () => gag.bounds, tip: () => gag.tip(posting.of(stage.state).hushed) },
  );
  const open = (): void => {
    const { trial, inNews } = heat.of(stage.state);
    if (trial) {
      return;
    }
    if (docket.visible) {
      docket.dismiss();
      return;
    }
    audio.play("ui-press", 0.4);
    docket.news(dossier(inNews ?? "4000-lawsuits"), true, calm());
  };
  meter.zone.on("pointerdown", (pointer: Phaser.Input.Pointer) => tips.tap(pointer, open));

  stage.shop.add({
    list: "once",
    order: 0,
    icon: "seal",
    smallIcon: "seal",
    buy: () => {
      if (!stage.act(buyImmunity)) {
        return false;
      }
      audio.play("fanfare", 0.7);
      audio.play("heat/gavel", 0.6);
      juice.flash(0xff_f2_b0, 0.7, 320);
      juice.shake(0.5);
      banner.show("ABSOLUTE IMMUNITY", "SIX TO THREE. YOU HAD APPOINTED THREE OF THE SIX.");
      return true;
    },
    face: (state) =>
      heat.of(state).immune ||
      !reached(state.era, IMMUNITY.opens) ||
      state.lifetimeEarned < IMMUNITY.price * 0.2
        ? null
        : {
            title: "Immunity",
            price: shortMoney(IMMUNITY.price),
            detail: "PENALTIES HALVED",
            progress: state.cash / IMMUNITY.price,
            ready: canAfford(state, IMMUNITY.price),
            frame: 0,
          },
    tips: { detail: immunityTip },
  });

  /** The big moment: sirens, the courtroom, and whatever he really said about it. */
  const call = (id: string): void => {
    const file = dossier(id);
    audio.duck(4500);
    audio.play("heat/trial", 0.9);
    juice.hitPause(140);
    juice.shake(1);
    meter.kick(8);
    if (calm()) {
      juice.flash(SIREN[0], 0.5, 400);
    } else {
      [0, 1, 0, 1].forEach((which, i) =>
        scene.time.delayedCall(i * 170, () => juice.flash(SIREN[which], 0.42, 170)),
      );
    }
    docket.trial(file, calm());
    trump.shout(1600);
    scene.time.delayedCall(700, () => audio.speak(file.voice ? `heat/${id}` : "heat/trial"));
  };

  const verdict = (id: string, given: Verdict, onStamp: () => void): void => {
    docket.close(dossier(id), given, calm(), ({ x, y }) => {
      audio.play("heat/gavel", 0.9);
      juice.shake(given.good ? 0.5 : 1);
      juice.ring(x, y, 150, given.good ? PALETTE.green : PALETTE.red);
      onStamp();
    });
  };

  const landing = (id: string, before: GameState): void => {
    const { state } = stage;
    const penalty = penaltyOf(id);
    const size = heat.of(before).trial?.size ?? 1;
    const frozen = frozenProperty(state);
    const bill = judgment(before, size);
    const { aftermath } = dossier(id);
    const says: Readonly<Record<Penalty, string>> = {
      judgment: `The bill is ${shortMoney(bill)}.`,
      freeze: frozen
        ? `${propertyName(frozen)} earns nothing for a while.`
        : "Nothing left to freeze.",
      gag: "They took your phone. No posting for a while.",
      court: "Everything pays half while you have to sit there.",
      base: aftermath
        ? `“${aftermath.text}” So they stopped paying.`
        : "Even the base stopped paying.",
    };
    verdict(id, { stamp: LANDED[penalty], good: false, text: says[penalty] }, () => {
      juice.hitPause(150);
      juice.flash(0xff_2a_2a, 0.7, 420);
      if (penalty === "judgment") {
        const { x, y } = stage.till;
        juice.burst(x, y, { frame: state.mintTier, count: 60, power: 1.5, spread: 2.6 });
        juice.words(Math.max(x, 112), y + 36, `-${tightMoney(bill)}`, {
          tint: PALETTE.red,
          scale: 1.5,
          ms: 2800,
          rise: -14,
        });
      }
      scene.time.delayedCall(900, () => audio.speak("heat/landed"));
    });
  };

  const escaped = (id: string, given: Verdict): void =>
    verdict(id, given, () => {
      const { x, y } = docket.middle;
      audio.play("crowd-cheer", 0.6);
      juice.flash(0xff_f2_b0, 0.45, 260);
      juice.burst(x, y, { frame: stage.state.mintTier, count: 36, power: 1.4, spread: 3 });
      trump.cheer(2200);
      scene.time.delayedCall(900, () => audio.speak("heat/escaped"));
    });

  /** Everything since the last frame, whoever did it. */
  const notice = (before: GameState): void => {
    const was = heat.of(before);
    const now = heat.of(stage.state);
    const open = was.trial ?? was.pending;
    if (now.trial && !was.trial) {
      call(now.trial.id);
    }
    if (open && now.landed > was.landed) {
      landing(open.id, before);
    } else if (open && now.buried > was.buried) {
      escaped(open.id, {
        stamp: "BURIED",
        good: true,
        text: "You shouted until they talked about the shouting.",
      });
    } else if (open && now.settled > was.settled) {
      escaped(open.id, {
        stamp: "SETTLED",
        good: true,
        text: "The lawyers made it go away. They will send another bill.",
      });
    } else if (open && now.dropped > was.dropped) {
      const { dropped } = dossier(open.id);
      escaped(open.id, { stamp: "DROPPED", good: true, text: dropped?.text ?? "" });
    } else if (open && now.pending && now.delays > was.delays) {
      audio.play("heat/delay", 0.7);
      docket.close(
        dossier(open.id),
        {
          stamp: "DELAYED",
          good: true,
          text: `Back in ${DELAY.seconds} seconds, and X${DELAY.grows} as bad. The base is still paying.`,
        },
        calm(),
        () => juice.shake(0.3),
      );
    }
    if (now.heard.length > was.heard.length && now.inNews && !now.trial && !docket.visible) {
      audio.play("heat/news", 0.6);
      meter.kick(6);
      if (!was.heard.includes(now.inNews)) {
        docket.news(dossier(now.inNews), false, calm());
      }
      if (dossier(now.inNews).voice) {
        audio.speak(`heat/${now.inNews}`);
      }
    }
    if (now.heat - was.heat > 2) {
      meter.kick(5);
    }
    if (now.heat - was.heat > 2 && !docket.visible) {
      const { x, y, width, height } = meter.bounds;
      juice.words(x + width / 2, y + height + 10, `+${Math.round(now.heat - was.heat)} HEAT`, {
        font: "label",
        tint: PALETTE.red,
        rise: -10,
        ms: 1400,
      });
    }
  };

  audio.layer("heat", 0);
  const opened = heat.of(last);
  if (opened.trial) {
    docket.trial(dossier(opened.trial.id), true);
  }

  return {
    dress: (id) => meter.dress(id),

    place(layout) {
      screen = { width: scene.scale.width, height: layout.ticker.y };
      meter.place(layout.heat);
      marks.place(layout.map);
      gag.place(phoneSpot(layout.trump, stage.trump));
      docket.place(layout.map, screen);
    },

    key(key, repeat) {
      const acts = new Map([
        ["x", hammer],
        ["k", lawyers],
        ...(heat.of(stage.state).trial ? [["z", delay] as const] : []),
      ]);
      const act = acts.get(key);
      if (act && !repeat) {
        act();
      }
      return act !== undefined;
    },

    update(deltaMs) {
      const { state } = stage;
      if (state !== last) {
        notice(last);
      }
      last = state;
      if (greeting && state.seconds > began + 0.5) {
        greeting = false;
        banner.show("HEAT", "TROUBLE PAYS. AT 100, IT COLLECTS. TAP THE METER.");
      }
      const slice = heat.of(state);
      const hot = slice.trial !== null || slice.pending !== null;
      meter.update(deltaMs, { heat: slice.heat, love: love(state, "grifts"), hot }, calm());
      marks.show(tags(state), frozenProperty(state));
      gag.show(posting.of(state).hushed);
      docket.update(deltaMs, live(state));
      audio.layer("heat", hot ? 1 : Math.max(0, (slice.heat - TICKING) / (SAFE + 25 - TICKING)));
    },
  };
};

export default view;
