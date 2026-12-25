import { PALETTE } from "../../art/art.ts";
import { tightMoney } from "../../economy/format.ts";
import type { MakeView } from "../../stage/stage.ts";
import { Card } from "./card.ts";
import type { Brand } from "./card.ts";
import { Glow } from "./glow.ts";
import {
  FRENZY,
  frenzy,
  FULL,
  isNight,
  isReady,
  marks,
  nextPost,
  onTruthSocial,
  post,
  posting,
} from "./model.ts";
import { Phone } from "./phone.ts";
import { clockTime, phoneTip } from "./words.ts";

const TWITTER: Brand = { name: "TWITTER", colour: 0x1d_9b_f0 };
const TRUTH: Brand = { name: "TRUTH SOCIAL", colour: 0x7a_4d_ff };
const KEY = "p";
const LIKE_MS = 130;

const hour = (): number => new Date().getHours();

const view: MakeView = (stage) => {
  const { scene, audio, juice, settings, trump } = stage;
  const calm = (): boolean => settings.reducedMotion;
  const brand = (): Brand => (onTruthSocial(stage.state) ? TRUTH : TWITTER);
  const card = new Card(scene, stage.floor);
  const phone = new Phone(scene, calm);
  const glow = new Glow(scene, calm);
  let sinceLike = 0;
  /** The most seconds this frenzy has had left. Somebody in the Cabinet may stretch it. */
  let longest = FRENZY.seconds;
  /** What he had made in his life when the frenzy began. */
  let earnedBefore = stage.state.lifetimeEarned;
  let middle = { x: 0, y: 0 };

  stage.tips.add(
    { bounds: () => phone.countBounds, tip: () => phoneTip(stage.state, hour()) },
    { bounds: () => phone.bounds, tip: () => phoneTip(stage.state, hour()), press: true },
  );

  const send = (): void => {
    const { state } = stage;
    const now = new Date();
    const next = nextPost(state, now.getHours());
    const loud = marks(state);
    if (!stage.act((current) => post(current, now.getHours()))) {
      if (!frenzy(state)) {
        const { x, y } = phone.bounds;
        audio.play("denied", 0.3);
        phone.tap(1);
        juice.words(x + 40, y + 20, `${FULL - posting.of(state).typed} LETTERS TO GO`, {
          font: "label",
          tint: PALETTE.red,
          rise: 16,
          ms: 1100,
        });
      }
      return;
    }
    const { colour } = brand();
    const bonus = isNight(now.getHours())
      ? `IT IS ${clockTime(now.getHours(), now.getMinutes())}. THIS ONE PAYS DOUBLE.`
      : null;
    earnedBefore = state.lifetimeEarned;
    phone.jolt();
    glow.paint(colour);
    trump.shout(1500);
    card.slam(next, brand(), bonus, calm(), (x, y) => {
      audio.duck(3500);
      audio.play("posting/slam", 1);
      audio.play("posting/frenzy", 0.55);
      juice.hitPause(130);
      juice.flash(colour, 0.75, 360);
      juice.shake(0.8 + loud * 0.07);
      juice.ring(x, y, 190, colour);
      juice.burst(x, y, { frame: state.mintTier, count: 46, power: 1.6, spread: 3 });
      juice.words(middle.x, middle.y, `EVERYTHING X${frenzy(stage.state)?.multiplier}!`, {
        tint: PALETTE.gold,
        scale: 1.2,
        ms: 1900,
        rise: 20,
      });
      const app = onTruthSocial(stage.state) ? "posting/truthed" : "posting/tweeted";
      scene.time.delayedCall(750, () => audio.speak(bonus ? "posting/at-night" : app));
    });
  };

  const finish = (): void => {
    const made = stage.state.lifetimeEarned - earnedBefore;
    audio.play("posting/over", 0.7);
    phone.jolt();
    juice.shake(0.2);
    juice.words(middle.x, middle.y, "FRENZY OVER", { font: "label", ms: 2600, rise: 14 });
    juice.words(middle.x, middle.y + 18, `IT MADE ${tightMoney(made)}`, {
      tint: PALETTE.green,
      ms: 2600,
      rise: 14,
    });
  };

  phone.zone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
    stage.tips.tap(pointer, send);
  });

  return {
    place(layout) {
      phone.place(layout.phone);
      card.place(layout.map);
      glow.paint(brand().colour);
      middle = {
        x: Math.max(74, layout.trump.x + layout.trump.width / 2),
        y: layout.trump.y + 30,
      };
    },

    key(key, repeat) {
      if (key !== KEY) {
        return false;
      }
      if (!repeat) {
        send();
      }
      return true;
    },

    update(deltaMs, before) {
      const { state } = stage;
      const { typed, posts } = posting.of(state);
      const was = posting.of(before).typed;
      const now = frenzy(state);
      const progress = Math.min(1, typed / FULL);
      if (typed > was) {
        audio.play("posting/type", 0.12 + progress * 0.3, 0.85 + progress * 0.5);
        phone.tap(progress);
        const louder = marks(state) > marks(before);
        if ((was < FULL && typed >= FULL) || louder) {
          audio.play("posting/ready", 0.5, 1 + marks(state) * 0.12);
          phone.jolt();
          const { x, y } = phone.bounds;
          juice.ring(x + 23, y + 50, 60, brand().colour);
          if (posts === 0 && !louder) {
            stage.banner.show("YOU HAVE A PHONE", "TAP IT, OR PRESS P. NOTHING CAN STOP YOU NOW.", {
              fresh: Infinity,
            });
          }
        }
      }
      longest = now ? Math.max(longest, now.secondsLeft) : FRENZY.seconds;
      if (now) {
        sinceLike += deltaMs;
        const { x, y } = phone.bounds;
        const from = { x: x + 20, y: y + 30 };
        const clicked = state.clicks > before.clicks;
        if (clicked || sinceLike > LIKE_MS) {
          glow.like(from, brand().colour);
          sinceLike = 0;
        }
      } else if (frenzy(before)) {
        finish();
      }
      glow.update(deltaMs, now !== null);
      audio.layer("frenzy", now ? 1 : 0);
      const night = isNight(hour());
      const { text } = nextPost(state, hour());
      phone.update(deltaMs, {
        brand: brand(),
        typed: text.slice(0, Math.ceil(progress * text.length)),
        letters: typed,
        full: FULL,
        send: isReady(state) ? { label: `POST${"!".repeat(marks(state))}` } : null,
        frenzy: now && {
          multiplier: now.multiplier,
          left: now.secondsLeft / longest,
          seconds: Math.ceil(now.secondsLeft),
        },
        night,
      });
    },
  };
};

export default view;
