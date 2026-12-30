import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import { spokenOn } from "../works/spoken.ts";
import { billOf, isAsleep } from "../../economy/economy.ts";
import { tightMoney } from "../../economy/format.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";
import type { MakeView } from "../../stage/stage.ts";
import { tributeOf } from "./facts.ts";
import { take } from "./model.ts";
import { isCrowned } from "./room.ts";
import { secondTerm } from "./slot.ts";

const art = (name: string): string => `second-term/${name}`;
const KEY = "e";
/** Room around it for a finger. */
const REACH = 8;
const LEAST = 50;
/** How long it stays after he has taken it, to be looked at. */
const STAYS_MS = 1500;
const GOES_MS = 900;
/** How far along the airplane its doors are. */
const DOORS = [58, 119, 361];

/** As far as his face reaches where he stands beside the map. Nothing stops in front of it. */
const FACE = 172;

interface Where {
  width: number;
  map: Rect;
  /** He stands beside the map, and not under it as on a phone. */
  beside: boolean;
  shop: Rect;
}

/** How far under a gift the middle of its name plate is. */
const PLATE = 10;
/** Whoever is over the shop walks behind it. */
const BEHIND = DEPTH.shop - 0.5;
/** Nobody can take anything while he is asleep, so it waits in the dark with the rest. */
const IN_THE_DARK = DEPTH.shop + 1;

/** The middle of the map, or as near to it as something this wide may stand. */
const middleOf = ({ map, beside }: Where, half: number): number =>
  Math.max(map.x + map.width / 2, beside ? FACE + half : 0);

/** Somebody or something on its way across the room, with a gift. */
interface Bearer {
  root: Phaser.GameObjects.Container;
  /** The gift itself, which stays when the rest goes. */
  gift: Phaser.GameObjects.Image | null;
  size: { width: number; height: number };
  /** How far it ever reaches over and under its middle, if that is not half its height. */
  reach?: { up: number; down: number };
  /** Far too big for the room, so it hangs over the shop as well. */
  overhangs?: boolean;
  /** What it is, on a plate under it, until he has it. */
  label?: Phaser.GameObjects.Container;
  /** Where it is, given how far through its time it is. */
  at: (progress: number, where: Where) => Point;
  /** Every frame, for what moves about it. */
  move?: (progress: number, seconds: number) => void;
  /** What happens when he takes it. */
  taken: () => void;
  /** Where it goes once he has it. */
  leaves: "left" | "right" | "up";
  /** Where on it he has pressed, from its middle. Missing for a key. */
  aim?: (x: number) => void;
  /** One of several checks is his. */
  check?: () => Point;
  /** Where it is when nothing on the screen may move. */
  still?: (where: Where) => Point;
  away?: () => void;
}

const ease = (share: number): number => 1 - (1 - Math.min(1, Math.max(0, share))) ** 3;
const mix = (from: number, to: number, share: number): number => from + (to - from) * share;

/** Walks in, stands there holding it out, and walks on if nobody takes it. Nobody walks past his face: beside him they come and go on the right. */
const visit =
  (from: -1 | 1, half: number) =>
  (progress: number, where: Where): Point => {
    const { width, map, beside } = where;
    const right = width + half;
    const near = from === -1 && !beside ? -half : right;
    const far = from === 1 && !beside ? -half : right;
    const middle = middleOf(where, half);
    const x =
      progress < 0.3
        ? mix(near, middle, ease(progress / 0.3))
        : progress < 0.75
          ? middle
          : mix(middle, far, ((progress - 0.75) / 0.25) ** 2);
    return { x, y: map.y + map.height * 0.46 };
  };

/** What gives his second term away: gifts that cross the room, and what the judges and the states do. */
const view: MakeView = (stage) => {
  const { scene, audio, juice, settings } = stage;
  const calm = (): boolean => settings.reducedMotion;
  let where: Where | null = null;
  const beside = (): boolean => where?.beside ?? false;
  let bearer: Bearer | null = null;
  /** The crown is on its way to his head. */
  let crowning = false;
  let id = "";
  let turn = 0;
  let last: Point = { x: 0, y: 0 };
  let told = secondTerm.of(stage.state).told;

  const image = (x: number, y: number, name: string): Phaser.GameObjects.Image =>
    scene.add.image(x, y, art(name));

  /** Far too big for the room, and its shadow is there first. */
  const jet = (): Bearer => {
    const shadow = scene.add
      .rectangle(0, 0, scene.scale.width + 40, scene.scale.height + 40, 0x05_03_12)
      .setOrigin(0)
      .setPosition(-20, -20)
      .setDepth(DEPTH.shop + 0.3)
      .setAlpha(0);
    const plane = image(0, 0, "jet");
    const { width, height } = plane;
    const carpet = scene.add.graphics();
    const root = scene.add.container(0, 0, [carpet, plane]);
    return {
      root,
      gift: null,
      size: { width, height },
      overhangs: true,
      leaves: beside() ? "up" : "left",
      // Beside him it stops short of his face, and takes off again.
      at(progress, { width: room, map, beside: stops }) {
        const from = room + width / 2 + 30;
        const y = map.y + map.height * 0.42;
        if (!stops) {
          return { x: mix(from, -width / 2 - 30, progress), y };
        }
        const up = Math.max(0, (progress - 0.8) / 0.2) ** 2;
        const x = mix(from, Math.max(map.x, FACE) + width / 2, ease(progress / 0.4));
        return { x, y: mix(y, -height, up) };
      },
      still: ({ map, beside: stops }) => ({
        x: stops ? Math.max(map.x, FACE) + width / 2 : map.x + map.width / 2,
        y: map.y + map.height * 0.42,
      }),
      move(progress) {
        shadow.setAlpha(0.42 * Math.min(1, Math.sin(Math.min(1, progress) * Math.PI) * 1.6));
        plane.setY(Math.sin(progress * 60) * 0.8);
      },
      taken() {
        plane.setTexture(art("jet-gold"));
        // The nearest of its doors to the middle of the screen.
        const middle = scene.scale.width / 2 - root.x;
        const door = DOORS.map((x) => ({ x: x - width / 2, y: 12 })).reduce((near, next) =>
          Math.abs(next.x - middle) < Math.abs(near.x - middle) ? next : near,
        );
        const roll = { long: 0 };
        scene.tweens.add({
          targets: roll,
          long: 1,
          duration: calm() ? 0 : 620,
          ease: "Quad.easeOut",
          onUpdate: () => {
            if (!carpet.active) {
              return;
            }
            const down = roll.long * (height / 2 + 14);
            carpet.clear();
            carpet.fillStyle(0x6a_08_12).fillRect(door.x - 9, door.y, 20, down);
            carpet.fillStyle(0xc4_14_1f).fillRect(door.x - 7, door.y, 16, down);
            carpet.fillStyle(PALETTE.gold).fillRect(door.x - 7, door.y, 2, down);
            carpet.fillStyle(PALETTE.gold).fillRect(door.x + 7, door.y, 2, down);
            carpet.fillStyle(0x8a_0a_18).fillRect(door.x - 10, door.y + down - 3, 22, 6);
          },
        });
        root.bringToTop(carpet);
        audio.play("whoosh", 0.7, 0.6);
        audio.play("crowd-cheer", 0.4);
        juice.shake(0.7);
        juice.flash(0xff_f2_b0, 0.45, 500);
      },
      away: () => shadow.destroy(),
    };
  };

  /** She has it with her in its frame, and it is nearly as big as she is. */
  const nobel = (): Bearer => {
    const her = image(-20, 0, "machado");
    const gift = image(24, 10, "nobel-gift");
    return {
      root: scene.add.container(0, 0, [her, gift]),
      gift,
      size: { width: 104, height: her.height },
      leaves: beside() ? "right" : "left",
      at: visit(-1, 60),
      taken() {
        audio.play("visitors/choir", 0.55);
        juice.ring(last.x, last.y, 90, PALETTE.gold);
      },
    };
  };

  /** It is so heavy that it comes on wheels. */
  const goldBar = (): Bearer => {
    const him = image(42, 0, "banker");
    const load = image(-24, 18, "trolley");
    return {
      root: scene.add.container(0, 0, [him, load]),
      gift: load,
      size: { width: 150, height: him.height },
      leaves: "right",
      at: visit(1, 80),
      move: (progress, seconds) => {
        const rolls = progress < 0.3 || progress > 0.75;
        him.setAngle(rolls ? Math.sin(seconds * 9) * 2.5 : 0);
        load.setY(18 + (rolls ? Math.abs(Math.sin(seconds * 14)) * -1 : 0));
      },
      taken() {
        audio.play("build-thud", 0.9, 0.7);
        audio.play("visitors/orb", 0.5);
        juice.hitPause(120);
        juice.shake(0.8);
        juice.ring(last.x - 24, last.y + 30, 80, PALETTE.gold);
        juice.words(last.x, last.y + 84, "39% IS NOW 15%", {
          font: "title",
          tint: PALETTE.gold,
          ms: 2200,
          rise: 4,
        });
      },
    };
  };

  /** It comes under glass, and goes on his head. */
  const crown = (): Bearer => {
    const him = image(-38, 0, "lee");
    const glass = image(34, 14, "crown-case");
    return {
      root: scene.add.container(0, 0, [him, glass]),
      gift: null,
      size: { width: 146, height: him.height },
      leaves: beside() ? "right" : "left",
      at: visit(-1, 80),
      move(progress) {
        const bow = Math.max(0, Math.sin(((progress - 0.3) / 0.14) * Math.PI));
        him.setAngle(progress > 0.3 && progress < 0.44 ? bow * 9 : 0);
      },
      taken() {
        audio.play("visitors/orb", 0.6);
        glass.setVisible(false);
        const { hair } = stage.trump;
        const flying = image(last.x + 34, last.y + 14, "crown").setDepth(DEPTH.shout - 1.4);
        crowning = true;
        scene.tweens.add({
          targets: flying,
          x: hair.x,
          y: { value: hair.y - 10, ease: "Back.easeIn" },
          duration: calm() ? 0 : 750,
          onComplete() {
            flying.destroy();
            crowning = false;
            audio.play("coin-land", 0.9, 0.7);
            juice.ring(hair.x, hair.y, 70, PALETTE.gold);
          },
        });
      },
    };
  };

  /** He cannot wait to hand it over. */
  const fifa = (): Bearer => {
    const him = image(0, 0, "infantino").setFlipX(beside());
    const cup = image(beside() ? -50 : 50, 10, "trophy");
    let x = 0;
    return {
      root: scene.add.container(0, 0, [him, cup]),
      gift: cup,
      size: { width: 140, height: 116 },
      reach: { up: 58, down: 58 },
      leaves: "right",
      at(progress, room) {
        const to = middleOf(room, 78);
        const near = room.beside ? room.width + 80 : -80;
        const far = room.width + 80;
        x =
          progress < 0.35
            ? mix(near, to, progress / 0.35)
            : progress < 0.8
              ? to
              : mix(to, far, (progress - 0.8) / 0.2);
        return { x, y: room.map.y + room.map.height * 0.46 };
      },
      move(progress, seconds) {
        const back = progress > 0.8;
        him.setFlipX(beside() && !back);
        cup.setX(beside() && !back ? -50 : 50);
        // He jogs on the spot while he waits.
        him.setY(-Math.abs(Math.sin(seconds * 11)) * 7);
      },
      taken() {
        him.setFlipX(false);
        audio.play("crowd-cheer", 0.45);
        juice.burst(last.x, last.y - 20, {
          frame: 0,
          count: 26,
          power: 1.1,
          spread: 2,
          target: stage.till,
        });
        juice.ring(last.x, last.y, 90, PALETTE.gold);
      },
    };
  };

  /** Out of a plain white box, very carefully. */
  const apple = (): Bearer => {
    const him = image(-26, 0, "cook");
    const glass = image(30, 6, "plaque").setVisible(false);
    let out = false;
    const open = (share: number): void => {
      if (share > 0 && !out) {
        out = true;
        audio.play("visitors/orb", 0.35, 1.5);
      }
      glass
        .setVisible(share > 0)
        .setScale(0.4 + share * 0.6)
        .setPosition(mix(-6, 30, share), mix(-6, 6, share));
    };
    return {
      root: scene.add.container(0, 0, [him, glass]),
      gift: glass,
      size: { width: 112, height: him.height },
      leaves: beside() ? "right" : "left",
      at: visit(-1, 62),
      move(progress, seconds) {
        // Tiny steps, so that nothing breaks.
        const walks = progress < 0.3 || progress > 0.75;
        him.setY(walks ? -Math.abs(Math.sin(seconds * 13)) * 1.5 : 0);
        open(calm() ? 1 : ease((progress - 0.34) / 0.14));
      },
      taken() {
        open(1);
        audio.play("coin-land", 0.9, 0.6);
        juice.ring(last.x + 30, last.y, 70, PALETTE.gold);
      },
    };
  };

  /** It rolls itself out, and he comes along the edge of it. If nobody takes it, he goes out over the face on it. */
  const rug = (): Bearer => {
    const woven = image(0, 42, "rug");
    const { width, height } = woven;
    const roll = scene.add.rectangle(0, 42, 9, 60, 0x7a_10_1c).setStrokeStyle(2, PALETTE.goldDark);
    const him = image(0, -34, "aliyev").setFlipX(true);
    const lie = (share: number): void => {
      const seen = Math.round(width * share);
      woven.setScale(1, 0.6).setCrop(width - seen, 0, seen, height);
      roll.setVisible(share < 1).setX(width / 2 - seen);
    };
    lie(0);
    return {
      root: scene.add.container(0, 0, [woven, roll, him]),
      gift: woven,
      size: { width: width + 8, height: 150 },
      reach: { up: 94, down: 42 + height / 2 },
      leaves: "right",
      at: (_, room) => ({
        x: middleOf(room, width / 2 + 4),
        y: room.map.y + room.map.height * 0.46,
      }),
      move(progress, seconds) {
        if (calm()) {
          lie(1);
          return;
        }
        const goes = Math.max(0, (progress - 0.78) / 0.22);
        const enters = ease((progress - 0.08) / 0.3);
        const off = (where?.width ?? 0) - last.x + 50;
        lie(Math.min(ease(progress / 0.2), 1 - Math.max(0, goes - 0.8) * 5));
        const walks = goes > 0 || (progress > 0.08 && enters < 0.98);
        him
          .setFlipX(goes === 0)
          .setX(goes > 0 ? mix(-38, off, goes) : mix(off, -38, enters))
          .setY(mix(-34, -12, Math.min(1, goes * 4)) + (walks ? Math.sin(seconds * 12) : 0));
      },
      taken() {
        lie(1);
        him.setFlipX(false);
        woven.setScale(1);
        audio.play("whoosh", 0.7, 1.2);
        audio.play("build-thud", 0.5);
      },
    };
  };

  /** Five in single file, looking at the floor, each under a check as big as a door. */
  const checks = (): Bearer => {
    const paying = tributeOf("checks").checks ?? [];
    const width = where?.width ?? 0;
    const room = beside() ? (where?.shop.x ?? width) - FACE - 6 : calm() ? width : Infinity;
    const apart = Math.min(88, room / paying.length);
    // Where they stand close together, every other check is held higher.
    const high = apart < 84 ? 34 : 0;
    const full = apart * paying.length;
    const line = paying.map(({ who, sum }, i) => {
      const suit = image(0, 22, "suit");
      const paper = scene.add.container(4, -48 - (i % 2) * high, [
        image(0, 0, "check"),
        scene.add.bitmapText(0, -11, "label-plain", who).setOrigin(0.5).setTint(PALETTE.ink),
        scene.add.bitmapText(0, 3, "label-plain", sum).setOrigin(0.5).setTint(PALETTE.forest),
      ]);
      const man = scene.add.container((i + 0.5) * apart - full / 2, 0, [suit, paper]);
      return { man, suit, paper, paid: secondTerm.of(stage.state).checks > i };
    });
    line.forEach(({ paper, paid }) => paper.setVisible(!paid));
    let aimed = -1;
    const turnRound = (): void => line.forEach(({ suit }) => suit.setFlipX(true));
    return {
      // The first in the line stands in front of the others.
      root: scene.add.container(0, 0, line.map(({ man }) => man).toReversed()),
      gift: null,
      size: { width: full, height: 156 },
      reach: { up: 74 + high, down: 78 },
      leaves: beside() ? "right" : "left",
      at(progress, { width: screen, map, beside: stops }) {
        const y = map.y + map.height * 0.5;
        const from = screen + full / 2;
        const to = FACE + full / 2;
        if (!stops) {
          return { x: mix(from, -full / 2, progress), y };
        }
        const x =
          progress < 0.4
            ? mix(from, to, progress / 0.4)
            : progress < 0.75
              ? to
              : mix(to, from, (progress - 0.75) / 0.25);
        return { x, y };
      },
      move(progress, seconds) {
        const stands = beside() && progress > 0.4 && progress < 0.75;
        if (beside() && progress >= 0.75) {
          turnRound();
        }
        line.forEach(({ man }, i) =>
          man.setY(stands || calm() ? 0 : -Math.abs(Math.sin(seconds * 5 + i)) * 2),
        );
      },
      aim(x) {
        aimed = line.findIndex(({ man, paid }) => !paid && Math.abs(man.x - x) <= apart / 2);
      },
      check() {
        const inSight = ({ man, paid }: (typeof line)[number]): boolean =>
          !paid && last.x + man.x > 0 && last.x + man.x < width;
        const one = line[aimed] ?? line.find(inSight) ?? line.find(({ paid }) => !paid);
        aimed = -1;
        if (!one) {
          return last;
        }
        one.paid = true;
        one.paper.setVisible(false);
        return { x: last.x + one.man.x, y: last.y + one.paper.y };
      },
      taken() {
        if (beside()) {
          turnRound();
        }
      },
    };
  };

  const BEARERS = new Map([
    ["checks", checks],
    ["crown", crown],
    ["fifa", fifa],
    ["apple", apple],
    ["rug", rug],
    ["jet", jet],
    ["nobel", nobel],
    ["gold-bar", goldBar],
  ]);

  /** As near to where it wants to be as it can go without covering his money, or the shop under the map. */
  const clear = ({ size, reach }: Bearer, y: number): number => {
    const { map, shop, beside: walled } = where!;
    const { up, down } = reach ?? { up: size.height / 2 + 2, down: size.height / 2 };
    const foot = Math.max(down, size.height / 2 + PLATE + 8);
    return Math.max(walled ? up + 4 : map.y + up, walled ? y : Math.min(y, shop.y - foot));
  };

  const leave = ({ root, away }: Bearer): void => {
    away?.();
    root.destroy();
  };

  const press = (): void => {
    if (bearer && !stage.act(take)) {
      audio.play("denied", 0.4);
    }
  };

  const welcome = (next: string): void => {
    id = next;
    turn = 0;
    const made = BEARERS.get(next)!();
    const { name } = tributeOf(next);
    const { width, height } = made.size;
    const label = scene.add
      .bitmapText(0, height / 2 + PLATE, "label", name.toUpperCase())
      .setOrigin(0.5)
      .setTint(PALETTE.gold);
    const plate = scene.add
      .rectangle(0, height / 2 + PLATE, label.width + 10, 13, PALETTE.velvet)
      .setStrokeStyle(1, PALETTE.goldDark);
    const zone = scene.add
      .zone(0, 0, Math.max(LEAST, width + REACH), Math.max(LEAST, height + REACH))
      .setInteractive({ useHandCursor: true })
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        stage.tips.take(pointer);
        made.aim?.(pointer.x - made.root.x);
        press();
      });
    made.label = scene.add.container(0, 0, [plate, label]).setSize(plate.width, plate.height);
    made.root.add([made.label, zone]).setDepth(DEPTH.crossing);
    bearer = made;
    audio.play("visitors/arrive", 0.5);
    if (next === "jet") {
      audio.play("whoosh", 0.8, 0.45);
    }
  };

  /** He has it. Whoever brought it goes, and the gift goes up on the wall. */
  const conclude = (which: string, money: number): void => {
    const done = bearer;
    bearer = null;
    if (!done) {
      return;
    }
    done.taken();
    done.label?.setVisible(false);
    // What it brought him is printed in front of it.
    done.root.setDepth(DEPTH.shout - 1.5);
    // What it says about it goes over the shoes of whoever brought it, so that his face is seen.
    const over = id === "jet" ? 0 : done.size.height / 2;
    stage.crossed = {
      x: Math.min(scene.scale.width - 40, Math.max(40, last.x)),
      y: last.y + over,
    };
    const line = spokenOn(`tribute/${which}`);
    if (line) {
      audio.speak(line);
    }
    audio.play("visitors/catch", 0.5);
    stage.trump.cheer(1800);
    if (money > 0 && !done.check) {
      pay(last, money, 34);
    }
    const { root, gift, leaves } = done;
    if (gift) {
      root.remove(gift);
      gift.setPosition(root.x + gift.x, root.y + gift.y).setDepth(DEPTH.shout - 1.4);
      // On a phone the wall is behind the money counter, so it goes no higher than the map.
      const wall = beside() ? { y: -gift.height, scale: 0.6 } : { y: where!.map.y + 12, scale: 0 };
      scene.tweens.add({
        targets: gift,
        ...wall,
        delay: calm() ? 0 : 500,
        duration: 700,
        ease: "Back.easeIn",
        onComplete: () => gift.destroy(),
      });
    }
    scene.tweens.add({
      targets: root,
      ...(leaves === "up"
        ? { y: -done.size.height }
        : { x: leaves === "left" ? -done.size.width : scene.scale.width + done.size.width }),
      delay: STAYS_MS,
      duration: GOES_MS,
      ease: "Quad.easeIn",
      onStart: () => root.setDepth(done.overhangs ? root.depth : BEHIND),
      onComplete: () => leave(done),
    });
  };

  /** The whole of it, out of somebody's hands and into the bank. */
  const pay = ({ x, y }: Point, money: number, count: number): void => {
    juice.burst(x, y, {
      frame: billOf(stage.state),
      count,
      power: 1.3,
      spread: 2,
      target: stage.till,
    });
    const { map } = where!;
    juice.words(x, Math.max(y - 40, map.y + 32), `+${tightMoney(money)}`, {
      tint: PALETTE.green,
      ms: 2200,
      rise: 24,
    });
  };

  return {
    place({ map, shop, ticker, trump }) {
      where = { map, shop, width: ticker.width, beside: trump.y < map.y + map.height };
    },

    key(key, repeat) {
      if (!bearer || key !== KEY || repeat) {
        return false;
      }
      press();
      return true;
    },

    update(deltaMs) {
      const { now, left, news } = secondTerm.of(stage.state);
      for (const { n, what, id: which, money } of news) {
        if (n <= told) {
          continue;
        }
        told = n;
        if (what === "taken") {
          conclude(which, money);
        } else if (what === "check" && bearer?.check) {
          pay(bearer.check(), money, 14);
          audio.play("buy-property", 0.7);
        } else if (what === "missed") {
          audio.play("visitors/miss", 0.4);
        } else if (what === "blocked") {
          audio.play("works/gavel", 0.9);
          juice.shake(0.6);
        } else if (what === "over") {
          audio.play("works/gavel", 0.6);
        }
      }
      stage.trump.wear(isCrowned(stage.state) && !crowning ? art("crown") : null);
      if (bearer && now !== id) {
        leave(bearer);
        bearer = null;
      }
      if (now !== null && !bearer) {
        welcome(now);
      }
      if (now === null || !bearer || !where) {
        return;
      }
      turn += deltaMs / 1000;
      const progress = 1 - left / tributeOf(now).seconds;
      const { x, y } = calm()
        ? (bearer.still?.(where) ?? {
            x: middleOf(where, bearer.size.width / 2),
            y: where.map.y + where.map.height * 0.46,
          })
        : bearer.at(progress, where);
      last = { x: Math.round(x), y: Math.round(clear(bearer, y)) };
      bearer.root.setPosition(last.x, last.y);
      const { root, size, label, overhangs = false } = bearer;
      const { shop, width, beside: walled } = where;
      const front = isAsleep(stage.state) ? IN_THE_DARK : DEPTH.crossing;
      root.setDepth(walled && !overhangs && last.x + size.width / 2 > shop.x ? BEHIND : front);
      if (label) {
        const half = label.width / 2 + 3;
        const right = walled ? shop.x : width;
        label.setX(Math.min(right - half, Math.max(half, last.x)) - last.x);
      }
      bearer.move?.(progress, turn);
    },
  };
};

export default view;
