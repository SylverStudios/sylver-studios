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
  HandBar,
  Key,
  KitId,
  NoteView,
  Opening,
  PartCharts,
  Partner,
  PhraseView,
  Player,
  Role,
  Seat,
  Target,
  View,
} from "./contract.ts";
import { FORMS, LANDING, PART_FILLS, PARTS } from "./percussion/charts.js";
import { barOf, HEALER, isHealerCombo, MODE_OF, OPENINGS, WEAPON_SETS } from "./data/combos.ts";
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
/** The opening each character has to earn. */
const SPECIAL = { tank: "solo", healer: "dome" } as const;
const TIERS = [0, 1, 2, 3] as const;

export interface RunOptions {
  /** Beats a passed note waits before it counts as missed, for a press made in time but delivered late. */
  lag?: number;
  kit?: KitId;
  boss?: BossId;
  bpm?: number;
  seed?: number;
  form?: Form;
  /** The characters a person plays. The bot takes the other. */
  players?: Array<Seat>;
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
/** One character's side of a bar. */
interface Take {
  combo: ComboId;
  chosen: boolean;
  notes: Array<Note>;
  /** Guarded strikes landed, for the stack. */
  bangs: number;
}
interface Bar {
  index: number;
  phrase: Phrase;
  step4: number;
  tank: Take;
  /** Null when the healer is the bot, who plays her part in `parts`. */
  healer: Take | null;
  parts: Record<Partner, Array<Note>>;
  types: Record<Partner, BarType>;
}
/** A character who plays combos: the tank, and the healer when a person has her. */
interface Hand {
  seat: Seat;
  person: boolean;
  held: boolean;
  closed: Record<Key, number | null>;
  last: ComboId;
  /** Clean combos towards the earned one. */
  charge: number;
  /** Guarded strikes waiting to make a stack. */
  half: number;
  playing: { from: number; until: number } | null;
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
  press(key: Key, beat: number, seat?: Seat): boolean;
  /** An input coming up. Only guard cares. */
  release(key: Key, beat: number, seat?: Seat): void;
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
  players = ["tank"],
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
  const healerAlone = players.includes("healer") && !players.includes("tank");
  const maxBoss = rules.bossHp[boss][form] * (healerAlone ? rules.healer.boss : 1);
  const events: Array<CoreEvent> = [];
  const queue: Array<{ at: number; action: () => void }> = [];
  const phrases: Array<Phrase> = [];
  const bars: Array<Bar> = [];
  const newHand = (seat: Seat): Hand => ({
    seat,
    person: players.includes(seat),
    held: false,
    closed: { guard: null, light: null, heavy: null },
    last: OPENINGS[seat][0],
    charge: 0,
    half: 0,
    playing: null,
  });
  const tank = newHand("tank");
  const healer = players.includes("healer") ? newHand("healer") : null;
  const hands = healer ? [tank, healer] : [tank];
  const takeOf = (bar: Bar, { seat }: Hand) => bar[seat]!;
  const comboFor = (id: ComboId) => (isHealerCombo(id) ? HEALER[id] : set[id]);
  let now = -rules.countIn;
  let phase: "playing" | "won" | "lost" = "playing";
  let hp = rules.hp;
  let bossHp = maxBoss;
  let reeling = false;
  /** Oldest first: the bar each stack lasts until, and who earned it. */
  let stacks: Array<{ until: number; by: Seat }> = [];
  /** A person's healer has raised her dome. */
  let dome: { from: number } | null = null;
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
    const entry = plan[practice ? phrases.length % plan.length : index];
    const { size, types } = entry;
    // A person's healer earns her own domes.
    const free = entry.dome && !healer;
    const final = !practice && index === plan.length - 1;
    const end = start + PHRASE;
    const crash: CrashView | null =
      size === 0 || final
        ? null
        : { from: end - rules.windup, beat: end, progress: 0, state: "waiting", size, dome: free };
    const phrase: Phrase = {
      index,
      role: practice ? "build" : FORMS[form][index].name,
      start,
      end,
      crash,
      ward: crash && free ? { from: end - 2 * BAR, until: end, up: false } : null,
      types,
    };
    phrases.push(phrase);
    for (let step4 = 0; step4 < 4; step4++) {
      addBar(phrase, step4);
    }
    if (!tank.person) {
      // A bar early, so the next thing he means to do is always on show.
      schedule(start - BAR, () => intend(phrase));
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
    const take = (hand: Hand): Take => ({ combo: hand.last, chosen: closing, notes: [], bangs: 0 });
    const bar: Bar = {
      index: start / BAR,
      phrase,
      step4,
      tank: take(tank),
      healer: healer && take(healer),
      parts: { archer: [], healer: [] },
      types: {
        archer: closing ? "solo" : phrase.types.archer[step4],
        healer: closing ? "solo" : phrase.types.healer[step4],
      },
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
      for (const hand of hands) {
        if (hand.playing && start >= hand.playing.until - EPS) {
          hand.playing = null;
        }
      }
      const { combo, chosen } = bar.tank;
      say("tank", "party", { type: "bar", combo, chosen });
      if (!tank.person && chosen && !closing) {
        say("tank", "tank", { type: "combo", combo, by: "press" });
      }
    });
    for (const hand of hands) {
      if (closing) {
        const voice = hand === healer ? "chime" : kit === "mace" ? "ko" : "heavy";
        const tone = hand === healer ? { tone: 3 } : {};
        write(hand, bar, [{ step: 0, key: "heavy", accent: 1, voice, ...tone }]);
        continue;
      }
      // Nobody chose by the end of the window: the 1 is gone and the bar is the last combo.
      schedule(start + windows.late + lag + EPS, () => {
        if (bars.includes(bar) && !takeOf(bar, hand).chosen) {
          choose(hand, bar, hand.last, "default");
        }
      });
      if (hand.playing && start < hand.playing.until - EPS) {
        continueSpecial(hand, bar);
      }
    }
    for (const actor of BAND) {
      if (actor !== "healer" || !healer) {
        bar.parts[actor] = partNotes(bar, actor);
      }
    }
  }

  /**
   * What the bot tank means to do in a phrase: take some of the pips on himself and leave the rest,
   * or now and then forget. The notes he then misses are on top of that.
   */
  function intend(phrase: Phrase) {
    if (!phrases.includes(phrase)) {
      return;
    }
    const before = phrases[phrases.indexOf(phrase) - 1]?.crash;
    const pending = before?.state === "waiting" || before?.state === "winding" ? before.size : 0;
    const banked = Math.max(0, stacks.length - (dome ? 0 : pending));
    const need = phrase.crash ? Math.max(0, phrase.crash.size - banked) : 0;
    const { forget, all, bank } = rules.bot;
    const roll = chance(seed, 4, phrase.start);
    // Mostly "I've got one"; now and then all of them, or none.
    const pips = need === 0 ? Number(roll < bank) : roll < forget ? 0 : roll > 1 - all ? need : 1;
    const defends = new Set(
      [0, 1, 2, 3]
        .map((step4) => ({ step4, at: chance(seed, 5, phrase.start, step4) }))
        .toSorted((a, b) => a.at - b.at)
        .slice(0, lesson ? 0 : pips)
        .map(({ step4 }) => step4),
    );
    for (const bar of bars.filter((each) => each.phrase === phrase && each.step4 < 4)) {
      if (bar.tank.chosen) {
        continue;
      }
      const { step4 } = bar;
      let combo: ComboId = defends.has(step4) ? "defence" : "offence";
      const roomy = step4 < 3 && !defends.has(step4 + 1);
      if (combo === "offence" && roomy && tank.charge >= rules.soloNeed) {
        combo = "solo";
      }
      plot(bar, combo);
    }
  }

  /** The bot tank's choice for a bar, written ahead. */
  function plot(bar: Bar, combo: ComboId) {
    bar.tank.combo = combo;
    bar.tank.chosen = true;
    if (combo === "solo") {
      const from = bar.index * BAR;
      tank.playing = { from, until: from + set.solo.bars * BAR };
      tank.charge = 0;
    }
    write(tank, bar, barOf(comboFor(combo), 0));
    bar.tank.notes[0].move = combo === "solo" ? "solo" : "lead";
    if (combo === "solo") {
      continueSpecial(tank, bars[bar.index + 1]);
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
    const warded = Boolean(ward?.up) || dome !== null;
    say("boss", "party", { type: "crash", size: crash.size, warded });
    if (warded) {
      dome = null;
      block(crash, "healer", ["healer"]);
    } else {
      // A ward only lasts until the next crash, so it goes before a stack that keeps.
      const inOrder = stacks.toSorted((a, b) => Number(a.by === "tank") - Number(b.by === "tank"));
      const used = inOrder.slice(0, crash.size);
      const spent = used.length;
      if (spent) {
        stacks = stacks.filter((stack) => !used.includes(stack));
        say("tank", "party", { type: "stack", now: stacks.length, delta: -spent, why: "spent" });
      }
      if (spent === crash.size) {
        block(crash, "tank", [...new Set(used.map(({ by }) => by))]);
      } else {
        impact(crash, crash.size - spent);
      }
    }
    keep(({ by }) => by === "tank");
    schedule(crash.beat + 1, rest);
  }

  /** Drops the stacks that have run out. */
  function keep(still: (stack: (typeof stacks)[number]) => boolean) {
    const kept = stacks.filter(still);
    const delta = kept.length - stacks.length;
    if (delta) {
      stacks = kept;
      say("tank", "tank", { type: "stack", now: stacks.length, delta, why: "faded" });
    }
  }

  /** The party gets its breath back after each phrase, and all of it in practice. */
  function rest() {
    // A person's healer does her own mending.
    mend(practice ? rules.hp : healer ? 0 : rules.mend);
  }

  function mend(most: number) {
    const heal = Math.min(most, rules.hp - hp);
    if (heal > 0) {
      hp += heal;
      say("healer", "party", { type: "mend", heal });
    }
  }

  function block(crash: CrashView, actor: Seat, by: Array<Seat>) {
    crash.state = "blocked";
    say(actor, "boss", { type: "block", ...(healer && { by }) });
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

  function addStack(bar: Bar, by: Seat) {
    const until = bar.index + rules.stacks.bars;
    const full = stacks.length >= rules.stacks.max;
    stacks = [...stacks.slice(full ? 1 : 0), { until, by }];
    say(by, "tank", { type: "stack", now: stacks.length, delta: full ? 0 : 1, why: "earned" });
  }

  function fade({ index }: Bar) {
    keep(({ until }) => until > index);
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

  /** What a bar of a character's is worth at force 1. The bot tank swings softer than a person. */
  const shareOf = (hand: Hand) =>
    hand === healer ? rules.bar.partner : rules.bar.tank * (hand.person ? 1 : rules.bot.force);

  function write(hand: Hand, bar: Bar, written: Array<ChartNote>) {
    const take = takeOf(bar, hand);
    const worth = shareOf(hand) / Math.max(1, written.length);
    take.notes = written.map((entry) => {
      const note = makeNote(bar, entry, hand.seat, worth);
      if (take.combo === "solo" || take.combo === "dome") {
        note.move = "solo";
      }
      if (!hand.person) {
        const sure = bar.step4 === 4;
        note.plan = sure || chance(seed, 6, note.beat * 4) < rules.bot.accuracy ? "hit" : "miss";
        schedule(note.beat, () => act(hand, bar, note));
        return note;
      }
      schedule(note.beat + windows.late + lag + EPS, () => {
        if (note.state === "upcoming" && bars.includes(bar)) {
          pass(bar, note);
        }
      });
      return note;
    });
  }

  /** A bot character's note comes due. */
  function act(hand: Hand, bar: Bar, note: Note) {
    if (!bars.includes(bar)) {
      return;
    }
    if (note.plan !== "hit" || (note.guarded && !hand.held)) {
      pass(bar, note);
      return;
    }
    if (note.key === "guard") {
      grip(hand, true);
      schedule(note.beat + (note.hold ?? 0), () => grip(hand, false));
    }
    note.grade = "perfect";
    note.offset = 0;
    play(bar, note);
  }

  function continueSpecial(hand: Hand, bar: Bar) {
    const take = takeOf(bar, hand);
    const combo = SPECIAL[hand.seat];
    take.combo = combo;
    take.chosen = true;
    write(hand, bar, barOf(comboFor(combo), (bar.index * BAR - hand.playing!.from) / BAR));
  }

  const ready = (hand: Hand, bar: Bar) =>
    hand.charge >= rules.soloNeed && bars[bar.index + 1]?.step4 < 4 && !(hand === healer && dome);

  /** Whether Heavy would open the earned combo on the next 1 still to be decided. */
  function opensNext(hand: Hand) {
    const next = bars.find(
      (bar) => !takeOf(bar, hand).chosen && bar.index * BAR >= now - rules.windows.late - lag,
    );
    return !next || ready(hand, next);
  }

  function choose(hand: Hand, bar: Bar, combo: ComboId, by: "press" | "default") {
    const take = takeOf(bar, hand);
    const special = combo === SPECIAL[hand.seat];
    take.combo = combo;
    take.chosen = true;
    if (special) {
      const from = bar.index * BAR;
      hand.playing = { from, until: from + comboFor(combo).bars * BAR };
      hand.charge = 0;
    } else {
      hand.last = combo;
    }
    write(hand, bar, barOf(comboFor(combo), 0));
    emit({ type: "combo", bar: bar.index, actor: hand.seat, target: hand.seat, combo, by });
    if (combo === "dome") {
      // Earned already, so it is up from the first bell and waits for the crash.
      dome = { from: now };
      say("healer", "party", { type: "ward", until: phraseAt(now).end });
    }
    if (special) {
      continueSpecial(hand, bars[bar.index + 1]);
    }
    for (const later of bars) {
      if (!takeOf(later, hand).chosen) {
        takeOf(later, hand).combo = hand.last;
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

  const handFor = ({ actor }: Note) =>
    actor === "tank" ? tank : actor === "healer" ? healer : null;

  function pass({ index }: Bar, note: Note) {
    const { actor } = note;
    const person = handFor(note)?.person;
    note.state = "miss";
    emit({ type: "miss", bar: index, actor, target: "boss", ...placeOf(note) });
    if (person) {
      misses++;
      streak = 0;
    }
    sway(-(person ? feel.miss / players.length : feel.hole));
  }

  /** How hard the tank's combo hits, with the archer behind it or not. */
  function force(bar: Bar) {
    const { combo } = bar.tank;
    const boosted = bar.types.archer === "support" && combo !== "defence";
    const own = isHealerCombo(combo) ? "offence" : combo;
    const base = bar.step4 === 4 ? rules.force.solo : rules.force[own];
    return { boosted, value: base * (boosted ? rules.support : 1) };
  }

  /** How hard a character's combo hits. */
  function weight(bar: Bar, hand: Hand) {
    if (hand === tank) {
      return force(bar);
    }
    const { combo } = takeOf(bar, hand);
    const own = bar.step4 === 4 || !isHealerCombo(combo) ? 1 : rules.healer.force[combo];
    return { boosted: false, value: own };
  }

  function play(bar: Bar, note: Note) {
    const { actor, worth } = note;
    const hand = handFor(note);
    note.state = "hit";
    const { boosted, value } = hand ? weight(bar, hand) : { boosted: false, value: 1 };
    const damage = worth * value;
    if (hand?.person) {
      hits++;
      streak++;
    }
    const take = hand && takeOf(bar, hand);
    emit({
      type: "hit",
      bar: bar.index,
      actor,
      target: "boss",
      ...placeOf(note),
      grade: note.grade ?? "good",
      offset: note.offset ?? 0,
      damage,
      mode: MODE_OF[take?.combo ?? bar.tank.combo],
      boosted,
    });
    const own = note.grade === "perfect" ? feel.perfect : feel.good;
    sway(hand?.person ? own / players.length : feel.partner);
    strike(damage);
    if (!hand || !take || bar.step4 === 4) {
      return;
    }
    if (take.combo === "mend") {
      mend(rules.healer.mend / take.notes.length);
    }
    const needs = hand === tank ? rules.bangs : rules.healer.bells;
    if (note.guarded && ++take.bangs <= needs && ++hand.half === needs) {
      hand.half = 0;
      addStack(bar, hand.seat);
    }
    if (take.notes.every(({ state }) => state === "hit")) {
      clean(bar, hand);
    }
  }

  function clean(bar: Bar, hand: Hand) {
    const { combo } = takeOf(bar, hand);
    const damage = shareOf(hand) * weight(bar, hand).value * rules.clean;
    say(hand.seat, "boss", { type: "clean", combo, damage });
    strike(damage);
    // The next dome is only worked towards once the last one has broken.
    const standing = hand === healer && dome !== null;
    if (combo !== SPECIAL[hand.seat] && !standing && hand.charge < rules.soloNeed) {
      hand.charge++;
      if (hand.charge === rules.soloNeed) {
        say(hand.seat, hand.seat, { type: "solo", state: "ready" });
      }
    }
  }

  function lock(note: Note, at: number, hand: Hand, combo: ComboId) {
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
      actor: hand.seat,
      target: "boss",
      ...placeOf(note),
      grade: note.grade ?? "good",
      offset,
      sounds: early > 0 && early <= rules.snapMs ? lands : now,
      lands,
      mode: MODE_OF[combo],
    });
    return lands;
  }

  function grip(hand: Hand, value: boolean) {
    if (hand.held !== value) {
      hand.held = value;
      say(hand.seat, hand.seat, { type: "guard", held: value });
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

  const handOf = (seat: Seat) => hands.find((hand) => hand.seat === seat && hand.person);

  function press(key: Key, beat: number, seat: Seat = players[0]) {
    advance(beat);
    const hand = handOf(seat);
    if (!hand || phase !== "playing" || !Number.isFinite(beat)) {
      return false;
    }
    if (key === "guard") {
      grip(hand, true);
    }
    const { closed } = hand;
    const shut = closed[key] !== null && beat < closed[key] - EPS;
    const here = barAt(beat);
    const around = shut ? [] : bars.slice(Math.max(0, here - 1), here + 2);
    let chosen: { bar: Bar; note?: Note; combo?: ComboId; gap: number } | undefined;
    for (const bar of around) {
      const take = takeOf(bar, hand);
      for (const note of take.notes) {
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
      const combo = OPENINGS[seat].find(
        (id) => comboFor(id).key === key && (id !== SPECIAL[seat] || ready(hand, bar)),
      );
      if (!take.chosen && combo && near(offset) && !(chosen && chosen.gap <= Math.abs(offset))) {
        chosen = { bar, combo, gap: Math.abs(offset) };
      }
    }
    if (!chosen) {
      // Raising the shield is always free, and so is trying the pads during the count-in.
      const until = key === "guard" || beat < -windows.early ? null : beat + rules.closed;
      closed[key] = until ?? closed[key];
      say(seat, seat, { type: "stray", key, until, reason: "wild" });
      if (until !== null) {
        sway(-feel.stray / players.length);
      }
      return false;
    }
    const { bar, combo } = chosen;
    let { note } = chosen;
    if (combo) {
      choose(hand, bar, combo, "press");
      note = takeOf(bar, hand).notes[0];
      note.move = combo === SPECIAL[seat] ? "solo" : "lead";
    }
    const target = note!;
    if (target.guarded && !hand.held) {
      say(seat, seat, { type: "stray", key, until: null, reason: "unguarded" });
      return false;
    }
    const lands = lock(target, beat, hand, takeOf(bar, hand).combo);
    schedule(lands, () => play(bar, target));
    advance(now);
    return true;
  }

  function release(key: Key, beat: number, seat: Seat = players[0]) {
    advance(beat);
    const hand = handOf(seat);
    if (hand && key === "guard" && phase === "playing") {
      grip(hand, false);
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
      ward: ward?.up
        ? { from: ward.from, until: ward.until }
        : dome && start <= now + EPS && end > now
          ? { from: dome.from, until: end }
          : null,
    };
  }

  function viewHand(bar: Bar, hand: Hand): HandBar {
    const { combo, chosen } = takeOf(bar, hand);
    const openings: Array<Opening> = chosen
      ? []
      : OPENINGS[hand.seat].map((id) => ({
          combo: id,
          key: comboFor(id).key,
          ready: id !== SPECIAL[hand.seat] || ready(hand, bar),
        }));
    return { combo, chosen, openings, ghosts: chosen ? [] : barOf(comboFor(combo), 0) };
  }

  function viewBar(bar: Bar): BarView {
    const { index, phrase, step4, parts: band, types } = bar;
    const own = viewHand(bar, tank);
    return {
      index,
      start: index * BAR,
      phrase: phrase.index,
      step4,
      ...own,
      mode: MODE_OF[own.combo],
      notes: bar.tank.notes.map(viewNote),
      parts: {
        archer: band.archer.map(viewNote),
        healer: (bar.healer?.notes ?? band.healer).map(viewNote),
      },
      healer: healer && viewHand(bar, healer),
      types,
    };
  }

  const opened = (hand: Hand) => {
    const open = (key: Key) => {
      const until = hand.closed[key];
      return until !== null && until > now ? until : null;
    };
    return { guard: null, light: open("light"), heavy: open("heavy") };
  };

  const earned = (hand: Hand) => ({
    charge: hand.charge,
    need: rules.soloNeed,
    ready: hand.charge >= rules.soloNeed && opensNext(hand),
  });

  /** Pips the bot tank still means to stop before the coming crash. */
  function claim({ crash }: Phrase) {
    if (tank.person || (crash?.state !== "waiting" && crash?.state !== "winding")) {
      return 0;
    }
    const coming = bars.filter(
      (bar) =>
        bar.index * BAR < crash.beat &&
        bar.index * BAR + BAR > now &&
        bar.tank.combo === "defence" &&
        bar.tank.chosen &&
        bar.tank.bangs < rules.bangs &&
        bar.tank.notes.some((note) => note.guarded && note.state === "upcoming"),
    ).length;
    return Math.min(coming, Math.max(0, crash.size - stacks.length));
  }

  function view(): View {
    const current = Math.min(bars.length - 1, barAt(now));
    const phrase = phraseAt(now);
    const place = phrases.indexOf(phrase);
    const before = phrases[place - 1]?.crash;
    const crash = before && now < before.beat + 1 ? before : phrase.crash;
    const { combo } = bars[current].tank;
    const playing = tank.playing && now < tank.playing.until ? tank.playing : null;
    return {
      beat: now,
      phase: phase === "playing" && now < 0 ? "count" : phase,
      bpm,
      beatMs: 60_000 / bpm,
      kit,
      boss,
      form,
      practice,
      players,
      bar: current,
      combo,
      mode: MODE_OF[combo],
      last: tank.last,
      bars: bars.slice(Math.max(0, current - 1), current + NEXT_BARS + 1).map(viewBar),
      phrase: viewPhrase(phrase),
      next: phrases[place + 1] ? viewPhrase(phrases[place + 1]) : null,
      crash: crash ? viewCrash(crash) : null,
      finish: finale(phrase),
      warded: Boolean(phrase.ward?.up) || dome !== null,
      held: tank.held,
      healer: healer && {
        held: healer.held,
        closed: opened(healer),
        dome: { ...earned(healer), up: dome !== null },
        spare: healer.half > 0,
      },
      claim: claim(phrase),
      stacks: {
        now: stacks.length,
        max: rules.stacks.max,
        left: stacks.map(({ until }) => until - current),
        by: stacks.map(({ by }) => by),
        spare: tank.half > 0,
      },
      solo: { ...earned(tank), playing },
      closed: opened(tank),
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
  // The bot tank's first choices are on show from the count-in.
  advance(now);
  return { advance, press, release, view, events };
}
