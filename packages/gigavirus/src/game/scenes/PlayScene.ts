import Phaser from "phaser";
import { sfx } from "../ui/metaUi.ts";
import type { SimEvent } from "../../sim/events.ts";
import { clamp } from "../../sim/math.ts";
import { parseSeed, randomSeed } from "../../sim/rng.ts";
import { botInput } from "../../sim/bot.ts";
import { bossDef } from "../../sim/bosses.ts";
import { mutationById } from "../../sim/mutations.ts";
import { nextStage, stageIndexOf, syntheticCarry } from "../../sim/progression.ts";
import type { RunCarry } from "../../sim/progression.ts";
import { MUTATIONS } from "../../sim/mutations.ts";
import { Sim } from "../../sim/sim.ts";
import { speciesById } from "../../sim/species.ts";
import { TUNING } from "../../sim/tuning.ts";
import { CURRENT } from "../../sim/vein.ts";
import { C2_SOCKET, C2_SPORE, c2RunRecord, COLONY2 } from "../../sim/proto/colony2.ts";
import type { ProtoConfig } from "../../sim/proto/colony2.ts";
import { Colony2View } from "../proto/colony2View.ts";
import { ProtoPilot } from "../../sim/proto/pilot.ts";
import { protoUi } from "./ProtoScene.ts";
import type { ViewRect } from "../../sim/types.ts";
import { Controls } from "../input/controls.ts";
import { ParallaxSpecks } from "../render/ambience.ts";
import { DishBackground } from "../render/background.ts";
import { CameraDirector } from "../render/cameraDirector.ts";
import { CreatureRenderer } from "../render/creatures.ts";
import { ChromaticController, registerFilters } from "../render/filters.ts";
import { MutationFx } from "../render/mutationFx.ts";
import { PlayerRenderer } from "../render/player.ts";
import { SenseArrows } from "../render/senseArrows.ts";
import { VeinFx } from "../render/vein.ts";
import { Particles, Rings } from "../fx/particles.ts";
import { resetInput, run } from "../run.ts";
import {
  currentRun,
  describeUnlock,
  runColors,
  settleRun,
  stagesToWin,
  startRun,
} from "../meta.ts";
import type { UnlockText } from "../meta.ts";
import { flashScale, flickerRate, haptic, services } from "../services.ts";
import { hud } from "./hudBus.ts";
import { createStageFx } from "../stages/stageFx.ts";
import type { StageFx } from "../stages/stageFx.ts";
import { transitionTo } from "./TransitionScene.ts";

let active: PlayScene | null = null;

export function activePlay(): PlayScene | null {
  return active;
}

let MAGENTA: ReadonlyArray<number> = [0xe0_3c_ff, 0xff_9e_f2, 0xff_ff_ff, 0xb0_2a_d6];
const FLAME = [0xff_b3_47, 0xff_5a_9e, 0xff_e6_b0, 0xff_7a_3d];

function swimHint(): string {
  return services.layout.touch
    ? "Drag anywhere to swim. Eat what is smaller than you."
    : "Hold the mouse or use WASD to swim. Eat what is smaller than you.";
}

export interface PlayData {
  carry?: RunCarry;
  stageId?: string;
  proto?: ProtoConfig;
  seed?: number;
}

export class PlayScene extends Phaser.Scene {
  sim!: Sim;
  private bg!: DishBackground;
  private worldLayer!: Phaser.GameObjects.Layer;
  private bgLayer!: Phaser.GameObjects.Layer;
  private overlayLayer!: Phaser.GameObjects.Layer;
  private worldCam!: Phaser.Cameras.Scene2D.Camera;
  private overlayCam!: Phaser.Cameras.Scene2D.Camera;
  private creatures!: CreatureRenderer;
  private player!: PlayerRenderer;
  private particles!: Particles;
  private rings!: Rings;
  private camDir!: CameraDirector;
  private controls!: Controls;
  private specks!: ParallaxSpecks;
  private bokeh!: ParallaxSpecks;
  private vignette!: Phaser.GameObjects.Image;
  private flashRect!: Phaser.GameObjects.Image;
  private edgeRect!: Phaser.GameObjects.Image;
  private edge = { v: 0 };
  private telegraph!: Phaser.GameObjects.Graphics;
  private chroma: ChromaticController | null = null;
  private colorMatrix: Phaser.Filters.ColorMatrix | null = null;
  private hitstop = 0;
  private slowmo = { v: 1 };
  private draftScale = { v: 1 };
  private intro = true;
  private drafting = false;
  private flash = { v: 0 };
  private desat = { v: 0 };
  private caAmount = { v: 0 };
  private flipTicks = 0;
  private wakeAcc = 0;
  private outbreak = false;
  private swellR = 0;
  private ended = false;
  private onboardStep = 0;
  private onboardTimer = 0;
  private surgeLine: { x: number; y: number; tx: number; ty: number; t: number } | null = null;
  private stageFx: StageFx | null = null;
  private mutFx!: MutationFx;
  private senseArrows!: SenseArrows;
  private adrenalineTint!: Phaser.GameObjects.Image;
  private adrenalineFx = { v: 0 };
  private adrenalineSlow = { v: 1 };
  private flameAcc = 0;
  private carry: RunCarry | undefined;
  private veinFx!: VeinFx;
  private readonly camFlow = { x: 0, y: 0 };
  private stageId: string | undefined;
  protoCfg: ProtoConfig | null = null;
  private protoSeed: number | undefined;
  private c2View: Colony2View | null = null;
  private pilot: ProtoPilot | null = null;
  private protoDone = false;

  constructor() {
    super("Play");
  }

  init(data: PlayData | undefined): void {
    this.carry = data?.carry;
    this.stageId = data?.stageId;
    this.protoCfg = data?.proto ?? null;
    this.protoSeed = data?.seed;
    this.sys.settings.data = {};
  }

  create(): void {
    const seedText = services.seedParam;
    const proto = this.protoCfg;
    let carry = proto ? undefined : this.carry;
    let stageId = proto ? undefined : this.stageId;
    const seed = proto
      ? (this.protoSeed ?? (seedText ? parseSeed(seedText) : undefined) ?? 1)
      : (carry?.seed ?? (seedText ? parseSeed(seedText) : undefined) ?? randomSeed());
    const debugStage = proto ? null : services.stageParam;
    if (!carry && !stageId && debugStage && stageIndexOf(debugStage) >= 0) {
      stageId = debugStage;
      carry = syntheticCarry(seed, debugStage);
    }
    const arriving = carry !== undefined;
    active = this;
    const ctx = proto ? null : currentRun();
    MAGENTA = runColors();
    this.sim = new Sim({
      seed,
      stageId,
      carry,
      mods: ctx?.mods,
      blocked: ctx?.blocked,
      finalStage:
        (carry?.run.stagesCleared ?? 0) + 1 >= stagesToWin() ||
        nextStage(stageId ?? "dish") === undefined,
      proto: proto ?? undefined,
    });
    const granted = ctx ? ctx.applyStart(this.sim) : [];
    this.pilot = proto
      ? new ProtoPilot({ speed: Math.min(1, Math.max(0.3, services.bot || 0.75)) })
      : null;
    this.protoDone = false;
    run.sim = this.sim;
    run.paused = false;
    run.frozen = true;
    run.letterbox = 0;
    run.bossName = "";
    run.outcome = "none";
    run.hudVisible = true;
    resetInput();
    this.hitstop = 0;
    this.slowmo = { v: 1 };
    this.heldUnlocks = [];
    this.partHint = false;
    this.draftScale = { v: 1 };
    this.intro = true;
    this.drafting = false;
    this.outbreak = false;
    this.ended = false;
    this.swellR = 0;
    this.onboardStep =
      services.save.data.meta.onboardingDone || arriving || proto !== null ? 99 : 0;
    this.onboardTimer = 0;
    this.surgeLine = null;
    this.flash = { v: 0 };
    this.edge = { v: 0 };
    this.desat = { v: 0 };
    this.caAmount = { v: 0 };
    this.adrenalineFx = { v: 0 };
    this.adrenalineSlow = { v: 1 };
    this.chroma = null;
    this.colorMatrix = null;
    this.flipTicks = 0;
    this.wakeAcc = 0;
    this.flameAcc = 0;
    this.unlockQueue = 0;

    this.bgLayer = this.add.layer();
    this.worldLayer = this.add.layer();
    this.overlayLayer = this.add.layer();
    const main = this.cameras.main;
    main.setBackgroundColor(0x02_08_09);
    this.worldCam = this.cameras.add(0, 0, services.layout.w, services.layout.h, false, "world");
    this.overlayCam = this.cameras.add(
      0,
      0,
      services.layout.w,
      services.layout.h,
      false,
      "overlay",
    );
    main.ignore([this.worldLayer, this.overlayLayer]);
    this.worldCam.ignore([this.bgLayer, this.overlayLayer]);
    this.overlayCam.ignore([this.bgLayer, this.worldLayer]);

    this.bg = new DishBackground(this, this.sim.stage, nextStage(this.sim.stage.id));
    this.bgLayer.add(this.bg.shader);
    const pk = this.sim.stage.bgParticulateKey;
    this.specks = new ParallaxSpecks(
      this,
      this.bgLayer,
      pk,
      26,
      0.9,
      [5, 12],
      this.sim.stage.palette.speck ?? 0xb8_ff_f0,
      [0.18, 0.45],
      false,
    );
    this.creatures = new CreatureRenderer(this, this.worldLayer);
    this.player = new PlayerRenderer(this, this.worldLayer, ctx?.config.strain ?? "classic");
    this.particles = new Particles(this, this.worldLayer);
    this.rings = new Rings(this, this.worldLayer, 9000);
    this.telegraph = this.add.graphics().setDepth(900);
    this.worldLayer.add(this.telegraph);
    this.createMutationFx();
    this.c2View = proto
      ? new Colony2View(this, this.worldLayer, this.sim, {
          particles: this.particles,
          rings: this.rings,
          hitStop: (ms) => this.hitStop(ms),
          flash: (a, c) => this.flashScreen(a, c),
          trauma: (v) => this.camDir.addTrauma(v),
          slow: (v, ms) => this.protoSlow(v, ms),
        })
      : null;
    this.veinFx = new VeinFx(this, this.worldLayer, {
      particles: this.particles,
      rings: this.rings,
      creatures: this.creatures,
      trauma: (v) => this.camDir.addTrauma(v),
      flash: (a, c) => this.flashScreen(a, c),
    });
    this.bokeh = new ParallaxSpecks(
      this,
      this.overlayLayer,
      "fx.glow",
      7,
      1.3,
      [60, 150],
      this.sim.stage.palette.bokeh ?? 0x9f_ff_f0,
      [0.03, 0.07],
      true,
    );
    this.vignette = this.add.image(0, 0, "fx.vignette").setOrigin(0, 0);
    this.flashRect = this.add.image(0, 0, "fx.px").setOrigin(0, 0).setAlpha(0);
    this.edgeRect = this.add.image(0, 0, "fx.edge").setOrigin(0, 0).setAlpha(0);
    this.overlayLayer.add([this.vignette, this.edgeRect, this.flashRect]);
    this.layoutOverlay();

    if (registerFilters(this.renderer)) {
      Phaser.Actions.AddEffectBloom(this.worldCam, {
        threshold: 0.62,
        blurRadius: 3,
        blurSteps: 4,
        blurQuality: 0,
        blendAmount: 0.85,
      });
      this.chroma = new ChromaticController(this.worldCam);
      this.chroma.setActive(false);
      this.worldCam.filters.external.add(this.chroma);
      this.colorMatrix = this.worldCam.filters.internal.addColorMatrix();
      this.colorMatrix.setActive(false);
    }

    this.camDir = new CameraDirector();
    this.camDir.snapTo({ ...this.sim.player, vx: 0, vy: 0 }, 0);
    if (proto) {
      this.bg.state.rimless = true;
      this.frameProto(true);
    }
    if (arriving) {
      this.arrive();
    }
    this.stageFx = createStageFx(this.sim.stage.id, {
      scene: this,
      sim: this.sim,
      layer: this.worldLayer,
      particles: this.particles,
      rings: this.rings,
      cam: this.camDir,
      bg: this.bg.state,
      slowmo: this.slowmo,
      ca: this.caAmount,
      flash: (amount, color) => this.flashScreen(amount, color),
      hitStop: (ms) => this.hitStop(ms),
      view: () => this.viewRect(),
      zoom: () => this.camDir.effectiveZoom,
      outbreak: () => this.outbreak,
    });
    this.controls = new Controls(this);
    this.applyCamera(0);

    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize, this);
    this.game.events.on(Phaser.Core.Events.BLUR, this.autoPause, this);
    this.game.events.on(Phaser.Core.Events.HIDDEN, this.autoPause, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize, this);
      this.game.events.off(Phaser.Core.Events.BLUR, this.autoPause, this);
      this.game.events.off(Phaser.Core.Events.HIDDEN, this.autoPause, this);
      services.audio.stopLoops();
      services.audio.setLowpass(false);
      run.sim = null;
      this.stageFx?.destroy();
      this.stageFx = null;
      if (active === this) {
        active = null;
      }
    });

    if (services.debug) {
      this.installDebug();
      this.applyDebugMutations();
    }
    this.scene.launch("Hud");
    this.scene.bringToTop("Hud");
    if (proto) {
      this.startProto();
      return;
    }
    const stage = this.sim.stage;
    services.audio.music(services.audio.has(stage.music) ? stage.music : "music.stage1", 1.5);
    void services.audio.preload(["music.victory", "music.defeat"]);
    const cardDelay = arriving ? 1100 : 0;
    this.time.delayedCall(cardDelay, () => {
      services.audio.play("sfx.stage.intro");
      hud().stageCard(
        stage.index,
        stage.name,
        stage.index === 1 ? swimHint() : stage.subtitle,
        stage.palette.accent,
      );
    });
    this.time.delayedCall(2300 + cardDelay, () => {
      run.frozen = false;
      this.intro = false;
    });
    if (granted.length > 0) {
      this.time.delayedCall(2500 + cardDelay, () => {
        const names = granted.map((id) => mutationById(id).name.toUpperCase()).join(" + ");
        hud().callout(names, 0xff_d3_6b, 0.8);
        services.audio.play("sfx.draft.pick.common", { volume: 0.7 });
      });
    }
  }

  private arrive(): void {
    const short = Math.min(services.layout.w, services.layout.h);
    const far = short / (this.sim.arenaR * 2.6);
    const cam = this.camDir;
    cam.overrideX = 0;
    cam.overrideY = 0;
    cam.overrideZoom = far;
    cam.overrideBlend = 1;
    cam.zoom = far;
    cam.x = 0;
    cam.y = 0;
    this.tweens.add({ targets: cam, overrideBlend: 0, duration: 1900, ease: "Cubic.InOut" });
    run.letterbox = 1;
    this.tweens.add({ targets: run, letterbox: 0, delay: 700, duration: 600, ease: "Cubic.In" });
    this.flashScreen(0.3, this.sim.stage.palette.accent);
    this.player.visible = false;
    this.time.delayedCall(950, () => {
      const p = this.sim.player;
      this.player.visible = true;
      this.player.onEat(1);
      services.audio.play("sfx.eat.big", { rate: 1.6 });
      services.audio.play("sfx.grow", { volume: 0.8, rate: 0.8 });
      this.particles.burst(p.x, p.y, 34, MAGENTA, 160, Math.max(1.5, p.r * 0.2), 0.8, {
        drag: 2.5,
      });
      this.rings.add({
        x: p.x,
        y: p.y,
        r0: p.r,
        r1: p.r * 7,
        width: p.r * 0.4,
        color: 0xff_9e_f2,
        alpha: 0.9,
        life: 0.7,
        follow: () => this.sim.player,
      });
      this.camDir.addTrauma(0.35);
      haptic([20, 30, 40]);
    });
  }

  private layoutOverlay(): void {
    const { w, h } = services.layout;
    this.vignette.setDisplaySize(w, h);
    this.edgeRect.setDisplaySize(w, h);
    this.flashRect.setDisplaySize(w, h);
  }

  private readonly onResize = (): void => {
    const { w, h } = services.layout;
    this.worldCam.setSize(w, h);
    this.overlayCam.setSize(w, h);
    this.bg.resize();
    this.layoutOverlay();
  };

  private readonly autoPause = (): void => {
    if (!run.paused && !this.ended && !this.outbreak) {
      this.openPause();
    }
  };

  openPause(): void {
    if (run.paused || this.drafting || this.ended) {
      return;
    }
    run.paused = true;
    resetInput();
    services.audio.setLowpass(true, 700);
    services.audio.play("sfx.ui.click");
    this.scene.launch("Pause");
    this.scene.bringToTop("Pause");
  }

  resumeFromPause(): void {
    run.paused = false;
    resetInput();
    services.audio.setLowpass(false);
  }

  timeScale(): number {
    if (run.frozen || run.paused) {
      return 0;
    }
    if (this.hitstop > 0) {
      return 0;
    }
    return this.slowmo.v * this.draftScale.v * this.adrenalineSlow.v;
  }

  update(_time: number, deltaMs: number): void {
    const dtReal = Math.min(deltaMs / 1000, 0.05);
    const sim = this.sim;
    this.controls.update();
    if (Number.isFinite(services.bot)) {
      this.applyBot();
    }
    if (run.input.pauseQueued) {
      run.input.pauseQueued = false;
      if (!run.paused) {
        this.openPause();
      }
    }
    if (this.hitstop > 0) {
      this.hitstop -= dtReal;
    }
    const ts = this.timeScale();
    const dt = dtReal * ts;
    if (dt > 0) {
      const i = run.input;
      const lunge = i.lungeQueued;
      i.lungeQueued = false;
      sim.setView(this.viewRect());
      sim.step(dt, { moveX: i.moveX, moveY: i.moveY, lunge });
      const tracker = this.protoCfg ? undefined : run.ctx?.tracker;
      tracker?.observe(sim);
      for (const e of sim.drainEvents()) {
        tracker?.onEvent(e, sim);
        this.handle(e);
      }
      if (!this.protoCfg) {
        this.checkUnlocks();
      }
    }
    this.flipTicks = Math.max(0, this.flipTicks - dtReal * 12);
    this.updateOnboarding(dtReal);
    this.applyCamera(dtReal);
    const p = sim.player;
    const zoom = this.camDir.effectiveZoom;
    const view = this.viewRect();
    this.creatures.update(sim.creatures, dt, zoom, view, p.lungeActive > 0);
    this.c2View?.update(dtReal, zoom);
    this.veinFx.update(dt, sim, view, zoom);
    const camFlow = sim.flowAt(this.camDir.x, this.camDir.y, this.camFlow);
    this.specks.driftX = camFlow.x * zoom;
    this.specks.driftY = camFlow.y * zoom;
    this.bokeh.driftX = camFlow.x * zoom;
    this.bokeh.driftY = camFlow.y * zoom;
    this.stageFx?.update(dt, dtReal);
    if (this.outbreak) {
      this.dissolveBySwell();
    }
    this.player.update(sim, dt, zoom, p.x, p.y);
    this.emitWake(dt);
    if (this.outbreak && this.swellR > 0) {
      this.player.root.setScale(this.swellR / this.player.bodyRadiusNative());
    }
    this.particles.update(dt + (ts === 0 && this.outbreak ? dtReal * 0.2 : 0));
    this.rings.update(dt > 0 ? dt : dtReal * 0.15, zoom);
    this.drawTelegraphs(dtReal);
    this.specks.update(dtReal, this.camDir.x, this.camDir.y, zoom);
    this.bokeh.update(dtReal, this.camDir.x, this.camDir.y, zoom);
    this.updatePostFx(dtReal);
    const { w, h } = services.layout;
    run.zoom = zoom;
    run.camX = this.worldCam.midPoint.x;
    run.camY = this.worldCam.midPoint.y;
    run.playerScreenX = (p.x - this.worldCam.midPoint.x) * zoom + w / 2;
    run.playerScreenY = (p.y - this.worldCam.midPoint.y) * zoom + h / 2;
    run.playerScreenR = p.r * zoom;
    this.updateVortexAudio();
    this.updateMutationFx(dt, dtReal);
    if (!this.drafting && !this.ended && !run.paused && sim.pendingLevels > 0 && this.canDraft()) {
      this.startDraft();
    }
  }

  private applyBot(): void {
    const i = run.input;
    if (run.paused || run.frozen || this.drafting || this.ended || this.outbreak) {
      i.stickActive = false;
      return;
    }
    const b = this.pilot ? this.pilot.input(this.sim) : botInput(this.sim, { skill: services.bot });
    i.moveX = b.moveX;
    i.moveY = b.moveY;
    if (b.lunge) {
      i.lungeQueued = true;
    }
    if (services.layout.touch) {
      const L = services.layout;
      const R = this.controls.stickRadius();
      i.stickActive = true;
      i.stickOX = L.safe.left + R * 2.2;
      i.stickOY = L.h - L.safe.bottom - R * 2.6;
      i.stickX = i.stickOX + b.moveX * R;
      i.stickY = i.stickOY + b.moveY * R;
    }
  }

  private canDraft(): boolean {
    const ph = this.sim.phase;
    return (
      (ph === "feed" || ph === "boss" || ph === "critical") &&
      this.sim.player.alive &&
      !run.frozen &&
      !this.intro
    );
  }

  private viewRect(): ViewRect {
    const z = this.camDir.effectiveZoom;
    const { w, h } = services.layout;
    const vw = w / z;
    const vh = h / z;
    return { x: this.camDir.x - vw / 2, y: this.camDir.y - vh / 2, w: vw, h: vh };
  }

  private applyCamera(dtReal: number): void {
    const p = this.sim.player;
    const boss = this.sim.bossCreature();
    if (this.protoCfg) {
      this.frameProto(false);
    }
    this.camDir.frame =
      boss && boss.alive && !this.outbreak && !this.protoCfg
        ? { x: boss.x, y: boss.y, r: boss.r }
        : null;
    if (dtReal > 0) {
      const drift = this.sim.drift;
      this.camDir.update(
        dtReal,
        { x: p.x, y: p.y, vx: p.vx + drift.x, vy: p.vy + drift.y, r: p.r },
        this.sim.progress(),
      );
    }
    const z = this.camDir.effectiveZoom;
    this.worldCam.setZoom(z);
    this.worldCam.centerOn(
      this.camDir.x + this.camDir.shakeX / z,
      this.camDir.y + this.camDir.shakeY / z,
    );
    const s = this.bg.state;
    s.camX = this.worldCam.midPoint.x;
    s.camY = this.worldCam.midPoint.y;
    s.zoom = z;
    s.flow = this.sim.twist?.flowAt ? CURRENT.peak * this.sim.flowScale() : 0;
  }

  private updatePostFx(dtReal: number): void {
    const f = this.flash.v * flashScale();
    this.flashRect.setAlpha(f);
    this.edgeRect.setAlpha(this.edge.v * (flashScale() < 1 ? 0.4 : 1));
    if (this.chroma) {
      this.caAmount.v = Math.max(0, this.caAmount.v - dtReal * 0.05);
      this.chroma.amount = this.caAmount.v * flashScale();
      this.chroma.setActive(this.caAmount.v > 0.0005);
      const { w, h } = services.layout;
      this.chroma.centerX = clamp(run.playerScreenX / w, 0, 1);
      this.chroma.centerY = clamp(1 - run.playerScreenY / h, 0, 1);
    }
    if (this.colorMatrix) {
      const d = this.desat.v;
      this.colorMatrix.setActive(d > 0.01);
      if (d > 0.01) {
        this.colorMatrix.colorMatrix.saturate(-d * 0.9);
        this.colorMatrix.colorMatrix.brightness(1 - d * 0.25, true);
      }
    }
  }

  private updateVortexAudio(): void {
    const p = this.sim.player;
    let best = 0;
    for (const c of this.sim.creatures) {
      if (!c.alive || c.species.behavior !== "vortex" || c.vortex < 0.05 || c.edible) {
        continue;
      }
      const range = c.r * (c.species.params.pullRange ?? 4.5);
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < range * 1.4) {
        best = Math.max(best, (1 - d / (range * 1.4)) * c.vortex);
      }
    }
    services.audio.setLoop("sfx.vortex", run.paused ? 0 : best * 0.8);
  }

  private hitStop(ms: number): void {
    this.hitstop = Math.max(this.hitstop, ms / 1000);
  }

  private edgePulse(amount: number, color: number): void {
    this.edgeRect.setTint(color);
    this.edge.v = Math.max(this.edge.v, amount);
    this.tweens.killTweensOf(this.edge);
    this.tweens.add({ targets: this.edge, v: 0, duration: 380 + amount * 320, ease: "Quad.Out" });
  }

  private flashScreen(amount: number, color = 0xff_ff_ff): void {
    this.flashRect.setTint(color);
    this.flash.v = Math.max(this.flash.v, amount);
    this.tweens.killTweensOf(this.flash);
    this.tweens.add({ targets: this.flash, v: 0, duration: 260 + amount * 300, ease: "Quad.Out" });
  }

  private colorsOf(speciesId: string): ReadonlyArray<number> {
    return speciesById(speciesId)?.colors ?? [0xff_ff_ff];
  }

  private bossColors(): ReadonlyArray<number> {
    return this.colorsOf(this.sim.stage.bossSpecies);
  }

  private handle(e: SimEvent): void {
    if (this.stageFx?.handle(e)) {
      return;
    }
    if (this.c2View?.handle(e)) {
      return;
    }
    if (this.protoCfg && e.type === "bossSpawn") {
      run.bossName = COLONY2.title;
      return;
    }
    const sim = this.sim;
    const p = sim.player;
    switch (e.type) {
      case "eat": {
        const rel = clamp(e.r / Math.max(p.r, 1), 0, 1.5);
        const follow = e.byClone
          ? undefined
          : () => ({ x: this.sim.player.x, y: this.sim.player.y });
        if (follow) {
          this.creatures.eaten(e.id, follow);
        } else {
          this.creatures.dissolve(e.id);
        }
        const spill = e.species === "spill";
        const colors = spill ? [0xff_9e_f2, 0xff_d8_f6] : this.colorsOf(e.species);
        const n = spill ? 2 : Math.round(5 + rel * 16 + (e.boss ? 60 : 0));
        this.particles.burst(e.x, e.y, n, colors, 60 + e.r * 7, Math.max(1.5, e.r * 0.28), 0.5, {
          drag: 4,
        });
        if (rel > 0.35 && !spill) {
          this.particles.burst(
            e.x,
            e.y,
            4 + Math.round(rel * 6),
            [0xff_ff_ff],
            90 + e.r * 9,
            Math.max(1, e.r * 0.12),
            0.3,
            {
              additive: true,
              stretch: 0.012,
              tex: "fx.line",
              drag: 5,
            },
          );
        }
        if (e.byClone) {
          services.audio.playLadder("sfx.eat", Math.min(e.frenzy, 14), { volume: 0.45 });
          break;
        }
        if (spill) {
          services.audio.play("sfx.mote", { volume: 0.4 });
          break;
        }
        const stop = rel > 0.3 ? Math.min(60, rel * rel * 60) : 0;
        if (stop > 0) {
          this.hitStop(stop);
        }
        this.player.onEat(rel);
        services.audio.playLadder("sfx.eat", Math.min(e.frenzy, 15));
        if (rel > 0.6 && !e.boss) {
          services.audio.play("sfx.eat.big", { volume: 0.8 });
        }
        if (e.pounce) {
          this.particles.burst(
            p.x,
            p.y,
            6,
            [0xff_e0_ff, 0xe0_3c_ff],
            140,
            Math.max(1, p.r * 0.1),
            0.25,
            { additive: true },
          );
        }
        this.camDir.addPunch(0.01 + rel * 0.025);
        if (!this.protoCfg) {
          hud().popScore(e.x, e.y, e.score, e.frenzy, e.pounce);
        }
        if (e.pounce && this.sim.run.pounces === 1) {
          hud().popText(
            this.sim.player.x,
            this.sim.player.y - this.sim.player.r,
            "+25% MASS",
            0xff_9e_f2,
          );
        }
        haptic(rel > 0.5 ? 14 : 6);
        if (this.onboardStep === 1) {
          this.onboardStep = 2;
        }
        break;
      }
      case "grow": {
        if (e.r > e.prevR + 0.05) {
          this.rings.add({
            x: p.x,
            y: p.y,
            r0: p.r,
            r1: p.r * 1.7,
            width: Math.max(1, p.r * 0.08),
            color: 0xff_9e_f2,
            alpha: 0.55,
            life: 0.35,
            follow: () => this.sim.player,
          });
        }
        break;
      }
      case "tier": {
        const up = e.tier > e.prevTier;
        this.player.setTier(e.tier, up);
        if (up) {
          services.audio.play("sfx.tierup");
          this.flashScreen(0.18, 0xff_d8_ff);
          this.camDir.addKick(0.05);
          this.camDir.addTrauma(0.25);
          this.particles.burst(p.x, p.y, 40, MAGENTA, 200 + p.r * 4, Math.max(2, p.r * 0.14), 0.7, {
            drag: 3,
          });
          this.rings.add({
            x: p.x,
            y: p.y,
            r0: p.r,
            r1: p.r * 4,
            width: p.r * 0.25,
            color: 0xff_ff_ff,
            alpha: 0.85,
            life: 0.55,
            follow: () => this.sim.player,
          });
          this.ripple(1.2);
          if (!this.protoCfg) {
            hud().callout(`TIER ${e.tier}`, 0xff_9e_f2, 1);
          }
          haptic([20, 30, 20]);
        }
        break;
      }
      case "level": {
        services.audio.play("sfx.levelup");
        hud().levelUp(e.level);
        haptic([15, 25, 15]);
        break;
      }
      case "flip": {
        this.creatures.flip(e.id);
        if (e.edible && this.flipTicks < 4) {
          this.flipTicks += 1;
          services.audio.play("sfx.flip", { volume: 0.5, rate: 1 + this.flipTicks * 0.06 });
        }
        break;
      }
      case "ripple": {
        this.ripple(1);
        break;
      }
      case "hit": {
        if (services.godAfterHit) {
          this.sim.godMode = true;
        }
        this.hitStop(80);
        this.camDir.addTrauma(0.6);
        this.edgePulse(0.75, 0xff_4b_2b);
        this.caAmount.v = 0.012;
        this.player.onHit();
        if (e.fatal) {
          services.audio.play("sfx.capsid.break", { volume: 0.45 });
        } else {
          services.audio.play("sfx.hit");
          services.audio.play("sfx.capsid.break", { volume: 0.8 });
        }
        this.particles.burst(
          e.x,
          e.y,
          18,
          [0xff_4b_2b, 0xff_ff_ff, 0xff_b1_99],
          220,
          Math.max(1.5, p.r * 0.14),
          0.45,
          { additive: true, stretch: 0.01, tex: "fx.line" },
        );
        hud().capsidLost(e.capsid);
        haptic([40, 30, 60]);
        break;
      }
      case "death": {
        this.onDeath(e);
        break;
      }
      case "revive": {
        this.flashScreen(0.6, 0xff_f6_c8);
        this.camDir.addTrauma(0.7);
        services.audio.play("sfx.outbreak", { volume: 0.7 });
        this.rings.add({
          x: e.x,
          y: e.y,
          r0: p.r,
          r1: e.radius,
          width: p.r * 0.4,
          color: 0xff_d3_6b,
          alpha: 0.9,
          life: 0.7,
        });
        this.particles.burst(
          e.x,
          e.y,
          60,
          [0xff_d3_6b, 0xff_ff_ff, 0xe0_3c_ff],
          380,
          Math.max(2, p.r * 0.15),
          0.8,
        );
        hud().callout("DORMANT SPORE!", 0xff_d3_6b, 1.2, "survival");
        break;
      }
      case "heal": {
        hud().capsidGained(e.capsid);
        services.audio.play("sfx.grow", { volume: 0.7, rate: 1.3 });
        this.rings.add({
          x: p.x,
          y: p.y,
          r0: p.r * 0.8,
          r1: p.r * 2.2,
          width: p.r * 0.15,
          color: 0x7d_ff_b0,
          alpha: 0.8,
          life: 0.5,
          follow: () => this.sim.player,
        });
        break;
      }
      case "lunge": {
        services.audio.play("sfx.lunge");
        this.camDir.addKick(0.035);
        for (let i = 0; i < 10; i++) {
          const a = Math.atan2(e.dirY, e.dirX) + Math.PI + (Math.random() - 0.5) * 1.2;
          const off = p.r * (1 + Math.random() * 1.6);
          const side = (Math.random() - 0.5) * p.r * 3;
          this.particles.spawn({
            x: p.x + Math.cos(a) * off - e.dirY * side,
            y: p.y + Math.sin(a) * off + e.dirX * side,
            vx: -e.dirX * (300 + p.r * 10),
            vy: -e.dirY * (300 + p.r * 10),
            life: 0.22,
            size: Math.max(1, p.r * 0.09),
            color: 0xff_ff_ff,
            alpha: 0.7,
            tex: "fx.line",
            stretch: 0.004,
            drag: 2,
            additive: true,
          });
        }
        haptic(10);
        if (this.onboardStep >= 3 && this.onboardStep < 4) {
          this.onboardStep = 4;
        }
        break;
      }
      case "lungeReady": {
        services.audio.play("sfx.lunge.ready", { volume: 0.6 });
        this.rings.add({
          x: p.x,
          y: p.y,
          r0: p.r * 1.05,
          r1: p.r * 1.5,
          width: Math.max(1, p.r * 0.06),
          color: 0xff_ff_ff,
          alpha: 0.6,
          life: 0.3,
          follow: () => this.sim.player,
        });
        hud().lungeReady();
        break;
      }
      case "graze": {
        services.audio.play("sfx.graze", { volume: 0.7 });
        this.particles.burst(
          p.x,
          p.y,
          6,
          [0xff_ff_ff, 0x3d_f5_c8],
          160,
          Math.max(1, p.r * 0.07),
          0.25,
          { additive: true, stretch: 0.01, tex: "fx.line" },
        );
        if (!this.protoCfg) {
          hud().popText(p.x, p.y - p.r, `GRAZE +${e.score}`, 0x9f_ff_f0);
        }
        break;
      }
      case "frenzyCallout": {
        if (this.protoCfg) {
          break;
        }
        services.audio.play(`sfx.frenzy.${e.stacks}`);
        hud().callout(
          `FRENZY x${e.stacks}!`,
          e.stacks >= 30 ? 0xff_d3_6b : e.stacks >= 20 ? 0xff_9e_f2 : 0x3d_f5_c8,
          1.1,
          "score",
        );
        this.camDir.addPunch(0.03);
        haptic([10, 20, 10, 20, 10]);
        break;
      }
      case "frenzyEnd":
      case "frenzy":
      case "regenTick":
        break;
      case "chainBurst":
      case "virionHit":
      case "adrenaline":
      case "latch":
      case "unlatch":
      case "singularity":
      case "overdrive":
      case "hungerTick":
      case "symbiosis":
        this.handleMutation(e);
        break;
      case "cloneEat": {
        this.particles.burst(
          e.x,
          e.y,
          5,
          [0xf3_b8_ff, 0xff_ff_ff],
          60,
          Math.max(1, p.r * 0.06),
          0.3,
        );
        break;
      }
      case "lysisBite": {
        services.audio.play("sfx.eat.big", { rate: 0.7 });
        this.camDir.addTrauma(0.25);
        this.hitStop(40);
        this.particles.burst(
          e.x,
          e.y,
          14,
          [0xff_ff_ff, 0xff_9e_f2, 0xb6_ff_6a],
          200,
          Math.max(1.5, p.r * 0.12),
          0.4,
        );
        break;
      }
      case "shrink": {
        if (e.amount >= 1) {
          this.creatures.dissolve(e.id);
          this.particles.burst(e.x, e.y, 10, [0xb6_ff_6a, 0xff_ff_ff], 80, 2, 0.4);
        } else {
          this.creatures.shrinkPulse(e.id);
          if (e.source !== "aura") {
            this.particles.burst(e.x, e.y, 5, [0xd6_a8_ff, 0xff_ff_ff], 70, 1.8, 0.3, {
              additive: true,
            });
          }
        }
        break;
      }
      case "molt": {
        services.audio.play("sfx.apex.shrink", { rate: 1.4, volume: 0.8 });
        this.rings.add({
          x: e.x,
          y: e.y,
          r0: p.r,
          r1: e.radius,
          width: p.r * 0.3,
          color: 0xff_ff_ff,
          alpha: 0.85,
          life: 0.45,
        });
        break;
      }
      case "nova": {
        services.audio.play("sfx.apex.shrink", { rate: 1.1 });
        this.flashScreen(0.22, 0xbf_f8_ff);
        this.camDir.addTrauma(0.35);
        const v = this.viewRect();
        this.rings.add({
          x: e.x,
          y: e.y,
          r0: p.r,
          r1: Math.hypot(v.w, v.h) * 0.6,
          width: p.r * 0.5,
          color: 0x8f_f3_ff,
          alpha: 0.9,
          life: 0.6,
        });
        hud().callout("CYTOKINE STORM", 0x8f_f3_ff, 0.8);
        break;
      }
      case "titanRepel": {
        this.rings.add({
          x: e.x,
          y: e.y,
          r0: 4,
          r1: p.r * 2,
          width: p.r * 0.2,
          color: 0xff_e7_a8,
          alpha: 0.9,
          life: 0.35,
        });
        break;
      }
      case "threatDebut": {
        if (this.outbreak) {
          break;
        }
        const c = this.sim.creatureById(e.id);
        const name = speciesById(e.species)?.name ?? e.species;
        hud().threatCallout(name.toUpperCase());
        hud().alertMark(e.id);
        services.audio.play("sfx.enemy.alert", { volume: 0.85, rate: 0.8 });
        const r = c?.r ?? 20;
        for (const k of [1.1, 1.4]) {
          this.rings.add({
            x: e.x,
            y: e.y,
            r0: r * k,
            r1: r * 2.6,
            width: r * 0.18,
            color: 0xff_6a_3d,
            alpha: 0.85,
            life: 0.9,
            follow: () => {
              const t = this.sim.creatureById(e.id);
              return t ? { x: t.x, y: t.y } : { x: e.x, y: e.y };
            },
          });
        }
        break;
      }
      case "alert": {
        services.audio.play("sfx.enemy.alert", { volume: 0.7 });
        hud().alertMark(e.id);
        if (this.onboardStep < 3 && this.onboardStep !== 99) {
          this.onboardStep = 3;
        }
        break;
      }
      case "criticalMass": {
        this.onCriticalMass();
        break;
      }
      case "bossSpawn": {
        this.onBossSpawn(e.x, e.y);
        break;
      }
      case "bossTelegraph": {
        if (e.kind === "surge") {
          this.surgeLine = { x: e.x, y: e.y, tx: e.tx, ty: e.ty, t: 0.85 };
          services.audio.play("sfx.enemy.alert", { rate: 0.7 });
        } else {
          services.audio.play("sfx.enemy.alert", { rate: 1.2, volume: 0.6 });
        }
        break;
      }
      case "bossSurge": {
        services.audio.play("sfx.enemy.lunge");
        this.camDir.addTrauma(0.3);
        this.surgeLine = null;
        break;
      }
      case "bossBud": {
        services.audio.play("sfx.mote", { rate: 0.8 });
        this.particles.burst(e.x, e.y, 14, this.bossColors(), 120, 3, 0.5);
        break;
      }
      case "bossShrink": {
        this.clearPartHint();
        services.audio.play("sfx.apex.shrink");
        services.audio.dipMusic(0.35, 0.25);
        this.camDir.addTrauma(0.35);
        this.camDir.addPunch(0.03);
        this.creatures.shrinkPulse(e.id);
        this.rings.add({
          x: e.x,
          y: e.y,
          r0: e.r,
          r1: e.r * 1.5,
          width: e.r * 0.08,
          color: 0xd3_ef_6a,
          alpha: 0.8,
          life: 0.4,
        });
        this.particles.burst(e.x, e.y, 26, this.bossColors(), 220, 4, 0.6);
        hud().bossHurt();
        haptic(25);
        break;
      }
      case "bossSplit": {
        services.audio.play("sfx.apex.roar", { rate: 1.3 });
        this.flashScreen(0.3, 0xe9_f7_74);
        this.camDir.addTrauma(0.6);
        hud().callout("IT SPLIT!", 0xd3_ef_6a, 1, "flip");
        break;
      }
      case "bossEdible": {
        if (e.edible) {
          services.audio.play("sfx.flip", { rate: 0.7 });
          services.audio.dipMusic(0.5, 0.45, 0.5);
          hud().callout("DEVOUR IT!", 0x3d_f5_c8, 1.3, "flip", true);
          this.ripple(1.5);
          this.flipBeat();
        }
        break;
      }
      case "bossDevour": {
        this.onOutbreak(e.x, e.y, e.r);
        break;
      }
      case "enemyWindup":
      case "enemyLunge":
      case "antibodyFire":
      case "bossEngulf":
      case "bossOverextend":
      case "bossRetract":
      case "bossEnrage": {
        this.veinFx.handle(e);
        break;
      }
      case "protoSeal":
      case "protoAbsorb":
      case "protoTelegraph":
      case "protoName":
      case "protoTwinFlip":
      case "protoTwinEaten":
      case "protoCast":
      case "protoSlam":
      case "protoRipe":
      case "protoBite":
      case "protoPhase": {
        break;
      }
    }
  }

  private flipBeat(): void {
    const boss = this.sim.bossCreature();
    if (boss) {
      this.rings.add({
        x: boss.x,
        y: boss.y,
        r0: boss.r,
        r1: boss.r * 1.6,
        width: boss.r * 0.12,
        color: 0x3d_f5_c8,
        alpha: 0.9,
        life: 0.45,
      });
    }
    this.tweens.add({
      targets: this.slowmo,
      v: 0.4,
      duration: 70,
      hold: 200,
      yoyo: true,
      ease: "Quad.Out",
    });
  }

  private ripple(strength: number): void {
    const p = this.sim.player;
    const v = this.viewRect();
    const far = Math.hypot(v.w, v.h) * 0.6;
    this.rings.add({
      x: p.x,
      y: p.y,
      r0: p.r,
      r1: far,
      width: p.r * 0.18 * strength,
      color: 0x3d_f5_c8,
      alpha: 0.75,
      life: 0.7,
      follow: () => this.sim.player,
    });
  }

  private emitWake(dt: number): void {
    const p = this.sim.player;
    const speed = Math.hypot(p.vx, p.vy);
    const rel = speed / Math.max(1, this.sim.topSpeed());
    if (dt <= 0 || !p.alive || !this.player.visible || this.outbreak || rel < 0.35) {
      this.wakeAcc = 0;
      return;
    }
    this.wakeAcc += dt * (10 + rel * 26);
    const dx = p.vx / speed;
    const dy = p.vy / speed;
    while (this.wakeAcc >= 1) {
      this.wakeAcc -= 1;
      const side = (Math.random() - 0.5) * p.r * 1.3;
      const back = p.r * (0.75 + Math.random() * 0.3);
      const drift = 8 + p.r * 0.6;
      this.particles.spawn({
        x: p.x - dx * back - dy * side,
        y: p.y - dy * back + dx * side,
        vx: -dx * drift + (Math.random() - 0.5) * drift,
        vy: -dy * drift + (Math.random() - 0.5) * drift,
        life: 0.5 + Math.random() * 0.35,
        size: p.r * (0.35 + Math.random() * 0.2),
        endSize: p.r * 0.9,
        color: MAGENTA[1 + Math.floor(Math.random() * 2)] ?? 0xff_ff_ff,
        alpha: 0.12 + rel * 0.16,
        fadeIn: 0.06,
        drag: 3,
        tex: "fx.glow",
        additive: true,
      });
    }
  }

  private drawTelegraphs(dtReal: number): void {
    const g = this.telegraph;
    g.clear();
    const boss = this.sim.bossCreature();
    if (this.surgeLine && boss) {
      this.surgeLine.t -= dtReal * Math.max(0.2, this.timeScale());
      if (this.surgeLine.t <= 0) {
        this.surgeLine = null;
      } else {
        const s = this.surgeLine;
        const dx = s.tx - boss.x;
        const dy = s.ty - boss.y;
        const d = Math.hypot(dx, dy) || 1;
        const len = 300 * 0.6 + boss.r;
        const ex = boss.x + (dx / d) * (len + boss.r);
        const ey = boss.y + (dy / d) * (len + boss.r);
        const pulse = 0.4 + 0.4 * Math.sin((this.time.now / 1000) * flickerRate(25));
        g.lineStyle(boss.r * 1.6, 0xff_4b_2b, 0.08 + pulse * 0.08);
        g.lineBetween(boss.x, boss.y, ex, ey);
        g.lineStyle(Math.max(2, boss.r * 0.06), 0xff_4b_2b, 0.5 + pulse * 0.4);
        g.lineBetween(boss.x + (dx / d) * boss.r, boss.y + (dy / d) * boss.r, ex, ey);
      }
    }
    for (const c of this.sim.creatures) {
      if (!c.alive || c.telegraph <= 0) {
        continue;
      }
      if (c.telegraphKind === 1) {
        g.lineStyle(Math.max(1.5, c.r * 0.08), 0xff_4b_2b, 0.6);
        g.strokeCircle(c.x, c.y, c.r * (1.25 + c.telegraph * 0.8));
      } else if (c.telegraphKind === 3) {
        const k = 1 - c.telegraph / 0.9;
        g.fillStyle(0xe9_f7_74, 0.15 + 0.2 * k);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + c.age;
          g.fillCircle(
            c.x + Math.cos(a) * c.r * 0.95,
            c.y + Math.sin(a) * c.r * 0.95,
            c.r * (0.12 + 0.1 * k),
          );
        }
      }
    }
    this.veinFx.drawTelegraphs(g, this.sim, this.time.now);
  }

  private updateOnboarding(dtReal: number): void {
    if (this.onboardStep === 99 || run.frozen) {
      return;
    }
    this.onboardTimer += dtReal;
    if (this.onboardStep === 0 && this.onboardTimer > 0.4) {
      this.onboardStep = 1;
      hud().prompt("Eat smaller things", 0x3d_f5_c8);
    } else if (this.onboardStep === 2) {
      hud().prompt("", 0);
      this.onboardStep = 2.5;
      this.onboardTimer = 0;
    } else if (this.onboardStep === 2.5 && this.onboardTimer > 9) {
      this.onboardStep = 3;
    } else if (this.onboardStep === 3) {
      hud().prompt(
        run.input.scheme === "touch" || services.layout.touch
          ? "Quick re-tap to pounce"
          : "Pounce: Space or Shift",
        0xff_9e_f2,
      );
      this.onboardStep = 3.5;
    } else if (this.onboardStep === 4) {
      hud().prompt("", 0);
      this.onboardStep = 99;
      services.save.data.meta.onboardingDone = true;
      services.save.save();
    }
  }

  private startDraft(): void {
    this.drafting = true;
    run.hudVisible = false;
    this.controls.suspend();
    resetInput();
    services.audio.setLowpass(true, 600);
    services.audio.play("sfx.draft.open");
    this.tweens.add({
      targets: this.draftScale,
      v: 0,
      duration: 380,
      ease: "Quad.Out",
      onComplete: () => {
        this.scene.launch("Draft", { kind: "draft" });
        this.scene.bringToTop("Draft");
      },
    });
  }

  setLungeZone(x: number, y: number, r: number): void {
    const z = this.controls.lungeZone;
    z.x = x;
    z.y = y;
    z.r = r;
  }

  setBlockZones(zones: Array<{ x: number; y: number; r: number }>): void {
    this.controls.blockZones = zones;
  }

  resumeControls(): void {
    this.controls.resume();
  }

  onDraftPicked(id: string, evolution: boolean): void {
    this.controls.resume();
    if (evolution) {
      this.sim.applyEvolution(id);
      return;
    }
    if (id) {
      this.sim.applyMutation(id);
      run.ctx?.tracker.onDraftPick();
    }
    this.sim.consumeLevel();
    run.hudVisible = true;
    const p = this.sim.player;
    this.sim.shockwave(p.r * 6 + 80, 360);
    this.rings.add({
      x: p.x,
      y: p.y,
      r0: p.r,
      r1: p.r * 6 + 80,
      width: p.r * 0.35,
      color: 0xff_ff_ff,
      alpha: 0.9,
      life: 0.5,
    });
    this.particles.burst(p.x, p.y, 30, MAGENTA, 260, Math.max(2, p.r * 0.12), 0.6);
    this.flashScreen(0.2, 0xff_e6_ff);
    this.camDir.addTrauma(0.3);
    this.player.onEat(0.8);
    services.audio.setLowpass(false);
    this.tweens.add({
      targets: this.draftScale,
      v: 1,
      duration: 520,
      ease: "Quad.In",
      onComplete: () => {
        this.drafting = false;
      },
    });
  }

  private clearPartHint(): void {
    if (this.partHint) {
      this.partHint = false;
      hud().prompt("", 0);
    }
  }

  private onCriticalMass(): void {
    services.audio.music("", 1.2);
    services.audio.play("sfx.apex.warning");
    hud().banner("CRITICAL MASS", 0xff_4b_2b);
    this.tweens.add({ targets: run, letterbox: 1, duration: 600, ease: "Cubic.Out" });
    this.camDir.addTrauma(0.3);
    this.flashScreen(0.15, 0xff_4b_2b);
    haptic([30, 50, 30, 50, 30]);
  }

  private onBossSpawn(x: number, y: number): void {
    const def = bossDef(this.sim.stage.bossSpecies);
    run.bossName = def.title;
    this.camDir.overrideX = x;
    this.camDir.overrideY = y;
    this.camDir.overrideZoom = this.camDir.zoom * 0.8;
    this.tweens.add({ targets: this.camDir, overrideBlend: 1, duration: 700, ease: "Cubic.Out" });
    this.tweens.add({ targets: this.slowmo, v: 0.25, duration: 300 });
    hud().bossCard(def.title, def.subtitle);
    if (def.species === "colony") {
      this.time.delayedCall(700, () => hud().pointParts(7));
      this.time.delayedCall(2300, () => {
        this.partHint = true;
        hud().prompt("Peel the gold buds", 0xf3_f5_6a);
      });
      this.time.delayedCall(7500, () => this.clearPartHint());
    }
    this.time.delayedCall(500, () => {
      services.audio.play("sfx.apex.roar");
      this.camDir.addTrauma(0.7);
      haptic([60, 40, 80]);
    });
    const tracker = this.time.addEvent({
      delay: 16,
      loop: true,
      callback: () => {
        const b = this.sim.bossCreature();
        if (b) {
          this.camDir.overrideX = b.x;
          this.camDir.overrideY = b.y;
        }
      },
    });
    this.time.delayedCall(2300, () => {
      tracker.remove();
      this.tweens.add({
        targets: this.camDir,
        overrideBlend: 0,
        duration: 800,
        ease: "Cubic.InOut",
      });
      this.tweens.add({ targets: this.slowmo, v: 1, duration: 500 });
      this.tweens.add({ targets: run, letterbox: 0, duration: 600, ease: "Cubic.In" });
      services.audio.music("music.apex", 0.6);
    });
  }

  private onOutbreak(x: number, y: number, r: number): void {
    if (this.protoCfg) {
      this.protoOutbreak(x, y, r);
      return;
    }
    this.outbreak = true;
    hud().clearCallouts();
    hud().prompt("", 0);
    run.outcome = "victory";
    this.tweens.killTweensOf(this.slowmo);
    this.slowmo.v = 0.12;
    this.flashScreen(0.6, 0xff_7a_e8);
    this.camDir.addTrauma(1);
    this.hitStop(120);
    services.audio.music("", 0.4);
    services.audio.play("sfx.apex.devour");
    haptic([80, 40, 120]);
    const colors = [...this.bossColors(), ...MAGENTA];
    for (let i = 0; i < 4; i++) {
      this.particles.burst(x, y, 60, colors, 160 + i * 140, Math.max(3, r * 0.06), 2.2, {
        drag: 1.2,
      });
    }
    hud().banner("OUTBREAK", 0xe0_3c_ff);
    this.tweens.add({ targets: run, letterbox: 1, duration: 500, ease: "Cubic.Out" });
    const p = this.sim.player;
    const arena = this.sim.arenaR;
    const final = nextStage(this.sim.stage.id) === undefined;
    const hold = final ? 2400 : 1400;
    this.time.delayedCall(hold, () => {
      this.tweens.add({ targets: this.slowmo, v: 1, duration: 300 });
      services.audio.play("sfx.outbreak");
      const short = Math.min(services.layout.w, services.layout.h);
      this.camDir.overrideX = 0;
      this.camDir.overrideY = 0;
      this.camDir.overrideZoom = short / (arena * 2.5);
      this.tweens.add({
        targets: this.camDir,
        overrideBlend: 1,
        duration: 1500,
        ease: "Cubic.InOut",
      });
      const swell = { r: p.r };
      this.tweens.add({
        targets: swell,
        r: arena * 1.02,
        duration: 1700,
        ease: "Cubic.In",
        onUpdate: () => {
          this.swellR = swell.r;
          this.camDir.addTrauma(0.03);
        },
        onComplete: () => {
          services.audio.play("sfx.capsid.break", { rate: 0.6 });
          this.camDir.addTrauma(1);
          this.flashScreen(0.5, 0xff_e6_ff);
          this.bg.state.crackX = 0;
          this.bg.state.crackY = 0;
          this.tweens.add({ targets: this.bg.state, crack: 1, duration: 700, ease: "Cubic.Out" });
        },
      });
      this.tweens.add({
        targets: p,
        x: 0,
        y: 0,
        duration: 1500,
        ease: "Cubic.InOut",
      });
    });
    this.time.delayedCall(hold + 2500, () => {
      const short = Math.min(services.layout.w, services.layout.h);
      this.camDir.overrideZoom = short / (arena * 2 * 30);
      this.tweens.add({
        targets: this.bg.state,
        glow: 1,
        next: 1,
        duration: 2000,
        ease: "Sine.InOut",
      });
    });
    this.time.delayedCall(hold + 4700, () => {
      this.flashScreen(0.35, 0xff_9e_f2);
      services.audio.play("sfx.eat.big", { rate: 1.6 });
      this.particles.burst(0, 0, 40, MAGENTA, arena * 2, arena * 0.08, 1.2);
      this.player.visible = false;
      this.swellR = 0;
      this.ended = true;
      if (final) {
        this.finalVictory(arena);
        return;
      }
      this.time.delayedCall(500, () => {
        if (!nextStage(this.sim.stage.id)) {
          this.sim.completeStage();
          this.finish("victory");
          return;
        }
        services.audio.setLowpass(true, 900);
        this.controls.suspend();
        this.scene.launch("Draft", { kind: "evolution" });
        this.scene.bringToTop("Draft");
      });
    });
  }

  private finalVictory(arena: number): void {
    services.audio.sting("music.victory");
    this.camDir.addTrauma(0.8);
    hud().banner("TOTAL OUTBREAK", 0xe0_3c_ff);
    const calm = flashScale() < 1;
    for (let i = 0; i < 3; i++) {
      this.time.delayedCall(250 + i * 420, () => {
        if (!calm) {
          this.flashScreen(0.45, i % 2 === 0 ? 0xff_d8_ff : 0xc8_fa_ff);
        }
        this.rings.add({
          x: 0,
          y: 0,
          r0: arena * 1.2,
          r1: arena * (16 + i * 9),
          width: arena * 0.55,
          color: i % 2 === 0 ? 0xe0_3c_ff : 0xff_9e_f2,
          alpha: calm ? 0.3 : 0.85,
          life: 1.3,
        });
        this.particles.burst(0, 0, 70, MAGENTA, arena * (14 + i * 8), arena * 0.6, 1.5);
      });
    }
    this.time.delayedCall(2300, () => {
      this.sim.completeStage();
      this.finish("victory");
    });
  }

  private dissolveBySwell(): void {
    if (this.swellR <= 0) {
      return;
    }
    for (const c of this.sim.creatures) {
      if (!c.alive) {
        continue;
      }
      if (Math.hypot(c.x, c.y) < this.swellR + c.r) {
        this.particles.burst(c.x, c.y, 4, c.species.colors, 90, Math.max(2, c.r * 0.3), 0.5);
        this.creatures.dissolve(c.id);
        c.alive = false;
      }
    }
  }

  evolutionPicked(id: string): void {
    this.onDraftPicked(id, true);
    services.audio.setLowpass(false);
    const next = nextStage(this.sim.stage.id);
    if (next && this.sim.run.stagesCleared < stagesToWin()) {
      this.advanceTo(next.id);
    } else {
      this.finish("victory");
    }
  }

  private advanceTo(stageId: string): void {
    const carry = this.sim.carryOut();
    hud().clearCallouts();
    services.audio.play("sfx.outbreak", { volume: 0.55, rate: 1.25 });
    this.flashRect.setTint(nextStage(this.sim.stage.id)?.palette.accent ?? 0xff_9e_f2);
    this.tweens.killTweensOf(this.flash);
    this.tweens.add({
      targets: this.flash,
      v: 0.3,
      duration: 260,
      ease: "Quad.In",
      onComplete: () => {
        this.scene.stop("Hud");
        this.scene.restart({ carry, stageId } satisfies PlayData);
      },
    });
  }

  private onDeath(e: Extract<SimEvent, { type: "death" }>): void {
    if (this.ended) {
      return;
    }
    this.ended = true;
    run.outcome = "defeat";
    hud().prompt("", 0);
    const name = e.killer === "arc" ? "Lightning" : (speciesById(e.killer)?.name ?? "");
    const live = e.killerId > 0 && this.sim.creatureById(e.killerId)?.alive === true;
    hud().fatal(live ? e.killerId : 0, name, e.killerX, e.killerY - e.killerR);
    if (live) {
      this.markKiller(e.killerId);
    } else {
      this.markFallenKiller(e);
    }
    if (this.onboardStep !== 99) {
      this.onboardStep = 99;
    }
    const p = this.sim.player;
    this.tweens.killTweensOf(this.slowmo);
    this.tweens.add({ targets: this.slowmo, v: 0.18, duration: 200 });
    this.tweens.add({ targets: this.desat, v: 1, duration: 1100, ease: "Quad.Out" });
    this.edgePulse(1, 0xff_4b_2b);
    this.flashScreen(0.15, 0xff_4b_2b);
    this.camDir.addTrauma(0.9);
    services.audio.music("", 0.15);
    services.audio.play("sfx.death");
    this.time.delayedCall(400, () => services.audio.sting("music.defeat"));
    haptic([120, 60, 200]);
    this.particles.burst(p.x, p.y, 70, MAGENTA, 260 + p.r * 6, Math.max(2, p.r * 0.2), 1.6, {
      drag: 1.5,
    });
    this.player.visible = false;
    this.time.delayedCall(1900, () => this.finish("defeat"));
  }

  private markKiller(id: number): void {
    const c = this.sim.creatureById(id);
    if (!c) {
      return;
    }
    const follow = () => this.sim.creatureById(id) ?? c;
    for (let i = 0; i < 3; i++) {
      this.time.delayedCall(i * 380, () => {
        const k = this.sim.creatureById(id);
        if (!k) {
          return;
        }
        this.rings.add({
          x: k.x,
          y: k.y,
          r0: k.r * 1.05,
          r1: k.r * 1.6,
          width: Math.max(1.5, k.r * 0.12),
          color: 0xff_4b_2b,
          alpha: 0.9,
          life: 0.45,
          follow,
        });
      });
    }
    this.creatures.highlight(id, TUNING.capsid.killerHold);
  }

  private markFallenKiller(e: Extract<SimEvent, { type: "death" }>): void {
    const def = speciesById(e.killer);
    const r = e.killerR > 0 ? e.killerR : this.sim.player.r * 0.6;
    if (def) {
      const art = services.art.get(def.artKey);
      const ghost = this.add.image(e.killerX, e.killerY, art.tex, 0);
      this.worldLayer.add(ghost);
      ghost.setOrigin(art.originX, art.originY);
      ghost.setScale(r / art.bodyRadius);
      ghost.setDepth(1500);
      ghost.setTintMode(Phaser.TintModes.FILL);
      ghost.setTint(0xff_4b_2b);
      this.tweens.add({
        targets: ghost,
        alpha: { from: 1, to: 0.55 },
        duration: 190,
        yoyo: true,
        repeat: 3,
        onComplete: () => {
          this.tweens.add({
            targets: ghost,
            alpha: 0,
            duration: 300,
            onComplete: () => ghost.destroy(),
          });
        },
      });
    }
    for (let i = 0; i < 3; i++) {
      this.time.delayedCall(i * 380, () => {
        this.rings.add({
          x: e.killerX,
          y: e.killerY,
          r0: r * 1.05,
          r1: r * 1.6 + 6,
          width: Math.max(1.5, r * 0.12),
          color: 0xff_4b_2b,
          alpha: 0.9,
          life: 0.45,
        });
      });
    }
  }

  private unlockQueue = 0;
  private heldUnlocks: Array<UnlockText> = [];
  private partHint = false;

  private checkUnlocks(): void {
    const ctx = run.ctx;
    if (!ctx || ctx.settled) {
      return;
    }
    const fresh = ctx.checkUnlocks(services.save.data);
    if (fresh.length === 0) {
      return;
    }
    services.save.save();
    for (const u of fresh) {
      const text = describeUnlock(u);
      const delay = 600 + this.unlockQueue++ * 2400;
      this.time.delayedCall(delay, () => this.showUnlock(text));
    }
  }

  takeHeldUnlocks(): Array<UnlockText> {
    return this.heldUnlocks.splice(0);
  }

  private showUnlock(text: UnlockText): void {
    if (this.ended) {
      this.unlockQueue = Math.max(0, this.unlockQueue - 1);
      return;
    }
    if (this.sim.phase !== "feed") {
      this.unlockQueue = Math.max(0, this.unlockQueue - 1);
      this.heldUnlocks.push(text);
      return;
    }
    if (this.scene.isActive("Draft") || this.scene.isActive("Pause")) {
      this.time.delayedCall(700, () => this.showUnlock(text));
      return;
    }
    this.unlockQueue = Math.max(0, this.unlockQueue - 1);
    sfx("sfx.unlock", "sfx.levelup", { volume: 0.8 });
    hud().unlockToast(text.kind, text.name.toUpperCase(), text.color, text.icon);
  }

  private finish(outcome: "victory" | "defeat"): void {
    if (this.protoCfg) {
      this.showProtoResult(outcome === "victory");
      return;
    }
    run.outcome = outcome;
    run.prevBest = services.save.data.stats.bestScore;
    settleRun(this.sim, outcome === "victory" ? "victory" : "death");
    this.scene.stop("Hud");
    this.scene.launch("Summary");
    this.scene.bringToTop("Summary");
  }

  quitToTitle(): void {
    this.quitTo("Title");
  }

  quitTo(key: string): void {
    if (run.ctx && !run.ctx.settled && !this.protoCfg) {
      settleRun(this.sim, "quit");
    }
    run.paused = false;
    transitionTo(this, () => {
      this.scene.stop("Proto");
      this.scene.stop("Hud");
      this.scene.stop("Pause");
      this.scene.stop("Draft");
      this.scene.stop("Summary");
      this.scene.start(key);
    });
  }

  restart(): void {
    if (this.protoCfg) {
      this.protoRestart(this.protoCfg, this.sim.seed);
      return;
    }
    if (run.ctx && !run.ctx.settled) {
      settleRun(this.sim, "quit");
    }
    startRun();
    transitionTo(this, () => {
      this.scene.stop("Hud");
      this.scene.stop("Pause");
      this.scene.stop("Draft");
      this.scene.stop("Summary");
      this.scene.restart();
    });
  }

  private startProto(): void {
    this.onboardStep = 99;
    run.frozen = false;
    this.intro = false;
    run.bossName = COLONY2.title;
    this.scene.launch("Proto");
    this.scene.bringToTop("Proto");
    services.audio.music("music.apex", 0.8);
    this.creatures.hidden.add(C2_SPORE);
    this.creatures.plain.add(C2_SOCKET);
  }

  private frameProto(snap: boolean): void {
    const c2 = this.sim.c2;
    if (!c2 || this.outbreak) {
      return;
    }
    const L = services.layout;
    const d = L.dpr;
    const f = c2.framing();
    let left = L.safe.left + 8 * d;
    let right = L.w - L.safe.right - 8 * d;
    let top = L.safe.top + 8 * d;
    let bottom = L.h - L.safe.bottom - 8 * d;
    if (L.portrait) {
      top = L.safe.top + 60 * d;
      bottom = L.h - L.safe.bottom - (L.touch ? 140 : 24) * d;
    } else {
      left = Math.max(left, L.w / 2 - (bottom - top) / 2);
      right = Math.min(right, L.w / 2 + (bottom - top) / 2);
    }
    const fit = L.portrait
      ? Math.min(
          (L.w - L.safe.left - L.safe.right) * (COLONY2.portraitCss / COLONY2.refCss),
          bottom - top,
        )
      : Math.min(right - left, bottom - top) * (COLONY2.fitCss / COLONY2.refCss);
    const zoom = fit / (2 * f.arenaR);
    c2.solveCss = Math.min(COLONY2.solveCss, fit / d);
    const sx = (left + right) / 2;
    const sy = (top + bottom) / 2;
    const cam = this.camDir;
    cam.overrideZoom = zoom;
    cam.overrideX = f.x - (sx - L.w / 2) / zoom;
    cam.overrideY = f.y - (sy - L.h / 2) / zoom;
    cam.overrideBlend = 1;
    run.protoFrame = { cx: sx, cy: sy, r: f.arenaR * zoom };
    if (snap) {
      cam.zoom = zoom;
      cam.x = cam.overrideX;
      cam.y = cam.overrideY;
    }
  }

  private protoSlow(v: number, ms: number): void {
    if (this.outbreak || this.ended) {
      return;
    }
    this.tweens.killTweensOf(this.slowmo);
    this.slowmo.v = v;
    this.tweens.add({ targets: this.slowmo, v: 1, delay: ms * 0.5, duration: ms * 0.5 });
  }

  private protoOutbreak(x: number, y: number, r: number): void {
    this.outbreak = true;
    hud().clearCallouts();
    hud().prompt("", 0);
    run.outcome = "victory";
    this.tweens.killTweensOf(this.slowmo);
    this.slowmo.v = 0.15;
    this.flashScreen(0.5 * flashScale(), 0xff_7a_e8);
    this.camDir.addTrauma(0.8);
    this.hitStop(120);
    services.audio.music("", 0.4);
    services.audio.play("sfx.apex.devour");
    haptic([80, 40, 120]);
    const colors = [0x9c_cf_3e, 0xe9_f7_74, ...MAGENTA];
    for (let i = 0; i < 3; i++) {
      this.particles.burst(x, y, 50, colors, 160 + i * 140, Math.max(3, r * 0.08), 1.6, {
        drag: 1.2,
      });
    }
    hud().banner("OUTBREAK", 0xe0_3c_ff);
    this.time.delayedCall(1600, () => {
      this.tweens.add({ targets: this.slowmo, v: 1, duration: 300 });
      services.audio.sting("music.victory");
      this.showProtoResult(true);
    });
  }

  protoEnded(): boolean {
    return this.protoDone;
  }

  private showProtoResult(won: boolean): void {
    const c2 = this.sim.c2;
    const cfg = this.protoCfg;
    if (!c2 || !cfg || this.protoDone) {
      return;
    }
    this.protoDone = true;
    this.ended = true;
    protoUi()?.showResult({
      won,
      time: this.sim.run.timeAlive,
      stats: c2.stats,
      cfg,
      seed: this.sim.seed,
      hits: this.sim.run.hitsTaken,
      playerR: this.sim.player.r,
      record: c2RunRecord(c2, cfg, this.sim.seed, won, this.sim.run.timeAlive),
    });
  }

  protoRestart(cfg: ProtoConfig, seed: number): void {
    run.paused = false;
    transitionTo(this, () => {
      this.scene.stop("Proto");
      this.scene.stop("Hud");
      this.scene.stop("Pause");
      this.scene.restart({ proto: cfg, seed });
    });
  }

  private createMutationFx(): void {
    this.mutFx = new MutationFx(this, this.worldLayer, this.particles);
    this.senseArrows = new SenseArrows(this, this.overlayLayer);
    this.adrenalineTint = this.add
      .image(0, 0, "fx.vignette")
      .setOrigin(0, 0)
      .setTintMode(Phaser.TintModes.FILL)
      .setTint(0xff_3d_6e)
      .setAlpha(0)
      .setDepth(50);
    this.overlayLayer.add(this.adrenalineTint);
    this.adrenalineFx = { v: 0 };
    this.adrenalineSlow = { v: 1 };
    this.flameAcc = 0;
  }

  private updateMutationFx(dt: number, dtReal: number): void {
    const sim = this.sim;
    const p = sim.player;
    const visible = this.player.visible && p.alive && !this.outbreak;
    this.mutFx.update(sim, dt, this.camDir.effectiveZoom, visible);
    const hudOn = run.hudVisible && run.letterbox < 0.5 && !run.paused && !this.drafting;
    this.senseArrows.update(sim, this.viewRect(), dtReal, hudOn && visible);
    const { w, h } = services.layout;
    if (this.adrenalineTint.displayWidth !== w || this.adrenalineTint.displayHeight !== h) {
      this.adrenalineTint.setDisplaySize(w, h);
    }
    this.adrenalineTint.setAlpha(
      this.adrenalineFx.v * (0.16 + 0.04 * Math.sin(this.time.now / 70)),
    );
    this.emitMutationTrails(dt);
  }

  private emitMutationTrails(dt: number): void {
    const sim = this.sim;
    const p = sim.player;
    const m = sim.mut;
    if (dt <= 0 || !p.alive || !this.player.visible || this.outbreak) {
      return;
    }
    const rate = (m.overdrive ? 55 : 0) + (m.hungry ? 10 : 0);
    if (rate <= 0) {
      this.flameAcc = 0;
      return;
    }
    this.flameAcc += dt * rate;
    const speed = Math.hypot(p.vx, p.vy);
    const dx = speed > 1 ? p.vx / speed : Math.cos(p.facing);
    const dy = speed > 1 ? p.vy / speed : Math.sin(p.facing);
    while (this.flameAcc >= 1) {
      this.flameAcc -= 1;
      const ember = !m.overdrive || Math.random() < 0.2;
      const a = Math.random() * Math.PI * 2;
      const ring = ember ? p.r * 1.35 + 3 : p.r * (0.5 + Math.random() * 0.4);
      const back = ember ? 0 : p.r * 0.75;
      this.particles.spawn({
        x: p.x + Math.cos(a) * ring - dx * back,
        y: p.y + Math.sin(a) * ring - dy * back,
        vx: -dx * (40 + p.r * 6) + Math.cos(a) * (ember ? 30 : 14),
        vy: -dy * (40 + p.r * 6) + Math.sin(a) * (ember ? 30 : 14),
        life: ember ? 0.5 : 0.34 + Math.random() * 0.14,
        size: ember ? Math.max(1, p.r * 0.12) : p.r * (0.3 + Math.random() * 0.25),
        endSize: 0,
        color: ember ? 0xff_8a_3d : (FLAME[Math.floor(Math.random() * FLAME.length)] ?? 0xff_b3_47),
        alpha: ember ? 0.9 : 0.95,
        drag: 2,
        tex: ember ? "fx.dot4" : "fx.dot8",
        additive: ember,
      });
    }
  }

  private handleMutation(e: SimEvent): void {
    const p = this.sim.player;
    switch (e.type) {
      case "chainBurst": {
        services.audio.play("sfx.graze", { rate: 1.5, volume: 0.45 });
        this.particles.burst(
          e.x,
          e.y,
          10,
          [0xff_9e_f2, 0xff_ff_ff, 0xe0_3c_ff],
          150,
          Math.max(1.2, p.r * 0.08),
          0.35,
          {
            additive: true,
          },
        );
        this.rings.add({
          x: e.x,
          y: e.y,
          r0: p.r * 0.2,
          r1: p.r * 1.3,
          width: Math.max(1, p.r * 0.1),
          color: 0xff_9e_f2,
          alpha: 0.8,
          life: 0.3,
        });
        haptic(6);
        break;
      }
      case "virionHit": {
        services.audio.play("sfx.mote", { rate: 1.7, volume: 0.35 });
        this.particles.burst(
          e.x,
          e.y,
          7,
          [0xff_ff_ff, 0xff_9e_f2],
          130,
          Math.max(1, p.r * 0.07),
          0.25,
          {
            additive: true,
            stretch: 0.01,
            tex: "fx.line",
          },
        );
        break;
      }
      case "adrenaline": {
        this.onAdrenaline(e.id, e.x, e.y, e.slow, e.duration);
        break;
      }
      case "latch": {
        services.audio.play("sfx.eat.big", { rate: 0.6, volume: 0.9 });
        this.hitStop(30);
        this.camDir.addTrauma(0.2);
        this.particles.burst(
          e.x,
          e.y,
          14,
          [0xc8_3c_ff, 0xff_9e_f2, 0xff_ff_ff],
          160,
          Math.max(1.2, p.r * 0.1),
          0.4,
        );
        hud().popText(e.x, e.y - p.r, "Latched", 0xd8_a0_ff);
        haptic([10, 20, 10]);
        break;
      }
      case "unlatch": {
        services.audio.play("sfx.mote", { rate: 0.8, volume: 0.7 });
        this.particles.burst(
          p.x,
          p.y,
          8,
          [0xc8_3c_ff, 0xff_9e_f2],
          110,
          Math.max(1, p.r * 0.08),
          0.3,
        );
        break;
      }
      case "singularity": {
        this.onSingularity(e.count);
        break;
      }
      case "overdrive": {
        if (e.active) {
          services.audio.play("sfx.lunge.ready", { rate: 0.75 });
          hud().callout("OVERDRIVE", 0xff_b3_47, 0.9);
          this.camDir.addPunch(0.03);
          this.rings.add({
            x: p.x,
            y: p.y,
            r0: p.r,
            r1: p.r * 3,
            width: p.r * 0.25,
            color: 0xff_8a_3d,
            alpha: 0.85,
            life: 0.45,
            follow: () => this.sim.player,
          });
          haptic(12);
        } else {
          this.particles.burst(
            p.x,
            p.y,
            8,
            [0x6a_3a_30, 0xff_8a_3d],
            70,
            Math.max(1, p.r * 0.12),
            0.45,
          );
        }
        break;
      }
      case "hungerTick": {
        services.audio.play("sfx.flip", { rate: 0.55, volume: 0.28 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + Math.random();
          const rr = p.r * 1.35 + 3;
          this.particles.spawn({
            x: p.x + Math.cos(a) * rr,
            y: p.y + Math.sin(a) * rr,
            vx: Math.cos(a) * 50,
            vy: Math.sin(a) * 50,
            life: 0.4,
            size: Math.max(1, p.r * 0.12),
            color: 0xff_8a_3d,
            additive: true,
            drag: 3,
          });
        }
        break;
      }
      case "symbiosis": {
        this.player.cosmetics.onSymbiosis();
        for (const [i, color] of [0x7d_ff_b0, 0xff_9e_f2].entries()) {
          this.rings.add({
            x: p.x,
            y: p.y,
            r0: p.r * (0.6 + i * 0.3),
            r1: p.r * (3 + i * 1.2),
            width: p.r * 0.2,
            color,
            alpha: 0.85,
            life: 0.6 + i * 0.15,
            follow: () => this.sim.player,
          });
        }
        this.particles.burst(
          p.x,
          p.y,
          18,
          [0x7d_ff_b0, 0xf0_ff_e8, 0xff_9e_f2],
          120,
          Math.max(1.2, p.r * 0.1),
          0.6,
          {
            additive: true,
          },
        );
        if (e.healed) {
          hud().popText(p.x, p.y - p.r * 1.6, "Symbiosis +1", 0x7d_ff_b0);
        }
        break;
      }
      default:
        break;
    }
  }

  private onAdrenaline(id: number, x: number, y: number, slow: number, duration: number): void {
    const ms = duration * 1000;
    if (!this.outbreak && !this.ended) {
      this.tweens.killTweensOf(this.adrenalineSlow);
      this.tweens.add({
        targets: this.adrenalineSlow,
        v: 1 - slow,
        duration: 90,
        hold: Math.max(0, ms - 90),
        yoyo: true,
        ease: "Quad.Out",
        onComplete: () => {
          this.adrenalineSlow.v = 1;
        },
      });
    }
    this.tweens.killTweensOf(this.adrenalineFx);
    this.tweens.add({
      targets: this.adrenalineFx,
      v: 1,
      duration: 110,
      hold: Math.max(0, ms - 110),
      yoyo: true,
      ease: "Quad.Out",
    });
    const threat = this.sim.creatureById(id);
    const pos = { x, y };
    this.rings.add({
      x,
      y,
      r0: (threat?.r ?? 10) * 1.1,
      r1: (threat?.r ?? 10) * 1.6,
      width: Math.max(1.5, (threat?.r ?? 10) * 0.08),
      color: 0xff_4b_2b,
      alpha: 0.9,
      life: duration,
      follow: () => (threat && threat.alive ? threat : pos),
    });
    if (services.audio.has("sfx.adrenaline")) {
      services.audio.play("sfx.adrenaline");
    } else {
      services.audio.play("sfx.graze", { rate: 0.5, volume: 0.6 });
    }
    services.audio.setLowpass(true, 1300);
    this.time.delayedCall(ms, () => {
      if (!this.drafting && !run.paused && !this.ended) {
        services.audio.setLowpass(false);
      }
    });
    haptic([25, 90, 35]);
  }

  private onSingularity(count: number): void {
    const p = this.sim.player;
    const v = this.viewRect();
    const far = Math.hypot(v.w, v.h) * 0.5;
    services.audio.play("sfx.apex.shrink", { rate: 0.6, volume: 0.9 });
    hud().callout("SINGULARITY", 0xb0_7c_ff, 0.9);
    this.player.cosmetics.onSingularity();
    this.camDir.addKick(0.04);
    this.camDir.addTrauma(0.25);
    haptic([20, 40, 60]);
    const colors = [0xb0_7c_ff, 0x8a_5c_ff, 0xff_ff_ff, 0xd8_c0_ff];
    for (let i = 0; i < 3; i++) {
      this.time.delayedCall(i * 130, () => {
        this.rings.add({
          x: p.x,
          y: p.y,
          r0: far * (1 - i * 0.18),
          r1: this.sim.player.r,
          width: this.sim.player.r * (0.35 - i * 0.08),
          color: colors[i] ?? 0xff_ff_ff,
          alpha: 0.8,
          life: 0.55,
          follow: () => this.sim.player,
        });
      });
    }
    const n = 50 + Math.min(30, count * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
      const rad = far * (0.75 + Math.random() * 0.3);
      const life = 0.5 + Math.random() * 0.15;
      const sp = rad / life;
      this.particles.spawn({
        x: p.x + Math.cos(a) * rad,
        y: p.y + Math.sin(a) * rad,
        vx: -Math.cos(a) * sp * 0.9 - Math.sin(a) * sp * 0.45,
        vy: -Math.sin(a) * sp * 0.9 + Math.cos(a) * sp * 0.45,
        life,
        size: Math.max(1.2, p.r * 0.14),
        color: colors[i % colors.length] ?? 0xff_ff_ff,
        alpha: 0.85,
        drag: 0,
        tex: "fx.line",
        stretch: 0.004,
        additive: true,
      });
    }
    this.time.delayedCall(720, () => {
      const q = this.sim.player;
      services.audio.play("sfx.eat.big", { rate: 0.75 });
      this.flashScreen(0.12, 0xd8_c0_ff);
      this.camDir.addPunch(0.05);
      this.particles.burst(q.x, q.y, 24, colors, 220 + q.r * 4, Math.max(1.5, q.r * 0.12), 0.45, {
        additive: true,
      });
    });
  }

  private applyDebugMutations(): void {
    const text = services.mutParam;
    if (!text) {
      return;
    }
    for (const raw of text.split(",")) {
      const [id = "", times = "1"] = raw.trim().split(":");
      const n = Math.max(1, Math.min(9, Number.parseInt(times, 10) || 1));
      if (!MUTATIONS.some((m) => m.id === id)) {
        continue;
      }
      for (let i = 0; i < n; i++) {
        this.sim.applyMutation(id);
      }
    }
  }

  debugGrant(id: string): void {
    this.sim.applyMutation(id);
  }

  private installDebug(): void {
    const kb = this.input.keyboard;
    if (!kb) {
      return;
    }
    const toast = (text: string) =>
      hud().popText(this.sim.player.x, this.sim.player.y - this.sim.player.r * 2, text, 0xc8_ff_e8);
    kb.on("keydown", (ev: KeyboardEvent) => {
      const sim = this.sim;
      const p = sim.player;
      switch (ev.key) {
        case "1":
          sim.skipStage();
          toast("SKIP STAGE");
          break;
        case "2":
          if (sim.phase === "feed") {
            sim.setPlayerRadius(Math.max(p.r, sim.stage.criticalRadius));
          }
          toast("BOSS");
          break;
        case "3":
          sim.grantXp(Math.max(1, sim.xpForNextLevel() - p.xp + 0.01));
          toast("LEVEL");
          break;
        case "4":
          sim.godMode = !sim.godMode;
          toast(sim.godMode ? "GOD ON" : "GOD OFF");
          break;
        case "5":
          sim.setPlayerRadius(p.r / 1.2);
          break;
        case "6":
          sim.setPlayerRadius(p.r * 1.2);
          break;
        case "0":
          run.hudVisible = !run.hudVisible;
          break;
        default:
          break;
      }
    });
  }

  get stageTuning(): typeof TUNING {
    return TUNING;
  }
}
