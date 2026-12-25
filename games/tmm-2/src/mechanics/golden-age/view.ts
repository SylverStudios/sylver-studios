import { PALETTE } from "../../art/art.ts";
import { canAfford } from "../../economy/economy.ts";
import { factor, shortMoney, tightRate } from "../../economy/format.ts";
import { gildedShare } from "../../economy/territory.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import type { MakeView } from "../../stage/stage.ts";
import type { ShopButton } from "../../ui/button.ts";
import { bankruptcy, declare } from "../bankruptcy/model.ts";
import { Brand } from "./brand.ts";
import { Ending } from "./ending.ts";
import {
  CREW_SECONDS,
  deal,
  DEALS,
  goldenAge,
  name,
  offers,
  OWN_FACE,
  price,
  takings,
  watched,
} from "./model.ts";
import { Plaque } from "./plaque.ts";
import { leftover, offerTip, stampTip } from "./words.ts";

/** In the shop, where the way to the next era used to be. */
const ORDER = 10;
/**
 * Where a landmark stands, bottom middle, in map pixels. In the middle of its state unless given.
 * Washington, D.C. has no room for any of its own, so they stand at sea or in Canada. So do those
 * of the small states, which nobody could press under them.
 */
const SPOTS = new Map<string, Point>(
  Object.entries({
    trumprx: { x: 112, y: 164 },
    mckinley: { x: 44, y: 131 },
    "trump-bear": { x: 200, y: 24 },
    "park-pass": { x: 92, y: 48 },
    "institute-of-peace": { x: 12, y: 34 },
    banners: { x: 9, y: 118 },
    granite: { x: 241, y: 18 },
    "nowhere-casino": { x: 264, y: 68 },
    "kennedy-center": { x: 138, y: 165 },
    airport: { x: 163, y: 164 },
    colossus: { x: 208, y: 166 },
    rushmore: { x: 124, y: 46 },
    arch: { x: 9, y: 66 },
    battleship: { x: 262, y: 8 },
  }),
);
const FALL_MS = 210;
const PLAQUE_MS = 650;
/** The last state gets this long to turn gold before the ending takes over. */
const SAVOUR_MS = 2600;

const spotOf = (id: string): Point | string => SPOTS.get(id) ?? deal(id).state ?? { x: 128, y: 80 };

const view: MakeView = (stage) => {
  const { scene, audio, juice, map, settings, shop, tips, trump } = stage;
  const brand = new Brand(stage);
  const plaque = new Plaque(scene, stage.floor);
  const buttons = new Map<string, ShopButton>();
  const landed = new Map<string, Point>();
  let ending: Ending | null = null;
  let sinceWon = 0;
  let hinted = false;

  const land = (id: string): Point => {
    const at = map.stamp(id, `golden-age/${id}-stamp`, spotOf(id));
    landed.set(id, at);
    return at;
  };
  const restore = (): void => goldenAge.of(stage.state).named.forEach(land);

  /** The landmark drops on its state, the state turns, and a plaque says what it really was. */
  const mount = (id: string): void => {
    const thing = deal(id);
    const at = map.locate(spotOf(id));
    const touch = (): void => {
      land(id);
      audio.play("golden-age/mount", 0.7);
      audio.play("build-thud", 0.5);
      juice.shake(0.55);
      juice.ring(at.x, at.y - 8, 50);
      juice.burst(at.x, at.y - 8, {
        frame: stage.state.mintTier,
        count: 16,
        power: 1,
        spread: 2.4,
      });
    };
    if (settings.reducedMotion) {
      touch();
    } else {
      const falling = scene.add
        .image(at.x, at.y - 90, `golden-age/${id}-stamp`)
        .setOrigin(0.5, 1)
        .setScale(1, 1.4)
        .setDepth(DEPTH.pins + 1);
      scene.tweens.add({
        targets: falling,
        y: at.y,
        duration: FALL_MS,
        ease: "Quad.easeIn",
        onComplete: () => {
          falling.destroy();
          touch();
        },
      });
    }
    scene.time.delayedCall(PLAQUE_MS, () =>
      plaque.show(thing, settings.reducedMotion, ({ x, y }) => {
        audio.play("bankruptcy/stamp", 0.6);
        juice.shake(0.4);
        juice.ring(x, y, 60, PALETTE.red);
      }),
    );
  };

  const buy = (id: string): boolean => {
    if (!stage.act((state) => name(state, id))) {
      return false;
    }
    audio.duck(2600);
    audio.speak(id === "gulf" ? "golden-age/gulf" : "golden-age/named");
    juice.flash(0xff_f2_b0, 0.6, 260);
    trump.cheer(1600);
    mount(id);
    return true;
  };

  DEALS.forEach(({ id, name: title, state: place }, i) => {
    const button = shop.add({
      list: "build",
      order: ORDER + i / DEALS.length,
      icon: `golden-age/${id}`,
      smallIcon: `golden-age/${id}`,
      buy: () => buy(id),
      face(state) {
        const { won, crew } = goldenAge.of(state);
        if (won !== null || !offers(state).some((offer) => offer.id === id)) {
          return null;
        }
        const waiting = crew > 0;
        const pays = place ? `GILDS ${place.toUpperCase()}` : `+${tightRate(takings(state, id))}`;
        return {
          title,
          price: shortMoney(price(id)),
          detail: waiting ? "HANGING LETTERS" : pays,
          progress: waiting ? 1 - crew / CREW_SECONDS : state.cash / price(id),
          ready: !waiting && canAfford(state, price(id)),
          frame: 0,
        };
      },
      tips: { detail: () => offerTip(stage.state, id) },
    });
    buttons.set(id, button);
    tips.add({
      bounds: () => {
        const at = landed.get(id);
        return at ? { x: at.x - 9, y: at.y - 17, width: 18, height: 16 } : null;
      },
      tip: () => stampTip(id),
      clickToAsk: true,
    });
  });

  restore();
  brand.show(gildedShare(stage.state.gilded), false);
  let greeting = goldenAge.of(stage.state).named.length === 0;
  const began = stage.state.eraStarts.at(-1) ?? 0;

  /** Runs once there is somebody to watch it. */
  const conclude = (deltaMs: number): void => {
    const { won, seen } = goldenAge.of(stage.state);
    if (won === null || !stage.started) {
      return;
    }
    if (bankruptcy.of(stage.state).filing) {
      ending?.destroy();
      ending = null;
      return;
    }
    sinceWon += deltaMs;
    if (!ending && (seen || sinceWon >= SAVOUR_MS)) {
      ending = new Ending(
        stage,
        () => stage.act(watched),
        () => stage.act(declare),
      );
      if (seen) {
        ending.settle();
      } else {
        ending.play();
      }
    }
    ending?.update(deltaMs);
  };

  return {
    place(layout) {
      restore();
      plaque.place(layout.map);
      brand.place(layout);
      ending?.place();
    },

    update(deltaMs, before) {
      const { state } = stage;
      if (greeting && state.seconds > began + 0.5) {
        greeting = false;
        stage.banner.show(
          "PUT YOUR NAME ON IT",
          "FIFTEEN STATES LEFT. EVERY ONE OF THESE IS REAL.",
          { fresh: Infinity },
        );
      }
      if (state.gilded !== before.gilded) {
        brand.show(gildedShare(state.gilded), true);
      }
      if (state.mintTier > before.mintTier) {
        audio.play("golden-age/strike", 0.8);
        juice.words(stage.till.x, stage.till.y + 40, `YOUR FACE: ${factor(OWN_FACE)}`, {
          font: "label",
          tint: PALETTE.gold,
          ms: 2200,
          rise: -10,
        });
      }
      const hint = hinted ? null : leftover(state);
      if (hint) {
        hinted = true;
        scene.time.delayedCall(7000, () => stage.banner.show("ALMOST ALL OF IT", hint));
      }
      conclude(deltaMs);
    },

    covers: () => goldenAge.of(stage.state).won !== null,

    key(key, repeat) {
      const { won } = goldenAge.of(stage.state);
      if (won === null || repeat || !ending) {
        return false;
      }
      if (key === "enter") {
        ending.confirm();
      } else if (key === " ") {
        ending.skip();
      }
      return true;
    },
  };
};

export default view;
