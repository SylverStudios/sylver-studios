/**
 * Downbeat Live contract, v1. Owner: SLOP-89 (engine).
 * All musical time is in BEATS. Beat 0 is the first downbeat; the count-in is -4..0.
 * Bar n covers beats [4n, 4n+4). `step` is a beat offset inside a bar or phrase, starting at 0.
 */

import type { Container } from "pixi.js";

export type Actor = "tank" | "healer" | "archer" | "boss";
export type Target = Actor | "party";
export type KitId = "shield" | "mace";
export type BossId = "gate" | "moth"; // gate = The Bellwether (warden sprite), moth = The Velvet Moth
export type Key = "q" | "w" | "e" | "r";
export type Stance = "attack" | "brace";
/** What a bar is played as. "solo" is reserved for phase 2; handle it now. */
export type Mode = Stance | "fill" | "solo";
export type Move = "strike" | "switch" | "fill" | "break" | "solo";
export type Grade = "perfect" | "good";
export type CallId = "rally" | "opening" | "slam" | "charge" | (string & {});
/** What the player should do about a call. */
export type Answer = "brace" | "interrupt" | "attack";

/* ------------------------------ chart data ------------------------------ */

export interface ChartNote {
  /** Beats from the start of the phrase. Multiple of 0.25. Notes at least 0.5 apart per hand. */
  step: number;
  key: "q" | "w";
  /** 0..1, default 0.8. Sound and glyph weight only; never damage. */
  accent?: number;
}
export interface Phrase {
  bars: number; // fills are always 1
  /** Must contain a "q" at step 0: that is the note E and R replace. Sorted by step. */
  notes: Array<ChartNote>;
}
export type Density = 1 | 2 | 3; // 1 sparse, 2 current Tank Study, 3 busy
export type KitCharts = Record<Mode, Record<Density, Phrase>>;

/* ------------------------------- snapshot ------------------------------- */

export interface NoteView {
  id: number; // stable for the whole run
  bar: number;
  step: number;
  beat: number; // bar * 4 + step
  key: Key; // what to draw. Becomes the pressed key once locked (E or R on a 1, Q for a break)
  hand: "left" | "right"; // q, e = left; w, r = right
  accent: number;
  state: "upcoming" | "locked" | "hit" | "miss";
  move: Move; // "strike" until another move is locked in
  grade: Grade | null;
  offset: number | null; // beats, negative = early
  /** Other keys this note accepts instead. `ready` = its time window is open now. */
  options: Array<{ key: Key; move: Move; to?: Mode; ready: boolean }>;
}

export interface CallView {
  id: CallId;
  bar: number;
  actor: Actor;
  target: Target;
  answer: Answer | null;
  from: number; // beat the windup starts
  beat: number; // beat it lands
  progress: number; // 0 before `from`, 1 at `beat`
  state: "waiting" | "winding" | "landed" | "broken";
}

export interface BarView {
  index: number;
  start: number; // beat
  /** Projected: already includes an E or R that is locked in but has not landed. */
  mode: Mode;
  call: CallView | null;
  bonus: number; // strike multiplier now active in this bar: 1, 1.5 or 1.75
  notes: Array<NoteView>;
}

export interface View {
  beat: number; // the one clock. Heard time, not scheduled time
  phase: "count" | "playing" | "won" | "lost";
  bpm: number;
  beatMs: number;
  kit: KitId;
  boss: BossId;
  density: Density;
  practice: boolean;
  bar: number; // current bar index, 0 during the count-in
  mode: Mode; // how the current bar is being played
  stance: Stance; // what the tank returns to after a fill or solo
  /** Previous bar, current bar and the next three. */
  bars: Array<BarView>;
  /** Nearest boss call that is winding or has just landed (0.5 beat tail). */
  threat: CallView | null;
  hp: { now: number; max: number }; // one shared party bar
  bossHp: { now: number; max: number };
  fill: { ready: boolean; readyBar: number };
  interrupt: { ready: boolean; readyBar: number };
  flow: {
    level: number; // 0..1
    tier: 0 | 1 | 2 | 3; // 3 = on fire
    streak: number;
    solo: "none" | "earned" | "playing"; // always "none" in phase 1
  };
  hits: number;
  misses: number;
}

/* -------------------------------- events -------------------------------- */

interface Base {
  seq: number; // 0, 1, 2... no gaps
  beat: number; // when it happened; never decreases
  bar: number;
  actor: Actor;
  target: Target;
}
interface OnNote {
  note: number; // NoteView.id
  step: number;
  key: Key;
  move: Move;
}
export type CoreEvent = Base &
  (
    | { type: "bar"; mode: Mode; stance: Stance; call: CallId | null }
    /** An accepted press, emitted on press. Play the stroke and start the swing here. */
    | ({
        type: "armed";
        grade: Grade;
        offset: number; // beats, negative = early
        sounds: number; // beat the stroke should be heard
        lands: number; // beat the `hit` resolves
      } & OnNote)
    /** The armed press resolves: damage and contact. */
    | ({ type: "hit"; grade: Grade; offset: number; damage: number; bonus: number } & OnNote)
    | ({ type: "miss" } & OnNote)
    /** A press that matched no note. Costs nothing. */
    | { type: "stray"; key: Key }
    | { type: "switch"; stance: Stance }
    | { type: "fill" }
    /** A boss windup starts. */
    | { type: "windup"; call: CallId; lands: number; answer: Answer | null }
    /** A call reaches its beat. Rally buffs the tank, opening exposes the boss, slam/charge strike. */
    | { type: "call"; call: CallId; answer: Answer | null; bonus: number; heal: number }
    /** The tank broke a charge. No `impact` follows. */
    | { type: "interrupt"; call: CallId }
    /** Damage from an unbroken slam/charge, 0.375 beat after its `call` so late presses still count. */
    | { type: "impact"; call: CallId; damage: number; covered: number }
    | { type: "flow"; tier: 0 | 1 | 2 | 3; up: boolean }
    /** Reserved for phase 2. */
    | { type: "solo"; state: "earned" | "start" | "end" }
    | { type: "won" }
    | { type: "lost" }
  );

/* -------------------------------- layout -------------------------------- */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Everything is in art pixels (1 sprite pixel = 1 unit), origin top left, y down. */
export interface Layout {
  orientation: "portrait" | "landscape";
  controls: "thumbs" | "keys";
  width: number;
  height: number;
  scale: number; // whole device pixels per art pixel
  safe: { top: number; right: number; bottom: number; left: number };
  fight: Rect; // never covered by engine UI
  lane: Rect & { hitX: number; beatW: number; rows: { q: number; w: number } };
  pads: Record<Key, Rect>;
  pause: Rect;
}

/* ------------------------------- stage kit ------------------------------- */

export interface StageOptions {
  kit: KitId;
  boss: BossId;
  layout: Layout;
  quality: "high" | "low";
  reducedMotion: boolean;
}
export type Anchor = "tank" | "healer" | "archer" | "boss";
export interface Stage {
  /** Added to the scene by the engine. Never move, scale or mask it yourself; use children. */
  readonly view: Container;
  resize(layout: Layout): void;
  configure(options: { quality?: "high" | "low"; reducedMotion?: boolean }): void;
  /** New run, restart or time jump. Drop all effects and pose from the view alone. */
  reset(view: View): void;
  /** Once per event, in seq order, before the update of the same frame. */
  event(event: CoreEvent, view: View): void;
  /** Once per frame. dt = ms since the last update, 0 while paused. */
  update(view: View, dt: number): void;
  /** Chest-height point in art pixels, for effects that leave the lane. */
  anchor(name: Anchor): { x: number; y: number };
  destroy(): void;
}
export type CreateStage = (options: StageOptions) => Stage | Promise<Stage>;

/* ----------------------------- percussion kit ----------------------------- */

export interface PercussionOptions {
  context: BaseAudioContext; // must also work with OfflineAudioContext
  destination: AudioNode;
  kit: KitId;
  boss: BossId;
  bpm: number;
  seed: number;
}
export interface PumpWindow {
  from: number; // beat, inclusive
  to: number; // beat, exclusive
  when: (beat: number) => number; // AudioContext seconds
  view: View;
}
export interface Percussion {
  /** Transport starts or resumes at this beat. Nothing sounds until the first pump. */
  start(beat: number): void;
  /** Schedule everything that is known ahead inside [from, to). */
  pump(window: PumpWindow): void;
  /** Once per core event, in seq order. `at` = AudioContext seconds to sound it. */
  event(event: CoreEvent, at: number, view: View): void;
  /** One isolated player stroke, for menus. */
  audition(key: "q" | "w", at: number): void;
  /** A plain click: resume pickup and latency calibration. n counts 0..of-1. */
  tick(at: number, n: number, of: number): void;
  /** Silence everything sounding or scheduled within 20 ms. start() may follow. */
  stop(): void;
  destroy(): void;
}
export type CreatePercussion = (options: PercussionOptions) => Percussion;
