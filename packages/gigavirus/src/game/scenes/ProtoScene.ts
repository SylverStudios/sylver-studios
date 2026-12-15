import Phaser from "phaser";
import { formatSeed, randomSeed } from "../../sim/rng.ts";
import { PROTO_KITS, protoConfig, protoKit, protoSheetLabel } from "../../sim/proto/colony2.ts";
import type { ProtoKitId } from "../../sim/proto/colony2.ts";
import type { C2RunRecord, C2Stats, ProtoConfig } from "../../sim/proto/colony2.ts";
import { run } from "../run.ts";
import { services } from "../services.ts";
import { COLORS, PixelButton, pixelText, touchUnits } from "../ui/widgets.ts";
import { activePlay } from "./PlayScene.ts";
import { hud } from "./hudBus.ts";

export interface ProtoResult {
  won: boolean;
  time: number;
  stats: C2Stats;
  cfg: ProtoConfig;
  seed: number;
  hits: number;
  playerR: number;
  record: C2RunRecord;
}

const LOG_KEY = "gigavirus.colony2.log";
const LOG_MAX = 200;

export function colony2Log(): Array<string> {
  try {
    const raw = window.localStorage.getItem(LOG_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function appendLog(rec: C2RunRecord): void {
  try {
    const list = colony2Log();
    list.push(JSON.stringify(rec));
    window.localStorage.setItem(LOG_KEY, JSON.stringify(list.slice(-LOG_MAX)));
  } catch {
    // storage unavailable: the result card still shows the run
  }
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

const SOURCE_LABEL: ReadonlyMap<string, string> = new Map<string, string>([
  ["ring", "RING"],
  ["pinwheel", "PINWHEEL"],
  ["twins", "TWINS"],
  ["sweep", "SWEEP"],
  ["rind", "RIND"],
  ["bloom", "BLOOM"],
  ["spore", "SPORE"],
  ["other", "OTHER"],
]);

function secs(t: number): string {
  return t < 0 ? "-" : `${t.toFixed(1)}s`;
}

let activeUi: ProtoScene | null = null;

export function protoUi(): ProtoScene | null {
  return activeUi;
}

export class ProtoScene extends Phaser.Scene {
  private panel: Array<Phaser.GameObjects.GameObject> = [];
  private draft: ProtoConfig = protoConfig("fresh");
  private seed = 1;
  private info!: Phaser.GameObjects.BitmapText;
  private open = false;

  constructor() {
    super("Proto");
  }

  create(): void {
    activeUi = this;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (activeUi === this) {
        activeUi = null;
      }
    });
    const play = activePlay();
    this.panel = [];
    this.open = false;
    const cfg = play?.protoCfg ?? protoConfig("fresh");
    this.draft = { ...cfg };
    this.seed = run.sim?.seed ?? 1;
    const L = services.layout;
    const u = L.ui;
    const size = touchUnits(44);
    const pipsBottom = L.safe.top + 6 * u + 8 * Math.max(1, Math.round(u * 0.8)) + 4 * u;
    const bx = L.safe.left + 6 * u + (size * u) / 2;
    const by = pipsBottom + (size * u) / 2 + 4 * u;
    new PixelButton(this, bx, by, "TUNE", () => this.togglePanel(), {
      width: size,
      height: size,
      size: 1,
      color: 0xa8_ff_e6,
    });
    this.info = pixelText(this, L.safe.left + 6 * u, by + (size * u) / 2 + 4 * u, "", {
      size: 1,
      outline: true,
      originX: 0,
      originY: 0,
      color: COLORS.dim,
    });
    this.refreshInfo();
  }

  private refreshInfo(): void {
    const play = activePlay();
    const cfg = play?.protoCfg;
    if (!cfg) {
      return;
    }
    const kit = protoKit(cfg.kit);
    const life = kit.dormancy ? " +LIFE" : "";
    this.info.setText(`${protoSheetLabel(cfg)} BITE ${Math.round(cfg.bite * 100)}%${life}`);
  }

  private togglePanel(): void {
    if (this.open) {
      this.closePanel(true);
    } else {
      this.openPanel();
    }
  }

  private clearPanel(): void {
    for (const o of this.panel) {
      o.destroy();
    }
    this.panel = [];
  }

  private closePanel(resume: boolean): void {
    this.clearPanel();
    this.open = false;
    if (resume) {
      run.paused = false;
    }
  }

  private openPanel(): void {
    const play = activePlay();
    if (!play) {
      return;
    }
    this.open = true;
    run.paused = true;
    this.buildPanel();
  }

  private buildPanel(): void {
    this.clearPanel();
    const L = services.layout;
    const u = L.ui;
    const rowH = touchUnits(44);
    const room = L.h - L.safe.top - L.safe.bottom - 8 * u;
    const wide = (L.w - L.safe.left - L.safe.right) / u - 14;
    const split = (6 * (rowH + 3) + 34) * u > room && wide / 2 >= 150;
    const w = split ? Math.min(190, wide / 2) : Math.min(L.uiW - 12, 190);
    const cx = L.w / 2;
    const rows = split ? 3 : 6;
    const h = (rows * (rowH + 3) + 34) * u;
    const top = Math.max(L.safe.top + 4 * u, L.h / 2 - h / 2);
    const bg = this.add.rectangle(0, 0, L.w, L.h, 0x01_04_05, 0.7).setOrigin(0, 0);
    bg.setInteractive();
    const box = this.add
      .rectangle(cx, top + h / 2, (split ? 2 * w + 8 : w) * u, h, 0x0b_16_18, 0.96)
      .setStrokeStyle(u, 0x3d_f5_c8, 0.6);
    this.panel.push(bg, box);
    const title = pixelText(this, cx, top + 8 * u, "COLONY v2 TUNING", {
      size: 1,
      bold: true,
      outline: true,
      color: COLORS.aqua,
    });
    this.panel.push(title);
    const d = this.draft;
    const y0 = top + 18 * u + (rowH * u) / 2;
    let y = y0;
    let col = split ? cx - ((w + 8) * u) / 2 : cx;
    const gap = (rowH + 3) * u;
    const half = (w - 12) / 2;
    const third = (w - 14) / 3;
    const row2 = (a: [string, () => void, boolean], b: [string, () => void, boolean]): void => {
      const xs = [col - ((half + 2) * u) / 2, col + ((half + 2) * u) / 2];
      for (const [i, [label, fn, on]] of [a, b].entries()) {
        this.panel.push(
          new PixelButton(this, xs[i], y, label, fn, {
            width: half,
            height: rowH,
            color: on ? 0x7d_ff_e0 : 0x6b_7f_7c,
          }),
        );
      }
      y += gap;
    };
    const row3 = (items: Array<[string, () => void, boolean]>): void => {
      for (const [i, [label, fn, on]] of items.entries()) {
        const x = col + (i - 1) * (third + 2) * u;
        this.panel.push(
          new PixelButton(this, x, y, label, fn, {
            width: third,
            height: rowH,
            color: on ? 0x7d_ff_e0 : 0x6b_7f_7c,
          }),
        );
      }
      y += gap;
    };
    const setKit = (id: ProtoKitId): void => {
      const dr = this.draft;
      const pips = id === dr.kit ? dr.capsid : null;
      this.draft = protoConfig(id, undefined, dr.phase, dr.hold, dr.intensity, pips);
      this.buildPanel();
    };
    row3(
      PROTO_KITS.map((k): [string, () => void, boolean] => [
        k.label,
        () => setKit(k.id),
        d.kit === k.id,
      ]),
    );
    const bump = (delta: number): void => {
      const next = Math.round((this.draft.bite + delta) * 100) / 100;
      this.draft = { ...this.draft, bite: Math.min(0.5, Math.max(0.01, next)) };
      this.buildPanel();
    };
    row3([
      ["BITE -", () => bump(-0.01), true],
      [`${Math.round(d.bite * 100)}%`, () => bump(0), false],
      ["BITE +", () => bump(0.01), true],
    ]);
    const setPhase = (p: number): void => {
      this.draft = { ...this.draft, phase: p };
      this.buildPanel();
    };
    row3([
      ["PHASE 1", () => setPhase(0), d.phase === 0],
      ["PHASE 2", () => setPhase(1), d.phase === 1],
      ["PHASE 3", () => setPhase(2), d.phase === 2],
    ]);
    if (split) {
      col = cx + ((w + 8) * u) / 2;
      y = y0;
    }
    row2(
      [
        d.hold ? "HOLD PHASE: ON" : "HOLD PHASE: OFF",
        () => {
          this.draft = { ...this.draft, hold: !this.draft.hold };
          this.buildPanel();
        },
        d.hold,
      ],
      [
        `SEED ${formatSeed(this.seed)}`,
        () => {
          this.seed = randomSeed();
          this.buildPanel();
        },
        false,
      ],
    );
    row2(
      ["RESTART FIGHT", () => this.restart(), true],
      ["RESUME", () => this.closePanel(true), true],
    );
    row2(
      ["QUIT TO TITLE", () => activePlay()?.quitToTitle(), false],
      ["CLOSE", () => this.closePanel(true), false],
    );
    const note = pixelText(this, cx, y - gap / 2 + 4 * u, "Changes apply on RESTART FIGHT", {
      size: 1,
      outline: true,
      color: COLORS.dim,
      originY: 0,
    });
    this.panel.push(note);
  }

  private restart(): void {
    const play = activePlay();
    this.closePanel(false);
    play?.protoRestart(this.draft, this.seed);
  }

  showResult(r: ProtoResult): void {
    this.closePanel(false);
    hud().teach("", 0, false);
    const L = services.layout;
    const u = L.ui;
    const rowH = touchUnits(44);
    const w = Math.min(L.uiW - 12, 200);
    const cx = L.w / 2;
    const s = r.stats;
    const rec = r.record;
    appendLog(rec);
    const per = rec.perAttack.map(
      (a) => `${SOURCE_LABEL.get(a.pattern) ?? a.pattern} ${a.hits}/${a.casts}`,
    );
    const misc: Array<string> = [];
    for (const a of rec.otherHits) {
      if (a.pattern !== "rind") {
        misc.push(`${SOURCE_LABEL.get(a.pattern) ?? a.pattern} ${a.hits}`);
      }
    }
    const lines = [
      `${protoSheetLabel(r.cfg)}  BITE ${Math.round(r.cfg.bite * 100)}%  SEED ${formatSeed(r.seed)}`,
      `TIME ${secs(r.time)}   PHASE ${s.phaseReached + 1}/3   SIZE r${r.playerR.toFixed(0)}`,
      `BITES ${s.landed} LANDED / ${s.attempted} TRIED / ${s.opened} OPENED`,
      `OPENINGS CONVERTED ${pct(rec.converted)}`,
      `STILL-SAFE CASTS ${rec.stillSafe}/${rec.solved}   RING MOVE ${rec.ringMoveCss < 0 ? "-" : `${rec.ringMoveCss}PX`}`,
      `FREE STRIKES ${s.strikes} GIVEN / ${s.strikesUsed} USED / ${s.strikesLanded} LANDED`,
      `FIRST BITE ${secs(s.firstBite)}   TWIN FLIP ${secs(s.firstFlip)}`,
      `TWIN EATEN ${secs(s.firstTwinEat)} (${rec.daughtersCaught}/2)   HITS ${rec.patternHits} + RIND ${rec.rindHits}`,
      `HITS PER ATTACK  ${per.slice(0, 3).join("  ")}`,
      ...(per.length > 3 || misc.length > 0
        ? [[...per.slice(3), ...misc.map((o) => `${o} (other)`)].join("  ")]
        : []),
    ];
    const textH = lines.length * 9 * u;
    const h = 24 * u + textH + 3 * (rowH + 3) * u + 6 * u;
    let copy: PixelButton | null = null;
    const top = Math.max(L.safe.top + 4 * u, L.h / 2 - h / 2);
    const bg = this.add.rectangle(0, 0, L.w, L.h, 0x01_04_05, 0.55).setOrigin(0, 0);
    bg.setInteractive();
    const box = this.add
      .rectangle(cx, top + h / 2, w * u, h, 0x0b_16_18, 0.96)
      .setStrokeStyle(u, r.won ? 0x3d_f5_c8 : 0xff_4b_2b, 0.7);
    this.panel.push(
      bg,
      box,
      pixelText(this, cx, top + 10 * u, r.won ? "COLONY DEVOURED" : "DISSOLVED", {
        size: 2,
        bold: true,
        outline: true,
        color: r.won ? COLORS.aqua : 0xff_4b_2b,
        fit: (w - 12) * u,
      }),
    );
    let y = top + 22 * u;
    for (const line of lines) {
      this.panel.push(
        pixelText(this, cx, y, line, {
          size: 1,
          outline: true,
          color: COLORS.white,
          originY: 0,
          fit: (w - 8) * u,
        }),
      );
      y += 9 * u;
    }
    y += 4 * u + (rowH * u) / 2;
    const half = (w - 12) / 2;
    const xs = [cx - ((half + 2) * u) / 2, cx + ((half + 2) * u) / 2];
    const at = PROTO_KITS.findIndex((k) => k.id === r.cfg.kit);
    const other = PROTO_KITS[(at + 1) % PROTO_KITS.length];
    const buttons: Array<[string, () => void]> = [
      ["RETRY", () => activePlay()?.protoRestart(r.cfg, r.seed)],
      ["NEW SEED", () => activePlay()?.protoRestart(r.cfg, randomSeed())],
      [
        `TRY ${other.label}`,
        () =>
          activePlay()?.protoRestart(
            protoConfig(other.id, undefined, r.cfg.phase, r.cfg.hold, r.cfg.intensity),
            r.seed,
          ),
      ],
      ["TUNE", () => this.openPanel()],
      ["COPY LOG", () => this.copyLog(copy)],
      ["TITLE", () => activePlay()?.quitToTitle()],
    ];
    for (const [i, [label, fn]] of buttons.entries()) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const btn = new PixelButton(this, xs[col], y + row * (rowH + 3) * u, label, fn, {
        width: half,
        height: rowH,
        color: i === 0 ? 0x7d_ff_e0 : 0xa8_c8_c0,
      });
      if (label === "COPY LOG") {
        copy = btn;
      }
      this.panel.push(btn);
    }
  }

  private copyLog(btn: PixelButton | null): void {
    const list = colony2Log();
    const text = list.join("\n");
    const done = (label: string): void => {
      btn?.label.setText(label);
    };
    const clip = typeof navigator === "undefined" ? undefined : navigator.clipboard;
    if (!clip) {
      done("NO CLIPBOARD");
      return;
    }
    void clip.writeText(text).then(
      () => done(`COPIED ${list.length}`),
      () => done("COPY FAILED"),
    );
  }
}
