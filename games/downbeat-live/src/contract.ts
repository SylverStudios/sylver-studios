import type { Container } from "pixi.js";

/**
 * Downbeat Live contract, v3: weapon combos.
 * All musical time is in BEATS. Beat 0 is the first downbeat; the count-in is -4..0.
 * Bar n covers beats [4n, 4n+4). A phrase is four bars. `step` is a beat offset inside a bar.
 */

export type Partner = "archer" | "healer";
export type Player = "tank" | Partner;
export type Actor = Player | "boss";
export type Target = Actor | "party";
export type KitId = "shield" | "mace";
export type BossId = "gate" | "moth"; // gate = The Bellwether, moth = The Velvet Moth
/** The three inputs. Guard is the only one that can be held. */
export type Key = "guard" | "light" | "heavy";
export type TankCombo = "offence" | "defence" | "solo";
/** Mend opens with Light, Ward with a hold, the Dome with Heavy. */
export type HealerCombo = "mend" | "ward" | "dome";
export type ComboId = TankCombo | HealerCombo;
/** A character a person can play. The bot takes the one nobody has. */
export type Seat = "tank" | "healer";
/** How the tank looks and sounds while playing a combo. */
export type Mode = "attack" | "guard" | "solo";
/** lead = the press on a 1 that picks the combo. */
export type Move = "strike" | "lead" | "solo";
export type Grade = "perfect" | "good";
/** Where the song is, as in FORMS. Layers build, thin has the least, return has everything. */
export type Role = "open" | "build" | "full" | "thin" | "return";
export type Form = 24 | 12; // bars
/** What a teammate is doing in a bar. A healer's `support` is the dome. */
export type BarType = "offence" | "support" | "heal" | "solo";

/* ------------------------------ chart data ------------------------------ */

export interface ChartNote {
  /** Beats from the start of the bar, multiple of 0.25. */
  step: number;
  key: Key;
  /** 0..1. Sound and glyph weight only; damage is paid per bar, so density is never power. */
  accent: number;
  /** For the percussion kit: which drum. */
  voice: string;
  /** A held guard: beats from the press to the end of the tail. */
  hold?: number;
  /** A strike that only counts while guard is held. */
  guarded?: boolean;
  /** Partners only: which note of the bar's chord. */
  tone?: number;
}
export interface Pattern {
  bars: number;
  notes: Array<ChartNote>; // sorted by step
}
export type Density = 1 | 2 | 3;
export type PartCharts = Record<Partner, Record<Density, Pattern>>;

/* ------------------------------- snapshot ------------------------------- */

export interface NoteView extends ChartNote {
  id: number; // stable while the note exists
  actor: Player;
  bar: number;
  beat: number;
  state: "upcoming" | "locked" | "hit" | "miss";
  move: Move;
  grade: Grade | null;
  offset: number | null; // beats, negative = early
  /** Bots only, decided ahead so it can be scheduled. "miss" = leave the hole. */
  plan?: "hit" | "miss";
}

/** One of the things a 1 can start. */
export interface Opening {
  combo: ComboId;
  key: Key;
  /** False for the solo until it is earned and there is room for both its bars. */
  ready: boolean;
}

/** What one character has of a bar, apart from the notes. */
export interface HandBar {
  combo: ComboId;
  chosen: boolean;
  ghosts: Array<ChartNote>;
  openings: Array<Opening>;
}

export interface BarView {
  index: number;
  start: number; // beat
  /** Index into FORMS[view.form]. Jumps to the last phrase if the boss is beaten early. */
  phrase: number;
  /** Bar inside the phrase, 0..3. The closing bar, which only holds the last 1, is 4. */
  step4: number;
  /** While `chosen` is false this is what the bar becomes if the 1 is missed. */
  combo: ComboId;
  chosen: boolean;
  mode: Mode;
  notes: Array<NoteView>; // the tank's; empty until chosen
  /** While undecided: the last combo, drawn faint. */
  ghosts: Array<ChartNote>;
  /** While undecided: the three openings. */
  openings: Array<Opening>;
  /** A person's healer keeps her combo notes in `parts.healer`. */
  parts: Record<Partner, Array<NoteView>>;
  /** Her side of the bar. Null when the healer is the bot. */
  healer: HandBar | null;
  /** What each teammate is doing in this bar. */
  types: Record<Partner, BarType>;
}

export interface CrashView {
  from: number; // beat the windup starts, 4 before it lands
  beat: number; // always a 1
  progress: number; // 0 before `from`, 1 at `beat`. One notch per beat = floor(progress * 4)
  state: "waiting" | "winding" | "landed" | "blocked" | "hit";
  /** How many defence stacks it takes to stop. */
  size: number;
  /** The healer's dome covers it: no stacks are spent. */
  dome: boolean;
}

export interface PhraseView {
  index: number; // into FORMS[view.form]
  role: Role;
  start: number; // beat
  end: number; // the next phrase's 1, where a crash lands
  crash: CrashView | null; // null = no crash to answer. Known for the whole phrase
  /** The healer's dome, up for the last two bars; null until then. */
  ward: { from: number; until: number } | null;
}

export interface View {
  beat: number; // the one clock. Heard time, not scheduled time
  phase: "count" | "playing" | "won" | "lost";
  bpm: number;
  beatMs: number;
  kit: KitId;
  boss: BossId;
  form: Form;
  practice: boolean; // endless, and nobody can fall
  bar: number; // current bar index, 0 during the count-in
  combo: ComboId; // of the current bar
  mode: Mode; // of the current bar
  /** What an undecided bar becomes if its 1 is missed. */
  last: ComboId;
  /** Previous bar, current bar and the next three. */
  bars: Array<BarView>;
  phrase: PhraseView;
  next: PhraseView | null;
  /** The crash to show: this phrase's, or the last one for one beat after it landed. */
  crash: CrashView | null;
  /** The song's last 1, from four beats before. The whole band winds up and strikes together. */
  finish: { from: number; beat: number; progress: number } | null;
  /** The people playing. */
  players: Array<Seat>;
  /** A person's healer. Null when she is the bot. */
  healer: {
    held: boolean;
    closed: Record<Key, number | null>;
    dome: { charge: number; need: number; ready: boolean; up: boolean };
    /** One ward bell waiting for another to make a ward. */
    spare: boolean;
  } | null;
  /** Pips of the coming crash the bot tank still means to stop. 0 when a person is the tank. */
  claim: number;
  /** True from the moment the dome goes up until its crash. */
  warded: boolean;
  /** Is guard down right now? */
  held: boolean;
  /** Defence stacks. `left` is how many bars each has, oldest first. */
  /** `spare` is a single bang waiting for a second one to make a stack. */
  /** `by` says who earned each, a healer's being a ward. */
  stacks: { now: number; max: number; left: Array<number>; by: Array<Seat>; spare: boolean };
  solo: {
    charge: number;
    need: number;
    ready: boolean;
    /** The solo being played. */
    playing: { from: number; until: number } | null;
  };
  /** A wild press closes that pad until this beat. null = open. Guard never closes. */
  closed: Record<Key, number | null>;
  hp: { now: number; max: number }; // one shared party bar
  /** Reaches 0 early and the boss reels until the last 1. It only falls there. */
  bossHp: { now: number; max: number; reeling: boolean };
  flow: {
    level: number; // 0..1
    tier: 0 | 1 | 2 | 3; // 3 = on fire
    streak: number;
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
    | { type: "phrase"; index: number; role: Role; crash: number }
    | { type: "bar"; combo: ComboId; chosen: boolean }
    /** A 1 was decided, by a press or by missing it. */
    | { type: "combo"; combo: ComboId; by: "press" | "default" }
    /** A human's accepted press, emitted on press. Play the stroke and start the swing here. */
    | ({
        type: "armed";
        grade: Grade;
        offset: number; // beats, negative = early
        sounds: number; // beat the stroke should be heard
        lands: number; // beat the `hit` resolves: the note's beat, or now if late
        mode: Mode;
      } & OnNote)
    /** A note is played. For a bot this is the only event, at the note's beat. */
    | ({
        type: "hit";
        grade: Grade;
        offset: number;
        damage: number;
        mode: Mode;
        /** The archer's support bar made it land harder. */
        boosted: boolean;
      } & OnNote)
    /** The hole. `actor` says whose. */
    | ({ type: "miss" } & OnNote)
    /**
     * A press that matched no note. `until` = beat its pad reopens, null if it did not close.
     * `unguarded`: a bang without guard held, which the note survives.
     */
    | { type: "stray"; key: Key; until: number | null; reason: "wild" | "unguarded" }
    /** Guard goes down or comes up. */
    | { type: "guard"; held: boolean }
    /** Every note of a bar was hit. */
    | { type: "clean"; combo: ComboId; damage: number }
    | { type: "stack"; now: number; delta: number; why: "earned" | "spent" | "faded" }
    /** The solo is ready. */
    | { type: "solo"; state: "ready" }
    | { type: "ward"; until: number }
    | { type: "windup"; lands: number; size: number }
    /** The crash reaches its 1. `block` or `impact` follows at once. */
    | { type: "crash"; size: number; warded: boolean }
    /** The band winds up together for the last 1. The boss does nothing. */
    | { type: "gather"; lands: number }
    /** The last 1. Everyone strikes. `won` or `lost` follows a quarter beat later. */
    | { type: "finish" }
    /** Fully stopped. actor = tank (stacks) or healer (dome). The boss recoils. */
    | { type: "block"; /** With a person as healer: whose stacks did it. */ by?: Array<Seat> }
    /** There were not enough stacks: `pips` of it got through. */
    | { type: "impact"; damage: number; pips: number }
    | { type: "mend"; heal: number }
    /** The boss has no health left. It stays down, throws no more crashes and falls on the last 1. */
    | { type: "reeling" }
    | { type: "flow"; tier: 0 | 1 | 2 | 3; up: boolean }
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
  /** One row for the three inputs, at height `row`. */
  lane: Rect & { hitX: number; beatW: number; row: number };
  /** The teammates' half-height strip under the lane. */
  strip: Rect;
  pads: Record<Key, Rect>;
  /** Two people: the healer's own side on the right. The fields above are then the tank's. */
  duo: Pick<Layout, "lane" | "strip" | "pads"> | null;
  pause: Rect;
  /** The button that opens the list of combos. */
  list: Rect;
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
  /** Sounds the players make, which the game plays with the training room's voices. */
  player(sound: PlayerSound, at: number): void;
}
export type PlayerSound =
  /** A note struck. `level` is 0..1. */
  | { type: "stroke"; voice: string; level: number }
  /** A press that matched nothing. */
  | { type: "wild" }
  /** A crash fully stopped. */
  | { type: "block"; by: Actor }
  | { type: "clean"; combo: ComboId }
  | { type: "stack"; now: number }
  /** A note of the bot archer's. */
  | { type: "archer"; midi: number; accent: number };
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
  /** A plain click: resume pickup and latency calibration. n counts 0..of-1. */
  tick(at: number, n: number, of: number): void;
  /** Silence everything sounding or scheduled within 20 ms. start() may follow. */
  stop(): void;
  destroy(): void;
}
export type CreatePercussion = (options: PercussionOptions) => Percussion;
