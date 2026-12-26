import type Phaser from "phaser";
import { PALETTE } from "../../art/art.ts";
import { ALL_LINES } from "../../audio/voice.ts";
import { tightMoney } from "../../economy/format.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Point } from "../../juice/juice.ts";
import type { Rect } from "../../layout.ts";
import type { MakeView } from "../../stage/stage.ts";
import { tributeOf } from "./facts.ts";
import { take } from "./model.ts";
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
}

/** The middle of the map, or as near to it as something this wide may stand. */
const middleOf = ({ map, beside }: Where, half: number): number =>
  Math.max(map.x + map.width / 2, beside ? FACE + half : 0);

/** Somebody or something on its way across the room, with a gift. */
interface Bearer {
  root: Phaser.GameObjects.Container;
  /** The gift itself, which stays when the rest goes. */
  gift: Phaser.GameObjects.Image | null;
  size: { width: number; height: number };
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
        return { x: x - up * 40, y: mix(y, -height, up) };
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

  const BEARERS = new Map([
    ["jet", jet],
    ["nobel", nobel],
    ["gold-bar", goldBar],
  ]);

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
      .bitmapText(0, height / 2 + 10, "label", name.toUpperCase())
      .setOrigin(0.5)
      .setTint(PALETTE.gold);
    const plate = scene.add
      .rectangle(0, height / 2 + 10, label.width + 10, 13, PALETTE.velvet)
      .setStrokeStyle(1, PALETTE.goldDark);
    const zone = scene.add
      .zone(0, 0, Math.max(LEAST, width + REACH), Math.max(LEAST, height + REACH))
      .setInteractive({ useHandCursor: true })
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        stage.tips.take(pointer);
        press();
      });
    made.label = scene.add.container(0, 0, [plate, label]);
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
    stage.crossed = {
      x: Math.min(scene.scale.width - 40, Math.max(40, last.x)),
      y: last.y,
    };
    if (ALL_LINES.has(`second-term/${which}`)) {
      audio.speak(`second-term/${which}`);
    }
    audio.play("visitors/catch", 0.5);
    stage.trump.cheer(1800);
    if (money > 0) {
      juice.burst(last.x, last.y, {
        frame: stage.state.mintTier,
        count: 34,
        power: 1.3,
        spread: 2,
        target: stage.till,
      });
      juice.words(last.x, last.y - 40, `+${tightMoney(money)}`, {
        tint: PALETTE.green,
        ms: 2200,
        rise: 24,
      });
    }
    const { root, gift, leaves } = done;
    if (gift) {
      root.remove(gift);
      gift.setPosition(root.x + gift.x, root.y + gift.y).setDepth(DEPTH.shout - 1.4);
      scene.tweens.add({
        targets: gift,
        y: -gift.height,
        scale: 0.6,
        delay: calm() ? 0 : 500,
        duration: 700,
        ease: "Back.easeIn",
        onComplete: () => gift.destroy(),
      });
    }
    scene.tweens.add({
      targets: root,
      ...(leaves === "up"
        ? { x: root.x - 40, y: -done.size.height }
        : { x: leaves === "left" ? -done.size.width : scene.scale.width + done.size.width }),
      delay: STAYS_MS,
      duration: GOES_MS,
      ease: "Quad.easeIn",
      onComplete: () => leave(done),
    });
  };

  return {
    place({ map, ticker, trump }) {
      where = { map, width: ticker.width, beside: trump.y < map.y + map.height };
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
        } else if (what === "missed") {
          audio.play("visitors/miss", 0.4);
        } else if (what === "blocked") {
          audio.play("heat/gavel", 0.9);
          juice.shake(0.6);
        } else if (what === "over") {
          audio.play("heat/gavel", 0.6);
        }
      }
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
      last = { x: Math.round(x), y: Math.round(y) };
      bearer.root.setPosition(last.x, last.y);
      bearer.move?.(progress, turn);
    },
  };
};

export default view;
