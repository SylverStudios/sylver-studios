import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import { CARDS, PENGUINS } from "./rules.ts";
import { chance } from "./slot.ts";

type Piece = Phaser.GameObjects.Image | Phaser.GameObjects.Graphics | Phaser.GameObjects.BitmapText;

/** What a visitor looks like, drawn around 0, 0. */
export interface Body {
  pieces: ReadonlyArray<Piece>;
  width: number;
  height: number;
  /** For those with several things to press: the pieces of each, and where it is. */
  targets?: ReadonlyArray<{ pieces: ReadonlyArray<Piece>; x: number; y: number }>;
  /** Every frame. `turn` counts seconds, and stands still with reduced motion. */
  move?: (progress: number, hits: number, turn: number) => void;
}

const INK = 0x26_0e_14;
const CARD = { width: 46, height: 58 };
const STEP = 37;

function print(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  tint: number,
  font: "label-plain" | "title-plain" | "title" | "label" = "label-plain",
): Phaser.GameObjects.BitmapText {
  return scene.add.bitmapText(x, y, font, text, FONT_SIZE[font]).setTint(tint);
}

function picture(scene: Phaser.Scene, key: string): Body {
  const image = scene.add.image(0, 0, `visitors/${key}`);
  return { pieces: [image], width: image.width, height: image.height };
}

/** A pension check, but for a very small pension. */
function check(scene: Phaser.Scene): Body {
  const paper = scene.add.graphics();
  paper
    .fillStyle(INK)
    .fillRect(-58, -27, 116, 54)
    .fillStyle(0xcf_e8_d8)
    .fillRect(-57, -26, 114, 52)
    .fillStyle(0xe6_f5_ea)
    .fillRect(-54, -23, 108, 46)
    .fillStyle(0x3f_7a_5c)
    .fillRect(-50, 2, 62, 1)
    .fillRect(-50, 16, 48, 1)
    .fillStyle(0xff_ff_ff)
    .fillRect(18, -8, 34, 14)
    .lineStyle(1, 0x3f_7a_5c)
    .strokeRect(18, -8, 34, 14);
  return {
    pieces: [
      paper,
      print(scene, -50, -20, "PAY TO THE ORDER OF", 0x3f_7a_5c).setMaxWidth(110),
      print(scene, -50, -8, "D. TRUMP", INK),
      print(scene, 22, -5, "$0.13", INK),
      print(scene, -50, 7, "13 CENTS", INK),
    ],
    width: 116,
    height: 54,
  };
}

function word(scene: Phaser.Scene): Body {
  const text = print(scene, 0, 0, "covfefe", 0xff_ff_ff, "title").setOrigin(0.5).setScale(2);
  return {
    pieces: [text],
    width: text.width,
    height: text.height,
    move: (_, __, turn) => text.setAlpha(0.75 + Math.sin(turn * 3) * 0.25),
  };
}

/** Notifications, on top of notifications. */
function storm(scene: Phaser.Scene): Body {
  const cards = Array.from({ length: 6 }, (_, i) => {
    const x = (i % 2) * 26 - 78;
    const y = i * 13 - 46;
    const card = scene.add.graphics();
    card
      .fillStyle(INK)
      .fillRect(x, y, 130, 22)
      .fillStyle(0xff_ff_ff)
      .fillRect(x + 1, y + 1, 128, 20)
      .fillStyle(0x7a_4d_ff)
      .fillRect(x + 4, y + 4, 14, 14);
    return [
      card,
      print(scene, x + 22, y + 3, "TRUTH SOCIAL", 0x7a_4d_ff),
      print(scene, x + 22, y + 12, `NEW POST ${50 + i} OF 55`, INK),
    ];
  });
  return {
    pieces: cards.flat(),
    width: 160,
    height: 92,
    move(_, __, turn) {
      cards.forEach((pieces, i) => {
        const shown = turn === 0 || (turn * 5 + i) % 9 > 1;
        pieces.forEach((piece) => piece.setVisible(shown));
      });
    },
  };
}

/** A ball that needs no help. */
function golf(scene: Phaser.Scene): Body {
  const grass = scene.add.graphics();
  grass
    .fillStyle(INK)
    .fillEllipse(0, 20, 174, 32)
    .fillStyle(0x2f_8a_3a)
    .fillEllipse(0, 19, 170, 28)
    .fillStyle(0x4c_b0_4c)
    .fillEllipse(-4, 17, 156, 20)
    .fillStyle(INK)
    .fillEllipse(56, 18, 14, 6)
    .fillRect(55, -34, 3, 52)
    .fillStyle(0xf4_ec_d8)
    .fillRect(56, -34, 1, 52)
    .fillStyle(PALETTE.crimson)
    .fillTriangle(54, -34, 54, -18, 30, -26);
  const ball = scene.add.graphics();
  ball
    .fillStyle(INK)
    .fillCircle(0, 0, 6)
    .fillStyle(0xff_ff_ff)
    .fillCircle(0, 0, 5)
    .fillStyle(0xc8_c8_d8)
    .fillRect(-1, -2, 1, 1)
    .fillRect(2, 0, 1, 1)
    .fillRect(-2, 2, 1, 1);
  return {
    pieces: [grass, ball],
    width: 174,
    height: 72,
    move(progress) {
      // It misses, thinks better of it, and comes back.
      const rolled = Math.min(1, progress / 0.6);
      const back = Math.min(1, Math.max(0, (progress - 0.6) / 0.28));
      const x = -70 + 146 * (1 - (1 - rolled) ** 2) - 20 * back;
      ball
        .setPosition(x, 12 + Math.sin(rolled * Math.PI) * 9 + back * 4)
        .setRotation(progress * 30)
        .setVisible(back < 1);
    },
  };
}

function sun(scene: Phaser.Scene): Body {
  const corona = scene.add.graphics();
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2;
    const reach = i % 2 ? 46 : 38;
    corona
      .fillStyle(0xff_c8_3a)
      .fillTriangle(
        Math.cos(angle - 0.16) * 27,
        Math.sin(angle - 0.16) * 27,
        Math.cos(angle + 0.16) * 27,
        Math.sin(angle + 0.16) * 27,
        Math.cos(angle) * reach,
        Math.sin(angle) * reach,
      );
  }
  const disc = scene.add.graphics();
  disc.fillStyle(0xff_e2_7a).fillCircle(0, 0, 29).fillStyle(0xff_f8_d8).fillCircle(-3, -3, 22);
  const moon = scene.add.graphics();
  moon.fillStyle(0x0b_08_14).fillCircle(0, 0, 28).fillStyle(0x1c_16_2c).fillCircle(-5, -6, 6);
  moon.fillCircle(9, 5, 4).fillCircle(-4, 12, 3);
  return {
    pieces: [corona, disc, moon],
    width: 92,
    height: 92,
    move(progress, _, turn) {
      corona.setRotation(turn * 0.25).setScale(1 + Math.sin(turn * 4) * 0.05);
      moon.setX(Math.min(0, -62 + progress * 150) + Math.max(0, (progress - 0.72) * 210));
    },
  };
}

/** The tower and its hill are painted. The blades turn, so they are drawn. */
function windmill(scene: Phaser.Scene): Body {
  const body = picture(scene, "windmill");
  const blades = scene.add.graphics().setPosition(0, -body.height / 2 + 6);
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2;
    const [x, y] = [Math.cos(angle), Math.sin(angle)];
    for (const [colour, half, long] of [
      [INK, 3.5, 40],
      [0xf2_f2_ea, 2.2, 38],
    ] as const) {
      blades
        .fillStyle(colour)
        .fillTriangle(-y * half, x * half, y * half, -x * half, x * long, y * long);
    }
  }
  blades.fillStyle(INK).fillCircle(0, 0, 4).fillStyle(0xd8_d8_d0).fillCircle(0, 0, 3);
  let angle = 0;
  let last = 0;
  return {
    ...body,
    pieces: [...body.pieces, blades],
    width: 82,
    height: body.height + 34,
    move(_, hits, turn) {
      angle += (turn - last) * Math.max(0.4, 7 - hits * 2);
      last = turn;
      blades.setRotation(angle);
    },
  };
}

/** Flash cards, shuffled. The names are on them, which nobody has found to help. */
function cards(scene: Phaser.Scene, room: number, seed: number): Body {
  const names = ["person", "woman", "man", "camera", "tv"];
  const order = names
    .map((_, card) => ({ card, key: chance(seed + card * 31) }))
    .toSorted((a, b) => a.key - b.key)
    .map(({ card }) => card);
  const wide = room > names.length * (CARD.width + 3) + 8;
  const rows = wide ? [5] : [3, 2];
  const targets = names.map((name, card) => {
    const at = order.indexOf(card);
    const row = at < rows[0]! ? 0 : 1;
    const column = row === 0 ? at : at - rows[0]!;
    const x = (column - (rows[row]! - 1) / 2) * (CARD.width + 3);
    const y = wide ? 0 : (row - 0.5) * (CARD.height + 3);
    const back = scene.add.graphics();
    const { width, height } = CARD;
    back
      .fillStyle(INK)
      .fillRect(x - width / 2, y - height / 2, width, height)
      .fillStyle(PALETTE.gold)
      .fillRect(x - width / 2 + 1, y - height / 2 + 1, width - 2, height - 2)
      .fillStyle(0xf8_f0_dc)
      .fillRect(x - width / 2 + 2, y - height / 2 + 2, width - 4, height - 4);
    return {
      x,
      y,
      pieces: [
        back,
        scene.add.image(x, y - 6, `visitors/${name}`),
        print(scene, x, y + 21, CARDS[card]!, INK).setOrigin(0.5),
      ],
    };
  });
  return {
    pieces: targets.flatMap(({ pieces }) => pieces),
    targets,
    width: rows[0]! * (CARD.width + 3),
    height: rows.length * (CARD.height + 3),
  };
}

function penguins(scene: Phaser.Scene): Body {
  const targets = Array.from({ length: PENGUINS }, (_, i) => {
    const x = (i - (PENGUINS - 1) / 2) * STEP;
    return { x, y: 0, pieces: [scene.add.image(x, 0, "visitors/penguins")] };
  });
  return {
    pieces: targets.flatMap(({ pieces }) => pieces),
    targets,
    width: STEP * PENGUINS,
    height: 50,
    move(_, __, turn) {
      targets.forEach(({ pieces }, i) => {
        const waddle = Math.sin(turn * 9 + i);
        pieces[0]!.setAngle(waddle * 8).setY(-Math.abs(waddle) * 3);
      });
    },
  };
}

function orb(scene: Phaser.Scene): Body {
  const body = picture(scene, "orb");
  const glow = scene.add.graphics();
  for (let i = 5; i > 0; i--) {
    glow.fillStyle(0xbf_e8_ff, 0.12).fillCircle(0, -6, 18 + i * 7);
  }
  return {
    ...body,
    pieces: [glow, ...body.pieces],
    move: (_, hits, turn) =>
      glow.setScale(0.8 + hits * 0.09 + Math.sin(turn * 5) * 0.05).setAlpha(0.5 + hits * 0.03),
  };
}

/** The phone cannot sit still while it rings. */
function phone(scene: Phaser.Scene): Body {
  const body = picture(scene, "john-barron");
  return {
    ...body,
    move(_, __, turn) {
      const ringing = turn % 1.6 < 0.9 ? 1 : 0;
      body.pieces[0]!.setAngle(Math.sin(turn * 60) * 7 * ringing);
    },
  };
}

export function makeBody(scene: Phaser.Scene, id: string, room: number, seed: number): Body {
  switch (id) {
    case "thirteen-cents":
      return check(scene);
    case "covfefe":
      return word(scene);
    case "fifty-five":
      return storm(scene);
    case "golf-ball":
      return golf(scene);
    case "eclipse":
      return sun(scene);
    case "windmill":
      return windmill(scene);
    case "five-words":
      return cards(scene, room, seed);
    case "penguins":
      return penguins(scene);
    case "orb":
      return orb(scene);
    case "john-barron":
      return phone(scene);
    default:
      return picture(scene, id);
  }
}
