import type {
  Actor,
  BarView,
  BossId,
  ChartNote,
  CoreEvent,
  CrashView,
  Density,
  Form,
  Groove,
  Key,
  KitCharts,
  KitId,
  Mode,
  Move,
  NoteView,
  PartCharts,
  Partner,
  PhraseView,
  Player,
  Role,
  Target,
  View,
} from "./contract.ts";
import { CHARTS, FORMS, LANDING, PART_FILLS, PARTS } from "./percussion/charts.js";
import type { Rules } from "./data/rules.ts";
import { RULES } from "./data/rules.ts";
import type { Plan } from "./data/song.ts";
import { DRILL, LESSON, planSong } from "./data/song.ts";

export const BAR = 4;
const PHRASE = 16;
const EPS = 1e-9;
const NEXT_BARS = 3;
const BOTH: Array<Key> = ["q", "w"];
const BAND: Array<Partner> = ["archer", "healer"];
const TIERS = [0, 1, 2, 3] as const;

export interface RunOptions {
  kit?: KitId;
  boss?: BossId;
  bpm?: number;
  seed?: number;
  density?: Density;
  form?: Form;
  practice?: boolean;
  /** Practice for the first minute: every phrase ends in an open crash and nobody fills. */
  lesson?: boolean;
  /** The player has never played a fill, so their first light comes under the ward. */
  welcome?: boolean;
  rules?: Rules;
  charts?: Record<KitId, KitCharts>;
  parts?: Record<KitId, PartCharts>;
}

interface Note extends NoteView {
  /** Beat it was pressed, for telling a flam from two presses. */
  pressed: number;
  /** Its share of the bar at force 1. */
  worth: number;
  /** The groove a lead replaced, in case it turns into a fill. */
  came: Groove;
}
interface Bar {
  index: number;
  phrase: Phrase;
  step4: number;
  mode: Mode;
  notes: Array<Note>;
  parts: Record<Partner, Array<Note>>;
}
interface Phrase {
  index: number;
  role: Role;
  light: Player;
  start: number;
  end: number;
  crash: CrashView | null;
  ward: { from: number; until: number; up: boolean } | null;
  offer: { beat: number; kind: "fill" | "solo" } | null;
  fill: PhraseView["fill"];
  /** What the fill has hit so far, at force 1. */
  charge: number;
  tally: Record<Player, { due: number; hit: number }>;
}

/** An event before the run stamps its place in the order. */
type Loose<E> = E extends unknown ? Omit<E, "seq" | "beat"> : never;
type Body<E> = E extends unknown ? Omit<E, "seq" | "beat" | "bar" | "actor" | "target"> : never;

export interface Run {
  /** Play time forward to a beat. Earlier beats are ignored. */
  advance(beat: number): void;
  /** Judge a pad at a beat. False when it closed the pad instead of playing a note. */
  press(key: Key, beat: number): boolean;
  view(): View;
  events: ReadonlyArray<CoreEvent>;
}

/** A repeatable number in [0, 1) for any place in the song, whatever was played before it. */
function chance(...parts: Array<number>) {
  let h = 0x9e_37_79_b9;
  for (const part of parts) {
    h = Math.imul(h ^ (part + 0x7f_4a_7c_15), 0x85_eb_ca_6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2_b2_ae_35);
    h ^= h >>> 16;
  }
  return (h >>> 0) / 4_294_967_296;
}

const share = ({ due, hit }: { due: number; hit: number }) => (due ? hit / due : 1);

function slice(notes: Array<ChartNote>, bar: number) {
  const from = bar * BAR;
  return notes.flatMap((note) =>
    note.step >= from && note.step < from + BAR ? [{ ...note, step: note.step - from }] : [],
  );
}

const placeOf = ({ id, step, key, voice, move }: Note) => ({ note: id, step, key, voice, move });

function viewNote({ pressed: _, worth: __, came: ___, ...note }: Note): NoteView {
  return note;
}

const barAt = (beat: number) => Math.max(0, Math.floor((beat + EPS) / BAR));

const without = (some: Array<ChartNote>, others: Array<ChartNote>) =>
  some.filter(({ step, key }) => !others.some((o) => o.step === step && o.key === key));

export function createRun({
  kit = "shield",
  boss = "gate",
  bpm = 80,
  seed = 42,
  density = 2,
  form = 24,
  lesson = false,
  practice = lesson,
  welcome = false,
  rules = RULES,
  charts = CHARTS,
  parts = PARTS,
}: RunOptions = {}): Run {
  const { windows, flow: feel } = rules;
  const beatMs = 60_000 / bpm;
  const plan: Array<Plan> = lesson
    ? LESSON
    : practice
      ? DRILL
      : planSong({ boss, form, roll: chance(seed, 1), welcome });
  const maxBoss = rules.bossHp[boss][form];
  const events: Array<CoreEvent> = [];
  const queue: Array<{ at: number; action: () => void }> = [];
  const phrases: Array<Phrase> = [];
  const bars: Array<Bar> = [];
  const closed: Record<Key, number | null> = { q: null, w: null };
  let now = -rules.countIn;
  let phase: "playing" | "won" | "lost" = "playing";
  let hp = rules.hp;
  let bossHp = maxBoss;
  let reeling = false;
  let groove: Groove = "attack";
  let announced: Groove = "attack";
  let hits = 0;
  let misses = 0;
  let noteId = 0;
  let level = 0;
  let tier: View["flow"]["tier"] = 0;
  let streak = 0;
  let solo: View["flow"]["solo"] = "none";
  /** The note that first led a 1. In the lesson only the 1s are written until there is one. */
  let leader: number | null = null;

  function emit(event: Loose<CoreEvent>) {
    events.push({ ...event, seq: events.length, beat: now });
  }

  function schedule(at: number, action: () => void) {
    const i = queue.findIndex((item) => item.at > at + EPS);
    queue.splice(i < 0 ? queue.length : i, 0, { at, action });
  }

  const phraseAt = (beat: number) =>
    phrases.findLast(({ start }) => start <= beat + EPS) ?? phrases[0];

  /* ------------------------------- the song ------------------------------- */

  function addPhrase(index: number) {
    const start = phrases.at(-1)?.end ?? 0;
    const { light, ending } = plan[practice ? phrases.length % plan.length : index];
    const last = !practice && index === plan.length - 1;
    const end = start + PHRASE;
    const crash: CrashView | null =
      ending === "rest" || last
        ? null
        : { from: end - rules.windup, beat: end, progress: 0, state: "waiting" };
    const phrase: Phrase = {
      index,
      role: practice ? "build" : FORMS[form][index].name,
      light,
      start,
      end,
      crash,
      ward: ending === "ward" ? { from: end - 2 * BAR, until: end, up: false } : null,
      offer: lesson ? null : { beat: end - BAR, kind: "fill" },
      fill: null,
      charge: 0,
      tally: { tank: { due: 0, hit: 0 }, archer: { due: 0, hit: 0 }, healer: { due: 0, hit: 0 } },
    };
    phrases.push(phrase);
    for (let step4 = 0; step4 < 4; step4++) {
      addBar(phrase, step4);
    }
    if (crash) {
      schedule(crash.from, () => {
        if (phrases.includes(phrase) && phrase.crash) {
          crash.state = "winding";
          say("boss", "party", { type: "windup", lands: end });
        }
      });
    }
    if (last) {
      schedule(end - rules.windup, () => say("tank", "boss", { type: "gather", lands: end }));
      addBar(phrase, 4);
      schedule(end + windows.late + 3 * EPS, conclude);
    }
  }

  function say(actor: Actor, target: Target, event: Body<CoreEvent>) {
    emit({ ...event, bar: barAt(now), actor, target });
  }

  function raise(phrase: Phrase) {
    const { ward } = phrase;
    if (ward && !ward.up) {
      ward.up = true;
      say("healer", "party", { type: "ward", until: ward.until });
    }
  }

  function addBar(phrase: Phrase, step4: number) {
    const start = phrase.start + step4 * BAR;
    const bar: Bar = {
      index: start / BAR,
      phrase,
      step4,
      mode: groove,
      notes: [],
      parts: { archer: [], healer: [] },
    };
    bars.push(bar);
    // Everything that belongs to this 1 happens in one fixed order, before any note on it.
    schedule(start, () => {
      if (!bars.includes(bar)) {
        return;
      }
      if (step4 === 0 || step4 === 4) {
        turnPhrase(phrase, step4 === 4 ? phrase : phrases[phrases.indexOf(phrase) - 1]);
      }
      if (phrase.ward && step4 < 4 && start >= phrase.ward.from - EPS) {
        raise(phrase);
      }
      say("tank", "party", { type: "bar", mode: bar.mode, groove });
      if (step4 === 3 && phrase.light !== "tank") {
        startFill(phrase, phrase.light, "fill");
      }
    });
    chart(bar);
    for (const actor of BAND) {
      bar.parts[actor] = partNotes(bar, actor);
    }
  }

  /** The 1 between two phrases: the fill lands, the crash lands, the next phrase opens. */
  function turnPhrase(phrase: Phrase, done: Phrase | undefined) {
    if (done) {
      pay(done);
      if (done === phrase) {
        say("tank", "boss", { type: "finish" });
        return;
      }
      if (done.crash) {
        land(done, done.crash);
      } else {
        rest();
      }
    }
    const { index, role, light, crash } = phrase;
    if (role === "return" && tier === 3) {
      solo = "earned";
      const beat = phrase.start + 2 * BAR;
      phrase.offer = { beat, kind: "solo" };
      schedule(beat + windows.late, () => {
        if (!phrase.fill) {
          phrase.offer = { beat: beat + BAR, kind: "fill" };
        }
      });
      phrase.ward = { from: phrase.start + BAR, until: phrase.end, up: false };
      say("tank", "party", { type: "solo", state: "earned" });
    }
    say(light, "party", { type: "phrase", index, role, light, crash: Boolean(crash) });
  }

  function pay({ fill, charge, tally }: Phrase) {
    if (!fill) {
      return;
    }
    const held = (["tank", ...BAND] as const).filter(
      (player) => player !== fill.actor && share(tally[player]) >= rules.hold - EPS,
    );
    const damage = charge * held.length * rules.payoff[fill.kind];
    say(fill.actor, "boss", { type: "payoff", kind: fill.kind, damage, held });
    strike(damage);
    if (fill.kind === "solo") {
      solo = "none";
    }
  }

  function land(done: Phrase, crash: CrashView) {
    const warded = Boolean(done.ward?.up);
    crash.state = "landed";
    say("boss", "party", { type: "crash", warded });
    if (warded) {
      block(crash, "healer");
    } else if (done.fill?.actor === "tank") {
      impact(crash, "filling");
    } else {
      schedule(crash.beat + windows.late + 2 * EPS, () => impact(crash, "missed"));
    }
    schedule(crash.beat + 1, rest);
  }

  /** The party gets its breath back after each phrase, and all of it in practice. */
  function rest() {
    const heal = practice ? rules.hp - hp : Math.min(rules.mend, rules.hp - hp);
    if (heal > 0) {
      hp += heal;
      say("healer", "party", { type: "mend", heal });
    }
  }

  function block(crash: CrashView, actor: "tank" | "healer") {
    if (crash.state === "landed") {
      crash.state = "blocked";
      say(actor, "boss", { type: "block" });
    }
  }

  function impact(crash: CrashView, why: "sword" | "missed" | "filling") {
    if (crash.state !== "landed") {
      return;
    }
    crash.state = "hit";
    const damage = Math.min(hp, lesson ? rules.lessonCrash : rules.crash[form]);
    hp = practice ? Math.max(rules.mend, hp - damage) : hp - damage;
    say("boss", "party", { type: "impact", damage, why });
    if (hp <= 0) {
      phase = "lost";
      say("boss", "party", { type: "lost", why: "fell" });
    }
  }

  function strike(damage: number) {
    if (practice || !damage) {
      return;
    }
    bossHp = Math.max(0, bossHp - damage);
    if (bossHp > EPS || reeling) {
      return;
    }
    bossHp = 0;
    reeling = true;
    // He never gets up again: whatever he was winding up is dropped.
    for (const phrase of phrases) {
      if (phrase.crash?.state === "waiting" || phrase.crash?.state === "winding") {
        phrase.crash = null;
      }
      if (phrase.ward && !phrase.ward.up) {
        phrase.ward = null;
      }
    }
    say("tank", "boss", { type: "reeling" });
    // The band skips to the last phrase, so a strong team still gets the ending.
    const current = phraseAt(now);
    const next = phrases.indexOf(current) + 1;
    if (current.index < plan.length - 2) {
      phrases.length = next;
      while (bars.length && bars.at(-1)!.phrase !== current) {
        bars.pop();
      }
      addPhrase(plan.length - 1);
    }
  }

  function conclude() {
    if (phase !== "playing") {
      return;
    }
    if (bossHp <= 0) {
      phase = "won";
      say("tank", "boss", { type: "won" });
    } else {
      phase = "lost";
      say("boss", "party", { type: "lost", why: "outlasted" });
    }
  }

  /* -------------------------------- charts -------------------------------- */

  /** By bar of the phrase: what either groove plays after the 1, and what only one of them plays. */
  const grooves = [0, 1, 2, 3].map((step4) => {
    const [attack, guard] = (["attack", "guard"] as const).map((mode) =>
      slice(charts[kit][mode][density].notes, step4).filter(({ step }) => step > 0),
    );
    return {
      all: [...attack, ...guard],
      split: [...without(attack, guard), ...without(guard, attack)],
    };
  });

  /** Is this bar still waiting for a hand on its 1? */
  const undecided = ({ step4, notes: [one] }: Bar) =>
    step4 < 4 &&
    !(lesson && leader === null) &&
    one?.step === 0 &&
    one.keys.length === 2 &&
    one.state === "upcoming";

  /** Did the choice on this bar's 1 take away a note that was drawn here? */
  const vanished = (bar: Bar, key: Key, beat: number) =>
    bar.step4 < 4 &&
    !undecided(bar) &&
    grooves[bar.step4].all.some(
      (note) =>
        note.key === key &&
        Math.abs(bar.index * BAR + note.step - beat) <= windows.early + EPS &&
        !bar.notes.some((kept) => kept.step === note.step && kept.key === key),
    );

  function tankChart({ phrase, step4, mode }: Bar): Array<ChartNote> {
    if (step4 === 4) {
      return LANDING[kit].tank;
    }
    if (mode === "fill" || mode === "solo") {
      const from = phrase.fill ? (phrase.fill.from - phrase.start) / BAR : step4;
      return slice(charts[kit][mode][density].notes, step4 - from);
    }
    const notes = slice(charts[kit][mode][density].notes, step4);
    return lesson && leader === null ? notes.filter(({ step }) => step === 0) : notes;
  }

  function makeNote(bar: Bar, written: ChartNote, actor: Player): Note {
    return {
      ...written,
      id: noteId++,
      actor,
      bar: bar.index,
      beat: bar.index * BAR + written.step,
      keys: [written.key],
      state: "upcoming",
      move: "strike",
      grade: null,
      offset: null,
      pressed: -Infinity,
      worth: 0,
      came: groove,
    };
  }

  /** Write the tank's notes for the bar's mode, keeping any that are already on the lane. */
  function chart(bar: Bar) {
    const written = tankChart(bar);
    const worth = rules.bar.tank / Math.max(1, written.length);
    const stroke: Move = bar.mode === "fill" || bar.mode === "solo" ? bar.mode : "strike";
    const alone = written.filter(({ step }) => step === 0).length === 1;
    bar.notes = written.map((entry) => {
      const kept = bar.notes.find(
        ({ step, key, state }) =>
          step === entry.step &&
          (key === entry.key || (step === 0 && (alone || state === "upcoming"))),
      );
      const note = kept ?? makeNote(bar, entry, "tank");
      note.worth = worth;
      if (note.state === "upcoming") {
        const open = entry.step === 0 && stroke === "strike" && bar.step4 < 4;
        const { key } = entry;
        Object.assign(note, entry, { keys: open ? BOTH : [key], move: open ? "lead" : stroke });
      }
      if (!kept) {
        schedule(note.beat + windows.late + EPS, () => {
          if (note.state === "upcoming" && bars.includes(bar) && bar.notes.includes(note)) {
            pass(bar, note);
          }
        });
      }
      return note;
    });
  }

  /** Every bar that has not been played yet follows the groove. */
  function follow(from: Bar) {
    for (const bar of bars) {
      const { fill } = bar.phrase;
      const beat = bar.index * BAR;
      if (bar.index < from.index) {
        continue;
      }
      const inFill = fill?.actor === "tank" && beat >= fill.from - EPS && beat < fill.until - EPS;
      bar.mode = inFill ? fill.kind : groove;
      if (bar.step4 < 4) {
        chart(bar);
      }
    }
  }

  function partNotes(bar: Bar, actor: Partner) {
    const { phrase, step4 } = bar;
    const written =
      step4 === 4
        ? LANDING[actor]
        : step4 === 3 && phrase.light === actor
          ? PART_FILLS[kit][actor][density].notes
          : slice(parts[kit][actor][density].notes, step4);
    const worth = rules.bar.partner / Math.max(1, written.length);
    return written.map((entry) => {
      const note = makeNote(bar, entry, actor);
      note.worth = worth;
      const roll = chance(seed, actor === "archer" ? 2 : 3, note.beat * 4);
      note.plan = roll < rules.partners[actor] || step4 === 4 ? "hit" : "miss";
      schedule(note.beat, () => {
        if (!bars.includes(bar)) {
          return;
        }
        if (note.plan === "hit") {
          note.grade = "perfect";
          note.offset = 0;
          play(bar, note);
        } else {
          pass(bar, note);
        }
      });
      return note;
    });
  }

  /* -------------------------------- playing -------------------------------- */

  function sway(change: number) {
    const { tiers, slack } = feel;
    level = Math.max(0, Math.min(1, level + (change > 0 ? change * feel.pace[form] : change)));
    let next: number = tier;
    while (next < tiers.length && level >= tiers[next] - EPS) {
      next++;
    }
    while (next > 0 && level < tiers[next - 1] - slack) {
      next--;
    }
    if (next !== tier) {
      const up = next > tier;
      tier = TIERS[next];
      say("tank", "party", { type: "flow", tier, up });
    }
  }

  function pass({ phrase, index }: Bar, note: Note) {
    const { actor } = note;
    note.state = "miss";
    phrase.tally[actor].due++;
    emit({ type: "miss", bar: index, actor, target: "boss", ...placeOf(note) });
    if (actor === "tank") {
      misses++;
      streak = 0;
    }
    sway(-(actor === "tank" ? feel.miss : feel.hole));
  }

  function play(bar: Bar, note: Note) {
    const { actor, worth, move } = note;
    const { phrase } = bar;
    const { fill } = phrase;
    note.state = "hit";
    phrase.tally[actor].due++;
    phrase.tally[actor].hit++;
    const beat = bar.index * BAR;
    const filling = fill?.actor === actor && beat >= fill.from - EPS && beat < fill.until - EPS;
    if (filling) {
      phrase.charge += worth;
    }
    const force = filling ? rules.force[fill.kind] : actor === "tank" ? rules.force[bar.mode] : 1;
    const damage = worth * force;
    if (actor === "tank") {
      hits++;
      streak++;
      announce();
    }
    emit({
      type: "hit",
      bar: bar.index,
      actor,
      target: "boss",
      ...placeOf(note),
      grade: note.grade ?? "good",
      offset: note.offset ?? 0,
      damage,
    });
    sway(actor === "tank" ? (note.grade === "perfect" ? feel.perfect : feel.good) : feel.partner);
    strike(damage);
    const crash = phrases[phrases.indexOf(phrase) - 1]?.crash;
    if (move === "lead" && crash?.beat === note.beat) {
      if (note.key === "w") {
        block(crash, "tank");
      } else {
        impact(crash, "sword");
      }
    }
  }

  function announce() {
    if (groove !== announced) {
      announced = groove;
      say("tank", "tank", { type: "groove", groove });
    }
  }

  function startFill(phrase: Phrase, actor: Player, kind: "fill" | "solo") {
    const from = phrase.offer?.beat ?? now;
    phrase.fill = { actor, kind, from, until: phrase.end };
    phrase.offer = null;
    if (kind === "solo") {
      solo = "playing";
    }
    emit({ type: "fill", bar: barAt(from), actor, target: "boss", kind, until: phrase.end });
  }

  function lock(note: Note, { key, move, at }: { key: Key; move: Move; at: number }) {
    const offset = at - note.beat;
    const early = -offset * beatMs;
    const lands = Math.max(now, note.beat);
    Object.assign(note, {
      state: "locked",
      key,
      move,
      offset,
      pressed: at,
      grade: Math.abs(offset) <= windows.perfect + EPS ? "perfect" : "good",
    });
    emit({
      type: "armed",
      bar: note.bar,
      actor: "tank",
      target: "boss",
      ...placeOf(note),
      grade: note.grade ?? "good",
      offset,
      sounds: early > 0 && early <= rules.snapMs ? lands : now,
      lands,
    });
    return lands;
  }

  /** Both pads on a 1 that asks for one: nobody chose, so the groove and the crash go on as they were. */
  function refuse(bar: Bar, first: Note) {
    groove = first.came;
    first.move = "strike";
    if (leader === first.id) {
      leader = null;
    }
    follow(bar);
    say("tank", "tank", { type: "choice", note: first.id });
    if (first.state === "hit") {
      announce();
      const done = phrases[phrases.indexOf(bar.phrase) - 1];
      if (done?.crash?.beat === first.beat && done.crash.state === "blocked" && !done.ward?.up) {
        done.crash.state = "landed";
        impact(done.crash, "missed");
      }
    }
  }

  /** The second pad of a flam on a 1 turns the lead into a fill, if one is offered. */
  function flam(key: Key, at: number) {
    const bar = bars.find(({ index }) => Math.abs(index * BAR - at) < 1);
    const first = bar?.notes[0];
    if (
      !bar ||
      !first ||
      first.move !== "lead" ||
      first.key === key ||
      (first.state !== "locked" && first.state !== "hit") ||
      Math.abs(at - first.pressed) * beatMs > rules.flamMs + EPS
    ) {
      return false;
    }
    const { phrase } = bar;
    const { offer } = phrase;
    if (offer?.beat !== bar.index * BAR || phrase.light !== "tank" || phrase.fill) {
      refuse(bar, first);
      return true;
    }
    groove = first.came;
    startFill(phrase, "tank", offer.kind);
    first.move = offer.kind;
    follow(bar);
    if (first.state === "hit") {
      phrase.charge += first.worth;
      announce();
    }
    const second = bar.notes.find((note) => note.step === 0 && note.key === key);
    if (second) {
      const lands = lock(second, { key, move: offer.kind, at });
      schedule(lands, () => play(bar, second));
    }
    return true;
  }

  function advance(to: number) {
    if (!Number.isFinite(to) || to < now || phase !== "playing") {
      return;
    }
    while (practice && phrases.at(-1)!.start < to + PHRASE) {
      addPhrase(phrases.length % FORMS[form].length);
    }
    while (phase === "playing" && queue.length > 0 && queue[0].at <= to + EPS) {
      const item = queue.shift()!;
      now = Math.max(now, item.at);
      item.action();
    }
    if (phase === "playing") {
      now = to;
    }
  }

  function press(key: Key, beat: number) {
    advance(beat);
    if (phase !== "playing" || !Number.isFinite(beat)) {
      return false;
    }
    const shut = closed[key] !== null && beat < closed[key] - EPS;
    if (!shut && flam(key, beat)) {
      advance(now);
      return true;
    }
    let chosen: { bar: Bar; note: Note; gap: number } | undefined;
    const here = barAt(beat);
    for (const bar of shut ? [] : bars.slice(Math.max(0, here - 1), here + 2)) {
      for (const note of bar.notes) {
        const offset = beat - note.beat;
        const gap = Math.abs(offset);
        const near = offset >= -windows.early - EPS && offset < windows.late - EPS;
        if (
          near &&
          note.state === "upcoming" &&
          note.keys.includes(key) &&
          !(chosen && chosen.gap <= gap)
        ) {
          chosen = { bar, note, gap };
        }
      }
    }
    if (!chosen) {
      // Trying the pads during the count-in is free, and so is a note the choice took away.
      const gone =
        !shut &&
        bars.slice(Math.max(0, here - 1), here + 2).some((bar) => vanished(bar, key, beat));
      const until = beat < -windows.early || gone ? null : beat + rules.closed;
      closed[key] = until ?? closed[key];
      say("tank", "tank", { type: "stray", key, until });
      if (until !== null) {
        sway(-feel.stray);
      }
      return false;
    }
    const { bar, note } = chosen;
    if (note.move === "lead") {
      note.came = groove;
      groove = key === "w" ? "guard" : "attack";
      if (bar.mode !== groove || leader === null) {
        leader ??= note.id;
        follow(bar);
      }
    }
    const lands = lock(note, { key, move: note.move, at: beat });
    schedule(lands, () => play(bar, note));
    advance(now);
    return true;
  }

  /* --------------------------------- view --------------------------------- */

  function viewCrash(crash: CrashView): CrashView {
    const progress = Math.max(0, Math.min(1, (now - crash.from) / (crash.beat - crash.from)));
    return { ...crash, progress };
  }

  function finale({ index, end }: Phrase): View["finish"] {
    const from = end - rules.windup;
    const near = !practice && index === plan.length - 1 && now >= from;
    return near ? { from, beat: end, progress: Math.min(1, (now - from) / rules.windup) } : null;
  }

  function viewPhrase(phrase: Phrase): PhraseView {
    const { index, role, start, end, light, crash, ward, offer, fill } = phrase;
    return {
      index,
      role,
      start,
      end,
      light,
      crash: crash && viewCrash(crash),
      ward: ward?.up ? { from: ward.from, until: ward.until } : null,
      offer: offer && now < offer.beat + windows.late ? offer : null,
      fill,
    };
  }

  function view(): View {
    const current = Math.min(bars.length - 1, barAt(now));
    const phrase = phraseAt(now);
    const place = phrases.indexOf(phrase);
    const last = phrases[place - 1]?.crash;
    const crash = last && now < last.beat + 1 ? last : phrase.crash;
    const open = (key: Key) => {
      const until = closed[key];
      return until !== null && until > now ? until : null;
    };
    const shown = bars.slice(Math.max(0, current - 1), current + NEXT_BARS + 1);
    return {
      beat: now,
      phase: phase === "playing" && now < 0 ? "count" : phase,
      bpm,
      beatMs,
      kit,
      boss,
      density,
      form,
      practice,
      bar: current,
      mode: bars[current].mode,
      groove,
      bars: shown.map((bar): BarView => {
        const { index, phrase: home, step4, mode, notes, parts: band } = bar;
        return {
          index,
          start: index * BAR,
          phrase: home.index,
          step4,
          light: home.light,
          mode,
          notes: notes.map(viewNote),
          ghosts: undecided(bar)
            ? grooves[step4].split.map(({ step, key }) => ({ beat: index * BAR + step, key }))
            : [],
          parts: { archer: band.archer.map(viewNote), healer: band.healer.map(viewNote) },
        };
      }),
      phrase: viewPhrase(phrase),
      next: phrases[place + 1] ? viewPhrase(phrases[place + 1]) : null,
      crash: crash ? viewCrash(crash) : null,
      finish: finale(phrase),
      warded: Boolean(phrase.ward?.up),
      closed: { q: open("q"), w: open("w") },
      hold: {
        tank: share(phrase.tally.tank),
        archer: share(phrase.tally.archer),
        healer: share(phrase.tally.healer),
      },
      hp: { now: hp, max: rules.hp },
      bossHp: { now: bossHp, max: maxBoss, reeling },
      flow: { level, tier, streak, solo },
      hits,
      misses,
    };
  }

  for (let i = 0; i < (practice ? 2 : plan.length); i++) {
    addPhrase(i);
  }
  return { advance, press, view, events };
}
