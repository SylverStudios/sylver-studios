import type { Container } from "pixi.js";

/**
 * Downbeat Live contract, v2. Owner: SLOP-89 (engine).
 * All musical time is in BEATS. Beat 0 is the first downbeat; the count-in is -4..0.
 * Bar n covers beats [4n, 4n+4). A phrase is four bars. `step` is a beat offset inside a pattern.
 */

export type Partner = "archer" | "healer";
export type Player = "tank" | Partner;
export type Actor = Player | "boss";
export type Target = Actor | "party";
export type KitId = "shield" | "mace";
export type BossId = "gate" | "moth"; // gate = The Bellwether, moth = The Velvet Moth
export type Key = "q" | "w"; // q = left pad: sword, low mace. w = right pad: shield, high mace
export type Groove = "attack" | "guard";
/** What the tank plays in a bar. */
export type Mode = Groove | "fill" | "solo";
/** strike = a written note, lead = the choice on a 1, fill and solo = both pads on an offered 1. */
export type Move = "strike" | "lead" | "fill" | "solo";
export type Grade = "perfect" | "good";
/** Where the song is, as in FORMS. Layers build, thin has the least, return has everything. */
export type Role = "open" | "build" | "full" | "thin" | "return";
export type Form = 24 | 12; // bars

/* ------------------------------ chart data ------------------------------ */

export interface ChartNote {
  /** Beats from the start of the pattern, multiple of 0.25. At least 0.5 apart per hand. */
  step: number;
  key: Key;
  /** 0..1. Sound and glyph weight only; damage is paid per bar, so density is never power. */
  accent: number;
  /** For the percussion kit: which drum. The engine passes it through. */
  voice: string;
  /** Partners only: which note of the bar's chord. */
  tone?: number;
}
export interface Pattern {
  /** Grooves are 4 bars (steps 0..15.75), fills 1, solos 2. */
  bars: number;
  notes: Array<ChartNote>; // sorted by step
}
export type Density = 1 | 2 | 3; // 1 sparse, 2 normal, 3 busy
/** Attack starts each bar on q, guard on w. Fill and solo start on both. */
export type KitCharts = Record<Mode, Record<Density, Pattern>>;
/** Written into the tank's empty steps, so they depend on the tank's weapon. */
export type PartCharts = Record<Partner, Record<Density, Pattern>>;

/* ------------------------------- snapshot ------------------------------- */

export interface NoteView extends ChartNote {
  id: number; // stable while the note exists
  actor: Player;
  bar: number;
  /** Inside its bar, 0..4. */
  step: number;
  beat: number;
  /** On an open 1 this is the pad that keeps the current groove; it becomes the pad pressed. */
  key: Key;
  /** Pads accepted. Both on a 1, except inside a solo. Draw both. */
  keys: Array<Key>;
  state: "upcoming" | "locked" | "hit" | "miss";
  move: Move;
  grade: Grade | null;
  offset: number | null; // beats, negative = early
  /** Bots only, decided ahead so it can be scheduled. "miss" = leave the hole. */
  plan?: "hit" | "miss";
}

export interface BarView {
  index: number;
  start: number; // beat
  /** Index into FORMS[view.form]. Jumps to the last phrase if the boss is beaten early. */
  phrase: number;
  /** Bar inside the phrase, 0..3. The closing bar, which only holds the last 1, is 4. */
  step4: number;
  light: Player;
  /** Projected: already includes a lead or fill that is locked in but has not landed. */
  mode: Mode;
  notes: Array<NoteView>; // the tank's
  /** While this bar's 1 is undecided: the notes only one of the two grooves plays. Empty once it is. */
  ghosts: Array<{ beat: number; key: Key }>;
  parts: Record<Partner, Array<NoteView>>;
}

export interface CrashView {
  from: number; // beat the windup starts, 4 before it lands
  beat: number; // always a 1
  progress: number; // 0 before `from`, 1 at `beat`. One notch per beat = floor(progress * 4)
  state: "waiting" | "winding" | "landed" | "blocked" | "hit";
}

export interface PhraseView {
  index: number; // into FORMS[view.form]
  role: Role;
  start: number; // beat
  end: number; // the next phrase's 1, where a crash lands
  light: Player;
  crash: CrashView | null; // null = no crash to answer. Known for the whole phrase
  /** The healer's dome. Goes up a full bar before the fill choice; null until then. */
  ward: { from: number; until: number } | null;
  /** The 1 on which the lit player may start a fill, and which kind. null once it has passed. */
  offer: { beat: number; kind: "fill" | "solo" } | null;
  /** The fill being played. It rings until the next 1. */
  fill: { actor: Player; kind: "fill" | "solo"; from: number; until: number } | null;
}

export interface View {
  beat: number; // the one clock. Heard time, not scheduled time
  phase: "count" | "playing" | "won" | "lost";
  bpm: number;
  beatMs: number;
  kit: KitId;
  boss: BossId;
  density: Density;
  form: Form;
  practice: boolean; // endless, and nobody can fall
  bar: number; // current bar index, 0 during the count-in
  mode: Mode; // how the tank is playing the current bar
  groove: Groove; // what the tank goes on playing after a fill
  /** Previous bar, current bar and the next three. */
  bars: Array<BarView>;
  phrase: PhraseView;
  next: PhraseView | null; // crash and light are final; ward is null until it goes up
  /** The crash to show: this phrase's, or the last one for one beat after it landed. */
  crash: CrashView | null;
  /** The song's last 1, from four beats before. The whole band winds up and strikes together. */
  finish: { from: number; beat: number; progress: number } | null;
  /** True from the moment the dome goes up until its crash. */
  warded: boolean;
  /** A wild press closes that pad until this beat. null = open. */
  closed: Record<Key, number | null>;
  /** Share of this phrase's notes each player has hit so far, 0..1. 0.75 or more powers a fill. */
  hold: Record<Player, number>;
  hp: { now: number; max: number }; // one shared party bar
  /** Reaches 0 early and the boss reels until the last 1. It only falls there. */
  bossHp: { now: number; max: number; reeling: boolean };
  flow: {
    level: number; // 0..1
    tier: 0 | 1 | 2 | 3; // 3 = on fire
    streak: number;
    solo: "none" | "earned" | "playing";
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
  voice: string;
  move: Move;
}
export type CoreEvent = Base &
  (
    | { type: "phrase"; index: number; role: Role; light: Player; crash: boolean }
    | { type: "bar"; mode: Mode; groove: Groove }
    /** A human's accepted press, emitted on press. Play the stroke and start the swing here. */
    | ({
        type: "armed";
        grade: Grade;
        offset: number; // beats, negative = early
        sounds: number; // beat the stroke should be heard
        lands: number; // beat the `hit` resolves: the note's beat, or now if late
      } & OnNote)
    /** A note is played. For a bot this is the only event, at the note's beat. */
    | ({ type: "hit"; grade: Grade; offset: number; damage: number } & OnNote)
    /** The hole. `actor` says whose. */
    | ({ type: "miss" } & OnNote)
    /** A press that matched no note. `until` = beat its pad reopens, null if it did not close. */
    | { type: "stray"; key: Key; until: number | null }
    /** Both pads on a 1 that asks for one. The old groove stays, and a block it had made is taken back. */
    | { type: "choice"; note: number }
    | { type: "groove"; groove: Groove }
    /** Any player starts a fill or solo. */
    | { type: "fill"; kind: "fill" | "solo"; until: number }
    /** The fill lands on the next 1, stronger for every player who held their part. */
    | { type: "payoff"; kind: "fill" | "solo"; damage: number; held: Array<Player> }
    | { type: "ward"; until: number }
    | { type: "windup"; lands: number }
    /** The crash reaches its 1. `block` or `impact` follows, up to 0.26 beat later. */
    | { type: "crash"; warded: boolean }
    /** The band winds up together for the last 1. The boss does nothing. */
    | { type: "gather"; lands: number }
    /** The last 1. Everyone strikes. `won` or `lost` follows a quarter beat later. */
    | { type: "finish" }
    /** Fully stopped. actor = tank (shield on the 1) or healer (ward). The boss recoils. */
    | { type: "block" }
    /** Not stopped. why = the visible reason to show. */
    | { type: "impact"; damage: number; why: "sword" | "missed" | "filling" }
    | { type: "mend"; heal: number }
    /** The boss has no health left. It stays down, throws no more crashes and falls on the last 1. */
    | { type: "reeling" }
    | { type: "flow"; tier: 0 | 1 | 2 | 3; up: boolean }
    | { type: "solo"; state: "earned" }
    | { type: "won" }
    | { type: "lost"; why: "fell" | "outlasted" }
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
  /** Where the boss's health is drawn, in art pixels. The engine writes FINISH over it once it is empty. */
  readonly bossBar: Rect;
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
  audition(key: Key, at: number): void;
  /** A plain click: resume pickup and latency calibration. n counts 0..of-1. */
  tick(at: number, n: number, of: number): void;
  /** Silence everything sounding or scheduled within 20 ms. start() may follow. */
  stop(): void;
  destroy(): void;
}
export type CreatePercussion = (options: PercussionOptions) => Percussion;
