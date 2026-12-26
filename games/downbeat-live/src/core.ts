import type {
  Actor,
  BarType,
  BarView,
  BossId,
  ChartNote,
  ComboId,
  CoreEvent,
  CrashView,
  Form,
  Key,
  KitId,
  NoteView,
  Opening,
  PartCharts,
  Partner,
  PhraseView,
  Player,
  Role,
  Target,
  View,
} from "./contract.ts";
import { FORMS, LANDING, PART_FILLS, PARTS } from "./percussion/charts.js";
import { barOf, MODE_OF, OPENINGS, WEAPON_SETS } from "./data/combos.ts";
import type { WeaponSet } from "./data/combos.ts";
import type { Rules } from "./data/rules.ts";
import { RULES } from "./data/rules.ts";
import type { Plan } from "./data/song.ts";
import { DRILL, LESSON, planSong } from "./data/song.ts";

export const BAR = 4;
const PHRASE = 16;
const EPS = 1e-9;
const NEXT_BARS = 3;
/** The partners' parts are written at one density. */
const DENSITY = 2;
const BAND: Array<Partner> = ["archer", "healer"];
const TIERS = [0, 1, 2, 3] as const;

export interface RunOptions {
  /** Beats a passed note waits before it counts as missed, for a press made in time but delivered late. */
  lag?: number;
  kit?: KitId;
  boss?: BossId;
  bpm?: number;
  seed?: number;
  form?: Form;
  practice?: boolean;
  /** Practice for the first minute: every phrase ends in a small crash. */
  lesson?: boolean;
  rules?: Rules;
  sets?: Record<KitId, WeaponSet>;
  parts?: Record<KitId, PartCharts>;
}

interface Note extends NoteView {
  /** Its share of the bar at force 1. */
  worth: number;
}
interface Bar {
  index: number;
  phrase: Phrase;
  step4: number;
  combo: ComboId;
  chosen: boolean;
  notes: Array<Note>;
  parts: Record<Partner, Array<Note>>;
  types: Record<Partner, BarType>;
  /** Guarded strikes landed, for the stack. */
  bangs: number;
}
interface Phrase {
  index: number;
  role: Role;
  start: number;
  end: number;
  crash: CrashView | null;
  ward: { from: number; until: number; up: boolean } | null;
  types: Plan["types"];
}

/** An event before the run stamps its place in the order. */
type Loose<E> = E extends unknown ? Omit<E, "seq" | "beat"> : never;
type Body<E> = E extends unknown ? Omit<E, "seq" | "beat" | "bar" | "actor" | "target"> : never;

export interface Run {
  /** Play time forward to a beat. Earlier beats are ignored. */
  advance(beat: number): void;
  /** Judge an input going down. False when nothing was played. */
  press(key: Key, beat: number): boolean;
  /** An input coming up. Only guard cares. */
  release(key: Key, beat: number): void;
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

function slice(notes: Array<ChartNote>, bar: number) {
  const from = bar * BAR;
  return notes.flatMap((note) =>
    note.step >= from && note.step < from + BAR ? [{ ...note, step: note.step - from }] : [],
  );
}

const placeOf = ({ id, step, key, voice, move }: Note) => ({ note: id, step, key, voice, move });

function viewNote({ worth: _, ...note }: Note): NoteView {
  return note;
}

const barAt = (beat: number) => Math.max(0, Math.floor((beat + EPS) / BAR));

export function createRun({
  kit = "shield",
  boss = "gate",
  bpm = 80,
  seed = 42,
  form = 24,
  lesson = false,
  practice = lesson,
  lag = 0,
  rules = RULES,
  sets = WEAPON_SETS,
  parts = PARTS,
}: RunOptions = {}): Run {
  const { windows, flow: feel } = rules;
  const set = sets[kit];
  const plan: Array<Plan> = lesson
    ? LESSON
    : practice
      ? DRILL
      : planSong({ boss, form, roll: chance(seed, 1) });
  const maxBoss = rules.bossHp[boss][form];
  const events: Array<CoreEvent> = [];
  const queue: Array<{ at: number; action: () => void }> = [];
  const phrases: Array<Phrase> = [];
  const bars: Array<Bar> = [];
  const closed: Record<Key, number | null> = { guard: null, light: null, heavy: null };
  let now = -rules.countIn;
  let phase: "playing" | "won" | "lost" = "playing";
  let hp = rules.hp;
  let bossHp = maxBoss;
  let reeling = false;
  let held = false;
  let last: ComboId = "offence";
  /** The bar each stack lasts until, oldest first. */
  let stacks: Array<number> = [];
  let charge = 0;
  /** Bangs waiting to make a stack. A bar gives at most one stack; a single bang carries over. */
  let half = 0;
  let playing: { from: number; until: number } | null = null;
  let hits = 0;
  let misses = 0;
  let noteId = 0;
  let level = 0;
  let tier: View["flow"]["tier"] = 0;
  let streak = 0;

  function emit(event: Loose<CoreEvent>) {
    events.push({ ...event, seq: events.length, beat: now });
  }

  function say(actor: Actor, target: Target, event: Body<CoreEvent>) {
    emit({ ...event, bar: barAt(now), actor, target });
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
    const { size, dome, types } = plan[practice ? phrases.length % plan.length : index];
    const final = !practice && index === plan.length - 1;
    const end = start + PHRASE;
    const crash: CrashView | null =
      size === 0 || final
        ? null
        : { from: end - rules.windup, beat: end, progress: 0, state: "waiting", size, dome };
    const phrase: Phrase = {
      index,
      role: practice ? "build" : FORMS[form][index].name,
      start,
      end,
      crash,
      ward: crash && dome ? { from: end - 2 * BAR, until: end, up: false } : null,
      types,
    };
    phrases.push(phrase);
    for (let step4 = 0; step4 < 4; step4++) {
      addBar(phrase, step4);
    }
    if (crash) {
      schedule(crash.from, () => {
        if (phrases.includes(phrase) && phrase.crash) {
          crash.state = "winding";
          say("boss", "party", { type: "windup", lands: end, size });
        }
      });
    }
    if (final) {
      schedule(end - rules.windup, () => say("tank", "boss", { type: "gather", lands: end }));
      addBar(phrase, 4);
      schedule(end + windows.late + lag + 3 * EPS, conclude);
    }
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
    const closing = step4 === 4;
    const bar: Bar = {
      index: start / BAR,
      phrase,
      step4,
      combo: last,
      chosen: closing,
      notes: [],
      parts: { archer: [], healer: [] },
      types: {
        archer: closing ? "solo" : phrase.types.archer[step4],
        healer: closing ? "solo" : phrase.types.healer[step4],
      },
      bangs: 0,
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
      if (phase !== "playing") {
        return;
      }
      if (phrase.ward && step4 < 4 && start >= phrase.ward.from - EPS) {
        raise(phrase);
      }
      fade(bar);
      if (playing && start >= playing.until - EPS) {
        playing = null;
      }
      say("tank", "party", { type: "bar", combo: bar.combo, chosen: bar.chosen });
    });
    if (closing) {
      write(bar, [{ step: 0, key: "heavy", accent: 1, voice: kit === "mace" ? "ko" : "heavy" }]);
    } else {
      // Nobody chose by the end of the window: the 1 is gone and the bar is the last combo.
      schedule(start + windows.late + lag + EPS, () => {
        if (bars.includes(bar) && !bar.chosen) {
          choose(bar, last, "default");
        }
      });
      if (playing && start < playing.until - EPS) {
        continueSolo(bar);
      }
    }
    for (const actor of BAND) {
      bar.parts[actor] = partNotes(bar, actor);
    }
  }

  /** The 1 between two phrases: the crash lands and the next phrase opens. */
  function turnPhrase(phrase: Phrase, done: Phrase | undefined) {
    if (done) {
      if (done === phrase) {
        say("tank", "boss", { type: "finish" });
        return;
      }
      if (done.crash) {
        land(done.crash, done.ward);
      } else {
        rest();
      }
      if (phase !== "playing") {
        return;
      }
    }
    const { index, role, crash } = phrase;
    say("boss", "party", { type: "phrase", index, role, crash: crash?.size ?? 0 });
  }

  function land(crash: CrashView, ward: Phrase["ward"]) {
    crash.state = "landed";
    const warded = Boolean(ward?.up);
    say("boss", "party", { type: "crash", size: crash.size, warded });
    if (warded) {
      block(crash, "healer");
    } else {
      const spent = Math.min(stacks.length, crash.size);
      if (spent) {
        stacks = stacks.slice(spent);
        say("tank", "party", { type: "stack", now: stacks.length, delta: -spent, why: "spent" });
      }
      if (spent === crash.size) {
        block(crash, "tank");
      } else {
        impact(crash, crash.size - spent);
      }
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
    crash.state = "blocked";
    say(actor, "boss", { type: "block" });
  }

  function impact(crash: CrashView, pips: number) {
    crash.state = "hit";
    const damage = Math.min(hp, lesson ? rules.lessonCrash : pips * rules.pip);
    hp = practice ? Math.max(rules.mend, hp - damage) : hp - damage;
    say("boss", "party", { type: "impact", damage, pips });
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

  /* -------------------------------- stacks -------------------------------- */

  function addStack(bar: Bar) {
    const until = bar.index + rules.stacks.bars;
    const full = stacks.length >= rules.stacks.max;
    stacks = [...stacks.slice(full ? 1 : 0), until];
    say("tank", "tank", { type: "stack", now: stacks.length, delta: full ? 0 : 1, why: "earned" });
  }

  function fade({ index }: Bar) {
    const kept = stacks.filter((until) => until > index);
    const delta = kept.length - stacks.length;
    if (delta) {
      stacks = kept;
      say("tank", "tank", { type: "stack", now: stacks.length, delta, why: "faded" });
    }
  }

  /* -------------------------------- combos -------------------------------- */

  function makeNote(bar: Bar, written: ChartNote, actor: Player, worth: number): Note {
    return {
      ...written,
      id: noteId++,
      actor,
      bar: bar.index,
      beat: bar.index * BAR + written.step,
      state: "upcoming",
      move: "strike",
      grade: null,
      offset: null,
      worth,
    };
  }

  function write(bar: Bar, written: Array<ChartNote>) {
    const worth = rules.bar.tank / Math.max(1, written.length);
    bar.notes = written.map((entry) => {
      const note = makeNote(bar, entry, "tank", worth);
      if (bar.combo === "solo") {
        note.move = "solo";
      }
      schedule(note.beat + windows.late + lag + EPS, () => {
        if (note.state === "upcoming" && bars.includes(bar)) {
          pass(bar, note);
        }
      });
      return note;
    });
  }

  function continueSolo(bar: Bar) {
    bar.combo = "solo";
    bar.chosen = true;
    write(bar, barOf(set.solo, (bar.index * BAR - playing!.from) / BAR));
  }

  const soloReady = (bar: Bar) => charge >= rules.soloNeed && bars[bar.index + 1]?.step4 < 4;

  /** Whether Heavy would open the solo on the next 1 still to be decided. */
  function opensNext() {
    const next = bars.find(
      (bar) => !bar.chosen && bar.index * BAR >= now - rules.windows.late - lag,
    );
    return !next || soloReady(next);
  }

  function choose(bar: Bar, combo: ComboId, by: "press" | "default") {
    bar.combo = combo;
    bar.chosen = true;
    if (combo === "solo") {
      const from = bar.index * BAR;
      playing = { from, until: from + set.solo.bars * BAR };
      charge = 0;
    } else {
      last = combo;
    }
    write(bar, barOf(set[combo], 0));
    emit({ type: "combo", bar: bar.index, actor: "tank", target: "tank", combo, by });
    if (combo === "solo") {
      continueSolo(bars[bar.index + 1]);
    }
    for (const later of bars) {
      if (!later.chosen) {
        later.combo = last;
      }
    }
  }

  function partNotes(bar: Bar, actor: Partner) {
    const { step4 } = bar;
    const written =
      step4 === 4
        ? LANDING[actor]
        : bar.types[actor] === "solo"
          ? PART_FILLS[kit][actor][DENSITY].notes
          : slice(parts[kit][actor][DENSITY].notes, step4);
    const worth = rules.bar.partner / Math.max(1, written.length);
    return written.map((entry) => {
      const note = makeNote(bar, entry, actor, worth);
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

  function pass({ index }: Bar, note: Note) {
    const { actor } = note;
    note.state = "miss";
    emit({ type: "miss", bar: index, actor, target: "boss", ...placeOf(note) });
    if (actor === "tank") {
      misses++;
      streak = 0;
    }
    sway(-(actor === "tank" ? feel.miss : feel.hole));
  }

  /** How hard the tank's combo hits, with the archer behind it or not. */
  function force(bar: Bar) {
    const boosted = bar.types.archer === "support" && bar.combo !== "defence";
    const base = bar.step4 === 4 ? rules.force.solo : rules.force[bar.combo];
    return { boosted, value: base * (boosted ? rules.support : 1) };
  }

  function play(bar: Bar, note: Note) {
    const { actor, worth } = note;
    note.state = "hit";
    const tank = actor === "tank";
    const { boosted, value } = tank ? force(bar) : { boosted: false, value: 1 };
    const damage = worth * value;
    if (tank) {
      hits++;
      streak++;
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
      mode: MODE_OF[bar.combo],
      boosted,
    });
    sway(tank ? (note.grade === "perfect" ? feel.perfect : feel.good) : feel.partner);
    strike(damage);
    if (!tank || bar.step4 === 4) {
      return;
    }
    if (note.guarded && ++bar.bangs <= rules.bangs && ++half === rules.bangs) {
      half = 0;
      addStack(bar);
    }
    if (bar.notes.every(({ state }) => state === "hit")) {
      clean(bar);
    }
  }

  function clean(bar: Bar) {
    const damage = rules.bar.tank * force(bar).value * rules.clean;
    say("tank", "boss", { type: "clean", combo: bar.combo, damage });
    strike(damage);
    if (bar.combo !== "solo" && charge < rules.soloNeed) {
      charge++;
      if (charge === rules.soloNeed) {
        say("tank", "tank", { type: "solo", state: "ready" });
      }
    }
  }

  function lock(note: Note, at: number, mode: ComboId) {
    const offset = at - note.beat;
    const early = (-offset * 60_000) / bpm;
    const lands = Math.max(now, note.beat);
    Object.assign(note, {
      state: "locked",
      offset,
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
      mode: MODE_OF[mode],
    });
    return lands;
  }

  function hold(value: boolean) {
    if (held !== value) {
      held = value;
      say("tank", "tank", { type: "guard", held });
    }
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

  const near = (offset: number) => offset >= -windows.early - EPS && offset < windows.late - EPS;

  function press(key: Key, beat: number) {
    advance(beat);
    if (phase !== "playing" || !Number.isFinite(beat)) {
      return false;
    }
    if (key === "guard") {
      hold(true);
    }
    const shut = closed[key] !== null && beat < closed[key] - EPS;
    const here = barAt(beat);
    const around = shut ? [] : bars.slice(Math.max(0, here - 1), here + 2);
    let chosen: { bar: Bar; note?: Note; combo?: ComboId; gap: number } | undefined;
    for (const bar of around) {
      for (const note of bar.notes) {
        const offset = beat - note.beat;
        const gap = Math.abs(offset);
        if (
          near(offset) &&
          note.state === "upcoming" &&
          note.key === key &&
          !(chosen && chosen.gap <= gap)
        ) {
          chosen = { bar, note, gap };
        }
      }
      const offset = beat - bar.index * BAR;
      const combo = OPENINGS.find((id) => set[id].key === key && (id !== "solo" || soloReady(bar)));
      if (!bar.chosen && combo && near(offset) && !(chosen && chosen.gap <= Math.abs(offset))) {
        chosen = { bar, combo, gap: Math.abs(offset) };
      }
    }
    if (!chosen) {
      // Raising the shield is always free, and so is trying the pads during the count-in.
      const until = key === "guard" || beat < -windows.early ? null : beat + rules.closed;
      closed[key] = until ?? closed[key];
      say("tank", "tank", { type: "stray", key, until, reason: "wild" });
      if (until !== null) {
        sway(-feel.stray);
      }
      return false;
    }
    const { bar, combo } = chosen;
    let { note } = chosen;
    if (combo) {
      choose(bar, combo, "press");
      note = bar.notes[0];
      note.move = combo === "solo" ? "solo" : "lead";
    }
    const target = note!;
    if (target.guarded && !held) {
      say("tank", "tank", { type: "stray", key, until: null, reason: "unguarded" });
      return false;
    }
    const lands = lock(target, beat, bar.combo);
    schedule(lands, () => play(bar, target));
    advance(now);
    return true;
  }

  function release(key: Key, beat: number) {
    advance(beat);
    if (key === "guard" && phase === "playing") {
      hold(false);
    }
  }

  /* --------------------------------- view --------------------------------- */

  function viewCrash(crash: CrashView): CrashView {
    const progress = Math.max(0, Math.min(1, (now - crash.from) / (crash.beat - crash.from)));
    return { ...crash, progress };
  }

  function finale({ index, end }: Phrase): View["finish"] {
    const from = end - rules.windup;
    const close = !practice && index === plan.length - 1 && now >= from;
    return close ? { from, beat: end, progress: Math.min(1, (now - from) / rules.windup) } : null;
  }

  function viewPhrase({ index, role, start, end, crash, ward }: Phrase): PhraseView {
    return {
      index,
      role,
      start,
      end,
      crash: crash && viewCrash(crash),
      ward: ward?.up ? { from: ward.from, until: ward.until } : null,
    };
  }

  function viewBar(bar: Bar): BarView {
    const { index, phrase, step4, combo, chosen, notes, parts: band, types } = bar;
    const openings: Array<Opening> = chosen
      ? []
      : OPENINGS.map((id) => ({
          combo: id,
          key: set[id].key,
          ready: id !== "solo" || soloReady(bar),
        }));
    return {
      index,
      start: index * BAR,
      phrase: phrase.index,
      step4,
      combo,
      chosen,
      mode: MODE_OF[combo],
      notes: notes.map(viewNote),
      ghosts: chosen ? [] : barOf(set[combo], 0),
      openings,
      parts: { archer: band.archer.map(viewNote), healer: band.healer.map(viewNote) },
      types,
    };
  }

  function view(): View {
    const current = Math.min(bars.length - 1, barAt(now));
    const phrase = phraseAt(now);
    const place = phrases.indexOf(phrase);
    const before = phrases[place - 1]?.crash;
    const crash = before && now < before.beat + 1 ? before : phrase.crash;
    const open = (key: Key) => {
      const until = closed[key];
      return until !== null && until > now ? until : null;
    };
    const { combo } = bars[current];
    return {
      beat: now,
      phase: phase === "playing" && now < 0 ? "count" : phase,
      bpm,
      beatMs: 60_000 / bpm,
      kit,
      boss,
      form,
      practice,
      bar: current,
      combo,
      mode: MODE_OF[combo],
      last,
      bars: bars.slice(Math.max(0, current - 1), current + NEXT_BARS + 1).map(viewBar),
      phrase: viewPhrase(phrase),
      next: phrases[place + 1] ? viewPhrase(phrases[place + 1]) : null,
      crash: crash ? viewCrash(crash) : null,
      finish: finale(phrase),
      warded: Boolean(phrase.ward?.up),
      held,
      stacks: {
        now: stacks.length,
        max: rules.stacks.max,
        left: stacks.map((until) => until - current),
        spare: half > 0,
      },
      solo: {
        charge,
        need: rules.soloNeed,
        ready: charge >= rules.soloNeed && opensNext(),
        playing: playing && now < playing.until ? playing : null,
      },
      closed: { guard: null, light: open("light"), heavy: open("heavy") },
      hp: { now: hp, max: rules.hp },
      bossHp: { now: bossHp, max: maxBoss, reeling },
      flow: { level, tier, streak },
      hits,
      misses,
    };
  }

  for (let i = 0; i < (practice ? 2 : plan.length); i++) {
    addPhrase(i);
  }
  return { advance, press, release, view, events };
}
