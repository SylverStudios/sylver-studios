import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../../art/art.ts";
import mapData from "../../content/us-map.json";
import { DEPTH } from "../../juice/juice.ts";
import type { Stage } from "../../stage/stage.ts";
import { BEATS, LAST_WORDS, results } from "./words.ts";
import type { Beat } from "./words.ts";

const { width: W, height: H, states: STATES } = mapData;

/** The map first, while his name lands on every state. */
const MAP_MS = 6200;
const BRANDING = { from: 900, to: 4600 };
/** What he said comes after the question has been read, on the music's last chord. */
const ANSWER_MS = 2400;
const FATE_MS = 2500;
/** Then no music, and one line at a time. */
const WORDS = { from: 1000, each: 2700, stay: 3600 };
/** So the click that won the game does not also skip the ending. */
const LEAST_MS = 900;
/** One page pushes the last one off, so that there is never an empty screen between them. */
const TURN_MS = 420;
/** Except before his last words, when the lights go down on it. */
const DIM_MS = 700;
const BLACK = 0x0a_04_06;

const lastWord = (i: number) => `golden-age/last-words-${i}` as const;

type Text = Phaser.GameObjects.BitmapText;

/** All of America is gold. Then what that looked like, what he thinks comes next, and the bill. */
export class Ending {
  private readonly stage: Stage;
  private readonly root: Phaser.GameObjects.Container;
  private readonly shade: Phaser.GameObjects.Rectangle;
  /** His name, all the way down, until there is nothing left but the last words. */
  private readonly wall: Phaser.GameObjects.TileSprite;
  private readonly onSeen: () => void;
  private readonly onDeclare: () => void;
  /** Everything on the current page. */
  private page: Phaser.GameObjects.Container | null = null;
  /** The page before it, on its way out. */
  private leaving: Phaser.GameObjects.Container | null = null;
  private tick: ((ms: number) => void) | null = null;
  private step = -1;
  private ms = 0;
  /** How many of his last words have been said. */
  private spoken = 0;

  constructor(stage: Stage, onSeen: () => void, onDeclare: () => void) {
    this.stage = stage;
    this.onSeen = onSeen;
    this.onDeclare = onDeclare;
    const { scene } = stage;
    this.shade = scene.add.rectangle(0, 0, 10, 10, BLACK).setOrigin(0).setInteractive();
    this.shade.on("pointerdown", () => this.skip());
    this.wall = scene.add.tileSprite(0, 0, 10, 10, "golden-age-wall").setOrigin(0).setAlpha(0.28);
    this.root = scene.add.container(0, 0, [this.shade, this.wall]).setDepth(DEPTH.overlay + 4);
  }

  /** From the top. */
  play(): void {
    this.stage.audio.hush();
    this.stage.audio.sting("ending");
    this.stage.audio.prepare("golden-age/rushmore", ...LAST_WORDS.lines.map((_, i) => lastWord(i)));
    this.stage.juice.flash(0xff_f2_b0, 1, 700);
    this.go(0);
  }

  /** Straight to the bill, for someone who has seen the rest. */
  settle(): void {
    this.go(this.last);
  }

  /** The map, each picture, his last words, the bill. */
  private get last(): number {
    return BEATS.length + 2;
  }

  place(): void {
    if (this.step >= 0) {
      const { ms } = this;
      this.draw();
      this.ms = ms;
    }
  }

  update(deltaMs: number): void {
    if (this.step < 0) {
      return;
    }
    this.ms += deltaMs;
    this.tick?.(this.ms);
    if (this.step < this.last && this.ms >= this.lasts && !this.speaking) {
      this.go(this.step + 1);
    }
  }

  /** A press moves it along. On the last page only the button does anything. */
  skip(): void {
    if (this.step < this.last && this.ms >= LEAST_MS) {
      this.go(this.step + 1);
    }
  }

  /** The key for the one button left. */
  confirm(): void {
    if (this.step === this.last && this.ms >= LEAST_MS) {
      this.onDeclare();
    } else {
      this.skip();
    }
  }

  destroy(): void {
    this.root.destroy();
  }

  private get calm(): boolean {
    return this.stage.settings.reducedMotion;
  }

  /** His last words are heard out, however long a slow phone takes over them. */
  private get speaking(): boolean {
    const { audio } = this.stage;
    return (
      this.step === this.last - 1 &&
      !audio.muzzled &&
      (this.spoken < LAST_WORDS.lines.length || audio.talking)
    );
  }

  private get lasts(): number {
    if (this.step === 0) {
      return MAP_MS;
    }
    return (
      BEATS[this.step - 1]?.ms ??
      WORDS.from + WORDS.each * (LAST_WORDS.lines.length - 1) + WORDS.stay
    );
  }

  private go(step: number): void {
    this.stage.audio.hush();
    this.step = step;
    this.ms = 0;
    this.drop(this.leaving);
    this.leaving = this.calm ? null : this.page;
    if (this.leaving) {
      this.page = null;
    }
    this.spoken = 0;
    this.draw();
    this.turn();
    if (step === this.last) {
      this.onSeen();
    }
  }

  private turn(): void {
    const { leaving: old, page } = this;
    if (!old || !page) {
      return;
    }
    const { scene, audio } = this.stage;
    const { width } = scene.scale;
    const onComplete = (): void => {
      this.drop(old);
      this.leaving = null;
    };
    if (this.step === this.last - 1) {
      scene.tweens.add({ targets: old, alpha: 0, duration: DIM_MS, onComplete });
      return;
    }
    audio.play("whoosh", 0.4);
    page.setX(width);
    scene.tweens.add({ targets: page, x: 0, duration: TURN_MS, ease: "Cubic.easeOut" });
    scene.tweens.add({
      targets: old,
      x: -width,
      duration: TURN_MS,
      ease: "Cubic.easeOut",
      onComplete,
    });
  }

  private drop(page: Phaser.GameObjects.Container | null): void {
    if (page) {
      this.stage.scene.tweens.killTweensOf([page, ...page.list]);
      page.destroy();
    }
  }

  private draw(): void {
    const { scene } = this.stage;
    const { width, height } = scene.scale;
    const quiet = this.step === this.last - 1;
    this.shade
      .setPosition(-20, -20)
      .setSize(width + 40, height + 40)
      .setFillStyle(quiet ? BLACK : PALETTE.velvet);
    this.wall.setSize(width, height).setVisible(!quiet);
    this.drop(this.page);
    this.page = scene.add.container(0, 0);
    this.root.add(this.page);
    const beat = BEATS[this.step - 1];
    if (this.step === 0) {
      this.tick = this.gold();
    } else if (beat) {
      this.tick = this.picture(beat);
    } else if (this.step < this.last) {
      this.tick = this.lastWords();
    } else {
      this.tick = this.bill();
    }
  }

  private text(font: "label" | "title" | "cash", y: number, words: string, tint: number): Text {
    const { width } = this.stage.scene.scale;
    const line = this.stage.scene.add
      .bitmapText(Math.round(width / 2), Math.round(y), font, words)
      .setOrigin(0.5, 0)
      .setCenterAlign()
      .setLineSpacing(font === "label" ? 3 : -5)
      .setTint(tint)
      .setMaxWidth(Math.min(width - 24, 400));
    if (font === "cash" && line.width > width - 16) {
      line.setFont("title", FONT_SIZE.title);
    }
    this.page!.add(line);
    return line;
  }

  /** His name on all fifty, one after another, faster than anyone could read it. */
  private gold(): (ms: number) => void {
    const { scene, audio, juice, map } = this.stage;
    const { width, height } = scene.scale;
    const scale = Math.max(1, Math.floor(Math.min((width - 8) / W, (height * 0.7) / H) * 2) / 2);
    const top = Math.round((height - H * scale - 46) / 2);
    const left = Math.round((width - W * scale) / 2);
    const title = this.text("cash", top, "America is yours", PALETTE.gold);
    const country = scene.add.container(left, top + 44).setScale(scale);
    this.page!.add(country);
    country.add([
      scene.add.rectangle(W / 2, H / 2, W + 4, H + 4, PALETTE.gold),
      scene.add.rectangle(W / 2, H / 2, W, H, PALETTE.sea),
      scene.add.image(0, 0, "us-map").setOrigin(0),
    ]);
    title.setY(top + 4);
    const spots = STATES.filter((name) => name !== "District of Columbia").map((name) =>
      map.middle(name),
    );
    let up = this.calm ? spots.length : 0;
    const mount = (i: number): void => {
      const { x, y } = spots[(i * 17) % spots.length]!;
      const plate = scene.add.image(x, y, "golden-age/nameplate").setScale(1 / scale + 0.25);
      country.add(plate);
      if (this.calm) {
        return;
      }
      const size = plate.scale;
      plate.setScale(size * 3).setAngle((Math.random() - 0.5) * 30);
      scene.tweens.add({ targets: plate, scale: size, duration: 110, ease: "Cubic.easeIn" });
      audio.play(i % 5 === 0 ? "golden-age/mount" : "golden-age/brand", 0.45, 0.9 + i / 120);
      juice.shake(0.2 + i / 160);
    };
    for (let i = 0; i < up; i++) {
      mount(i);
    }
    return (ms) => {
      const share = (ms - BRANDING.from) / (BRANDING.to - BRANDING.from);
      while (up < spots.length && up < spots.length * share) {
        mount(up++);
        if (up === spots.length) {
          audio.play("golden-age/gild", 0.8);
          juice.flash(0xff_f2_b0, 0.8, 500);
          juice.shake(0.8);
        }
      }
    };
  }

  private picture(beat: Beat): (ms: number) => void {
    const { scene, audio, juice } = this.stage;
    const { width, height } = scene.scale;
    const { calm } = this;
    const scale = height > 300 && width > 300 ? 3 : 2;
    const tall = 54 * scale + 110;
    const top = Math.round((height - tall) / 2);
    const middle = { x: Math.round(width / 2), y: top + 27 * scale };
    const rays = scene.add.graphics({ x: middle.x, y: middle.y });
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      rays
        .fillStyle(PALETTE.rays, 0.2)
        .slice(0, 0, 44 * scale, angle, angle + Math.PI / 12)
        .fillPath();
    }
    const image = scene.add
      .image(middle.x, middle.y, beat.picture, beat.picture === "money" ? beat.frame : undefined)
      .setScale(scale);
    this.page!.add([rays, image]);
    const plate = scene.add
      .image(middle.x, middle.y + 22 * scale, "golden-age/nameplate")
      .setScale(scale);
    if (beat.picture !== "money") {
      this.page!.add(plate);
    }
    const under = top + 54 * scale + 10;
    const title = this.text("cash", under, beat.title, PALETTE.gold);
    const fact = this.text("title", under + title.height + 1, beat.text, 0xff_ff_ff);
    const said = beat.answer
      ? this.text("cash", fact.y + fact.height + 2, beat.answer, PALETTE.gold).setVisible(false)
      : null;
    const where = beat.where
      ? this.text(
          "label",
          fact.y + fact.height + 42,
          `- DONALD TRUMP, ${beat.where.toUpperCase()}`,
          PALETTE.dim,
        ).setVisible(false)
      : null;
    const stamp = beat.fate ? this.stamp(beat.fate, middle.x, middle.y).setVisible(false) : null;
    if (!calm) {
      image.setScale(scale * 1.25);
      scene.tweens.add({ targets: image, scale, duration: 380, ease: "Back.easeOut" });
    }
    audio.play("golden-age/mount", 0.6);
    if (beat.id === "rushmore") {
      audio.speak("golden-age/rushmore");
    }
    return (ms) => {
      if (!calm) {
        rays.setRotation(ms / 6000);
      }
      if (stamp && !stamp.visible && ms >= FATE_MS) {
        stamp.setVisible(true);
        audio.play("bankruptcy/stamp", 0.7);
        if (calm) {
          plate.setVisible(false);
        } else {
          juice.shake(0.5);
          scene.tweens.add({
            targets: stamp,
            scale: { from: 3.2, to: 1 },
            duration: 130,
            ease: "Cubic.easeIn",
          });
          scene.tweens.add({
            targets: plate,
            y: height + 40,
            angle: 80,
            delay: 160,
            duration: 800,
            ease: "Quad.easeIn",
          });
        }
      }
      if (said && where && !said.visible && ms >= ANSWER_MS) {
        said.setVisible(true);
        where.setVisible(true);
        juice.shake(0.6);
        audio.play("golden-age/strike", 0.7);
      }
    };
  }

  private stamp(words: string, x: number, y: number): Phaser.GameObjects.Container {
    const { scene } = this.stage;
    const label = scene.add.bitmapText(0, 0, "title", words).setOrigin(0.5).setTint(PALETTE.red);
    const plate = scene.add
      .rectangle(0, 0, label.width + 20, 28, PALETTE.ink, 0.95)
      .setStrokeStyle(3, PALETTE.red);
    const stamp = scene.add.container(x, y, [plate, label]).setAngle(-8);
    this.page!.add(stamp);
    return stamp;
  }

  /** Everything he wanted, and the one place he does not think he is getting into. */
  private lastWords(): (ms: number) => void {
    const { scene, audio } = this.stage;
    const { height } = scene.scale;
    const lines = LAST_WORDS.lines.map((line) => this.text("title", 0, `“${line}”`, 0xff_ff_ff));
    const where = this.text(
      "label",
      0,
      `- DONALD TRUMP, ${LAST_WORDS.where.toUpperCase()}`,
      PALETTE.dim,
    );
    const all = [...lines, where];
    let y = Math.round((height - all.reduce((sum, line) => sum + line.height + 12, 0)) / 2);
    for (const line of all) {
      line.setY(y).setAlpha(0);
      y += Math.round(line.height) + 12;
    }
    return (ms) => {
      const due = this.spoken < lines.length && ms >= WORDS.from + WORDS.each * this.spoken;
      if (due && audio.speak(lastWord(this.spoken))) {
        this.spoken++;
      }
      all.forEach((line, i) => {
        const since = ms - WORDS.from - WORDS.each * Math.min(i, lines.length - 1);
        line.setAlpha(Math.min(1, Math.max(0, since / 500)));
      });
    };
  }

  /** What is left when the music stops. */
  private bill(): null {
    const { scene } = this.stage;
    const { width, height } = scene.scale;
    const rows = results(this.stage.state);
    const wide = Math.min(width - 40, 330);
    const tall = 66 + rows.length * 15 + 78;
    let y = Math.round((height - tall) / 2);
    const back = scene.add.graphics();
    const [x, padX, padY] = [Math.round((width - wide) / 2), 10, 12];
    back
      .fillStyle(PALETTE.gold)
      .fillRect(x - padX - 2, y - padY - 2, wide + padX * 2 + 4, tall + padY * 2 + 4)
      .fillStyle(PALETTE.ink)
      .fillRect(x - padX, y - padY, wide + padX * 2, tall + padY * 2);
    this.page!.add(back);
    this.text("label", y, "AMERICA: 100% GILDED", PALETTE.dim);
    this.text("cash", y + 10, "You won it all", PALETTE.gold);
    y += 60;
    for (const [label, value] of rows) {
      this.page!.add([
        scene.add.bitmapText(x, y, "label", label).setTint(PALETTE.dim),
        scene.add
          .bitmapText(x + wide, y, "label", value)
          .setOrigin(1, 0)
          .setTint(PALETTE.gold),
      ]);
      y += 15;
    }
    this.text("title", y + 4, "The contractors are at the door.", 0xff_ff_ff);
    const button = scene.add
      .rectangle(Math.round(width / 2), y + 54, Math.min(230, wide), 34, PALETTE.crimson)
      .setStrokeStyle(2, PALETTE.gold)
      .setInteractive({ useHandCursor: true })
      .on("pointerover", () => button.setFillStyle(0xd0_1c_2a))
      .on("pointerout", () => button.setFillStyle(PALETTE.crimson))
      .on("pointerdown", () => this.confirm());
    const label = scene.add
      .bitmapText(button.x, button.y, "label", "DECLARE BANKRUPTCY")
      .setOrigin(0.5);
    this.page!.add([button, label]);
    return null;
  }
}
