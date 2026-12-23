import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import mapData from "../../content/us-map.json";
import { DEPTH } from "../../juice/juice.ts";
import type { Stage } from "../../stage/stage.ts";
import { cutLeaves } from "./foil.ts";
import type { Leaf } from "./foil.ts";
import { bankruptcy, bonusFor } from "./model.ts";
import { CONTRACTORS, filingLine, filingTitle, plural } from "./words.ts";
import { factor } from "../../economy/format.ts";

/** He says his line into the silence first. */
const LINE_MS = 1900;
/** When the first state goes, and by when they all have, after the music starts. */
const PEEL = { from: 500, to: 9200 };
/** The first contractor's name comes up here, and each stays this long. */
const NAMES = { from: 600, each: 3000 };
const STAMP_MS = 9900;
/** The music is 15 seconds at most. Never wait longer than this for it. */
const LONGEST_MS = 17_000;
/** A press moves it along once it has been seen. */
const LEAST_MS = 2600;
const GRAVITY = 260;
const FLAKES = 5;

interface Loose {
  object: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;
  age: number;
  vx: number;
  vy: number;
  spin: number;
}

const { width: W, height: H } = mapData;

/** The gold comes off America, state by state, while the people who put it there go unpaid. */
export class Peel {
  private readonly stage: Stage;
  private readonly root: Phaser.GameObjects.Container;
  private readonly map: Phaser.GameObjects.Container;
  private readonly shade: Phaser.GameObjects.Rectangle;
  private readonly heading: Phaser.GameObjects.BitmapText;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly percent: Phaser.GameObjects.BitmapText;
  private readonly name: Phaser.GameObjects.BitmapText;
  private readonly fact: Phaser.GameObjects.BitmapText;
  private readonly stamp: Phaser.GameObjects.Container;
  private readonly leaves: Array<Leaf>;
  private readonly total: number;
  private readonly loose: Array<Loose> = [];
  private readonly people: ReadonlyArray<(typeof CONTRACTORS)[number]>;
  private readonly onDone: () => void;
  private ms = 0;
  private said = -1;
  private playing = false;
  private stamped = false;
  private done = false;

  constructor(stage: Stage, onDone: () => void) {
    this.stage = stage;
    this.onDone = onDone;
    const { scene } = stage;
    const { filings, filing } = bankruptcy.of(stage.state);
    const text = (font: "label" | "title" | "cash", words: string, tint: number) =>
      scene.add
        .bitmapText(0, 0, font, words)
        .setOrigin(0.5, 0)
        .setCenterAlign()
        .setLineSpacing(font === "label" ? 3 : -6)
        .setTint(tint);
    this.shade = scene.add.rectangle(0, 0, 10, 10, 0x0c_04_07).setOrigin(0).setInteractive();
    this.shade.on("pointerdown", () => this.skip());
    this.heading = text("label", `CHAPTER 11 / ${filingLine(filings)}`, PALETTE.dim);
    this.title = text("title", filingTitle(filings), PALETTE.gold);
    this.percent = text("label", "", PALETTE.gold);
    this.name = text("title", "", 0xff_ff_ff);
    this.fact = text("label", "", PALETTE.dim);
    this.leaves = cutLeaves(scene, stage.state.gilded);
    this.total = this.leaves.length;
    this.map = scene.add.container(0, 0, [
      scene.add.rectangle(W / 2, H / 2, W + 4, H + 4, PALETTE.goldDark),
      scene.add.image(0, 0, "us-land").setOrigin(0),
      ...this.leaves.map(({ image, home }) => image.setPosition(home.x, home.y)),
    ]);
    const stiffs = filing?.stiffs ?? 0;
    const after = bonusFor(bankruptcy.of(stage.state).stiffed + stiffs);
    const words = [
      text("cash", `${stiffs} STIFFED`, PALETTE.red).setOrigin(0.5),
      text("label", `EVERYTHING PAYS ${factor(after)}, FOR GOOD`, 0xff_ff_ff).setOrigin(0.5),
    ];
    words[0]!.setY(-9);
    words[1]!.setY(17);
    const wide = Math.max(...words.map(({ width }) => width)) + 26;
    const plate = scene.add
      .rectangle(0, 0, wide, 56, PALETTE.ink, 0.94)
      .setStrokeStyle(3, PALETTE.red);
    this.stamp = scene.add
      .container(0, 0, [plate, ...words])
      .setVisible(false)
      .setAngle(-5);
    this.root = scene.add
      .container(0, 0, [
        this.shade,
        this.heading,
        this.title,
        this.map,
        this.percent,
        this.name,
        this.fact,
        this.stamp,
      ])
      .setDepth(DEPTH.overlay + 5);
    this.people = this.pick(filings);
    if (!stage.settings.reducedMotion) {
      this.root.setAlpha(0);
      scene.tweens.add({ targets: this.root, alpha: 1, duration: 260 });
    }
    this.place();
  }

  /** Different people each time, until everyone has had a turn. */
  private pick(filings: number): ReadonlyArray<(typeof CONTRACTORS)[number]> {
    const shown = Math.floor((STAMP_MS - NAMES.from) / NAMES.each);
    return Array.from(
      { length: shown },
      (_, i) => CONTRACTORS[(filings * shown + i) % CONTRACTORS.length]!,
    );
  }

  place(): void {
    const { width, height } = this.stage.scene.scale;
    const scale = Math.max(1, Math.floor(Math.min((width - 8) / W, (height * 0.68) / H) * 2) / 2);
    this.shade.setPosition(-20, -20).setSize(width + 40, height + 40);
    const middle = Math.round(width / 2);
    const tall = 40 + H * scale + 74;
    const top = Math.max(4, Math.round((height - tall) / 2));
    this.title.setFont("title", FONT_SIZE.title).setMaxWidth(width - 16);
    this.heading.setPosition(middle, top);
    this.title.setPosition(middle, top + 10);
    this.map.setPosition(Math.round(middle - (W * scale) / 2), top + 34).setScale(scale);
    const under = top + 34 + H * scale;
    this.percent.setPosition(middle, under + 2);
    this.name.setPosition(middle, under + 14).setMaxWidth(width - 16);
    this.fact.setMaxWidth(Math.min(width - 20, 360));
    this.stamp.setPosition(middle, Math.round(top + 34 + (H * scale) / 2));
  }

  update(deltaMs: number): void {
    if (this.done) {
      return;
    }
    this.ms += deltaMs;
    const { audio } = this.stage;
    if (!this.playing && this.ms >= LINE_MS) {
      this.playing = true;
      audio.sting("bankruptcy");
    }
    const now = this.ms - LINE_MS;
    const share = Math.min(1, Math.max(0, (now - PEEL.from) / (PEEL.to - PEEL.from)));
    while (this.leaves.length > this.total * (1 - share)) {
      this.tear(this.leaves.pop()!);
    }
    this.percent.setText(`AMERICA: ${Math.floor((this.leaves.length / 50) * 100)}% GILDED`);
    this.fall(Math.min(deltaMs, 50) / 1000);
    this.call(now);
    if (now >= STAMP_MS && !this.stamped) {
      this.land();
    }
    if (now > LONGEST_MS || (this.stamped && now > STAMP_MS + LEAST_MS && !audio.stinging)) {
      this.finish();
    }
  }

  skip(): void {
    if (this.ms < LINE_MS + LEAST_MS || this.done) {
      return;
    }
    if (this.stamped) {
      this.finish();
      return;
    }
    this.ms = Math.max(this.ms, LINE_MS + STAMP_MS);
  }

  private finish(): void {
    this.done = true;
    this.onDone();
  }

  /** Reads out the next name on the list of the unpaid. */
  private call(now: number): void {
    const turn = Math.floor((now - NAMES.from) / NAMES.each);
    const person = this.people[turn];
    if (!person || turn === this.said || this.stamped) {
      return;
    }
    this.said = turn;
    this.name.setText(person.name);
    this.fact
      .setText(person.fact.toUpperCase())
      .setPosition(this.name.x, Math.round(this.name.y + this.name.height + 2));
    if (!this.stage.settings.reducedMotion) {
      this.name.setScale(1.25);
      this.stage.scene.tweens.add({
        targets: this.name,
        scale: 1,
        duration: 220,
        ease: "Back.easeOut",
      });
    }
  }

  private land(): void {
    const { scene, audio, juice, settings, state } = this.stage;
    const stiffs = bankruptcy.of(state).filing?.stiffs ?? 0;
    this.stamped = true;
    this.name.setText(`${plural(stiffs)} will hear from your lawyers.`);
    this.fact.setText("");
    this.stamp.setVisible(true);
    audio.play("bankruptcy/stamp", 0.8);
    if (settings.reducedMotion) {
      return;
    }
    this.stamp.setScale(3.4).setAlpha(0);
    scene.tweens.add({
      targets: this.stamp,
      scale: 1,
      alpha: 1,
      duration: 130,
      ease: "Cubic.easeIn",
      onComplete: () => juice.shake(0.6),
    });
  }

  /** One state's gold lets go: it curls up, turns over and drops, with a few flakes after it. */
  private tear({ image, home }: Leaf): void {
    const { scene, audio, settings } = this.stage;
    audio.play("bankruptcy/peel", 0.5, 0.85 + Math.random() * 0.4);
    if (settings.reducedMotion) {
      scene.tweens.add({ targets: image, alpha: 0, duration: 500 });
      return;
    }
    this.map.bringToTop(image);
    const away = home.x < W / 2 ? -1 : 1;
    this.loose.push({
      object: image,
      age: 0,
      vx: away * (6 + Math.random() * 16),
      vy: -26 - Math.random() * 18,
      spin: away * (0.4 + Math.random()),
    });
    for (let i = 0; i < FLAKES; i++) {
      const flake = scene.add.rectangle(
        home.x + (Math.random() - 0.5) * image.width * 0.7,
        home.y + (Math.random() - 0.5) * image.height * 0.7,
        1 + Math.random(),
        1 + Math.random(),
        i % 2 ? 0xff_d7_66 : 0xe8_a7_24,
      );
      this.map.add(flake);
      this.loose.push({
        object: flake,
        age: Math.random() * 2,
        vx: (Math.random() - 0.5) * 46,
        vy: -20 - Math.random() * 40,
        spin: (Math.random() - 0.5) * 12,
      });
    }
  }

  private fall(dt: number): void {
    const floor = H * 2;
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const piece = this.loose[i]!;
      const { object } = piece;
      piece.age += dt;
      piece.vy += GRAVITY * dt * Math.min(1, piece.age * 1.6);
      object.x += piece.vx * dt;
      object.y += piece.vy * dt;
      object.rotation += piece.spin * dt;
      const turn = Math.cos(piece.age * 5.2);
      object.scaleY = turn;
      if ("setTint" in object) {
        object.setTint(turn > 0 ? 0xff_ff_ff : 0x9a_6a_3a);
      }
      if (object.y > floor) {
        object.destroy();
        this.loose.splice(i, 1);
      }
    }
  }
}
