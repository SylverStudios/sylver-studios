import { PALETTE } from "../../art/art.ts";
import { canAfford } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { shortMoney, tightMoney } from "../../economy/format.ts";
import type { MakeView } from "../../stage/stage.ts";
import type { ButtonFace, ShopButton } from "../../ui/button.ts";
import { heat } from "../heat/model.ts";
import {
  boost,
  grift,
  haul,
  hype,
  isFull,
  isRunning,
  known,
  launch,
  launches,
  price,
  product,
  PRODUCTS,
  STALLS,
  takes,
} from "./model.ts";
import { pitchOf } from "./pitches.ts";
import { Poster } from "./poster.ts";
import { Stalls } from "./stalls.ts";
import { advert, launchesTip, obituary, productTip, sellingTip, stampOf } from "./words.ts";

/** Newest first, because the old ones only get dearer. */
const NEWEST = 900;
const SALE_MS = 700;

/** What he has on sale, and how long anyone will care. */
const selling = (state: GameState) =>
  Object.keys(grift.of(state).running).map((id) => ({ id, hype: hype(state, id) }));

const view: MakeView = (stage) => {
  const { scene, audio, juice, settings, trump, tips } = stage;
  const calm = (): boolean => settings.reducedMotion;
  const poster = new Poster(scene, stage.floor);
  const stalls = new Stalls(scene);
  const buttons = new Map<string, ShopButton>();
  /** What each has brought in since it was launched. Missing for one from an older sitting. */
  const made = new Map<string, number>();
  let sinceSale = 0;
  let boosted = { state: stage.state, by: boost(stage.state) };

  const boostNow = (state: GameState): number => {
    if (boosted.state !== state) {
      boosted = { state, by: boost(state) };
    }
    return boosted.by;
  };
  const { state: opening } = stage;
  const began = opening.eraStarts.at(-1) ?? 0;
  const { collapses, launches: launched } = grift.of(opening);
  let greeting =
    opening.era === "apprentice" && collapses === 0 && Object.keys(launched).length === 0;

  /** A card would hide the one thing he must deal with now. */
  const inCourt = (): boolean => heat.of(stage.state).trial !== null;

  const refuse = (id: string): void => {
    const { state } = stage;
    const { x, y } = buttons.get(id)!.centre;
    const why = isRunning(state, id)
      ? "STILL SELLING THE LAST LOT"
      : isFull(state)
        ? `ONLY ${STALLS} AT ONCE`
        : null;
    if (why) {
      juice.words(x, y, why, { font: "label", tint: PALETTE.red, rise: 18, ms: 1200 });
    }
  };

  const sell = (id: string): boolean => {
    if (!stage.act((state) => launch(state, id))) {
      refuse(id);
      return false;
    }
    const { state } = stage;
    const times = launches(state, id);
    const goods = product(id);
    made.set(id, 0);
    stalls.update(0, selling(state), calm());
    audio.play("grift/launch", 0.7);
    juice.shake(0.3);
    const { iconPoint } = buttons.get(id)!;
    juice.burst(iconPoint.x, iconPoint.y, {
      frame: state.mintTier,
      count: 14,
      power: 0.9,
      target: stalls.spot(id),
    });
    if ((times === 1 || goods.during[times - 2]) && !inCourt()) {
      audio.duck(2600);
      audio.speak(pitchOf(id));
      trump.cheer(1800);
      poster.show({ ...goods, notice: advert(goods, times), stamp: null }, calm(), ({ x, y }) => {
        juice.flash(0xff_f2_b0, 0.4, 240);
        juice.ring(x, y, 90);
        juice.burst(x, y, { frame: state.mintTier, count: 20, power: 1.1, spread: 3 });
      });
    } else {
      const { x, y } = stalls.spot(id);
      juice.ring(x, y, 40);
      juice.words(Math.max(x, 60), y + 30, "BACK ON SALE!", {
        font: "label",
        tint: PALETTE.gold,
        rise: 12,
        ms: 1200,
      });
    }
    return true;
  };

  const collapse = (id: string): void => {
    const goods = product(id);
    const times = launches(stage.state, id);
    const at = stalls.spot(id);
    const takings = made.get(id);
    made.delete(id);
    audio.play("grift/collapse", 0.6);
    juice.shake(0.35);
    juice.ring(at.x, at.y, 46, PALETTE.red);
    const shown = times <= goods.ended.length && !inCourt();
    if (!shown) {
      juice.words(Math.max(at.x, 74), at.y + 32, `${stampOf(id)}!`, {
        font: "label",
        tint: PALETTE.red,
        rise: -8,
        ms: 2200,
      });
    }
    if (takings) {
      juice.words(Math.max(at.x, 74), at.y + 44, `IT MADE ${tightMoney(takings)}`, {
        font: "label",
        tint: PALETTE.green,
        rise: -8,
        ms: 2200,
      });
    }
    if (shown) {
      poster.show(
        { ...goods, notice: obituary(goods, times), stamp: stampOf(id) },
        calm(),
        ({ x, y }) => {
          audio.play("build-thud", 0.6);
          juice.shake(0.5);
          juice.ring(x, y, 70, PALETTE.crimson);
          scene.time.delayedCall(500, () => audio.speak("grift/collapsed"));
        },
      );
    }
  };

  const face = (state: GameState, id: string): ButtonFace | null => {
    if (!known(state, id) && !isRunning(state, id)) {
      return null;
    }
    const { name } = product(id);
    const base = { title: name, owned: launches(state, id), frame: 0 };
    if (isRunning(state, id)) {
      return {
        ...base,
        price: shortMoney(takes(state, id)),
        detail: "/SEC AND FALLING",
        progress: hype(state, id),
        ready: false,
      };
    }
    const cost = price(state, id);
    const full = isFull(state);
    return {
      ...base,
      price: shortMoney(cost),
      detail: full ? `ONLY ${STALLS} AT ONCE` : `PAYS ${tightMoney(haul(id, boostNow(state)))}`,
      progress: state.cash / cost,
      ready: !full && canAfford(state, cost),
    };
  };

  PRODUCTS.forEach(({ id }, i) => {
    const button = stage.shop.add({
      tab: "grifts",
      order: NEWEST - i,
      icon: `grift/${id}`,
      smallIcon: `grift/${id}`,
      buy: () => sell(id),
      face: (state) => face(state, id),
      tips: {
        detail: () => productTip(stage.state, id, haul(id, boostNow(stage.state))),
        owned: () => launchesTip(stage.state, id),
      },
    });
    buttons.set(id, button);
  });
  for (let slot = 0; slot < STALLS; slot++) {
    tips.add({
      bounds: () => stalls.bounds(slot),
      tip: () => sellingTip(stage.state, stalls.at(slot) ?? PRODUCTS[0]!.id),
    });
  }

  return {
    place(layout) {
      poster.place(layout.map);
      stalls.place(layout.map);
    },

    update(deltaMs, before) {
      const { state } = stage;
      const running = selling(state);
      if (greeting && state.seconds > began + 0.5) {
        greeting = false;
        stage.banner.show("SELL THE NAME", "GRIFTS PAY FAST, THEN COLLAPSE. OPEN THE NEW TAB.", {
          fresh: Infinity,
        });
      }
      for (const id of Object.keys(grift.of(before).running)) {
        if (!isRunning(state, id)) {
          collapse(id);
        }
      }
      const passed = state.seconds - before.seconds;
      for (const { id } of running) {
        const so = made.get(id);
        if (so !== undefined) {
          made.set(id, so + takes(state, id) * passed);
        }
      }
      stalls.update(deltaMs, running, calm());
      sinceSale += passed * 1000;
      if (sinceSale > SALE_MS) {
        sinceSale = 0;
        for (const { id, hype: left } of running) {
          if (Math.random() < left) {
            juice.deliver(stalls.spot(id), stage.till, state.mintTier);
          }
        }
      }
    },
  };
};

export default view;
