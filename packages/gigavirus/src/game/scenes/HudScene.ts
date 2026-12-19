import Phaser from "phaser";
import { bossDef } from "../../sim/bosses.ts";
import { clamp } from "../../sim/math.ts";
import { MUTATION_TUNING } from "../../sim/mutationTuning.ts";
import { OPENING } from "../../sim/opening.ts";
import { formatSeed } from "../../sim/rng.ts";
import type { Creature } from "../../sim/types.ts";
import { padArtScale } from "../input/touchDash.ts";
import { run } from "../run.ts";
import { flickerRate, services } from "../services.ts";
import { planBankedPips } from "../ui/bankedPips.ts";
import { CardBand } from "../ui/cardBand.ts";
import { markShown, placeMark } from "../ui/markPlace.ts";
import type { MarkInput, MarkSide, MarkSpot } from "../ui/markPlace.ts";
import { guardCard, planAgainstPath, planClearOf, popScale } from "../ui/threatCard.ts";
import { placeToast, toastCovers } from "../ui/toastPlace.ts";
import { slotBelow, TEXT_RANK, yielders } from "../ui/hudSlots.ts";
import { join, joins, popSize } from "../ui/popGroup.ts";
import type { PopGroup } from "../ui/popGroup.ts";
import type { HudText } from "../ui/hudSlots.ts";
import type { BodyPath, Disk, ThreatCardInput } from "../ui/threatCard.ts";
import { cardFloor, layoutStageCard } from "../ui/cardLayout.ts";
import type { CardInput } from "../ui/cardLayout.ts";
import type { Box } from "../ui/fitPlan.ts";
import { fitHud } from "../ui/hudFit.ts";
import type { HudFit } from "../ui/hudFit.ts";
import { showUnlockToast } from "../ui/toast.ts";
import { COLORS, nine, pixelText, textScale, titleRoom, touchReach } from "../ui/widgets.ts";
import { registerHud } from "./hudBus.ts";
import type { CalloutKind, HudApi } from "./hudBus.ts";
import { THUMB_CSS, activePlay } from "./PlayScene.ts";
import type { PlayScene } from "./PlayScene.ts";

/** The disk around a box, for the pop-in check that takes disks. */
function boxDisk(b: Box): Disk {
  return { x: b.x + b.w / 2, y: b.y + b.h / 2, r: Math.hypot(b.w, b.h) / 2 };
}

function box(o: { getBounds(): Phaser.Geom.Rectangle }): Box {
  const b = o.getBounds();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
}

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
  side?: MarkSide;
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

interface ToastReq {
  kind: string;
  name: string;
  color: number;
  icon: string;
}

interface PopBatch {
  x: number;
  y: number;
  score: number;
  frenzy: number;
  at: number;
}

const CALLOUT_MIN_HOLD = 600;
const MARK_LIFE = 0.9;
/** Every card stays fully readable at least this long, in seconds; placement looks this far along the body's course. */
const MIN_READ = 1.2;
/** The least margin the card keeps from the sides of the safe area, in CSS pixels. */
const CARD_EDGE_CSS = 6;
/** The class card's life on screen: 1.5 s held, then a 0.35 s fade. */
const CARD_MS = 1850;
/** How far ahead the live guard looks along the announced body's course, in seconds. */
const GUARD_AHEAD = 0.2;
/** The margin, in UI units, a class card is placed with from another threat's body, so the name reads as no one else's. */
const THREAT_PAD = 8;
/** Seconds ahead another threat's course is sampled for the card's placement: through its first read. */
const THREAT_AHEAD = [0.15, 0.3, 0.45, 0.6, 0.9];
const CARD_SLIDE_MS = 140;
const SWIMMER_CLEAR_CSS = 110;
const GROWTH_STALE_MS = 3000;
/** Score pops draw at the base depth; banners, toasts, the class card and callouts over them; "!" marks over all. */
const DEPTH = { over: 2, mark: 3 } as const;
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

function padCovers(
  sim: NonNullable<typeof run.sim>,
  b: { x: number; y: number; r: number },
): boolean {
  const L = services.layout;
  for (const c of sim.creatures) {
    if (!c.alive) {
      continue;
    }
    const sx = (c.x - run.camX) * run.zoom + L.w / 2;
    const sy = (c.y - run.camY) * run.zoom + L.h / 2;
    if (Math.hypot(sx - b.x, sy - b.y) < b.r * 0.8 + c.r * run.zoom) {
      return true;
    }
  }
  return false;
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
  private padDim = 0;
  private padG!: Phaser.GameObjects.Graphics;
  private dashLabel!: Phaser.GameObjects.BitmapText;
  private lungeGlow = 0;
  private shownScore = 0;
  private pops: Array<Pop> = [];
  private freePops: Array<Phaser.GameObjects.BitmapText> = [];
  private marks: Array<Mark> = [];
  private promptText!: Phaser.GameObjects.BitmapText;
  private promptPlate!: Phaser.GameObjects.Rectangle;
  private levelFlash = 0;
  private bankedT = 0;
  private hudFit: HudFit | null = null;
  private scoreW = 0;
  private multW = 0;
  private capsidCount!: Phaser.GameObjects.BitmapText;
  private lockT = 0;
  private locked = false;
  private bossFlash = 0;
  private bossFed = 0;
  private drains: Array<Drain> = [];
  private bossGhost = -1;
  private ghostHold = 0;
  private debugText: Phaser.GameObjects.BitmapText | null = null;
  private fpsAvg = 60;
  private callouts: Array<Phaser.GameObjects.BitmapText> = [];
  private threatCard: Array<Phaser.GameObjects.BitmapText> = [];
  private banners: Array<Phaser.GameObjects.BitmapText> = [];
  private calloutSlot: CalloutSlot | null = null;
  private toasts: Array<Phaser.GameObjects.Container> = [];
  private killerTag: KillerTag | null = null;
  private fatalHold = false;
  private calloutQueue: Array<CalloutReq> = [];
  private growthSlot: Phaser.GameObjects.BitmapText | null = null;
  private growthQueue: Array<CalloutReq> = [];
  private growthReq: CalloutReq | null = null;
  private tally: Phaser.GameObjects.BitmapText | null = null;
  private tallyReq: CalloutReq | null = null;
  private heldScore: CalloutReq | null = null;
  private band = new CardBand<CalloutReq, CalloutReq, ToastReq>();
  private cardRect: Box | null = null;
  private cardId: number | undefined = undefined;
  private cardSize = { w: 0, h: 0 };
  private cardSizes = new Map<string, ThreatCardInput["card"]>();
  private cardSliding = false;
  private cardEndsAt = 0;
  private toastReqs = new Map<Phaser.GameObjects.Container, ToastReq>();
  private stageTexts: Array<Phaser.GameObjects.BitmapText> = [];
  private yielded = new Set<Phaser.GameObjects.GameObject>();
  private probeW = 0;
  private popGroups = new Map<Pop, PopGroup>();
  private camLast: { x: number; y: number } | null = null;
  private camV = { x: 0, y: 0 };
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
    this.banners = [];
    this.calloutSlot = null;
    this.calloutQueue = [];
    this.growthSlot = null;
    this.growthQueue = [];
    this.growthReq = null;
    this.tally = null;
    this.tallyReq = null;
    this.heldScore = null;
    this.band = new CardBand();
    this.cardRect = null;
    this.cardId = undefined;
    this.cardSize = { w: 0, h: 0 };
    this.cardSizes = new Map();
    this.cardSliding = false;
    this.cardEndsAt = 0;
    this.toastReqs = new Map();
    this.stageTexts = [];
    this.yielded = new Set();
    this.probeW = 0;
    this.popGroups = new Map();
    this.camLast = null;
    this.camV = { x: 0, y: 0 };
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
    this.padDim = 0;
    this.levelFlash = 0;
    this.bankedT = 0;
    this.hudFit = null;
    this.scoreW = 0;
    this.multW = 0;
    this.lockT = 0;
    this.locked = false;
    this.bossFlash = 0;
    this.bossFed = 0;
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
    this.capsidCount = pixelText(this, 0, 0, "", {
      size: 1,
      bold: true,
      outline: true,
      originX: 0,
      originY: 0.5,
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
    this.padG = this.add.graphics();
    this.dashLabel = pixelText(this, 0, 0, "DASH", {
      size: 1,
      bold: true,
      outline: true,
      originY: 1,
    });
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
    this.game.events.on(Phaser.Core.Events.POST_STEP, this.guardTexts, this);
    registerHud(this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      registerHud(null);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
      this.game.events.off(Phaser.Core.Events.POST_STEP, this.guardTexts, this);
    });
  }

  private bars(): BarLayout {
    const f = this.hudFit ?? this.fitTop();
    return { x: f.x, w: f.w, y: f.y, compact: f.compact };
  }

  private fitTop(multW?: number): HudFit {
    const L = services.layout;
    const u = L.ui;
    const full = services.art.get("ui.capsid.full");
    const sim = run.sim;
    const boss = sim?.phase === "boss" && sim.boss !== undefined;
    if (sim) {
      this.levelText.setText(`LV ${sim.player.level}`);
      this.capsidCount.setText(`${sim.player.capsid}/${sim.player.maxCapsid}`);
    }
    this.scoreW = Math.max(this.scoreW, this.scoreText.displayWidth);
    this.multW = Math.max(this.multW, this.multText.text ? this.multText.displayWidth : 0);
    const fit = fitHud({
      w: L.w,
      h: L.h,
      safe: L.safe,
      u,
      uiW: L.uiW,
      capsid: {
        count: sim?.player.maxCapsid ?? 0,
        fw: full.fw,
        fh: full.fh,
        scale: Math.max(1, Math.round(u * 0.8)),
      },
      boss,
      label: { w: this.levelText.displayWidth, h: this.levelText.displayHeight },
      score: { w: this.scoreW, h: this.scoreText.displayHeight },
      line: this.levelText.displayHeight,
      multW: multW ?? this.multW,
      countW: this.capsidCount.displayWidth,
      meterW: this.meterLabel.displayWidth,
      meterH: this.meterLabel.displayHeight,
      youW: this.youText.displayWidth,
    });
    if (multW === undefined) {
      this.hudFit = fit;
    }
    return fit;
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
    this.hudFit = null;
    this.probeW = 0;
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
    this.meterLabel.setCenterAlign();
    this.meterLabel.setMaxWidth(Math.floor(L.w - safe.left - safe.right - 12 * u));
    this.promptText.setPosition(L.w / 2, Math.round(L.h * (L.portrait ? 0.7 : 0.74)));
    this.fitPromptPlate();
    this.lungeBtn.setScale(padArtScale(L.dpr));
    this.debugText?.setPosition(safe.left + pad, L.h - safe.bottom - pad);
    this.play?.setBlockZones([
      { x: this.pauseBtn.x, y: this.pauseBtn.y, r: Math.max(16 * u, pauseReach() + 2 * u) },
    ]);
  };

  update(_t: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    const sim = run.sim;
    const g = this.g;
    g.clear();
    this.padG.clear();
    if (!sim) {
      return;
    }
    const p = sim.player;
    this.trackCamera(dt);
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
    const wasCompact = this.hudFit?.compact;
    if (this.fitTop().compact !== wasCompact) {
      this.layout();
    }
    this.fpsAvg = this.fpsAvg * 0.95 + (1 / Math.max(dt, 1 / 240)) * 0.05;
    const visible = run.hudVisible && run.letterbox < 0.5;
    this.drawLetterbox(g);
    this.drawCapsid(sim.player.capsid, sim.player.maxCapsid, visible);
    const boss = sim.phase === "boss" && sim.boss ? sim.bossCreature() : undefined;
    if (visible && boss) {
      this.drawContest(g, sim, boss);
    } else if (visible) {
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
        : Math.max(
            bars.y + 26 * services.layout.ui,
            this.meterLabel.y + this.meterLabel.displayHeight,
          );
    }
    this.youText.setVisible(visible && boss !== undefined);
    this.levelText.setVisible(visible && !boss);
    this.meterLabel.setVisible(visible);
    this.scoreText.setVisible(visible);
    this.multText.setVisible(visible && this.hudFit?.multHidden !== true);
    this.pauseBtn.setVisible(visible);
    const promptOn = this.threatCard.length === 0 && !run.paused;
    this.promptText.setVisible(promptOn);
    this.promptPlate.setVisible(promptOn);
    const plate = promptOn && this.promptPlate.alpha > 0 ? this.promptPlate.getBounds() : null;
    this.play?.setPromptBox(
      plate ? { x: plate.x, y: plate.y, w: plate.width, h: plate.height } : null,
    );
    if (!bars.compact) {
      this.placeChain();
    }
    if (visible && !boss) {
      this.drawBanked(g, sim.pendingLevels, dt);
    } else {
      this.bankedT = 0;
    }
    this.drawFrenzyRing(g, sim);
    this.drawLungeIndicator(g, sim, visible);
    this.drawStick(g);
    this.guardCard();
    this.guardToasts(false);
    this.updatePops(dt);
    this.updateMarks(dt);
    this.updateKillerTag(dt);
    this.levelFlash = Math.max(0, this.levelFlash - dt * 2);
    this.bossFlash = Math.max(0, this.bossFlash - dt * 3);
    this.bossFed = Math.max(0, this.bossFed - dt * 3);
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
    const fit = this.hudFit;
    const scale = fit?.capsidScale ?? Math.max(1, Math.round(u * 0.8));
    const perRow = fit?.capsidPerRow ?? Math.max(1, max);
    const count = fit?.capsidMode === "count";
    while (this.pips.length < max) {
      this.pips.push(this.add.image(0, 0, full.tex).setOrigin(0, 0));
    }
    const pad = 6 * u;
    const x0 = L.safe.left + pad;
    const y0 = L.safe.top + pad;
    this.pips.forEach((pip, i) => {
      const shown = count ? i === 0 && max > 0 : i < max;
      pip.setVisible(visible && shown);
      pip.setTexture((count ? capsid > 0 : i < capsid) ? full.tex : empty.tex);
      pip.setScale(scale);
      pip.setPosition(
        x0 + (i % perRow) * (full.fw * scale + 2 * u),
        y0 + Math.floor(i / perRow) * (full.fh * scale + 2 * u),
      );
    });
    this.capsidCount.setVisible(visible && count && max > 0);
    this.capsidCount.setPosition(x0 + full.fw * scale + 2 * u, y0 + (full.fh * scale) / 2);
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

  /** One pip per level whose draft is still owed, by the level number, until that menu opens. */
  private drawBanked(g: Phaser.GameObjects.Graphics, banked: number, dt: number): void {
    this.bankedT = banked > 0 ? this.bankedT + dt : 0;
    if (banked <= 0) {
      return;
    }
    const L = services.layout;
    const u = L.ui;
    const { x, y, w, compact } = this.bars();
    const avoid = [this.capsidStrip(), box(this.scoreText), box(this.pauseBtn)];
    if (this.multText.text) {
      avoid.push(box(this.multText));
    }
    const plan = planBankedPips({
      n: banked,
      u,
      compact,
      bar: { x, y, w, h: 5 * u },
      label: box(this.levelText),
      avoid,
      view: {
        x: L.safe.left,
        y: L.safe.top,
        w: L.w - L.safe.left - L.safe.right,
        h: L.h - L.safe.top - L.safe.bottom,
      },
    });
    const { s } = plan;
    const glow = 0.8 + 0.2 * Math.sin(this.bankedT * 5);
    for (let i = 0; i < plan.count; i++) {
      const px = plan.x + i * (s + plan.gap);
      const py = plan.y;
      g.fillStyle(0x02_0b_0c, 0.9);
      g.fillRect(px - u, py - u, s + 2 * u, s + 2 * u);
      g.fillStyle(0xe0_3c_ff, glow);
      g.fillRect(px, py, s, s);
      g.fillStyle(0xff_9e_f2, glow);
      g.fillRect(px + u, py + u, s - 2 * u, s - 2 * u);
      g.fillStyle(0xff_ff_ff, glow);
      g.fillRect(px + 2 * u, py + 2 * u, s - 4 * u, s - 4 * u);
    }
  }

  private capsidStrip(): Box {
    const shown = [...this.pips, this.capsidCount].flatMap((o) =>
      o.visible ? [o.getBounds()] : [],
    );
    if (shown.length === 0) {
      return { x: 0, y: 0, w: 0, h: 0 };
    }
    const x = Math.min(...shown.map((b) => b.x));
    const y = Math.min(...shown.map((b) => b.y));
    const r = Math.max(...shown.map((b) => b.right));
    const bottom = Math.max(...shown.map((b) => b.bottom));
    return { x, y, w: r - x, h: bottom - y };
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
    this.meterLabel.setPosition(this.hudFit?.meterX.feed ?? x + w / 2, y + h + 2 * u);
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
    const span = sim.boss?.meterSpan?.() ?? 2.2;
    const ratio = boss.r / Math.max(1, sim.bossEdibleRadius());
    const fill = clamp(ratio / span, 0, 1);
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
    if (this.bossFed > 0 && !boss.edible) {
      g.fillStyle(def.labelColor, this.bossFed);
      g.fillRect(end - 2 * u, y - 2 * u, 2 * u, h + 4 * u);
    }
    if (this.bossFlash > 0) {
      g.fillStyle(0xff_ff_ff, this.bossFlash);
      g.fillRect(x - u, y - u, w + 2 * u, h + 2 * u);
    }
    this.youText.setPosition(you, y - 3 * u);
    this.youText.setTint(boss.edible ? COLORS.aqua : COLORS.white);
    const parts = sim.bossParts();
    const cue = def.cue ? `${run.bossName}  -  ${def.cue}` : run.bossName;
    this.meterLabel.setText(boss.edible ? (def.devourCue ?? `${run.bossName}  -  BITE IT`) : cue);
    this.meterLabel.setTint(boss.edible ? COLORS.aqua : def.labelColor);
    const mx = this.hudFit?.meterX.boss ?? x + w / 2;
    this.meterLabel.setPosition(mx, labelY);
    const lw = this.meterLabel.width;
    for (let i = 0; i < parts.total; i++) {
      g.fillStyle(i < parts.left ? def.partColor : def.partEmptyColor, 1);
      g.fillRect(mx + lw / 2 + 4 * u + i * 4 * u, labelY + u, 3 * u, 3 * u);
    }
  }

  private placeChain(): void {
    const L = services.layout;
    const u = L.ui;
    const m = this.multText;
    const label = this.meterLabel;
    const score = box(this.scoreText);
    m.y = Math.max(L.safe.top + 28 * u, Math.ceil(score.y + score.h));
    if (m.text === "") {
      return;
    }
    const gap = 4 * u;
    const apart =
      m.x - m.displayWidth > label.x + label.displayWidth / 2 + gap ||
      m.y > label.y + label.displayHeight + gap ||
      m.y + m.displayHeight < label.y - gap;
    if (!apart) {
      m.y = label.y + label.displayHeight + 3 * u;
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
    const lead: Array<Creature> = [];
    for (const c of sim.creatures) {
      if (boss && c.alive && c.parentId === boss.id && c.species.id === "nodule") {
        lead.push(c);
      }
    }
    if (lead.length < 1) {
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
      g.fillStyle(COLORS.aqua, fade);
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
    const weave = sim.weaveState();
    const x = run.playerScreenX;
    const y = run.playerScreenY;
    g.lineStyle(Math.max(2, u), 0x00_00_00, 0.35);
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.strokePath();
    if (weave === "holding") {
      drawStitches(g, x, y, r, 1 - sim.mut.weaveHoldT / MUTATION_TUNING.weave.hold, u, color);
      return;
    }
    g.lineStyle(Math.max(2, u), color, 0.9);
    g.beginPath();
    g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
    g.strokePath();
    if (weave === "ready") {
      drawKnot(g, x, y - r, u);
    }
  }

  private drawLungeIndicator(
    g: Phaser.GameObjects.Graphics,
    sim: NonNullable<typeof run.sim>,
    visible: boolean,
  ): void {
    const L = services.layout;
    const u = L.ui;
    const prog = sim.lungeCooldownProgress();
    const charges = sim.player.lungeCharges;
    const touch = L.touch;
    this.lungeGlow = Math.max(0, this.lungeGlow - 0.05);
    if (visible && sim.player.alive && sim.player.lungeActive <= 0) {
      this.drawAim(g, sim, charges > 0);
    }
    const dash = this.play?.playInput.dash;
    const b = dash?.btn;
    const pad = touch && b !== undefined && b.r > 0;
    this.lungeBtn.setVisible(pad && visible);
    this.dashLabel.setVisible(pad && visible);
    if (touch) {
      if (!dash || !b || b.r <= 0) {
        return;
      }
      const radius = b.r;
      const ready = charges > 0;
      this.padDim += ((visible && padCovers(sim, b) ? 1 : 0) - this.padDim) * 0.25;
      this.lungeBtn.setPosition(b.x, b.y);
      this.lungeBtn.setAlpha((ready ? 1 : 0.45) * (1 - 0.75 * this.padDim));
      this.lungeBtn.setTint(ready ? 0xff_ff_ff : 0x8a_8a_9a);
      if (visible) {
        this.drawPadFx(
          b,
          ready ? 1 : prog,
          dash.flashAge(),
          sim.stats.lungeCharges,
          charges,
          1 - 0.75 * this.padDim,
        );
        g.lineStyle(Math.max(3, u), 0x00_00_00, 0.4);
        g.strokeCircle(b.x, b.y, radius + 2 * u);
        g.lineStyle(Math.max(3, u), charges > 0 ? 0xff_9e_f2 : 0xe0_3c_ff, 1);
        g.beginPath();
        g.arc(
          b.x,
          b.y,
          radius + 2 * u,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * (charges > 0 ? 1 : prog),
        );
        g.strokePath();
        if (this.lungeGlow > 0) {
          g.lineStyle(Math.max(2, u), 0xff_ff_ff, this.lungeGlow);
          g.strokeCircle(b.x, b.y, radius + (4 + (1 - this.lungeGlow) * 10) * u);
        }
      }
    } else {
      if (visible && sim.player.alive && (charges < sim.stats.lungeCharges || this.lungeGlow > 0)) {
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
          this.lungeGlow > 0 ? 0xff_ff_ff : 0xff_9e_f2,
          0.85,
        );
        g.beginPath();
        g.arc(
          run.playerScreenX,
          run.playerScreenY,
          r,
          Math.PI * 0.6,
          Math.PI * 0.6 + Math.PI * 0.8 * (charges > 0 ? 1 : prog),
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
    const mark = run.aimMark;
    if (mark) {
      const { w, h } = services.layout;
      const mx = (mark.x - run.camX) * run.zoom + w / 2;
      const my = (mark.y - run.camY) * run.zoom + h / 2;
      const midX = cx + Math.cos(a) * len * 0.5;
      const midY = cy + Math.sin(a) * len * 0.5;
      if (Math.hypot(mx - midX, my - midY) < mark.r * run.zoom + Math.hypot(len * 0.5, wide)) {
        return;
      }
    }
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

  private drawPadFx(
    b: { x: number; y: number; r: number },
    fill: number,
    flashAge: number,
    max: number,
    charges: number,
    face: number,
  ): void {
    const u = services.layout.ui;
    const pg = this.padG;
    if (fill < 1) {
      pg.fillStyle(0xff_9e_f2, 0.4 * face);
      pg.slice(b.x, b.y, b.r * 0.9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fill, false);
      pg.fillPath();
    }
    const flash = 1 - flashAge / 0.16;
    if (flash > 0) {
      pg.fillStyle(0xff_ff_ff, 0.55 * flash);
      pg.fillCircle(b.x, b.y, b.r);
    }
    const pipX = b.x - ((max * 4 - 1) * u) / 2;
    for (let i = 0; i < max; i++) {
      pg.fillStyle(i < charges ? 0xff_ff_ff : 0x4a_2a_55, 1);
      pg.fillRect(pipX + i * 4 * u, b.y + b.r + 4 * u, 3 * u, 3 * u);
    }
    const label = this.dashLabel;
    label.setPosition(b.x, b.y - b.r - 4 * u);
    label.setAlpha(fill >= 1 ? 1 : 0.6);
    const teach = !services.save.data.meta.dashed;
    label.setTint(teach ? COLORS.gold : COLORS.white);
    if (!teach) {
      return;
    }
    const t = this.time.now / 1000;
    for (let k = 0; k < 2; k++) {
      const w = (t * 0.9 + k * 0.5) % 1;
      pg.lineStyle(Math.max(2, u), COLORS.gold, 0.85 * (1 - w));
      pg.strokeCircle(b.x, b.y, b.r * (1.08 + 0.55 * w));
    }
    const bob = 0.5 + 0.5 * Math.sin(t * flickerRate(6));
    const tipY = label.y - label.displayHeight - (3 + 3 * bob) * u;
    pg.fillStyle(0x00_00_00, 0.45);
    pg.fillTriangle(
      b.x + u,
      tipY + u,
      b.x - 5 * u + u,
      tipY - 6 * u + u,
      b.x + 6 * u,
      tipY - 5 * u,
    );
    pg.fillStyle(COLORS.gold, 1);
    pg.fillTriangle(b.x, tipY, b.x - 5 * u, tipY - 6 * u, b.x + 5 * u, tipY - 6 * u);
  }

  private drawStick(g: Phaser.GameObjects.Graphics): void {
    const i = run.input;
    if (!run.hudVisible || run.letterbox > 0.5 || run.paused) {
      return;
    }
    const L = services.layout;
    const play = this.play;
    play?.playInput.dash.drawStick(g, false);
    if (play?.playInput.dragMode()) {
      const ring = play.playInput.dragRing();
      if (ring) {
        g.lineStyle(Math.max(2, 1.5 * L.dpr), 0xff_ff_ff, 0.85);
        g.strokeCircle(ring.x, ring.y, 6 * L.dpr);
      }
      return;
    }
    const R = 44 * L.dpr;
    const base = play?.playInput.fixedBase() ?? null;
    if (!i.stickActive) {
      if (base) {
        g.lineStyle(Math.max(2, L.dpr * 1.5), 0xff_ff_ff, 0.22);
        g.strokeCircle(base.x, base.y, R);
        g.fillStyle(0xff_ff_ff, 0.05);
        g.fillCircle(base.x, base.y, R);
        g.fillStyle(0xff_9e_f2, 0.22);
        g.fillCircle(base.x, base.y, R * 0.42);
      }
      return;
    }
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
    t.setAlpha(0);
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
    const L = services.layout;
    const now = this.time.now;
    for (const [pop, group] of this.popGroups) {
      if (!this.pops.includes(pop)) {
        this.popGroups.delete(pop);
        continue;
      }
      const shown = box(pop.text);
      const next = {
        ...shown,
        x: (x - run.camX) * run.zoom + L.w / 2 - shown.w / 2,
        y: (y - run.camY) * run.zoom + L.h / 2 - shown.h / 2,
      };
      if (joins(group, now, shown, next, shown.w + 2 * run.playerScreenR)) {
        const g = join(group, now, { wx: x, wy: y, score, frenzy, pounce });
        this.popGroups.set(pop, g);
        pop.wx = g.wx;
        pop.wy = g.wy;
        pop.age = Math.min(pop.age, 0.15);
        this.dressPop(pop.text, g.score, g.frenzy, g.pounce);
        return;
      }
    }
    const t = this.acquirePop();
    this.dressPop(t, score, frenzy, pounce);
    t.setPosition(
      Math.round((x - run.camX) * run.zoom + L.w / 2),
      Math.round((y - run.camY) * run.zoom + L.h / 2),
    );
    const pop = { text: t, wx: x, wy: y, age: 0, life: 0.9, rise: 26 * L.ui };
    this.pops.push(pop);
    this.popGroups.set(pop, { score, frenzy, pounce, at: now, wx: x, wy: y, weight: score });
  }

  private dressPop(
    t: Phaser.GameObjects.BitmapText,
    score: number,
    frenzy: number,
    pounce: boolean,
  ): void {
    t.setText(`+${score}${pounce ? "!" : ""}`);
    t.setScale(textScale(popSize(score)));
    t.setTint(
      pounce ? COLORS.pink : frenzy >= 20 ? COLORS.gold : frenzy >= 10 ? 0xff_c8_f4 : 0xff_ff_ff,
    );
  }

  popText(x: number, y: number, text: string, color: number): void {
    if (this.fatalHold) {
      return;
    }
    const t = this.acquirePop();
    t.setText(text);
    t.setScale(textScale());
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
      pop.text.setAlpha(this.underCard(pop.text) ? 0 : k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3);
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
    t.setDepth(DEPTH.mark);
    this.marks.push({ id, text: t, age: 0 });
  }

  clearMark(id: number): void {
    let w = 0;
    for (const m of this.marks) {
      if (m.id === id) {
        m.text.destroy();
        continue;
      }
      this.marks[w++] = m;
    }
    this.marks.length = w;
  }

  /** Score pops are not drawn where the class card is. */
  private underCard(o: Phaser.GameObjects.BitmapText): boolean {
    if (this.threatCard.length === 0 && this.banners.length === 0) {
      return false;
    }
    const b = box(o);
    return [...this.threatCard, ...this.banners].some((c) => {
      const k = box(c);
      return b.x < k.x + k.w && k.x < b.x + b.w && b.y < k.y + k.h && k.y < b.y + b.h;
    });
  }

  private updateMarks(dt: number): void {
    const L = services.layout;
    const rows = this.marks.length > 0 && run.hudVisible ? this.hudRows() : [];
    let w = 0;
    for (const m of this.marks) {
      m.age += dt;
      const c = run.sim?.creatureById(m.id);
      if (!c || m.age > MARK_LIFE) {
        m.text.destroy();
        continue;
      }
      const bounce = m.age < 0.15 ? (1 - m.age / 0.15) * 8 * L.ui : 0;
      const input: MarkInput = {
        body: {
          x: (c.x - run.camX) * run.zoom + L.w / 2,
          y: (c.y - run.camY) * run.zoom + L.h / 2,
          r: c.r * run.zoom,
        },
        mark: { w: m.text.displayWidth, h: m.text.displayHeight + 2 * bounce },
        lift: c.r * 1.3 * run.zoom,
        gap: 2 * L.ui,
        card: this.cardNow(),
        avoid: rows,
        view: { x: 0, y: 0, w: L.w, h: L.h },
        last: m.side,
      };
      const placed = placeMark(input) ?? placeMark({ ...input, avoid: [] });
      const p = this.belowRows(
        placed ?? {
          x: (c.x - run.camX) * run.zoom + L.w / 2,
          y: (c.y - c.r * 1.3 - run.camY) * run.zoom + L.h / 2,
          side: "top" as const,
        },
        input,
      );
      const card = input.card;
      const { w: mw, h: mh } = input.mark;
      if (
        !placed ||
        (card &&
          p.x - mw / 2 < card.x + card.w &&
          card.x < p.x + mw / 2 &&
          p.y - mh / 2 < card.y + card.h &&
          card.y < p.y + mh / 2)
      ) {
        this.yieldCard();
      }
      m.side = p.side;
      m.text.setPosition(Math.round(p.x), Math.round(p.y - bounce));
      m.text.setVisible(markShown(m.age, this.readingCard(m.id)));
      this.marks[w++] = m;
    }
    this.marks.length = w;
  }

  /** The class card for this body is up: its "!" holds steady instead of blinking, so the name has one body to point at. */
  private readingCard(id: number): boolean {
    return this.cardId === id && this.threatCard.length > 0;
  }

  /**
   * When every side of the body touches a HUD row or the card, the mark drops to just under the rows it would sit on,
   * level with the body; it is never hidden, and a class card in that spot yields to it.
   */
  private belowRows(at: MarkSpot, i: MarkInput): MarkSpot {
    const { w, h } = i.mark;
    const avoid = i.avoid ?? [];
    const top = at.y - h / 2;
    const on = avoid.some(
      (r) => at.x - w / 2 < r.x + r.w && r.x < at.x + w / 2 && top < r.y + r.h && r.y < top + h,
    );
    if (!on) {
      return at;
    }
    const rows = avoid.filter((r) => at.x - w / 2 < r.x + r.w && r.x < at.x + w / 2);
    return { x: at.x, y: Math.max(...rows.map((r) => r.y + r.h)) + i.gap + h / 2, side: at.side };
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
      if (this.band.score(req)) {
        this.heldScore = null;
        this.showTally(req);
      }
      return;
    }
    if (kind === "growth") {
      if (!this.band.growth(calloutFamily(text), req)) {
        return;
      }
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
    const growth = this.growthSlot;
    if (interrupt && growth && rank(kind) >= rank("flip")) {
      this.tweens.killTweensOf(growth);
      growth.destroy();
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
      old.destroy();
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
    if (this.growthSlot || this.centreBusy() || this.band.isOpen) {
      return;
    }
    const now = this.time.now;
    this.growthQueue = this.growthQueue.filter((c) => now - c.at < GROWTH_STALE_MS);
    const req = this.growthQueue.shift();
    if (!req) {
      const held = this.heldScore;
      this.heldScore = null;
      if (held && !this.tally) {
        this.showTally(held);
      }
      return;
    }
    const L = services.layout;
    const u = L.ui;
    const y0 = this.meterLabel.y + this.meterLabel.height + 14 * u;
    const t = pixelText(this, L.w / 2, y0, req.text, {
      size: 2,
      bold: true,
      outline: true,
      color: req.color,
      fit: titleRoom(),
    });
    const b = box(t);
    const lift = 6 * u;
    const foot = {
      x: b.x - b.w * 0.2,
      y: b.y - b.h * 0.2 - lift,
      w: b.w * 1.4,
      h: b.h * 1.4 + lift,
    };
    const want = { ...foot, y: Math.max(foot.y, this.hudBottom() + 2 * u) };
    const top = slotBelow(want, this.shownTexts(), L.h * 0.45, 2 * u);
    if (top === null) {
      t.destroy();
      this.growthQueue.unshift({ ...req, at: now });
      this.time.delayedCall(150, () => this.pumpGrowth());
      return;
    }
    const y = Math.round(y0 + top - foot.y);
    t.y = y;
    t.setDepth(DEPTH.over);
    this.growthSlot = t;
    this.growthReq = req;
    this.callouts.push(t);
    t.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.callouts = this.callouts.filter((c) => c !== t);
      if (this.growthSlot === t) {
        this.growthSlot = null;
        this.growthReq = null;
      }
    });
    const target = t.scaleX;
    t.setScale(target * 1.4);
    t.setAlpha(0);
    this.tweens.add({ targets: t, scale: target, alpha: 1, duration: 200, ease: "Back.Out" });
    this.tweens.add({
      targets: t,
      alpha: 0,
      y: y - lift,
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
    t.setDepth(DEPTH.over);
    this.tally = t;
    this.tallyReq = req;
    this.callouts.push(t);
    t.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.callouts = this.callouts.filter((c) => c !== t);
      if (this.tally === t) {
        this.tally = null;
        this.tallyReq = null;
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
    const b = box(t);
    const foot = b.y - b.h * 0.4 - 10 * L.ui;
    const below = this.hudBottom() + 2 * L.ui;
    if (foot < below) {
      t.y = Math.round(t.y + below - foot);
    }
    const drop = this.band.centre(box(t));
    if (drop > 0) {
      t.y = Math.round(t.y + drop);
    }
    t.setDepth(DEPTH.over);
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
    this.showToast({ kind, name, color, icon });
  }

  /**
   * An unlock toast in its usual place, or, while a class card is up, the first place that keeps it off the announced
   * body, its "!", the swimmer and the card; with no such place it waits for the card to end.
   */
  private showToast(req: ToastReq): void {
    const y0 = this.toastY();
    let box = showUnlockToast(this, y0, req.kind, req.name, req.color, req.icon);
    const y = this.toastSpot(box, y0, true);
    if (y === null && this.band.isOpen) {
      box.destroy();
      this.band.toast(null, req);
      return;
    }
    if (y !== null && y !== y0) {
      box.destroy();
      box = showUnlockToast(this, y, req.kind, req.name, req.color, req.icon);
    }
    box.setDepth(DEPTH.over);
    this.toasts.push(box);
    this.toastReqs.set(box, req);
    box.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.toasts = this.toasts.filter((b) => b !== box);
      this.toastReqs.delete(box);
    });
  }

  /** The panel's size and the places it may rest, bottom up from its usual one to just under the card. */
  private toastSpot(box: Phaser.GameObjects.Container, y0: number, ahead: boolean): number | null {
    const u = services.layout.ui;
    const b = box.getBounds();
    const size = { w: b.width, h: 26 * u, travel: 20 * u };
    const ys: Array<number> = [];
    const floor = (this.cardRect?.y ?? 0) + (this.cardRect?.h ?? 0) + 4 * u + size.h / 2;
    for (let y = y0; y >= floor; y -= 8 * u) {
      ys.push(y);
    }
    const avoid = this.toastAvoid(ahead);
    return placeToast({ size, x: services.layout.w / 2, ys, ...avoid });
  }

  /**
   * What a toast keeps off while a class card is up: the announced body's collision disk (until the card ends, or
   * just now and a moment on), its "!" marks, the swimmer and the card as drawn.
   */
  private toastAvoid(ahead: boolean) {
    const L = services.layout;
    const u = L.ui;
    const disks: Array<Disk> = [];
    if (!this.band.isOpen) {
      return { disks, boxes: this.controlBoxes() };
    }
    const id = this.cardId;
    const c = id === undefined ? undefined : run.sim?.creatureById(id);
    if (c) {
      const x = (c.x - run.camX) * run.zoom + L.w / 2;
      const y = (c.y - run.camY) * run.zoom + L.h / 2;
      const r = c.r * run.zoom + 2 * u;
      const until = ahead ? Math.max(0, this.cardEndsAt - this.time.now) / 1000 : GUARD_AHEAD;
      for (let t = 0; t <= until + 1e-6; t += 0.1) {
        const dt = t * run.zoom;
        disks.push({ x: x + (c.vx - this.camV.x) * dt, y: y + (c.vy - this.camV.y) * dt, r });
      }
    }
    const card = this.cardNow();
    const boxes = [
      ...this.marks.filter((m) => m.id === id).map((m) => box(m.text)),
      this.cardKeep()[0] ?? { x: 0, y: 0, w: 0, h: 0 },
      ...(card ? [card] : []),
      ...this.controlBoxes(),
    ];
    return { disks, boxes };
  }

  /**
   * While a class card is up, a toast already showing that covers the announced body, its "!" or the swimmer moves
   * to a clear place, or leaves and waits for the card to end. On the card's first frame the body's whole course to
   * the card's end counts; after that, where it is and a moment on.
   */
  private guardToasts(opening: boolean): void {
    if (this.toasts.length === 0) {
      return;
    }
    const avoid = this.toastAvoid(opening);
    for (const t of this.toasts.slice()) {
      const req = this.toastReqs.get(t);
      if (!req || !toastCovers(box(t), avoid.disks, avoid.boxes)) {
        continue;
      }
      const y = this.toastSpot(t, this.toastY(), opening);
      if (y === null && !this.band.isOpen) {
        continue;
      }
      this.tweens.killTweensOf(t);
      t.destroy();
      if (y === null) {
        this.band.toast(null, req);
        continue;
      }
      const moved = showUnlockToast(this, y, req.kind, req.name, req.color, req.icon);
      moved.setDepth(DEPTH.over);
      this.toasts.push(moved);
      this.toastReqs.set(moved, req);
      moved.once(Phaser.GameObjects.Events.DESTROY, () => {
        this.toasts = this.toasts.filter((b) => b !== moved);
        this.toastReqs.delete(moved);
      });
    }
  }

  /** The texts a new banner must keep off: the tally, the centre callout, toasts, the class card and a stage title. */
  private shownTexts(): Array<Box> {
    const live = [
      this.tally,
      this.calloutSlot?.text,
      ...this.toasts,
      ...this.threatCard,
      ...this.stageTexts,
    ];
    return live.flatMap((o) => (o && o.active && o.visible ? [box(o)] : []));
  }

  /**
   * No two HUD texts share pixels. Each frame, a text that would sit on one of higher rank gives way: a growth banner
   * leaves and waits for a free slot below; a title, tally or lesser callout hides until the way is clear.
   */
  private readonly guardTexts = (): void => {
    if (!this.sys.isActive()) {
      return;
    }
    const texts: Array<
      HudText<Phaser.GameObjects.Components.Visible & Phaser.GameObjects.GameObject>
    > = [];
    const add = (
      o: (Phaser.GameObjects.BitmapText | Phaser.GameObjects.Container) | null | undefined,
      rank: number,
    ): void => {
      if (!o || !o.active || (!o.visible && !this.yielded.has(o)) || o.alpha <= 0.05) {
        return;
      }
      if ("text" in o && o.text.trim() === "") {
        return;
      }
      texts.push({ id: o, box: box(o), rank });
    };
    for (const o of [
      this.scoreText,
      this.levelText,
      this.capsidCount,
      this.multText,
      this.meterLabel,
    ]) {
      add(o, TEXT_RANK.fixed);
    }
    for (const o of this.threatCard) {
      add(o, TEXT_RANK.warning);
    }
    for (const m of this.marks) {
      add(m.text, TEXT_RANK.warning);
    }
    const slot = this.calloutSlot;
    if (slot) {
      add(slot.text, rank(slot.kind) >= rank("flip") ? TEXT_RANK.warning : TEXT_RANK.callout);
    }
    for (const o of this.toasts) {
      add(o, TEXT_RANK.toast);
    }
    add(this.tally, TEXT_RANK.tally);
    for (const o of this.stageTexts) {
      add(o, TEXT_RANK.title);
    }
    add(this.growthSlot, TEXT_RANK.banner);
    const out = new Set(yielders(texts));
    for (const t of texts) {
      const o = t.id;
      if (!out.has(o)) {
        if (this.yielded.delete(o)) {
          o.setVisible(true);
        }
        continue;
      }
      if (o === this.growthSlot && this.growthReq) {
        const req = this.growthReq;
        this.tweens.killTweensOf(o);
        o.destroy();
        this.growthQueue.unshift({ ...req, at: this.time.now });
        this.time.delayedCall(150, () => this.pumpGrowth());
        continue;
      }
      this.yielded.add(o);
      o.setVisible(false);
    }
  };

  cueAvoid(): Array<Box> {
    const u = services.layout.ui;
    const p = this.pauseBtn;
    return [
      ...this.hudRows(),
      { x: p.x - 9 * u, y: p.y - 9 * u, w: 18 * u, h: 18 * u },
      ...this.dashBox(),
    ];
  }

  cardFits(name: string, id: number): boolean {
    if (this.fatalHold) {
      return true;
    }
    if (this.centreBusy() || !this.play) {
      return false;
    }
    const prev = this.cardSize;
    this.cardSize = this.measureCard(name);
    const bodies = this.play.bodyDisks(id);
    const path = this.bodyPath(id);
    const input = this.cardInput();
    this.cardSize = prev;
    return (
      planClearOf(
        input,
        input.keep,
        { body: [...path.body, ...bodies.telling], mark: path.mark },
        bodies.rest,
        this.threatCourse(bodies.threats),
      ) !== null
    );
  }

  /**
   * Other threats as the card is placed against them: each body grown by the card's margin, now and along its course
   * through the first read against the camera's measured drift. The live guard lets one come most of that margin in.
   */
  private threatCourse(threats: ReadonlyArray<Disk & { vx: number; vy: number }>): Array<Disk> {
    const L = services.layout;
    const pad = THREAT_PAD * L.ui;
    const cam = this.camV;
    const out: Array<Disk> = threats.map((d) => ({ x: d.x, y: d.y, r: d.r + pad }));
    for (const t of THREAT_AHEAD) {
      for (const d of threats) {
        out.push({
          x: d.x + (d.vx - cam.x * run.zoom) * t,
          y: d.y + (d.vy - cam.y * run.zoom) * t,
          r: d.r + pad,
        });
      }
    }
    return out;
  }

  /** A class card's size for `name`, as threatCallout draws it. */
  private measureCard(name: string): ThreatCardInput["card"] {
    const known = this.cardSizes.get(name);
    if (known) {
      return known;
    }
    const L = services.layout;
    const u = L.ui;
    const view = this.safeView();
    const label = pixelText(this, 0, 0, "NEW THREAT", { size: 1, bold: true, outline: true });
    const t = pixelText(this, 0, 0, name, {
      size: 2,
      bold: true,
      outline: true,
      fit: view.w - 12 * u,
    });
    const size = {
      w: Math.max(label.displayWidth, t.displayWidth),
      h: label.displayHeight / 2 + 15 * u + t.displayHeight / 2,
    };
    label.destroy();
    t.destroy();
    this.cardSizes.set(name, size);
    return size;
  }

  threatCallout(name: string, id?: number): void {
    if (this.fatalHold) {
      return;
    }
    const L = services.layout;
    const u = L.ui;
    for (const o of this.threatCard) {
      this.tweens.killTweensOf(o);
      o.destroy();
    }
    const view = this.safeView();
    const label = pixelText(this, L.w / 2, 0, "NEW THREAT", {
      size: 1,
      bold: true,
      outline: true,
      color: 0xff_b8_a8,
    });
    const t = pixelText(this, L.w / 2, 0, name, {
      size: 2,
      bold: true,
      outline: true,
      color: COLORS.danger,
      fit: view.w - 12 * u,
    });
    const lh = label.displayHeight;
    const nh = t.displayHeight;
    const cardW = Math.max(label.displayWidth, t.displayWidth);
    this.cardId = id;
    this.cardSize = { w: cardW, h: lh / 2 + 15 * u + nh / 2 };
    this.cardSliding = false;
    this.cardEndsAt = this.time.now + CARD_MS;
    const bodies = this.play?.bodyDisks(id) ?? { telling: [], rest: [], threats: [] };
    const path = this.bodyPath(id);
    const input = this.cardInput();
    const course = { body: [...path.body, ...bodies.telling], mark: path.mark };
    const plan =
      planClearOf(input, input.keep, course, bodies.rest, this.threatCourse(bodies.threats)) ??
      planAgainstPath(input, input.keep, course, bodies.rest);
    const pop = popScale(input, { x: plan.x, y: plan.y, w: cardW, h: this.cardSize.h }, [
      ...path.body.slice(0, 3),
      ...path.mark.slice(0, 3).map(boxDisk),
      ...bodies.telling,
      ...this.threatCourse(bodies.threats).slice(0, bodies.threats.length),
    ]);
    const cx = Math.round(plan.x + cardW / 2);
    label.setPosition(cx, Math.round(plan.y + lh / 2));
    t.setPosition(cx, Math.round(plan.y + lh / 2 + 15 * u));
    this.ownBand(box(label), box(t), 4 * u);
    this.guardToasts(true);
    label.setDepth(DEPTH.over);
    t.setDepth(DEPTH.over);
    this.threatCard = [label, t];
    for (const o of this.threatCard) {
      this.callouts.push(o);
      o.once(Phaser.GameObjects.Events.DESTROY, () => {
        this.callouts = this.callouts.filter((c) => c !== o);
        this.threatCard = this.threatCard.filter((c) => c !== o);
        if (this.threatCard.length === 0) {
          this.time.delayedCall(0, () => this.releaseBand());
        }
      });
      const target = o.scaleX;
      o.setScale(target * pop);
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

  /** The card takes its band: a growth banner or score celebration on screen leaves this frame and is kept for later. */
  private ownBand(label: Box, name: Box, gap: number): void {
    const x = Math.min(label.x, name.x);
    const y = Math.min(label.y, name.y);
    const card = {
      x,
      y,
      w: Math.max(label.x + label.w, name.x + name.w) - x,
      h: Math.max(label.y + label.h, name.y + name.h) - y,
    };
    this.band.open(card, gap);
    this.cardRect = card;
    if (this.growthSlot && this.growthReq) {
      this.band.yieldGrowth(calloutFamily(this.growthReq.text), this.growthReq);
      this.tweens.killTweensOf(this.growthSlot);
      this.growthSlot.destroy();
    }
    if (this.tally && this.tallyReq) {
      this.band.yieldScore(this.tallyReq);
      this.tweens.killTweensOf(this.tally);
      this.tally.destroy();
    }
  }

  /** The camera's drift in world units per second, smoothed over a few frames. */
  private trackCamera(dt: number): void {
    const now = this.play?.cameraNow();
    if (!now) {
      return;
    }
    const last = this.camLast;
    this.camLast = now;
    if (!last || dt <= 0) {
      return;
    }
    const k = Math.min(1, dt * 12);
    this.camV = {
      x: this.camV.x + ((now.x - last.x) / dt - this.camV.x) * k,
      y: this.camV.y + ((now.y - last.y) / dt - this.camV.y) * k,
    };
  }

  /** The card as drawn this frame, its pop-in scale included, so a mark clears it on every frame. */
  private cardNow(): Box | null {
    const rect = this.cardRect;
    if (!rect) {
      return null;
    }
    const all = [rect, ...this.threatCard.map((o) => box(o))];
    const x = Math.min(...all.map((b) => b.x));
    const y = Math.min(...all.map((b) => b.y));
    return {
      x,
      y,
      w: Math.max(...all.map((b) => b.x + b.w)) - x,
      h: Math.max(...all.map((b) => b.y + b.h)) - y,
    };
  }

  /** A warning has nowhere clear to sit: the name gives way at once, never the warning. */
  private yieldCard(): void {
    if (!this.cardRect) {
      return;
    }
    this.cardRect = null;
    for (const o of this.threatCard) {
      this.tweens.killTweensOf(o);
      this.tweens.add({ targets: o, alpha: 0, duration: 120, onComplete: () => o.destroy() });
    }
  }

  /** The card's fade-out has ended: what waited plays now, growth banners first, then the one score celebration. */
  private releaseBand(): void {
    if (!this.band.isOpen || this.threatCard.length > 0 || this.fatalHold) {
      return;
    }
    const held = this.band.close();
    this.cardRect = null;
    const now = this.time.now;
    const later = new Set(held.growth.map((c) => calloutFamily(c.text)));
    this.growthQueue = [
      ...this.growthQueue.filter((c) => !later.has(calloutFamily(c.text))),
      ...held.growth,
    ].map((c) => ({ ...c, at: now }));
    this.heldScore = held.score;
    for (const t of held.toasts) {
      this.showToast(t);
    }
    this.pumpGrowth();
  }

  /** Bottom of the top HUD with the Frenzy line's slot held open, so a Frenzy that starts under the card has room. */
  private hudBottom(): number {
    return Math.max(...this.hudRows().map((b) => (b.w > 0 ? b.y + b.h : 0)));
  }

  /** The top HUD's rows as laid out, the Frenzy line's room always kept: score row, bars, CRITICAL MASS, Frenzy. */
  private hudRows(): Array<Box> {
    if (this.probeW === 0) {
      const probe = pixelText(this, 0, 0, "FRENZY 99  x9.9", {
        size: 1,
        bold: true,
        outline: true,
      });
      this.probeW = probe.displayWidth;
      probe.destroy();
    }
    const f = this.fitTop(Math.max(this.multW, this.probeW));
    const boss = run.sim?.phase === "boss";
    const mult = f.multHidden ? null : boss ? f.mult.boss : f.mult.feed;
    return [f.capsid, f.label, f.score, ...(boss ? f.boss : f.feed), ...(mult ? [mult] : [])];
  }

  /** The swimmer with her heading cue, and the pause button. */
  private cardKeep(): Array<Box> {
    const u = services.layout.ui;
    const r = run.playerScreenR + 9 * u;
    const keep: Array<Box> = [
      { x: run.playerScreenX - r, y: run.playerScreenY - r, w: 2 * r, h: 2 * r },
    ];
    if (this.pauseBtn.visible) {
      keep.push(box(this.pauseBtn));
    }
    return keep;
  }

  /**
   * Where the announced body (as drawn, grown by the card's pop-in at first) and its "!" will be on screen over the
   * next second, sampled every 0.1 s along its course against the camera's measured drift. Bodies steer, so past
   * that a straight line is no guide; the live guard keeps the card off the body for the rest of its life.
   */
  private safeView(): Box {
    const L = services.layout;
    return {
      x: L.safe.left,
      y: L.safe.top,
      w: L.w - L.safe.left - L.safe.right,
      h: L.h - L.safe.top - L.safe.bottom,
    };
  }

  /** Everything the card is placed against except the announced body: HUD, controls, swimmer, toasts, a callout. */
  private cardInput(): ThreatCardInput {
    const L = services.layout;
    const u = L.ui;
    return {
      u,
      view: this.safeView(),
      hudBottom: this.hudBottom(),
      card: this.cardSize,
      controls: this.controlBoxes(),
      swimmer: { x: run.playerScreenX, y: run.playerScreenY, clear: SWIMMER_CLEAR_CSS * L.dpr },
      edge: Math.max(4 * u, CARD_EDGE_CSS * L.dpr),
      keep: [
        ...this.cardKeep(),
        ...this.toasts.map((b) => box(b)),
        ...(this.calloutSlot ? [box(this.calloutSlot.text)] : []),
      ],
    };
  }

  /**
   * Every frame the card is up: if the announced body as drawn (and where it will be a fifth of a second on), its "!",
   * another threat coming within a quarter of the margin the card was placed with, or a hunter mid-tell reaches
   * the card, the card eases to the nearest clear spot, or the name gives way.
   */
  private guardCard(): void {
    const at = this.cardRect;
    const id = this.cardId;
    if (!at || this.threatCard.length === 0 || !this.play) {
      return;
    }
    const L = services.layout;
    const pad = 2 * L.ui;
    const body: Array<Disk> = [];
    const c = id === undefined ? undefined : run.sim?.creatureById(id);
    if (c) {
      const x = (c.x - run.camX) * run.zoom + L.w / 2;
      const y = (c.y - run.camY) * run.zoom + L.h / 2;
      const r = c.r * run.zoom + pad;
      const ahead = GUARD_AHEAD * run.zoom;
      const mark = 15 * textScale(2);
      body.push(
        { x, y, r },
        { x: x + (c.vx - this.camV.x) * ahead, y: y + (c.vy - this.camV.y) * ahead, r },
        { x, y: y - c.r * 1.3 * run.zoom, r: mark / 2 + pad },
      );
    }
    const disks = this.play.bodyDisks(id);
    body.push(...disks.threats.map((d) => ({ x: d.x, y: d.y, r: d.r + pad })));
    const hunters = disks.telling.map((d) => ({ ...d, r: d.r + pad }));
    const now = this.cardSliding ? at : (this.cardNow() ?? at);
    const r = guardCard({ ...this.cardInput(), card: { w: at.w, h: at.h } }, now, body, hunters);
    if (r === "yield") {
      this.yieldCard();
    } else if (r.move) {
      this.slideCard(r.x, r.y);
    }
  }

  /** Sideways within its band the card eases across; to the other band it leaves at once and fades in there, never crossing the body. */
  private slideCard(x: number, y: number): void {
    const at = this.cardRect;
    const [label, name] = this.threatCard;
    if (!at || !label || !name) {
      return;
    }
    const dx = Math.round(x - at.x);
    const dy = Math.round(y - at.y);
    const next = { ...at, x: at.x + dx, y: at.y + dy };
    this.cardRect = next;
    this.band.open(next, 4 * services.layout.ui);
    this.cardSliding = true;
    const hop = Math.abs(dy) > at.h;
    for (const o of [label, name]) {
      if (hop) {
        const alpha = o.alpha;
        o.setPosition(Math.round(o.x + dx), Math.round(o.y + dy));
        o.setAlpha(0);
        this.tweens.add({
          targets: o,
          alpha,
          duration: CARD_SLIDE_MS,
          onComplete: () => {
            this.cardSliding = false;
          },
        });
        continue;
      }
      this.tweens.add({
        targets: o,
        x: Math.round(o.x + dx),
        y: Math.round(o.y + dy),
        duration: CARD_SLIDE_MS,
        ease: "Sine.Out",
        onComplete: () => {
          this.cardSliding = false;
        },
      });
    }
  }

  private bodyPath(id: number | undefined): BodyPath {
    const L = services.layout;
    const u = L.ui;
    const out: BodyPath = { body: [], mark: [] };
    const sim = run.sim;
    const c = id === undefined ? undefined : sim?.creatureById(id);
    if (!sim || !c) {
      return out;
    }
    const cr = c.r * run.zoom;
    const cx = (c.x - run.camX) * run.zoom + L.w / 2;
    const cy = (c.y - run.camY) * run.zoom + L.h / 2;
    const mark = 15 * textScale(2);
    const cam = this.camV;
    for (let t = 0; t <= MIN_READ + 1e-6; t += 0.1) {
      const sx = cx + (c.vx - cam.x) * t * run.zoom;
      const sy = cy + (c.vy - cam.y) * t * run.zoom;
      out.body.push({ x: sx, y: sy, r: cr + 2 * u });
      if (t <= MARK_LIFE) {
        const my = sy - cr * 1.3;
        out.mark.push({ x: sx - 4 * u, y: my - mark / 2 - 2 * u, w: 8 * u, h: mark + 4 * u });
      }
    }
    return out;
  }

  /** The DASH pad with its label and teaching arrow, and the stick, as drawn (without the thumb reach). */
  /** The DASH pad with its label and first-run cue above it, while the pad shows. */
  private dashBox(): Array<Box> {
    if (!this.lungeBtn.visible) {
      return [];
    }
    const pad = box(this.lungeBtn);
    const label = this.dashLabel;
    const cue = services.save.data.meta.dashed ? 0 : 12 * services.layout.ui;
    const labelTop = label.y - label.displayHeight - cue;
    return [{ x: pad.x, y: Math.min(pad.y, labelTop), w: pad.w, h: pad.y + pad.h - labelTop }];
  }

  private controlBoxes(): Array<Box> {
    const L = services.layout;
    const out: Array<Box> = this.dashBox();
    for (const z of this.play?.controlZonesNow() ?? []) {
      const r = z.r * L.w - THUMB_CSS * L.dpr;
      if (r > 0) {
        out.push({ x: z.x * L.w - r, y: z.y * L.h - r, w: 2 * r, h: 2 * r });
      }
    }
    return out;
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
    t.setDepth(DEPTH.over);
    this.callouts.push(t);
    this.banners.push(t);
    t.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.callouts = this.callouts.filter((c) => c !== t);
      this.banners = this.banners.filter((c) => c !== t);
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
    this.stageTexts = this.stackAbovePlayer(small, big, sub);
    for (const p of this.stageTexts) {
      p.setDepth(DEPTH.over);
    }
    for (const p of this.stageTexts) {
      p.once(Phaser.GameObjects.Events.DESTROY, () => {
        this.stageTexts = this.stageTexts.filter((o) => o !== p);
      });
    }
    for (const [i, p] of this.stageTexts.entries()) {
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
    const top =
      Math.max(this.hudBottom(), this.meterLabel.y + this.meterLabel.height, L.h * 0.12) + 4 * u;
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
    this.band.close();
    this.cardRect = null;
    this.heldScore = null;
    this.calloutQueue = [];
    this.calloutSlot = null;
    this.growthQueue = [];
    this.batch = null;
    const shown = this.callouts;
    this.callouts = [];
    this.threatCard = [];
    this.banners = [];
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
    m.text.setScale(textScale() * pop);
    m.text.setPosition(Math.round(sx), Math.round(sy - 8 * L.ui));
  }

  clearCallouts(): void {
    this.band.close();
    this.cardRect = null;
    this.heldScore = null;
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

  bossFedTick(): void {
    this.bossFed = 1;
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
    const pip = this.pips[this.hudFit?.capsidMode === "count" ? 0 : capsid];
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

/** Weave holding her streak: the ring is stitched white instead of solid, the stitches running down as the hold's time does. */
function drawStitches(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  r: number,
  k: number,
  u: number,
  under: number,
): void {
  const n = 16;
  const step = (Math.PI * 2) / n;
  const lit = Math.ceil(n * Math.max(0, Math.min(1, k)));
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + i * step;
    g.lineStyle(
      Math.max(2, u) + (i < lit ? u : 0),
      i < lit ? COLORS.white : under,
      i < lit ? 1 : 0.3,
    );
    g.beginPath();
    g.arc(x, y, r, a + step * 0.15, a + step * 0.75);
    g.strokePath();
  }
}

/** Weave's bridge is ready: a white knot on top of the Frenzy ring. */
function drawKnot(g: Phaser.GameObjects.Graphics, x: number, y: number, u: number): void {
  const s = 3 * u;
  g.fillStyle(0x00_00_00, 0.5);
  g.fillCircle(x, y, s * 1.6);
  g.lineStyle(Math.max(2, u), COLORS.white, 1);
  g.beginPath();
  g.moveTo(x - s, y - s);
  g.lineTo(x + s, y + s);
  g.moveTo(x + s, y - s);
  g.lineTo(x - s, y + s);
  g.strokePath();
}
