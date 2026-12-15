import Phaser from "phaser";
import { bossDef } from "../../sim/bosses.ts";
import { COLONY } from "../../sim/colony.ts";
import { clamp } from "../../sim/math.ts";
import { OPENING } from "../../sim/opening.ts";
import { formatSeed } from "../../sim/rng.ts";
import type { Creature } from "../../sim/types.ts";
import { run } from "../run.ts";
import { flickerRate, services } from "../services.ts";
import { cardFloor, layoutStageCard } from "../ui/cardLayout.ts";
import type { CardInput } from "../ui/cardLayout.ts";
import { showUnlockToast } from "../ui/toast.ts";
import { COLORS, nine, pixelText, titleRoom, touchReach } from "../ui/widgets.ts";
import { RETAP } from "../input/gesture.ts";
import { registerHud } from "./hudBus.ts";
import type { CalloutKind, HudApi } from "./hudBus.ts";
import { activePlay } from "./PlayScene.ts";
import type { PlayScene } from "./PlayScene.ts";

function pauseReach(): number {
  return touchReach(18 * services.layout.ui) / 2;
}

interface Pop {
  text: Phaser.GameObjects.BitmapText;
  wx: number;
  wy: number;
  age: number;
  life: number;
  rise: number;
}

interface Drain {
  wx: number;
  wy: number;
  age: number;
  self: boolean;
  seed: number;
  landed: boolean;
}

const DRAIN = { travel: 0.42, linger: 0.22, ghostHold: 0.5, ghostRate: 0.4 } as const;
const DRAIN_HOT = 0xff_f4_c8;
const DRAIN_RAIL = 0xf5_e6_63;

interface BarLayout {
  x: number;
  w: number;
  y: number;
  compact: boolean;
}

interface ContestLayout {
  x: number;
  w: number;
  y: number;
  h: number;
  labelY: number;
  timerRow: { y: number; h: number };
}

interface Mark {
  id: number;
  text: Phaser.GameObjects.BitmapText;
  age: number;
}

interface KillerTag extends Mark {
  wx: number;
  wy: number;
}

interface CalloutReq {
  text: string;
  color: number;
  scale: number;
  kind: CalloutKind;
  at: number;
}

interface CalloutSlot {
  text: Phaser.GameObjects.BitmapText;
  kind: CalloutKind;
  shownAt: number;
  exitAt: number;
  exit: Phaser.Tweens.Tween;
}

interface PopBatch {
  x: number;
  y: number;
  score: number;
  frenzy: number;
  at: number;
}

const CALLOUT_MIN_HOLD = 600;
const GROWTH_STALE_MS = 3000;
const POP_BATCH_MS = 150;
const POP_BATCH_MAX = 60;

function rank(kind: CalloutKind): number {
  switch (kind) {
    case "survival": {
      return 4;
    }
    case "flip": {
      return 3;
    }
    case "growth": {
      return 2;
    }
    default: {
      return 1;
    }
  }
}

function calloutFamily(text: string): string {
  return text.replaceAll(/[0-9]+/g, "#");
}

export class HudScene extends Phaser.Scene implements HudApi {
  private g!: Phaser.GameObjects.Graphics;
  private pips: Array<Phaser.GameObjects.Image> = [];
  private scoreText!: Phaser.GameObjects.BitmapText;
  private multText!: Phaser.GameObjects.BitmapText;
  private levelText!: Phaser.GameObjects.BitmapText;
  private meterLabel!: Phaser.GameObjects.BitmapText;
  private youText!: Phaser.GameObjects.BitmapText;
  private pauseBtn!: Phaser.GameObjects.Container;
  private lungeBtn!: Phaser.GameObjects.Image;
  private lungeGlow = 0;
  private shownScore = 0;
  private pops: Array<Pop> = [];
  private freePops: Array<Phaser.GameObjects.BitmapText> = [];
  private marks: Array<Mark> = [];
  private promptText!: Phaser.GameObjects.BitmapText;
  private promptPlate!: Phaser.GameObjects.Rectangle;
  private levelFlash = 0;
  private lockT = 0;
  private locked = false;
  private bossFlash = 0;
  private drains: Array<Drain> = [];
  private bossGhost = -1;
  private teachText!: Phaser.GameObjects.BitmapText;
  private titleText!: Phaser.GameObjects.BitmapText;
  private titleScale = 1;
  private teachPlate!: Phaser.GameObjects.Rectangle;
  private teachLunge = false;
  private teachRetap = false;
  private demoActive = false;
  private demoTip = { x: 0, y: 0, ox: 0, oy: 0 };
  private demoLift = { at: Number.NEGATIVE_INFINITY, x: 0, y: 0, ox: 0, oy: 0 };
  private teachColor = 0xff_ff_ff;
  private lastFill = -1;
  private ghostHold = 0;
  private debugText: Phaser.GameObjects.BitmapText | null = null;
  private fpsAvg = 60;
  private lungeSide: "left" | "right" = "right";
  private callouts: Array<Phaser.GameObjects.BitmapText> = [];
  private threatCard: Array<Phaser.GameObjects.BitmapText> = [];
  private calloutSlot: CalloutSlot | null = null;
  private toasts: Array<Phaser.GameObjects.Container> = [];
  private killerTag: KillerTag | null = null;
  private fatalHold = false;
  private calloutQueue: Array<CalloutReq> = [];
  private growthSlot: Phaser.GameObjects.BitmapText | null = null;
  private growthQueue: Array<CalloutReq> = [];
  private tally: Phaser.GameObjects.BitmapText | null = null;
  private batch: PopBatch | null = null;
  private partPointer = 0;

  constructor() {
    super("Hud");
  }

  private get play(): PlayScene | null {
    return activePlay();
  }

  create(): void {
    this.pips = [];
    this.callouts = [];
    this.threatCard = [];
    this.calloutSlot = null;
    this.calloutQueue = [];
    this.growthSlot = null;
    this.growthQueue = [];
    this.tally = null;
    this.batch = null;
    this.partPointer = 0;
    this.toasts = [];
    this.killerTag = null;
    this.fatalHold = false;
    this.pops = [];
    this.freePops = [];
    this.marks = [];
    this.shownScore = 0;
    this.lungeGlow = 0;
    this.levelFlash = 0;
    this.lockT = 0;
    this.locked = false;
    this.bossFlash = 0;
    this.lastFill = -1;
    this.teachLunge = false;
    this.teachRetap = false;
    this.demoActive = false;
    this.demoTip = { x: 0, y: 0, ox: 0, oy: 0 };
    this.demoLift = { at: Number.NEGATIVE_INFINITY, x: 0, y: 0, ox: 0, oy: 0 };
    this.teachColor = 0xff_ff_ff;
    this.drains = [];
    this.bossGhost = -1;
    this.ghostHold = 0;
    this.fpsAvg = 60;
    this.g = this.add.graphics();
    const u = services.layout.ui;
    this.scoreText = pixelText(this, 0, 0, "0", {
      size: 2,
      bold: true,
      outline: true,
      originX: 1,
      originY: 0,
    });
    this.multText = pixelText(this, 0, 0, "", {
      size: 1,
      bold: true,
      outline: true,
      originX: 1,
      originY: 0,
      color: COLORS.aqua,
    });
    this.levelText = pixelText(this, 0, 0, "LV 1", {
      size: 1,
      bold: true,
      outline: true,
      originX: 1,
      originY: 0.5,
    });
    this.meterLabel = pixelText(this, 0, 0, "CRITICAL MASS", {
      size: 1,
      outline: true,
      originX: 0.5,
      originY: 0,
      color: 0xff_b8_a8,
    });
    this.youText = pixelText(this, 0, 0, "YOU", {
      size: 1,
      bold: true,
      outline: true,
      originX: 0.5,
      originY: 1,
    });
    this.youText.setVisible(false);
    this.promptPlate = this.add.rectangle(0, 0, 10, 10, 0x03_0c_0e, 0.82);
    this.promptPlate.setStrokeStyle(u, COLORS.aqua, 1);
    this.promptPlate.setAlpha(0);
    this.promptText = pixelText(this, 0, 0, "", { size: 1, color: COLORS.white });
    this.promptText.setAlpha(0);
    this.teachPlate = this.add.rectangle(0, 0, 10, 10, 0x02_0b_0c, 0.82).setAlpha(0);
    this.teachText = pixelText(this, 0, 0, "", { size: 1, color: COLORS.white });
    this.teachText.setAlpha(0);
    this.titleText = pixelText(this, 0, 0, "", {
      size: 2,
      bold: true,
      outline: true,
      color: COLORS.white,
    });
    this.titleText.setAlpha(0);
    this.titleScale = this.titleText.scaleX;
    const pauseBg = nine(this, "ui.button", 0, 0, 16, 16);
    const bar1 = this.add.rectangle(-2 * u, 0, 2 * u, 7 * u, 0xff_ff_ff);
    const bar2 = this.add.rectangle(2 * u, 0, 2 * u, 7 * u, 0xff_ff_ff);
    this.pauseBtn = this.add.container(0, 0, [pauseBg, bar1, bar2]);
    this.pauseBtn.setSize(18 * u, 18 * u);
    this.pauseBtn.setInteractive({
      hitArea: new Phaser.Geom.Circle(9 * u, 9 * u, pauseReach()),
      hitAreaCallback: (c: Phaser.Geom.Circle, x: number, y: number) =>
        Phaser.Geom.Circle.Contains(c, x, y),
      useHandCursor: true,
    });
    this.pauseBtn.on("pointerdown", () => {
      this.pauseBtn.setScale(0.9);
      this.play?.openPause();
    });
    this.pauseBtn.on("pointerup", () => this.pauseBtn.setScale(1));
    this.lungeBtn = this.add.image(0, 0, services.art.get("ui.lunge").tex);
    if (services.debug && services.overlay) {
      this.debugText = pixelText(this, 0, 0, "", {
        size: 1,
        outline: true,
        originX: 0,
        originY: 1,
        color: 0xc8_ff_e8,
      });
    }
    this.layout();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    registerHud(this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      registerHud(null);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
    });
  }

  private bars(): BarLayout {
    const L = services.layout;
    const u = L.ui;
    const compact = L.uiW < 300;
    const w = (compact ? Math.min(160, L.uiW - 40) : Math.min(110, Math.floor(L.uiW * 0.36))) * u;
    const y = compact ? L.safe.top + 34 * u : L.safe.top + 8 * u;
    return { x: Math.round(L.w / 2 - w / 2), w, y, compact };
  }

  private contestLayout(): ContestLayout {
    const L = services.layout;
    const u = L.ui;
    const bar = this.bars();
    const y = Math.max(bar.y, L.safe.top + 4 * u + this.youText.height);
    const h = 6 * u;
    const labelY = y + h + 3 * u;
    const timerRow = { y: labelY + this.meterLabel.height + 2 * u, h: 9 * u };
    return { x: bar.x, w: bar.w, y, h, labelY, timerRow };
  }

  private readonly layout = (): void => {
    const L = services.layout;
    const u = L.ui;
    const safe = L.safe;
    const pad = 6 * u;
    const bars = this.bars();
    this.pauseBtn.setPosition(L.w - safe.right - pad - 9 * u, safe.top + pad + 9 * u);
    this.scoreText.setPosition(L.w - safe.right - pad - 22 * u, safe.top + pad);
    if (bars.compact) {
      this.multText.setOrigin(0.5, 0);
      this.multText.setPosition(L.w / 2, bars.y + 26 * u);
      this.levelText.setOrigin(0, 1);
    } else {
      this.multText.setOrigin(1, 0);
      this.multText.setPosition(L.w - safe.right - pad - 22 * u, safe.top + pad + 22 * u);
      this.levelText.setOrigin(1, 0.5);
    }
    this.promptText.setPosition(L.w / 2, Math.round(L.h * (L.portrait ? 0.7 : 0.74)));
    this.fitPromptPlate();
    const lungeScale = Math.max(1, Math.round((L.dpr * 76) / 64));
    this.lungeBtn.setScale(lungeScale);
    this.debugText?.setPosition(safe.left + pad, L.h - safe.bottom - pad);
    this.positionLunge();
    this.play?.setBlockZones([
      { x: this.pauseBtn.x, y: this.pauseBtn.y, r: Math.max(16 * u, pauseReach() + 2 * u) },
    ]);
  };

  private positionLunge(): void {
    const L = services.layout;
    const s = this.lungeBtn.scale * 32;
    const margin = 26 * L.dpr + s;
    const x = this.lungeSide === "right" ? L.w - L.safe.right - margin : L.safe.left + margin;
    const y = L.h - L.safe.bottom - margin;
    this.lungeBtn.setPosition(x, y);
  }

  update(_t: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    const sim = run.sim;
    const g = this.g;
    g.clear();
    if (!sim) {
      return;
    }
    const p = sim.player;
    this.fpsAvg = this.fpsAvg * 0.95 + (1 / Math.max(dt, 1 / 240)) * 0.05;
    const visible = run.hudVisible && run.letterbox < 0.5;
    this.drawLetterbox(g);
    this.drawCapsid(sim.player.capsid, sim.player.maxCapsid, visible);
    if (visible && sim.c2 !== null && p.capsid === 1 && p.maxCapsid > 1) {
      this.drawLastPip(g);
    }
    const boss = sim.phase === "boss" && sim.boss ? sim.bossCreature() : undefined;
    if (visible && boss) {
      this.drawContest(g, sim, boss);
    } else if (visible && sim.c2 === null) {
      this.drawGrowth(g, sim.levelProgress(), p.level, sim.growthLocked(), dt);
      this.drawMeter(g, sim);
    }
    if (boss && p.alive && run.letterbox < 0.5) {
      this.drawBossMarker(g, boss);
    }
    this.drawPartPointers(g, sim, dt);
    const bars = this.bars();
    if (bars.compact) {
      const row = visible && boss ? this.contestLayout().timerRow : null;
      this.multText.y = row
        ? row.y + row.h + 2 * services.layout.ui
        : bars.y + 26 * services.layout.ui;
    }
    const proto = sim.c2 !== null;
    this.youText.setVisible(visible && boss !== undefined);
    this.levelText.setVisible(visible && !boss && !proto);
    this.meterLabel.setVisible(visible && (!proto || boss !== undefined));
    this.scoreText.setVisible(visible && !proto);
    this.multText.setVisible(visible && !proto);
    this.pauseBtn.setVisible(visible && !proto);
    if (this.teachText.alpha > 0) {
      this.placeTeach();
    }
    this.teachText.setVisible(visible);
    this.teachPlate.setVisible(visible);
    if (this.titleText.alpha > 0) {
      this.placeTitle();
    }
    this.titleText.setVisible(visible);
    const promptOn = this.threatCard.length === 0;
    this.promptText.setVisible(promptOn);
    this.promptPlate.setVisible(promptOn);
    this.shownScore += (sim.score - this.shownScore) * Math.min(1, dt * 10);
    if (Math.abs(sim.score - this.shownScore) < 1) {
      this.shownScore = sim.score;
    }
    this.scoreText.setText(Math.round(this.shownScore).toLocaleString("en-US"));
    if (p.frenzy > 0) {
      this.multText.setText(`FRENZY ${p.frenzy}  x${sim.scoreMultiplier().toFixed(1)}`);
      this.multText.setTint(
        p.frenzy >= 20 ? COLORS.gold : p.frenzy >= 10 ? COLORS.pink : COLORS.aqua,
      );
    } else {
      this.multText.setText("");
    }
    if (!proto) {
      this.drawFrenzyRing(g, sim);
    }
    this.drawLungeIndicator(g, sim, visible);
    this.drawStick(g);
    if (visible && this.teachRetap) {
      this.drawRetapDemo(g, sim);
    }
    this.updatePops(dt);
    this.updateMarks(dt);
    this.updateKillerTag(dt);
    this.levelFlash = Math.max(0, this.levelFlash - dt * 2);
    this.bossFlash = Math.max(0, this.bossFlash - dt * 3);
    this.updateDrains(g, dt, visible && sim.phase === "boss");
    if (this.debugText) {
      this.debugText.setText(
        [
          `fps ${this.fpsAvg.toFixed(0)}  seed ${formatSeed(sim.seed)}  ${sim.phase}`,
          `r ${p.r.toFixed(1)} zoom ${run.zoom.toFixed(2)} ents ${sim.creatures.length} lv ${p.level} xp ${Math.round(p.xp)}`,
          `t ${sim.run.timeAlive.toFixed(1)}s prog ${(sim.progress() * 100).toFixed(0)}% mut ${sim.picked.join(",")}`,
        ].join("\n"),
      );
    }
  }

  private drawLetterbox(g: Phaser.GameObjects.Graphics): void {
    const L = services.layout;
    const lb = run.letterbox;
    if (lb <= 0.001) {
      return;
    }
    const h = Math.round(L.h * 0.11 * lb);
    g.fillStyle(0x01_04_05, 1);
    g.fillRect(0, 0, L.w, h);
    g.fillRect(0, L.h - h, L.w, h);
  }

  private drawCapsid(capsid: number, max: number, visible: boolean): void {
    const L = services.layout;
    const u = L.ui;
    const full = services.art.get("ui.capsid.full");
    const empty = services.art.get("ui.capsid.empty");
    const scale = Math.max(1, Math.round(u * 0.8));
    while (this.pips.length < max) {
      this.pips.push(this.add.image(0, 0, full.tex).setOrigin(0, 0));
    }
    const pad = 6 * u;
    this.pips.forEach((pip, i) => {
      pip.setVisible(visible && i < max);
      pip.setTexture(i < capsid ? full.tex : empty.tex);
      pip.clearTint();
      pip.setScale(scale);
      pip.setPosition(L.safe.left + pad + i * (full.fw * scale + 2 * u), L.safe.top + pad);
    });
  }

  private drawLastPip(g: Phaser.GameObjects.Graphics): void {
    const pip = this.pips.at(0);
    if (!pip?.visible) {
      return;
    }
    const u = services.layout.ui;
    const pulse = 0.5 + 0.5 * Math.sin((this.time.now / 1000) * flickerRate(6));
    const cx = pip.x + pip.displayWidth / 2;
    const cy = pip.y + pip.displayHeight / 2;
    const r = Math.max(pip.displayWidth, pip.displayHeight) / 2;
    g.lineStyle(Math.max(3, 1.5 * u), 0xff_4b_2b, 0.55 + 0.45 * pulse);
    g.strokeCircle(cx, cy, r + (2 + 3 * pulse) * u);
    pip.setTint(pulse > 0.5 ? 0xff_ff_ff : 0xff_8a_70);
  }

  private drawGrowth(
    g: Phaser.GameObjects.Graphics,
    progress: number,
    level: number,
    locked: boolean,
    dt: number,
  ): void {
    const L = services.layout;
    const u = L.ui;
    const { x, w, y, compact } = this.bars();
    const h = 5 * u;
    if (locked && !this.locked) {
      this.lockT = 0;
      services.audio.play("sfx.ui.back", { volume: 0.7, rate: 0.6 });
    }
    this.locked = locked;
    this.lockT = locked ? Math.min(1, this.lockT + dt * 2.2) : 0;
    g.fillStyle(0x02_0b_0c, 0.85);
    g.fillRect(x - u, y - u, w + 2 * u, h + 2 * u);
    g.fillStyle(locked ? 0x1c_1a_22 : 0x2a_10_30, 1);
    g.fillRect(x, y, w, h);
    const fw = Math.round(w * clamp(progress, 0, 1));
    g.fillStyle(locked ? 0x5d_55_6b : 0xe0_3c_ff, 1);
    g.fillRect(x, y, fw, h);
    g.fillStyle(locked ? 0x8a_82_99 : 0xff_9e_f2, 1);
    g.fillRect(x, y, fw, u);
    if (locked) {
      g.fillStyle(0x0a_09_0e, 0.55);
      for (let sx = x + 2 * u; sx < x + w; sx += 6 * u) {
        g.fillRect(sx, y, 2 * u, h);
      }
      this.drawPadlock(g, x + w + 6 * u, y + h / 2, u);
    }
    const lockFlash = locked ? Math.max(0, 1 - this.lockT * 2.5) : 0;
    const flash = Math.max(this.levelFlash, lockFlash);
    if (flash > 0) {
      g.fillStyle(0xff_ff_ff, flash);
      g.fillRect(x - u, y - u, w + 2 * u, h + 2 * u);
    }
    this.levelText.setTint(locked ? 0x9a_93_a8 : COLORS.white);
    this.levelText.setText(`LV ${level}`);
    if (compact) {
      this.levelText.setPosition(x, y - 2 * u);
    } else {
      this.levelText.setPosition(x - 4 * u, y + h / 2);
    }
  }

  private drawPadlock(g: Phaser.GameObjects.Graphics, cx: number, cy: number, u: number): void {
    const t = this.lockT;
    const drop = Math.round((1 - Phaser.Math.Easing.Bounce.Out(t)) * -10 * u);
    const s = u;
    const bx = Math.round(cx - 3.5 * s);
    const by = Math.round(cy - 1 * s) + drop;
    g.fillStyle(0x02_0b_0c, 0.9 * t);
    g.fillRect(bx - s, by - 5 * s, 9 * s, 10 * s);
    g.fillStyle(0xc9_c2_d6, t);
    g.fillRect(bx + s, by - 4 * s, s, 4 * s);
    g.fillRect(bx + 5 * s, by - 4 * s, s, 4 * s);
    g.fillRect(bx + 2 * s, by - 5 * s, 3 * s, s);
    g.fillStyle(0xf3_d6_6b, t);
    g.fillRect(bx, by, 7 * s, 5 * s);
    g.fillStyle(0x6b_4e_12, t);
    g.fillRect(bx + 3 * s, by + s, s, 2 * s);
  }

  private drawMeter(g: Phaser.GameObjects.Graphics, sim: NonNullable<typeof run.sim>): void {
    const L = services.layout;
    const u = L.ui;
    const bars = this.bars();
    const { x, w } = bars;
    const h = 3 * u;
    const y = bars.y + 9 * u;
    const prog = sim.progress();
    g.fillStyle(0x02_0b_0c, 0.85);
    g.fillRect(x - u, y - u, w + 2 * u, h + 2 * u);
    g.fillStyle(0x2a_0f_0a, 1);
    g.fillRect(x, y, w, h);
    const pulse = prog > 0.85 ? 0.6 + 0.4 * Math.sin(this.time.now / 90) : 1;
    g.fillStyle(0xff_4b_2b, pulse);
    g.fillRect(x, y, Math.round(w * prog), h);
    this.meterLabel.setText(sim.phase === "critical" ? "THE APEX APPROACHES" : "CRITICAL MASS");
    this.meterLabel.setTint(0xff_b8_a8);
    this.meterLabel.setPosition(L.w / 2, y + h + 2 * u);
  }

  private drawContest(
    g: Phaser.GameObjects.Graphics,
    sim: NonNullable<typeof run.sim>,
    boss: Creature,
  ): void {
    const L = services.layout;
    const u = L.ui;
    const { x, w, y, h, labelY } = this.contestLayout();
    const def = bossDef(sim.stage.bossSpecies);
    const span = sim.c2 ? 2.8 : 2.2;
    const ratio = boss.r / Math.max(1, sim.edibleRadius());
    const fill = clamp(ratio / span, 0, 1);
    if (sim.c2 && this.lastFill >= 0 && fill < this.lastFill - 0.004) {
      this.chunk(x + w * fill, x + w * this.lastFill, y, h, def.barColor);
    }
    this.lastFill = fill;
    this.bossGhost = Math.max(this.bossGhost, fill);
    const you = x + Math.round(w / span);
    const end = x + Math.round(w * fill);
    const ghost = x + Math.round(w * clamp(this.bossGhost, 0, 1));
    const now = this.time.now;
    g.fillStyle(0x02_0b_0c, 0.85);
    g.fillRect(x - u, y - u, w + 2 * u, h + 2 * u);
    g.fillStyle(0x1b_1a_22, 1);
    g.fillRect(x, y, w, h);
    if (ghost > end) {
      g.fillStyle(DRAIN_RAIL, 1);
      g.fillRect(end, y, ghost - end, h);
      g.fillStyle(DRAIN_HOT, 0.85);
      g.fillRect(end, y + Math.floor(h / 3), ghost - end, Math.max(1, Math.floor(h / 3)));
    }
    g.fillStyle(boss.edible ? COLORS.aqua : def.barColor, 1);
    g.fillRect(x, y, end - x, h);
    if (boss.edible) {
      const glow = 0.35 + 0.25 * Math.sin((now / 1000) * flickerRate(9));
      g.fillStyle(COLORS.aqua, glow);
      g.fillRect(end, y, you - end, h);
    } else {
      const shift = Math.floor(now / 90) % 4;
      g.fillStyle(COLORS.danger, 0.95);
      g.fillRect(you, y, end - you, h);
      g.fillStyle(0x3a_06_0a, 0.8);
      for (let sx = you + ((shift * u) % (4 * u)); sx < end; sx += 4 * u) {
        g.fillRect(sx, y, Math.min(2 * u, end - sx), h);
      }
      g.fillStyle(0xff_ff_ff, 0.9);
      g.fillRect(you, y, end - you, u);
    }
    g.fillStyle(0x02_0b_0c, 1);
    g.fillRect(you - u, y - 3 * u, 3 * u, h + 6 * u);
    g.fillStyle(boss.edible ? COLORS.aqua : COLORS.white, 1);
    g.fillRect(you, y - 2 * u, u, h + 4 * u);
    if (this.bossFlash > 0) {
      g.fillStyle(0xff_ff_ff, this.bossFlash);
      g.fillRect(x - u, y - u, w + 2 * u, h + 2 * u);
    }
    this.youText.setPosition(you, y - 3 * u);
    this.youText.setTint(boss.edible ? COLORS.aqua : COLORS.white);
    const parts = sim.bossParts();
    this.meterLabel.setText(boss.edible ? `${run.bossName}  -  BITE IT` : run.bossName);
    this.meterLabel.setTint(boss.edible ? COLORS.aqua : def.labelColor);
    this.meterLabel.setPosition(L.w / 2, labelY);
    const lw = this.meterLabel.width;
    for (let i = 0; i < parts.total; i++) {
      g.fillStyle(i < parts.left ? def.partColor : def.partEmptyColor, 1);
      g.fillRect(L.w / 2 + lw / 2 + 4 * u + i * 4 * u, labelY + u, 3 * u, 3 * u);
    }
  }

  pointParts(seconds: number): void {
    this.partPointer = seconds;
  }

  private drawPartPointers(
    g: Phaser.GameObjects.Graphics,
    sim: NonNullable<typeof run.sim>,
    dt: number,
  ): void {
    if (this.partPointer <= 0) {
      return;
    }
    this.partPointer -= dt;
    const boss = sim.bossCreature();
    const lead = boss
      ? sim.creatures.filter((c) => c.alive && c.parentId === boss.id && c.slot < COLONY.leadPair)
      : [];
    if (lead.length < 2) {
      this.partPointer = 0;
      return;
    }
    const L = services.layout;
    const u = L.ui;
    const fade = Math.min(1, this.partPointer / 0.4);
    const bob = Math.sin((this.time.now / 1000) * 6) * 2 * u;
    for (const n of lead) {
      const sx = (n.x - run.camX) * run.zoom + L.w / 2;
      const sy = (n.y - n.r - run.camY) * run.zoom + L.h / 2 - 6 * u + bob;
      const w = 5 * u;
      const h = 6 * u;
      g.fillStyle(0x02_0b_0c, 0.8 * fade);
      g.fillTriangle(sx - w - u, sy - h - u, sx + w + u, sy - h - u, sx, sy + u);
      g.fillStyle(0xf3_f5_6a, fade);
      g.fillTriangle(sx - w, sy - h, sx + w, sy - h, sx, sy);
    }
  }

  private drawBossMarker(g: Phaser.GameObjects.Graphics, boss: Creature): void {
    const L = services.layout;
    const u = L.ui;
    const sx = (boss.x - run.camX) * run.zoom + L.w / 2;
    const sy = (boss.y - run.camY) * run.zoom + L.h / 2;
    const sr = boss.r * run.zoom;
    const top = this.meterLabel.y + this.meterLabel.height + 6 * u;
    const inset = 16 * u;
    const left = L.safe.left + inset;
    const right = L.w - L.safe.right - inset;
    const bottom = L.h - L.safe.bottom - inset;
    const onScreen =
      sx + sr * 0.4 > left &&
      sx - sr * 0.4 < right &&
      sy + sr * 0.4 > top &&
      sy - sr * 0.4 < bottom;
    const color = boss.edible ? COLORS.aqua : COLORS.danger;
    const beat = 0.5 + 0.5 * Math.sin((this.time.now / 1000) * flickerRate(8));
    if (onScreen) {
      if (!boss.edible) {
        return;
      }
      const R = sr + (6 + beat * 3) * u;
      const arm = Math.max(5 * u, sr * 0.28);
      const t = 2 * u;
      for (const [dx, dy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const) {
        const cx = sx + dx * R * 0.72;
        const cy = sy + dy * R * 0.72;
        g.fillStyle(0x02_0b_0c, 0.7);
        g.fillRect(Math.min(cx, cx - dx * arm) + u, cy - t / 2 + u, arm, t);
        g.fillRect(cx - t / 2 + u, Math.min(cy, cy - dy * arm) + u, t, arm);
        g.fillStyle(color, 0.95);
        g.fillRect(Math.min(cx, cx - dx * arm), cy - t / 2, arm, t);
        g.fillRect(cx - t / 2, Math.min(cy, cy - dy * arm), t, arm);
      }
      return;
    }
    const cx = clamp(sx, left, right);
    const cy = clamp(sy, top + inset, bottom);
    const a = Math.atan2(sy - cy, sx - cx);
    const len = (9 + beat * 2) * u;
    const wide = 6 * u;
    const px = -Math.sin(a);
    const py = Math.cos(a);
    const tipX = cx + Math.cos(a) * len * 0.6;
    const tipY = cy + Math.sin(a) * len * 0.6;
    const backX = cx - Math.cos(a) * len * 0.4;
    const backY = cy - Math.sin(a) * len * 0.4;
    g.fillStyle(0x02_0b_0c, 0.75);
    g.fillCircle(cx, cy, len * 0.75);
    g.fillStyle(color, 0.95);
    g.fillTriangle(
      tipX,
      tipY,
      backX + px * wide,
      backY + py * wide,
      backX - px * wide,
      backY - py * wide,
    );
  }

  private drawFrenzyRing(g: Phaser.GameObjects.Graphics, sim: NonNullable<typeof run.sim>): void {
    const p = sim.player;
    if (p.frenzyT <= 0 || p.frenzy <= 0 || !p.alive) {
      return;
    }
    const u = services.layout.ui;
    const k = sim.frenzyRingFill();
    const r = run.playerScreenR * 1.35 + 4 * u;
    const tier = p.frenzy >= 20 ? COLORS.gold : p.frenzy >= 10 ? COLORS.pink : COLORS.aqua;
    const color = sim.mut.hungry ? 0xff_8a_3d : tier;
    g.lineStyle(Math.max(2, u), 0x00_00_00, 0.35);
    g.beginPath();
    g.arc(run.playerScreenX, run.playerScreenY, r, 0, Math.PI * 2);
    g.strokePath();
    g.lineStyle(Math.max(2, u), color, 0.9);
    g.beginPath();
    g.arc(run.playerScreenX, run.playerScreenY, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
    g.strokePath();
  }

  private drawLungeIndicator(
    g: Phaser.GameObjects.Graphics,
    sim: NonNullable<typeof run.sim>,
    visible: boolean,
  ): void {
    const L = services.layout;
    const u = L.ui;
    const prog = sim.lungeCooldownProgress();
    const strike = sim.c2?.strikeReady === true;
    const charges = sim.player.lungeCharges;
    const armed = charges > 0 || strike;
    const touch = L.touch;
    this.lungeGlow = Math.max(0, this.lungeGlow - 0.05);
    if (visible && sim.player.alive && sim.player.lungeActive <= 0) {
      this.drawAim(g, sim, armed);
    }
    this.lungeBtn.setVisible(touch && visible);
    const play = this.play;
    if (touch) {
      const fixed = services.save.data.settings.lungeButton;
      if (fixed !== "auto" || run.input.stickActive) {
        const side = fixed !== "auto" ? fixed : run.input.stickOX < L.w / 2 ? "right" : "left";
        if (side !== this.lungeSide) {
          this.lungeSide = side;
          this.positionLunge();
        }
      }
      const b = this.lungeBtn;
      const radius = b.scale * 30;
      play?.setLungeZone(b.x, b.y, radius * 1.25);
      b.setAlpha(armed ? 1 : 0.45);
      b.setTint(strike && charges <= 0 ? COLORS.gold : charges > 0 ? 0xff_ff_ff : 0x8a_8a_9a);
      if (visible && this.teachLunge) {
        const pulse = 0.5 + 0.5 * Math.sin((this.time.now / 1000) * flickerRate(5));
        g.lineStyle(Math.max(4, 2 * u), COLORS.gold, 0.55 + 0.4 * pulse);
        g.strokeCircle(b.x, b.y, radius + (6 + 5 * pulse) * u);
      }
      if (visible) {
        g.lineStyle(Math.max(3, u), 0x00_00_00, 0.4);
        g.strokeCircle(b.x, b.y, radius + 2 * u);
        g.lineStyle(
          Math.max(3, u),
          strike && charges <= 0 ? COLORS.gold : charges > 0 ? 0xff_9e_f2 : 0xe0_3c_ff,
          1,
        );
        g.beginPath();
        g.arc(
          b.x,
          b.y,
          radius + 2 * u,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * (armed ? 1 : prog),
        );
        g.strokePath();
        for (let i = 0; i < sim.stats.lungeCharges; i++) {
          g.fillStyle(i < charges ? 0xff_ff_ff : 0x4a_2a_55, 1);
          g.fillRect(b.x - radius + i * 4 * u, b.y - radius - 6 * u, 3 * u, 3 * u);
        }
        if (this.lungeGlow > 0) {
          g.lineStyle(Math.max(2, u), 0xff_ff_ff, this.lungeGlow);
          g.strokeCircle(b.x, b.y, radius + (4 + (1 - this.lungeGlow) * 10) * u);
        }
      }
    } else {
      play?.setLungeZone(0, 0, 0);
      if (
        visible &&
        sim.player.alive &&
        (charges < sim.stats.lungeCharges || this.lungeGlow > 0 || strike)
      ) {
        const r = run.playerScreenR + 7 * u;
        g.lineStyle(Math.max(2, Math.round(u * 0.75)), 0x00_00_00, 0.3);
        g.beginPath();
        g.arc(
          run.playerScreenX,
          run.playerScreenY,
          r,
          Math.PI * 0.6,
          Math.PI * 0.6 + Math.PI * 0.8,
        );
        g.strokePath();
        g.lineStyle(
          Math.max(2, Math.round(u * 0.75)),
          strike && charges <= 0 ? COLORS.gold : this.lungeGlow > 0 ? 0xff_ff_ff : 0xff_9e_f2,
          0.85,
        );
        g.beginPath();
        g.arc(
          run.playerScreenX,
          run.playerScreenY,
          r,
          Math.PI * 0.6,
          Math.PI * 0.6 + Math.PI * 0.8 * (armed ? 1 : prog),
        );
        g.strokePath();
      }
    }
  }

  private drawAim(
    g: Phaser.GameObjects.Graphics,
    sim: NonNullable<typeof run.sim>,
    ready: boolean,
  ): void {
    const u = services.layout.ui;
    const aim = sim.lungeAim();
    const a = Math.atan2(aim.y, aim.x);
    const d = run.playerScreenR + (ready ? 7 + Math.sin(this.time.now / 160) : 6) * u;
    const cx = run.playerScreenX + Math.cos(a) * d;
    const cy = run.playerScreenY + Math.sin(a) * d;
    const len = (ready ? 5 : 3.5) * u;
    const wide = (ready ? 4 : 3) * u;
    const px = -Math.sin(a);
    const py = Math.cos(a);
    const tipX = cx + Math.cos(a) * len;
    const tipY = cy + Math.sin(a) * len;
    g.fillStyle(0x00_00_00, ready ? 0.45 : 0.2);
    g.fillTriangle(
      tipX + u,
      tipY + u,
      cx + px * wide + u,
      cy + py * wide + u,
      cx - px * wide + u,
      cy - py * wide + u,
    );
    g.fillStyle(
      ready ? (this.lungeGlow > 0 ? 0xff_ff_ff : 0xff_9e_f2) : 0x8a_6a_96,
      ready ? 0.95 : 0.4,
    );
    g.fillTriangle(tipX, tipY, cx + px * wide, cy + py * wide, cx - px * wide, cy - py * wide);
  }

  private goldBearing(sim: NonNullable<typeof run.sim>): number {
    const c2 = sim.c2;
    const p = sim.player;
    const mother = c2 ? sim.creatureById(c2.id) : undefined;
    let best = mother ? Math.atan2(mother.y - p.y, mother.x - p.x) : -Math.PI / 2;
    let bestD = Infinity;
    for (const id of c2?.ripeIds ?? []) {
      const n = sim.creatureById(id);
      if (n?.alive && n.mode === 1) {
        const d = Math.hypot(n.x - p.x, n.y - p.y);
        if (d < bestD) {
          bestD = d;
          best = Math.atan2(n.y - p.y, n.x - p.x);
        }
      }
    }
    return best;
  }

  private drawRetapDemo(g: Phaser.GameObjects.Graphics, sim: typeof run.sim): void {
    if (!sim) {
      return;
    }
    const L = services.layout;
    const i = run.input;
    const now = this.time.now;
    const R = 44 * L.dpr;
    const tol = RETAP.radius * L.dpr;
    const line = Math.max(2, L.dpr * 1.5);
    const a = this.goldBearing(sim);
    const ax = Math.cos(a);
    const ay = Math.sin(a);
    if (i.stickActive) {
      this.demoActive = true;
      this.demoTip = { x: i.stickX, y: i.stickY, ox: i.stickOX, oy: i.stickOY };
    } else if (this.demoActive) {
      this.demoActive = false;
      this.demoLift = { at: now, ...this.demoTip };
    }
    const pulse = (x: number, y: number, k: number): void => {
      g.lineStyle(line * 1.5, COLORS.gold, 0.9 * (1 - k));
      g.strokeCircle(x, y, tol * (0.35 + 0.75 * k));
    };
    const target = (ox: number, oy: number, alpha: number): void => {
      g.lineStyle(line, COLORS.gold, alpha);
      for (let d = R * 0.2; d < R * 0.8; d += R * 0.24) {
        g.lineBetween(ox + ax * d, oy + ay * d, ox + ax * (d + R * 0.12), oy + ay * (d + R * 0.12));
      }
      g.strokeCircle(ox + ax * R, oy + ay * R, R * 0.42);
    };
    if (i.stickActive) {
      target(i.stickOX, i.stickOY, 0.75);
      const dx = i.stickX - i.stickOX;
      const dy = i.stickY - i.stickOY;
      const d = Math.hypot(dx, dy);
      if (d > R * 0.5 && (dx * ax + dy * ay) / d > Math.cos(Math.PI / 6)) {
        pulse(i.stickX, i.stickY, ((now / 1000) % 0.8) / 0.8);
      }
      return;
    }
    const lift = this.demoLift;
    const since = now - lift.at;
    if (since < 900) {
      g.lineStyle(line, COLORS.aqua, 0.4);
      g.strokeCircle(lift.ox, lift.oy, R);
      g.fillStyle(COLORS.gold, 0.18);
      g.fillCircle(lift.x, lift.y, tol);
      pulse(lift.x, lift.y, (since % 450) / 450);
      return;
    }
    const mirror = this.lungeSide === "left";
    let x = L.portrait ? L.w * 0.25 : L.safe.left + 100 * L.dpr;
    if (mirror) {
      x = L.w - x;
    }
    let y = L.portrait ? L.h - L.safe.bottom - 72 * L.dpr : L.h * 0.7;
    if (lift.at > Number.NEGATIVE_INFINITY) {
      x = lift.ox;
      y = lift.oy;
    }
    const tipX = x + ax * R;
    const tipY = y + ay * R;
    const t = ((now / 1000) % 1.8) / 1.8;
    g.lineStyle(line, COLORS.aqua, 0.55);
    g.strokeCircle(x, y, R);
    target(x, y, 0.45);
    if (t >= 0.58) {
      g.lineStyle(line, COLORS.gold, 0.7);
      g.strokeCircle(tipX, tipY, tol);
    }
    if (t >= 0.74) {
      pulse(tipX, tipY, (t - 0.74) / 0.26);
    }
    let alpha = 0;
    let gx = x;
    let gy = y;
    if (t < 0.12) {
      alpha = 0.7 * (t / 0.12);
    } else if (t < 0.42) {
      const k = (t - 0.12) / 0.3;
      const e = k * k * (3 - 2 * k);
      alpha = 0.7;
      gx = x + ax * R * e;
      gy = y + ay * R * e;
    } else if (t < 0.58) {
      alpha = 0.7;
      gx = tipX;
      gy = tipY;
    } else if (t < 0.66) {
      alpha = 0.7 * (1 - (t - 0.58) / 0.08);
      gx = tipX;
      gy = tipY;
    } else if (t >= 0.74) {
      alpha = 0.7;
      gx = tipX;
      gy = tipY;
    }
    if (alpha > 0) {
      g.fillStyle(0xff_9e_f2, alpha);
      g.fillCircle(gx, gy, R * 0.42);
    }
  }

  private drawStick(g: Phaser.GameObjects.Graphics): void {
    const i = run.input;
    if (!i.stickActive || !run.hudVisible || run.letterbox > 0.5 || run.paused) {
      return;
    }
    const L = services.layout;
    const R = 44 * L.dpr;
    g.lineStyle(Math.max(2, L.dpr * 1.5), 0xff_ff_ff, 0.35);
    g.strokeCircle(i.stickOX, i.stickOY, R);
    g.fillStyle(0xff_ff_ff, 0.08);
    g.fillCircle(i.stickOX, i.stickOY, R);
    const dx = i.stickX - i.stickOX;
    const dy = i.stickY - i.stickOY;
    const d = Math.hypot(dx, dy);
    const k = d > R ? R / d : 1;
    g.fillStyle(0xff_9e_f2, 0.55);
    g.fillCircle(i.stickOX + dx * k, i.stickOY + dy * k, R * 0.42);
  }

  private acquirePop(): Phaser.GameObjects.BitmapText {
    const t =
      this.freePops.pop() ?? pixelText(this, 0, 0, "", { size: 1, bold: true, outline: true });
    t.setVisible(true);
    t.setAlpha(1);
    return t;
  }

  popScore(x: number, y: number, score: number, frenzy: number, pounce: boolean): void {
    if (score <= 0 || this.fatalHold) {
      return;
    }
    if (!pounce && score < POP_BATCH_MAX) {
      const now = this.time.now;
      const b = this.batch;
      if (b && now - b.at < POP_BATCH_MS) {
        b.x = (b.x * b.score + x * score) / (b.score + score);
        b.y = (b.y * b.score + y * score) / (b.score + score);
        b.score += score;
        b.frenzy = Math.max(b.frenzy, frenzy);
        return;
      }
      this.flushBatch();
      this.batch = { x, y, score, frenzy, at: now };
      return;
    }
    this.showPop(x, y, score, frenzy, pounce);
  }

  private flushBatch(): void {
    const b = this.batch;
    this.batch = null;
    if (b && !this.fatalHold) {
      this.showPop(b.x, b.y, b.score, b.frenzy, false);
    }
  }

  private showPop(x: number, y: number, score: number, frenzy: number, pounce: boolean): void {
    const t = this.acquirePop();
    t.setText(`+${score}${pounce ? "!" : ""}`);
    const u = services.layout.ui;
    const size = score >= 60 ? 2 : 1;
    t.setScale(u * size);
    t.setTint(
      pounce ? COLORS.pink : frenzy >= 20 ? COLORS.gold : frenzy >= 10 ? 0xff_c8_f4 : 0xff_ff_ff,
    );
    this.pops.push({ text: t, wx: x, wy: y, age: 0, life: 0.9, rise: 26 * u });
  }

  popText(x: number, y: number, text: string, color: number): void {
    if (this.fatalHold) {
      return;
    }
    const t = this.acquirePop();
    t.setText(text);
    t.setScale(services.layout.ui);
    t.setTint(color);
    this.pops.push({ text: t, wx: x, wy: y, age: 0, life: 0.8, rise: 18 * services.layout.ui });
  }

  private updatePops(dt: number): void {
    if (this.batch && this.time.now - this.batch.at >= POP_BATCH_MS) {
      this.flushBatch();
    }
    const L = services.layout;
    let w = 0;
    for (const pop of this.pops) {
      pop.age += dt;
      if (pop.age >= pop.life) {
        pop.text.setVisible(false);
        this.freePops.push(pop.text);
        continue;
      }
      const k = pop.age / pop.life;
      const sx = (pop.wx - run.camX) * run.zoom + L.w / 2;
      const sy = (pop.wy - run.camY) * run.zoom + L.h / 2;
      const ease = 1 - Math.pow(1 - k, 3);
      pop.text.setPosition(Math.round(sx), Math.round(sy - pop.rise * ease));
      pop.text.setAlpha(k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3);
      this.pops[w++] = pop;
    }
    this.pops.length = w;
  }

  alertMark(id: number): void {
    const t = pixelText(this, 0, 0, "!", {
      size: 2,
      bold: true,
      outline: true,
      color: COLORS.danger,
    });
    this.marks.push({ id, text: t, age: 0 });
  }

  private updateMarks(dt: number): void {
    const L = services.layout;
    let w = 0;
    for (const m of this.marks) {
      m.age += dt;
      const c = run.sim?.creatureById(m.id);
      if (!c || m.age > 0.9) {
        m.text.destroy();
        continue;
      }
      const sx = (c.x - run.camX) * run.zoom + L.w / 2;
      const sy = (c.y - c.r * 1.3 - run.camY) * run.zoom + L.h / 2;
      const bounce = m.age < 0.15 ? (1 - m.age / 0.15) * 8 * L.ui : 0;
      m.text.setPosition(Math.round(sx), Math.round(sy - bounce));
      m.text.setVisible(Math.sin(m.age * 30) > -0.3);
      this.marks[w++] = m;
    }
    this.marks.length = w;
  }

  callout(
    text: string,
    color: number,
    scale: number,
    kind: CalloutKind = "growth",
    interrupt = false,
  ): void {
    if (this.fatalHold) {
      return;
    }
    const req = { text, color, scale, kind, at: this.time.now };
    if (kind === "score") {
      this.showTally(req);
      return;
    }
    if (kind === "growth") {
      this.growthQueue = this.growthQueue.filter(
        (c) => calloutFamily(c.text) !== calloutFamily(text),
      );
      this.growthQueue.push(req);
      if (this.growthQueue.length > 2) {
        this.growthQueue.shift();
      }
      this.pumpGrowth();
      return;
    }
    const family = calloutFamily(text);
    this.calloutQueue = this.calloutQueue.filter((c) => calloutFamily(c.text) !== family);
    const at = interrupt ? 0 : this.calloutQueue.findIndex((c) => rank(c.kind) < rank(kind));
    this.calloutQueue.splice(at < 0 ? this.calloutQueue.length : at, 0, req);
    if (this.calloutQueue.length > 2) {
      this.calloutQueue.length = 2;
    }
    const slot = this.calloutSlot;
    if (!slot) {
      this.showNextCallout();
      return;
    }
    if (rank(kind) < rank(slot.kind)) {
      return;
    }
    if (interrupt) {
      slot.exit.remove();
      const old = slot.text;
      this.calloutSlot = null;
      this.tweens.killTweensOf(old);
      this.tweens.add({ targets: old, alpha: 0, duration: 80, onComplete: () => old.destroy() });
      this.showNextCallout();
      return;
    }
    const now = this.time.now;
    const cut = rank(kind) > rank(slot.kind);
    const exitAt = cut ? now : Math.max(now, slot.shownAt + CALLOUT_MIN_HOLD);
    if (now >= slot.exitAt || exitAt >= slot.exitAt) {
      return;
    }
    slot.exit.remove();
    slot.exitAt = exitAt;
    slot.exit = this.calloutExit(slot.text, exitAt - now, cut ? 120 : 200);
  }

  private centreBusy(): boolean {
    return this.calloutSlot !== null && rank(this.calloutSlot.kind) >= rank("flip");
  }

  private pumpGrowth(): void {
    if (this.growthSlot || this.centreBusy()) {
      return;
    }
    const now = this.time.now;
    this.growthQueue = this.growthQueue.filter((c) => now - c.at < GROWTH_STALE_MS);
    const req = this.growthQueue.shift();
    if (!req) {
      return;
    }
    const L = services.layout;
    const u = L.ui;
    const y = this.meterLabel.y + this.meterLabel.height + 14 * u;
    const t = pixelText(this, L.w / 2, y, req.text, {
      size: 2,
      bold: true,
      outline: true,
      color: req.color,
      fit: titleRoom(),
    });
    this.growthSlot = t;
    this.callouts.push(t);
    t.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.callouts = this.callouts.filter((c) => c !== t);
      if (this.growthSlot === t) {
        this.growthSlot = null;
      }
    });
    const target = t.scaleX;
    t.setScale(target * 1.4);
    t.setAlpha(0);
    this.tweens.add({ targets: t, scale: target, alpha: 1, duration: 200, ease: "Back.Out" });
    this.tweens.add({
      targets: t,
      alpha: 0,
      y: y - 6 * u,
      delay: this.growthQueue.length > 0 ? 700 : 1100,
      duration: 300,
      ease: "Quad.In",
      onComplete: () => {
        t.destroy();
        this.pumpGrowth();
      },
    });
  }

  private showTally(req: CalloutReq): void {
    if (this.centreBusy()) {
      return;
    }
    const L = services.layout;
    const u = L.ui;
    if (this.tally) {
      this.tweens.killTweensOf(this.tally);
      this.tally.destroy();
    }
    const t = pixelText(
      this,
      this.multText.x,
      this.multText.y + this.multText.height + 3 * u,
      req.text,
      {
        size: 2,
        bold: true,
        outline: true,
        originX: 1,
        originY: 0,
        color: req.color,
      },
    );
    this.tally = t;
    this.callouts.push(t);
    t.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.callouts = this.callouts.filter((c) => c !== t);
      if (this.tally === t) {
        this.tally = null;
      }
    });
    const target = t.scaleX;
    t.setScale(target * 1.5);
    this.tweens.add({ targets: t, scale: target, duration: 180, ease: "Back.Out" });
    this.tweens.add({
      targets: t,
      alpha: 0,
      delay: 900,
      duration: 300,
      onComplete: () => t.destroy(),
    });
  }

  private showNextCallout(): void {
    const req = this.calloutQueue.shift();
    if (!req) {
      this.pumpGrowth();
      return;
    }
    if (rank(req.kind) >= rank("flip")) {
      this.yieldToCentre();
    }
    const L = services.layout;
    const t = pixelText(this, L.w / 2, L.h * 0.3, req.text, {
      size: req.scale >= 1.2 ? 3 : 2,
      bold: true,
      outline: true,
      color: req.color,
      fit: titleRoom(),
    });
    this.callouts.push(t);
    t.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.callouts = this.callouts.filter((c) => c !== t);
      if (this.calloutSlot?.text === t) {
        this.calloutSlot = null;
      }
    });
    const target = t.scaleX;
    t.setScale(target * 1.8);
    t.setAlpha(0);
    this.tweens.add({ targets: t, scale: target, alpha: 1, duration: 220, ease: "Back.Out" });
    const now = this.time.now;
    const hold = this.calloutQueue.length > 0 ? CALLOUT_MIN_HOLD : 900 * req.scale;
    this.calloutSlot = {
      text: t,
      kind: req.kind,
      shownAt: now,
      exitAt: now + hold,
      exit: this.calloutExit(t, hold, 380),
    };
  }

  private yieldToCentre(): void {
    for (const t of [this.growthSlot, this.tally]) {
      if (t) {
        this.tweens.killTweensOf(t);
        this.tweens.add({ targets: t, alpha: 0, duration: 100, onComplete: () => t.destroy() });
      }
    }
  }

  private calloutExit(
    t: Phaser.GameObjects.BitmapText,
    delay: number,
    duration: number,
  ): Phaser.Tweens.Tween {
    return this.tweens.add({
      targets: t,
      y: t.y - 10 * services.layout.ui,
      alpha: 0,
      delay,
      duration,
      ease: "Quad.In",
      onComplete: () => {
        t.destroy();
        this.showNextCallout();
      },
    });
  }

  private toastY(): number {
    const L = services.layout;
    const u = L.ui;
    const y = L.h - L.safe.bottom - (L.touch && L.portrait ? 100 : 24) * u;
    return run.letterbox > 0 ? Math.min(y, Math.round(L.h * 0.89) - 19 * u) : y;
  }

  unlockToast(kind: string, name: string, color: number, icon: string): void {
    if (this.fatalHold) {
      return;
    }
    const box = showUnlockToast(this, this.toastY(), kind, name, color, icon);
    this.toasts.push(box);
    box.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.toasts = this.toasts.filter((b) => b !== box);
    });
  }

  threatCallout(name: string): void {
    if (this.fatalHold) {
      return;
    }
    const L = services.layout;
    const u = L.ui;
    for (const o of this.threatCard) {
      this.tweens.killTweensOf(o);
      o.destroy();
    }
    const y = Math.min(L.h * 0.78, this.toastY() - 38 * u);
    const label = pixelText(this, L.w / 2, y - 10 * u, "NEW THREAT", {
      size: 1,
      bold: true,
      outline: true,
      color: 0xff_b8_a8,
    });
    const t = pixelText(this, L.w / 2, y + 5 * u, name, {
      size: 2,
      bold: true,
      outline: true,
      color: COLORS.danger,
    });
    this.threatCard = [label, t];
    for (const o of this.threatCard) {
      this.callouts.push(o);
      o.once(Phaser.GameObjects.Events.DESTROY, () => {
        this.callouts = this.callouts.filter((c) => c !== o);
        this.threatCard = this.threatCard.filter((c) => c !== o);
      });
      const target = o.scaleX;
      o.setScale(target * 1.6);
      o.setAlpha(0);
      this.tweens.add({ targets: o, scale: target, alpha: 1, duration: 200, ease: "Back.Out" });
      this.tweens.add({
        targets: o,
        alpha: 0,
        delay: 1500,
        duration: 350,
        ease: "Quad.In",
        onComplete: () => o.destroy(),
      });
    }
  }

  banner(text: string, color: number): void {
    const L = services.layout;
    const t = pixelText(this, L.w / 2, L.h / 2, text, {
      size: 4,
      bold: true,
      outline: true,
      color,
      fit: L.w * 0.78,
    });
    this.callouts.push(t);
    t.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.callouts = this.callouts.filter((c) => c !== t);
    });
    const s = t.scaleX;
    t.setAlpha(0);
    t.setScale(s, s * 0.12);
    this.tweens.add({ targets: t, scaleY: s, alpha: 1, duration: 260, ease: "Back.Out" });
    this.tweens.add({
      targets: t,
      alpha: 0,
      scaleX: s * 1.1,
      delay: 1800,
      duration: 400,
      onComplete: () => t.destroy(),
    });
  }

  stageCard(index: number, name: string, subtitle: string, color: number = COLORS.lime): void {
    const L = services.layout;
    const u = L.ui;
    const cy = L.h * 0.42;
    const small = pixelText(this, L.w / 2, cy - 22 * u, `STAGE ${index}`, {
      size: 1,
      bold: true,
      outline: true,
      color: COLORS.dim,
    });
    const big = pixelText(this, L.w / 2, cy, name.toUpperCase(), {
      size: 4,
      bold: true,
      outline: true,
      color,
      fit: titleRoom(),
    });
    const sub = pixelText(this, L.w / 2, cy + big.height / 2 + 14 * u, subtitle, {
      size: 1,
      outline: true,
      color: 0xcf_e9_e3,
      maxWidth: Math.min(titleRoom(), 220 * u),
      align: 1,
    });
    const parts = [small, big, sub];
    for (const p of parts) {
      p.setAlpha(0);
    }
    this.time.delayedCall(0, () => this.showStageCard(small, big, sub));
  }

  private showStageCard(
    small: Phaser.GameObjects.BitmapText,
    big: Phaser.GameObjects.BitmapText,
    sub: Phaser.GameObjects.BitmapText,
  ): void {
    const u = services.layout.ui;
    for (const [i, p] of this.stackAbovePlayer(small, big, sub).entries()) {
      const y = p.y;
      p.y = y + 8 * u;
      this.tweens.add({
        targets: p,
        alpha: 1,
        y,
        delay: 150 + i * 140,
        duration: 320,
        ease: "Cubic.Out",
      });
      this.tweens.add({
        targets: p,
        alpha: 0,
        y: y - 8 * u,
        delay: 1850 + i * 60,
        duration: 320,
        ease: "Cubic.In",
        onComplete: () => p.destroy(),
      });
    }
  }

  private stackAbovePlayer(
    small: Phaser.GameObjects.BitmapText,
    big: Phaser.GameObjects.BitmapText,
    sub: Phaser.GameObjects.BitmapText,
  ): Array<Phaser.GameObjects.BitmapText> {
    const L = services.layout;
    const u = L.ui;
    const gap = 3 * u;
    const top = Math.max(this.meterLabel.y + this.meterLabel.height, L.h * 0.12) + 4 * u;
    const bottom = cardFloor(
      run.playerScreenY,
      run.playerScreenR,
      OPENING.ceiling * run.zoom,
      8 * u,
    );
    const input = (): CardInput => ({
      top,
      bottom,
      gap,
      small: small.height,
      big: big.height,
      bigScale: big.scaleX,
      bigLeast: Math.max(1, Math.round(big.scaleX / 2)),
      bigStep: Math.max(1, Math.round(u)),
      sub: sub.height,
    });
    if (small.height + big.height + sub.height + gap * 2 > bottom - top) {
      sub.setMaxWidth(titleRoom());
    }
    const card = layoutStageCard(input());
    big.setScale(card.bigScale);
    big.y = card.bigY;
    sub.y = card.subY;
    if (card.smallY === null) {
      small.destroy();
      return [big, sub];
    }
    small.y = card.smallY;
    return [small, big, sub];
  }

  bossCard(name: string, subtitle: string, color: number = COLORS.lime): void {
    const L = services.layout;
    const u = L.ui;
    const y = L.h - L.h * 0.11 * 0.5;
    const t = pixelText(this, -L.w, L.h * 0.11 * 0.5, name, {
      size: 3,
      bold: true,
      outline: true,
      color,
      fit: titleRoom(),
    });
    const s = pixelText(this, L.w * 2, y, subtitle.toUpperCase(), {
      size: 1,
      bold: true,
      outline: true,
      color: 0xff_b8_a8,
    });
    this.tweens.add({ targets: t, x: L.w / 2, duration: 420, ease: "Back.Out", delay: 250 });
    this.tweens.add({ targets: s, x: L.w / 2, duration: 420, ease: "Back.Out", delay: 400 });
    this.tweens.add({
      targets: [t, s],
      alpha: 0,
      delay: 2300,
      duration: 300,
      onComplete: () => {
        t.destroy();
        s.destroy();
      },
    });
    void u;
  }

  fatal(killerId: number, killerName: string, wx: number, wy: number): void {
    this.fatalHold = true;
    this.calloutQueue = [];
    this.calloutSlot = null;
    this.growthQueue = [];
    this.batch = null;
    const shown = this.callouts;
    this.callouts = [];
    this.threatCard = [];
    for (const t of shown) {
      this.tweens.killTweensOf(t);
      t.destroy();
    }
    for (const pop of this.pops) {
      pop.text.setVisible(false);
      this.freePops.push(pop.text);
    }
    this.pops.length = 0;
    const toasts = this.toasts;
    this.toasts = [];
    for (const box of toasts) {
      this.tweens.killTweensOf(box);
      box.destroy();
    }
    for (const m of this.marks) {
      m.text.destroy();
    }
    this.marks.length = 0;
    if (killerName) {
      const t = pixelText(this, 0, 0, killerName.toUpperCase(), {
        size: 1,
        bold: true,
        outline: true,
        color: COLORS.danger,
      });
      this.killerTag = { id: killerId, text: t, age: 0, wx, wy };
      this.updateKillerTag(0);
    }
  }

  private updateKillerTag(dt: number): void {
    const m = this.killerTag;
    if (!m) {
      return;
    }
    const L = services.layout;
    m.age += dt;
    const c = m.id > 0 ? run.sim?.creatureById(m.id) : undefined;
    if (c?.alive) {
      m.wx = c.x;
      m.wy = c.y - c.r;
    }
    if (m.age > 1.8) {
      this.tweens.add({
        targets: m.text,
        alpha: 0,
        duration: 200,
        onComplete: () => m.text.destroy(),
      });
      this.killerTag = null;
      return;
    }
    const sx = (m.wx - run.camX) * run.zoom + L.w / 2;
    const sy = (m.wy - run.camY) * run.zoom + L.h / 2;
    const pop = m.age < 0.18 ? 1 + (1 - m.age / 0.18) * 0.6 : 1;
    m.text.setScale(L.ui * pop);
    m.text.setPosition(Math.round(sx), Math.round(sy - 8 * L.ui));
  }

  clearCallouts(): void {
    this.calloutQueue = [];
    this.calloutSlot = null;
    this.growthQueue = [];
    this.growthSlot = null;
    this.tally = null;
    this.batch = null;
    for (const t of this.callouts) {
      this.tweens.killTweensOf(t);
      this.tweens.add({ targets: t, alpha: 0, duration: 120, onComplete: () => t.destroy() });
    }
  }

  bossHurt(): void {
    this.bossFlash = 1;
  }

  bossDrain(x: number, y: number, self: boolean): void {
    this.drains.push({ wx: x, wy: y, age: 0, self, seed: Math.random() * 1000, landed: false });
    this.ghostHold = Math.max(this.ghostHold, DRAIN.travel + DRAIN.ghostHold);
  }

  private updateDrains(g: Phaser.GameObjects.Graphics, dt: number, on: boolean): void {
    if (!on) {
      this.drains.length = 0;
      this.bossGhost = -1;
      this.ghostHold = 0;
      return;
    }
    if (this.ghostHold > 0) {
      this.ghostHold -= dt;
    } else if (this.bossGhost > 0) {
      this.bossGhost -= dt * DRAIN.ghostRate;
    }
    const L = services.layout;
    const u = L.ui;
    const bars = this.bars();
    const tx = bars.x + bars.w * Math.max(0, this.bossGhost);
    const ty = bars.y + 3 * u;
    let w = 0;
    for (const d of this.drains) {
      d.age += dt;
      if (d.age > DRAIN.travel + DRAIN.linger) {
        continue;
      }
      const sx = (d.wx - run.camX) * run.zoom + L.w / 2;
      const sy = (d.wy - run.camY) * run.zoom + L.h / 2;
      const k = clamp(d.age / DRAIN.travel, 0, 1);
      const head = k * k * (3 - 2 * k);
      const hx = sx + (tx - sx) * head;
      const hy = sy + (ty - sy) * head;
      const fade = d.age < DRAIN.travel ? 1 : 1 - (d.age - DRAIN.travel) / DRAIN.linger;
      const width = (d.self ? 3 : 2) * u;
      const dx = hx - sx;
      const dy = hy - sy;
      const n = 10;
      const len = Math.hypot(dx, dy) || 1;
      g.lineStyle(width * 2.2, DRAIN_RAIL, 0.35 * fade);
      g.lineBetween(sx, sy, hx, hy);
      g.lineStyle(width, DRAIN_HOT, 0.95 * fade);
      g.beginPath();
      g.moveTo(sx, sy);
      for (let i = 1; i < n; i++) {
        const t = i / n;
        const wob = Math.sin(d.seed + i * 2.3 + d.age * 40) * 5 * u * Math.sin(Math.PI * t);
        g.lineTo(sx + dx * t + (-dy / len) * wob, sy + dy * t + (dx / len) * wob);
      }
      g.lineTo(hx, hy);
      g.strokePath();
      g.fillStyle(0xff_ff_ff, fade);
      g.fillCircle(hx, hy, width * 1.6);
      if (!d.landed && d.age >= DRAIN.travel) {
        d.landed = true;
        this.bossFlash = 1;
      }
      this.drains[w++] = d;
    }
    this.drains.length = w;
  }

  levelUp(level: number): void {
    this.levelFlash = 1;
    void level;
  }

  capsidLost(capsid: number): void {
    const pip = this.pips[capsid];
    if (!pip) {
      return;
    }
    const L = services.layout;
    for (let i = 0; i < 6; i++) {
      const shard = this.add.image(
        pip.x + pip.displayWidth / 2,
        pip.y + pip.displayHeight / 2,
        "fx.square",
      );
      shard.setScale(L.ui);
      shard.setTint(i % 2 ? 0xff_9e_f2 : 0xff_ff_ff);
      const a = Math.random() * Math.PI * 2;
      this.tweens.add({
        targets: shard,
        x: shard.x + Math.cos(a) * 24 * L.ui,
        y: shard.y + Math.sin(a) * 24 * L.ui + 10 * L.ui,
        alpha: 0,
        angle: 180,
        duration: 520,
        ease: "Quad.Out",
        onComplete: () => shard.destroy(),
      });
    }
    this.tweens.add({ targets: pip, x: pip.x + 2 * L.ui, duration: 40, yoyo: true, repeat: 3 });
  }

  capsidGained(capsid: number): void {
    const pip = this.pips[capsid - 1];
    if (!pip) {
      return;
    }
    const s = pip.scale;
    pip.setScale(s * 1.6);
    this.tweens.add({ targets: pip, scale: s, duration: 300, ease: "Back.Out" });
  }

  lungeReady(): void {
    this.lungeGlow = 1;
  }

  private chunk(x0: number, x1: number, y: number, h: number, color: number): void {
    const u = services.layout.ui;
    const piece = this.add
      .rectangle((x0 + x1) / 2, y + h / 2, Math.max(2 * u, x1 - x0), h + 2 * u, color, 1)
      .setStrokeStyle(u, 0xff_ff_ff, 0.9);
    this.tweens.add({
      targets: piece,
      y: y + h / 2 + 18 * u,
      x: (x0 + x1) / 2 + 6 * u,
      angle: 24,
      alpha: 0,
      duration: 700,
      ease: "Quad.In",
      onComplete: () => piece.destroy(),
    });
  }

  teach(text: string, color: number, lunge: boolean, retap = false): void {
    const t = this.teachText;
    const plate = this.teachPlate;
    this.tweens.killTweensOf([t, plate]);
    this.teachLunge = lunge && text !== "";
    this.teachRetap = retap && text !== "";
    if (!text) {
      this.tweens.add({ targets: [t, plate], alpha: 0, duration: 250 });
      return;
    }
    this.teachColor = color;
    t.setText(text);
    t.setTint(color);
    this.placeTeach();
    t.setAlpha(0);
    plate.setAlpha(0);
    this.tweens.add({ targets: t, alpha: 1, duration: 260 });
    this.tweens.add({ targets: plate, alpha: 0.85, duration: 260 });
  }

  phaseTitle(text: string, color: number): void {
    const t = this.titleText;
    this.tweens.killTweensOf(t);
    t.setText(text);
    t.setTint(color);
    this.placeTitle();
    t.setAlpha(0);
    t.setScale(this.titleScale * 1.25);
    this.tweens.add({
      targets: t,
      alpha: 1,
      scale: this.titleScale,
      duration: 220,
      ease: "Back.Out",
    });
    this.tweens.add({ targets: t, alpha: 0, delay: 1700, duration: 450 });
  }

  private placeTitle(): void {
    const L = services.layout;
    const t = this.titleText;
    const f = run.protoFrame;
    let x = L.w / 2;
    let y = Math.round(L.h * 0.3);
    if (f) {
      if (L.portrait) {
        const top = L.safe.top + 100 * L.dpr;
        y = Math.round((top + f.cy - f.r) / 2);
      } else {
        const left = this.lungeSide === "left" && L.touch;
        const edge = left ? L.w - L.safe.right : L.safe.left;
        const inner = left ? f.cx + f.r : f.cx - f.r;
        x = Math.round((edge + inner) / 2);
        y = Math.round(L.h * 0.36);
      }
    }
    t.setOrigin(0.5, 0.5);
    t.setPosition(x, y);
  }

  private placeTeach(): void {
    const L = services.layout;
    const u = L.ui;
    const t = this.teachText;
    const f = run.protoFrame;
    const pad = 8 * u;
    let x = L.w / 2;
    let y = Math.round(L.h * 0.7);
    let maxW = L.w - 2 * pad;
    if (f) {
      if (L.portrait) {
        const thumb = L.h - L.safe.bottom - (L.touch ? 140 : 24) * L.dpr;
        y = Math.round((f.cy + f.r + thumb) / 2);
      } else {
        const left = this.lungeSide === "left" && L.touch;
        const edge = left ? L.safe.left : L.w - L.safe.right;
        const inner = left ? f.cx - f.r : f.cx + f.r;
        x = Math.round((edge + inner) / 2);
        maxW = Math.max(60 * u, Math.abs(edge - inner) - 2 * pad);
        y = Math.round(L.h * 0.36);
      }
    }
    t.setMaxWidth(maxW);
    t.setCenterAlign();
    t.setOrigin(0.5, 0.5);
    t.setPosition(x, y);
    this.teachPlate.setPosition(x, y);
    this.teachPlate.setSize(t.width + 12 * u, t.height + 8 * u);
    this.teachPlate.setOrigin(0.5, 0.5);
    this.teachPlate.setStrokeStyle(u, this.teachColor, 0.9);
  }

  prompt(text: string, color: number): void {
    const t = this.promptText;
    const plate = this.promptPlate;
    this.tweens.killTweensOf([t, plate]);
    if (!text) {
      this.tweens.add({ targets: [t, plate], alpha: 0, duration: 250 });
      return;
    }
    t.setText(text);
    this.fitPromptPlate();
    plate.setStrokeStyle(services.layout.ui, color, 1);
    t.setAlpha(0);
    plate.setAlpha(0);
    const y = t.y;
    t.y = y + 6 * services.layout.ui;
    this.tweens.add({ targets: [t, plate], alpha: 1, duration: 280 });
    this.tweens.add({ targets: t, y, duration: 320, ease: "Back.Out" });
    this.tweens.add({
      targets: plate,
      scaleX: 1.04,
      scaleY: 1.12,
      duration: 650,
      yoyo: true,
      repeat: -1,
      ease: "Sine.InOut",
    });
  }

  private fitPromptPlate(): void {
    const u = services.layout.ui;
    const t = this.promptText;
    this.promptPlate.setPosition(t.x, t.y);
    this.promptPlate.setSize(t.width + 12 * u, t.height + 6 * u);
  }
}
