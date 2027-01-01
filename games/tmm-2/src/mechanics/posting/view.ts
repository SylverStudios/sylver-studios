import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import { works } from "../works/model.ts";
import { billOf, isAsleep, rates } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { shortMoney, tightMoney } from "../../economy/format.ts";
import { centerOf, dockButton } from "../../layout.ts";
import type { Layout, Rect } from "../../layout.ts";
import type { MakeView } from "../../stage/stage.ts";
import { Card, STAY_MS } from "./card.ts";
import type { Brand } from "./card.ts";
import { Glow } from "./glow.ts";
import {
  frenzy,
  FULL,
  goal,
  isBanned,
  isNight,
  isReady,
  marks,
  nextPost,
  onTruthSocial,
  post,
  posting,
} from "./model.ts";
import { isHeld } from "../../economy/mechanics.ts";
import { reached } from "../../economy/eras.ts";
import { Phone } from "./phone.ts";
import type { Face } from "./phone.ts";
import { phoneSpot } from "./spot.ts";
import { clockTime, phoneTip } from "./words.ts";

const TWITTER: Brand = { name: "TWITTER", color: 0x1d_9b_f0 };
const TRUTH: Brand = { name: "TRUTH SOCIAL", color: 0x7a_4d_ff };
const KEY = "p";
const LIKE_MS = 130;
/** A frenzy that loses more seconds than this in one frame was not watched. */
const LAPSE = 1;
/** While they count the votes he needs his map. */
const GLANCE_MS = 2200;
/** The least a finger can hit, in the pixels of the screen it is on. */
const FINGER = 44;

const hour = (): number => new Date().getHours();

const view: MakeView = (stage) => {
  const { scene, audio, juice, settings, trump, floor } = stage;
  const calm = (): boolean => settings.reducedMotion;
  const brand = (): Brand => (onTruthSocial(stage.state) ? TRUTH : TWITTER);
  const card = new Card(scene);
  const phone = new Phone(scene, calm);
  const glow = new Glow(scene, calm);
  let sinceLike = 0;
  /** What the frenzy has brought in on top of the usual. Null if it was not seen from the start. */
  let made: number | null = null;
  let foot = 0;
  let face: Face | null = null;
  audio.layer("frenzy", 0);

  stage.tips.add({
    bounds: () => (reached(stage.look, "apprentice") ? phone.bounds : null),
    tip: () => phoneTip(stage.state, hour()),
    press: true,
  });

  /** Under the counter, and clear of his phone and of the buttons. */
  const total = { x: 0, y: 0 };

  const send = (): void => {
    const { state } = stage;
    const now = new Date();
    const next = nextPost(state, now.getHours());
    const loud = marks(state);
    const before = rates(state).perSecond;
    if (!stage.act((current) => post(current, now.getHours()))) {
      audio.play("denied", 0.3);
      phone.tap(1);
      return;
    }
    const { color } = brand();
    const night = isNight(now.getHours());
    const more = rates(stage.state).perSecond - before;
    const pays = `+${shortMoney(more).toUpperCase()} A SECOND`;
    const counting = works.of(state).count !== null;
    made = 0;
    phone.jolt();
    glow.paint(color, foot);
    trump.shout(1500);
    const landing = {
      post: next,
      brand: brand(),
      pays: night ? `${clockTime(now.getHours(), now.getMinutes())}: DOUBLE. ${pays}` : pays,
      ms: counting ? GLANCE_MS : STAY_MS,
    };
    card.slam(landing, calm(), ({ x, y }) => {
      audio.duck(3500);
      audio.play("posting/slam", 1);
      audio.play("posting/frenzy", 0.55);
      juice.hitPause(130);
      juice.flash(color, 0.75, 360);
      juice.shake(0.8 + loud * 0.07);
      juice.ring(x, y, 190, color);
      juice.burst(x, y, {
        frame: billOf(state),
        count: 46,
        power: 1.6,
        spread: 3,
        behindHim: true,
      });
      const tweeted =
        stage.state.era === "apprentice" ? "posting/tweeted-early" : "posting/tweeted";
      const app = onTruthSocial(stage.state) ? "posting/truthed" : tweeted;
      scene.time.delayedCall(750, () => audio.speak(night ? "posting/at-night" : app));
    });
  };

  const finish = (before: GameState): void => {
    if (posting.of(before).left > LAPSE || made === null) {
      // It ended while he was away, and nobody saw what it brought.
      made = null;
      return;
    }
    audio.play("posting/over", 0.7);
    phone.jolt();
    juice.shake(0.2);
    juice.words(total.x, total.y, `POST MADE ${tightMoney(made)}`, {
      tint: PALETTE.green,
      rise: -14,
      ms: 2400,
    });
    made = null;
  };

  phone.zone.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
    const at = { x: pointer.worldX, y: pointer.worldY };
    stage.tips.tap(pointer, () => (isReady(stage.state) ? send() : stage.poke(at)));
  });

  /** Until it can be sent, only what looks like his phone is. After that it is at least a finger wide. */
  const reachOf = (ready: boolean): Rect => {
    const { x, y, width, height } = phone.bounds;
    const { canvas } = scene.game;
    const least = (FINGER * canvas.width) / Math.max(1, canvas.getBoundingClientRect().width);
    const wide = ready ? Math.max(width, Math.ceil(least)) : width;
    return { x, y, width: wide, height };
  };

  const faceOf = (state: GameState): Face => {
    const { typed } = posting.of(state);
    const progress = Math.min(1, typed / FULL);
    return {
      brand: brand(),
      text: nextPost(state, hour()).text,
      progress,
      count: { typed, goal: goal(state) },
      send: isReady(state) ? marks(state) : null,
      frenzy: frenzy(state) !== null,
      banned: isBanned(state),
      waits: isHeld(state),
      asleep: isAsleep(state),
      night: isNight(hour()),
    };
  };

  /** A letter more, and what that does to the phone. */
  const typing = (before: GameState): void => {
    const { state } = stage;
    const { typed } = posting.of(state);
    const was = posting.of(before).typed;
    if (typed <= was) {
      return;
    }
    const progress = Math.min(1, typed / FULL);
    audio.play("posting/type", 0.12 + progress * 0.3, 0.85 + progress * 0.5);
    phone.tap(progress);
    if ((was < FULL && typed >= FULL) || marks(state) > marks(before)) {
      audio.play("posting/ready", 0.5, 1 + marks(state) * 0.12);
      phone.jolt();
      const { x, y } = phone.middle;
      juice.ring(x, y, 60, brand().color);
    }
  };

  return {
    place(layout: Layout) {
      phone.place(phoneSpot(layout.trump, trump));
      foot = layout.ticker.y;
      const { map } = layout;
      const { reach } = trump;
      const top = map.y + 5;
      const under = reach.x + reach.width > map.x + 6 && reach.y < map.y + map.height;
      const bottom = under ? reach.y - 5 : map.y + map.height - 3;
      card.place(
        { x: map.x + 5, y: top, width: map.width - 10, height: bottom - top },
        centerOf(dockButton(layout.dock, "receipts")),
      );
      const { x, y, width } = phone.bounds;
      const beside = y < map.y;
      total.x = beside ? x + width + 70 : map.x + map.width / 2;
      total.y = beside ? y + 6 : map.y + 26;
      glow.paint(brand().color, foot);
    },

    dress(look) {
      phone.show(reached(look, "apprentice"));
      card.clear();
      face = null;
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
      const now = frenzy(state);
      card.update(deltaMs, { out: floor.taken, hush: stage.hush });
      stage.landed = card.bounds;
      typing(before);
      if (isBanned(before) && !isBanned(state)) {
        audio.play("posting/ready", 0.5);
        phone.jolt();
      }
      if (now && !isHeld(state)) {
        sinceLike += deltaMs;
        if (state.clicks > before.clicks || sinceLike > LIKE_MS) {
          glow.like({ x: phone.middle.x, y: phone.bounds.y + 30 }, brand().color);
          sinceLike = 0;
        }
      }
      if (made !== null && frenzy(before) && !isHeld(before)) {
        const { pays } = posting.of(before);
        made += Math.max(0, state.lifetimeEarned - before.lifetimeEarned) * (1 - 1 / pays);
      }
      if (!now && frenzy(before)) {
        finish(before);
      }
      glow.update(deltaMs, now !== null);
      audio.layer("frenzy", now ? 1 : 0);
      // Behind the curtain it is still what it was before.
      if (stage.look === state.era || !face) {
        face = faceOf(state);
      }
      const area = reachOf(face.send !== null);
      phone.zone.setPosition(area.x, area.y).setSize(area.width, area.height);
      phone.update(deltaMs, face);
    },
  };
};

export default view;
