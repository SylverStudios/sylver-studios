import type Phaser from "phaser";
import { PALETTE, PERSON_FRAMES, personSheet } from "../../art/art.ts";
import type { VoiceMoment } from "../../audio/voice.ts";
import { around, person } from "../../economy/cronies.ts";
import { cronyOf, isHere, wouldAdd } from "../../economy/economy.ts";
import type { GameState } from "../../economy/economy.ts";
import { eraIndex } from "../../economy/eras.ts";
import type { EraId } from "../../economy/eras.ts";
import { tightMoney } from "../../economy/format.ts";
import { DEPTH } from "../../juice/juice.ts";
import type { Layout, Rect } from "../../layout.ts";
import type { MakeView } from "../../stage/stage.ts";
import { perkOf } from "../../ui/lineup.ts";
import { between } from "../../ui/typography.ts";
import { works } from "../works/model.ts";

/** How long it is there, if nobody holds it, and how long after the purchase it comes. */
const STAYS_MS = 9000;
const AFTER_MS = 900;
/** It waits this long at most for him to finish what he is saying. */
const PATIENT_MS = 8000;
const WIDE = { upright: 292, wide: 236 };
const FACE = 76;
const PAD = 7;
/** The least of it there is room for the person in. */
const LEAST = 74;
const STRIP = { one: 15, two: 26 };
const LABEL = 14;
/** Clear of the sign over his cronies. */
const FOOT = 20;
const PAPER = 0xf6_ec_d2;
const INK = 0x2a_14_10;
const RED = 0xa8_12_1e;

/** Everybody who is around and has turned up, by id. */
const present = (state: GameState): ReadonlyArray<string> =>
  around(state.era)
    .filter((def) => isHere(state, def))
    .map(({ id }) => id);

/** Whoever is here now and was not, and has not worked for him in this era. */
export const arrivedSince = (
  before: ReadonlyArray<string>,
  state: GameState,
): ReadonlyArray<string> =>
  present(state).filter(
    (id) =>
      !before.includes(id) &&
      !state.working.includes(id) &&
      state.gone.every((each) => each.id !== id),
  );

export const labelFor = (id: string, now: EraId): string =>
  eraIndex(person(id).opens) < eraIndex(now) ? "LOOK WHO'S BACK!" : "LOOK WHO TURNED UP!";

/** What he says as they turn up: something about them if there is a recording of it, or else a general line. */
export const meetsOf = (id: string): VoiceMoment => person(id).meets ?? "cronies/turned-up";

/** What somebody would bring, in the row's own words, and what that comes to this minute. */
export function offerOf(state: GameState, id: string): readonly [what: string, much: string] {
  const def = person(id);
  const { job } = def;
  const hired = {
    ...state,
    working: [...state.working, id],
    cronies: { ...state.cronies, [id]: { ...cronyOf(state, id), served: 0, raises: 0 } },
  };
  const what = perkOf(hired, id).replace("\n", " ");
  if (job.kind === "cuts") {
    return [what, job.target === "all" ? "PROPERTY AND UPGRADES" : "PROPERTY"];
  }
  if (job.kind === "bursts") {
    return [what, "WHEN YOU FIRE OTHERS"];
  }
  const { perSecond, perClick } = wouldAdd(state, id);
  const target = job.kind === "boost" ? job.target : "all";
  return [
    job.kind === "withdraw" ? "CLICKS FOR YOU" : what,
    target === "click" ? `+${tightMoney(perClick)} A CLICK` : `+${tightMoney(perSecond)}/SEC`,
  ];
}

/** Introduces whoever turns up with something he has bought: a card over the map that stops nothing, needs no press and goes by itself. */
export const arrivals: MakeView = (stage) => {
  const { scene, audio, tips, settings, floor } = stage;
  let layout: Layout | null = null;
  let known = { era: stage.state.era, ids: present(stage.state) };
  let queue: ReadonlyArray<string> = [];
  let waitMs = 0;
  let patience = 0;
  let card: {
    id: string;
    root: Phaser.GameObjects.Container;
    bounds: Rect;
    leftMs: number;
    held: boolean;
  } | null = null;

  const close = (quickly = false): void => {
    if (!card) {
      return;
    }
    const { root } = card;
    card = null;
    stage.arrived = null;
    scene.tweens.killTweensOf(root);
    if (quickly || settings.reducedMotion) {
      root.destroy();
      return;
    }
    scene.tweens.add({
      targets: root,
      alpha: 0,
      y: root.y + 8,
      duration: 200,
      onComplete: () => root.destroy(),
    });
  };

  /** Prints the card. `leftMs` is for one that was already up. */
  const put = (id: string, leftMs = STAYS_MS): void => {
    if (!layout) {
      return;
    }
    const { cronies, croniesFrom: from } = layout;
    const def = person(id);
    const upright = scene.scale.width < scene.scale.height;
    const room = cronies.x + cronies.width - from;
    const width = Math.min(room - 4, upright ? WIDE.upright : WIDE.wide);
    const inner = width - FACE - PAD * 2;
    const print = (
      font: "title-plain" | "label-plain" | "label" | "body",
      words: string,
      tint: number,
    ) => scene.add.bitmapText(0, 0, font, words).setTint(tint);
    const name = print("title-plain", def.name.toUpperCase(), PALETTE.crimson);
    if (name.width > inner) {
      name.setFont("label-plain", 8);
    }
    const intro = print("body", def.intro?.text ?? "", INK).setMaxWidth(inner);
    const [what, much] = offerOf(stage.state, id);
    const job = print("label", what, PALETTE.gold).setOrigin(0, 0.5);
    const pays = print("label", much, PALETTE.green);
    const oneLine = job.width + pays.width + 14 <= inner + PAD;
    const strip = oneLine ? STRIP.one : STRIP.two;
    const title = name.font === "title-plain" ? "title-plain" : "label-plain";
    const top = Math.ceil(8 + name.height) + between("tied", title, "body");
    const end = Math.ceil(top + intro.height) + between("paragraph", "body", "body");
    const height = Math.max(LEAST, end + strip);
    const label = print("label", labelFor(id, stage.state.era), 0xff_ff_ff).setOrigin(0.5);
    const half = LABEL / 2;
    const x = Math.round(from + (room - width) / 2);
    const y = Math.round(cronies.y - FOOT - height);
    const box = (at: Rect, fill: number, rim?: number) => {
      const drawn = scene.add.rectangle(at.x, at.y, at.width, at.height, fill).setOrigin(0);
      return rim === undefined ? drawn : drawn.setStrokeStyle(1, rim);
    };
    const glow = scene.add.graphics();
    for (const [size, alpha] of [
      [36, 0.16],
      [29, 0.2],
      [21, 0.24],
    ] as const) {
      glow.fillStyle(PALETTE.gold, alpha).fillCircle(FACE / 2, height - 40, size);
    }
    const face = scene.add
      .sprite(FACE / 2, height - 1, personSheet(id), PERSON_FRAMES.act[1])
      .setOrigin(0.5, 1);
    const text = FACE + PAD;
    const foot = height - strip - 1;
    name.setPosition(text, 8);
    intro.setPosition(text, top);
    job.setPosition(text, foot + 8);
    pays
      .setOrigin(oneLine ? 1 : 0, 0.5)
      .setPosition(oneLine ? width - PAD : text, foot + (oneLine ? 8 : 19));
    label.setPosition(width / 2, 0);
    const wide = label.width + 14;
    const zone = scene.add
      .zone(0, -half, width, height + half)
      .setOrigin(0)
      .setInteractive({ useHandCursor: true })
      .on("pointerdown", (pointer: Phaser.Input.Pointer) => {
        tips.take(pointer);
        audio.play("ui-press", 0.4, 0.85);
        close();
      });
    const root = scene.add
      .container(x, y, [
        box({ x: 3, y: 4, width, height }, 0).setAlpha(0.4),
        box({ x: 0, y: 0, width, height }, PAPER, PALETTE.gold),
        box({ x: 1, y: 1, width: FACE - 1, height: height - 2 }, PALETTE.velvet),
        glow,
        face,
        box({ x: FACE, y: 1, width: 1, height: height - 2 }, PALETTE.gold),
        box({ x: FACE + 1, y: foot, width: width - FACE - 2, height: strip }, PALETTE.ink),
        name,
        intro,
        job,
        pays,
        box({ x: (width - wide) / 2, y: -half, width: wide, height: LABEL }, RED, PALETTE.gold),
        label,
        zone,
      ])
      .setDepth(DEPTH.shout - 0.5);
    const bounds = { x, y, width, height };
    card = { id, root, bounds, leftMs, held: false };
    stage.arrived = bounds;
    if (leftMs === STAYS_MS && !settings.reducedMotion) {
      root.setY(y + 14).setAlpha(0);
      scene.tweens.add({ targets: root, y, alpha: 1, duration: 260, ease: "Back.easeOut" });
    }
  };

  const announce = (id: string): void => {
    put(id);
    audio.play("news-stinger", 0.35);
    const clip = audio.speak(meetsOf(id));
    if (clip !== null) {
      stage.greeted.set(id, { clip, at: scene.time.now });
    }
  };

  return {
    dress: () => close(true),

    place(spots) {
      layout = spots;
      if (card) {
        const { id, leftMs, root } = card;
        root.destroy();
        put(id, Math.min(leftMs, STAYS_MS - 1));
      }
    },

    update(deltaMs, _, realMs) {
      const { state } = stage;
      if (known.era !== state.era) {
        queue = [];
        close(true);
      } else {
        const fresh = arrivedSince(known.ids, state).filter((id) => person(id).intro);
        if (fresh.length > 0) {
          waitMs = queue.length === 0 && !card ? AFTER_MS : waitMs;
          queue = [...queue, ...fresh];
          fresh.forEach((id) => {
            audio.prepare(meetsOf(id));
          });
        }
      }
      known = { era: state.era, ids: present(state) };
      queue = queue.filter((id) => !state.working.includes(id));
      document.body.dataset.arrived = card?.root.visible ? card.id : "";
      const { waiting, open, count } = works.of(state);
      const { asleep, mouse } = stage.hush;
      const busy = floor.closed || floor.taken || stage.landed !== null || stage.look !== state.era;
      if (card) {
        const over = tips.bounds;
        const { root, bounds, id } = card;
        root.setVisible(!busy && !over);
        stage.arrived = root.visible ? bounds : null;
        const held =
          root.visible &&
          mouse &&
          mouse.worldX >= bounds.x &&
          mouse.worldX <= bounds.x + bounds.width &&
          mouse.worldY >= bounds.y &&
          mouse.worldY <= bounds.y + bounds.height;
        // It waits for him to wake up, right where it is.
        if (root.visible && !held && !asleep) {
          card.leftMs -= realMs;
        }
        if (card.leftMs <= 0 || state.working.includes(id) || count) {
          close();
          waitMs = 350;
        }
        return;
      }
      const [next] = queue;
      if (next === undefined || busy || asleep || open || waiting.length > 0 || count) {
        return;
      }
      waitMs -= deltaMs;
      if (waitMs > 0) {
        return;
      }
      patience += deltaMs;
      if ((audio.talking || stage.banner.bounds) && patience < PATIENT_MS) {
        return;
      }
      patience = 0;
      queue = queue.slice(1);
      announce(next);
    },
  };
};
