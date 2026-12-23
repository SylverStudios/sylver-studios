import type {
  BarView,
  BossId,
  CallView,
  CoreEvent,
  Density,
  Grade,
  Key,
  KitCharts,
  KitId,
  Mode,
  Move,
  NoteView,
  Stance,
  View,
} from "./contract.ts";
import { BOSSES, CALLS } from "./data/bosses.ts";
import type { Boss, Call } from "./data/bosses.ts";
import { CHARTS } from "./data/charts.ts";
import { RULES } from "./data/rules.ts";
import type { Rules } from "./data/rules.ts";

export const BAR = 4;
const EPS = 1e-9;
const NEXT_BARS = 3;
const TIERS = [0, 1, 2, 3] as const;

export interface RunOptions {
  kit?: KitId;
  boss?: BossId;
  bpm?: number;
  seed?: number;
  density?: Density;
  practice?: boolean;
  rules?: Rules;
  charts?: Record<KitId, KitCharts>;
  bosses?: Record<BossId, Boss>;
  calls?: Record<string, Call>;
}

interface Note {
  id: number;
  bar: number;
  step: number;
  beat: number;
  key: Key;
  accent: number;
  state: NoteView["state"];
  move: Move;
  grade: Grade | null;
  offset: number | null;
}

interface Bar {
  index: number;
  call: Call | null;
  notes: Array<Note>;
  mode: Mode | null;
  bonus: number;
  landed: boolean;
  broken: boolean;
}

/** An event before the run stamps its place in the order. */
type Loose<E> = E extends unknown ? Omit<E, "seq" | "beat"> : never;

export interface Run {
  /** Play time forward to a beat. Earlier beats are ignored. */
  advance(beat: number): void;
  /** Judge a key at a beat. False when no note accepts it. */
  press(key: Key, beat: number): boolean;
  view(): View;
  events: ReadonlyArray<CoreEvent>;
}

export const flip = (stance: Stance): Stance => (stance === "attack" ? "brace" : "attack");

function songCalls(boss: Boss, seed: number, bars: number) {
  let state = seed >>> 0;
  const order = [...boss.opener];
  while (order.length < bars) {
    const verse = [...boss.verse];
    for (let i = verse.length - 1; i > 0; i--) {
      state = (Math.imul(1_664_525, state) + 1_013_904_223) >>> 0;
      const other = Math.floor((state / 4_294_967_296) * (i + 1));
      [verse[i], verse[other]] = [verse[other], verse[i]];
    }
    order.push(...verse);
  }
  return order.slice(0, bars);
}

export function createRun({
  kit = "shield",
  boss = "gate",
  bpm = 80,
  seed = 42,
  density = 2,
  practice = false,
  rules = RULES,
  charts = CHARTS,
  bosses = BOSSES,
  calls = CALLS,
}: RunOptions = {}): Run {
  const { windows } = rules;
  const enemy = bosses[boss];
  const song = practice ? [] : songCalls(enemy, seed, rules.setBars);
  const events: Array<CoreEvent> = [];
  const bars: Array<Bar> = [];
  const queue: Array<{ at: number; action: () => void }> = [];
  const readyBar = new Map<Move, number>();
  let now = -rules.countIn;
  let phase: "playing" | "won" | "lost" = "playing";
  let hp = rules.hp;
  let bossHp = enemy.hp;
  let stance: Stance = "attack";
  let hits = 0;
  let misses = 0;
  let noteId = 0;
  let level = 0;
  let tier: View["flow"]["tier"] = 0;
  let streak = 0;

  function emit(event: Loose<CoreEvent>) {
    events.push({ seq: events.length, beat: now, ...event });
  }

  function schedule(at: number, action: () => void) {
    const i = queue.findIndex((item) => item.at > at + EPS);
    queue.splice(i < 0 ? queue.length : i, 0, { at, action });
  }

  function finish(result: "won" | "lost", bar: number) {
    phase = result;
    emit(
      result === "won"
        ? { type: "won", bar, actor: "tank", target: "boss" }
        : { type: "lost", bar, actor: "boss", target: "party" },
    );
  }

  function feel(change: number, bar: number) {
    const { tiers, slack } = rules.flow;
    level = Math.max(0, Math.min(1, level + change));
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
      emit({
        type: "flow",
        bar,
        actor: "tank",
        target: "party",
        tier,
        up,
      });
    }
  }

  function notesFor(bar: Bar, mode: Mode) {
    return charts[kit][mode][density].notes.map(({ step, key, accent = 0.8 }) => {
      const note: Note = {
        id: noteId++,
        bar: bar.index,
        step,
        beat: bar.index * BAR + step,
        key,
        accent,
        state: "upcoming",
        move: "strike",
        grade: null,
        offset: null,
      };
      schedule(note.beat + windows.late, () => {
        if (note.state === "upcoming" && bar.notes.includes(note)) {
          note.state = "miss";
          misses++;
          streak = 0;
          emit({
            type: "miss",
            bar: bar.index,
            actor: "tank",
            target: "boss",
            note: note.id,
            step,
            key,
            move: "strike",
          });
          feel(-rules.flow.miss, bar.index);
        }
      });
      return note;
    });
  }

  function scheduleCall(bar: Bar, call: Call) {
    const { index } = bar;
    const lands = index * BAR + call.step;
    const from = { bar: index, actor: call.actor, target: call.target };
    schedule(Math.max(-rules.countIn, lands - call.lead), () =>
      emit({ type: "windup", ...from, call: call.id, lands, answer: call.answer }),
    );
    schedule(lands, () => {
      bar.landed = true;
      bar.bonus = call.bonus ?? bar.bonus;
      hp = Math.min(rules.hp, hp + (call.heal ?? 0));
      emit({
        type: "call",
        ...from,
        call: call.id,
        answer: call.answer,
        bonus: call.bonus ?? 1,
        heal: call.heal ?? 0,
      });
    });
    const base = call.damage;
    if (!base) {
      return;
    }
    schedule(lands + rules.impactDelay + 1e-6, () => {
      if (bar.broken) {
        return;
      }
      const damage = Math.ceil(base * rules.taken[bar.mode ?? stance]);
      hp = Math.max(0, hp - damage);
      emit({ type: "impact", ...from, call: call.id, damage, covered: base - damage });
      if (!hp) {
        finish("lost", index);
      }
    });
  }

  function addBar() {
    const index = bars.length;
    const call = calls[song[index] ?? ""] ?? null;
    const bar: Bar = {
      index,
      call,
      notes: [],
      mode: null,
      bonus: 1,
      landed: false,
      broken: false,
    };
    bars.push(bar);
    schedule(index * BAR, () => {
      bar.mode = stance;
      emit({
        type: "bar",
        bar: index,
        actor: "tank",
        target: "party",
        mode: stance,
        stance,
        call: call?.id ?? null,
      });
    });
    if (call) {
      scheduleCall(bar, call);
    }
    bar.notes = notesFor(bar, "attack");
  }

  const cooled = (move: Move, bar: number) => bar >= (readyBar.get(move) ?? 0);

  /** What each other key would do on this note, if anything. */
  function inserts(bar: Bar, note: Note) {
    const options: Array<{ key: Key; move: Move; to?: Mode }> = [];
    for (const { key, step, move } of rules.inserts) {
      if (step === note.step && cooled(move, bar.index)) {
        const to = move === "switch" ? flip(stance) : move === "fill" ? "fill" : undefined;
        options.push(to ? { key, move, to } : { key, move });
      }
    }
    const cut = bar.call?.interrupt;
    if (cut && cut.step === note.step && cut.key !== note.key && cooled("break", bar.index)) {
      options.push({ key: cut.key, move: "break" });
    }
    return options;
  }

  function resolve(bar: Bar, note: Note) {
    const at = { bar: bar.index, actor: "tank" as const };
    note.state = "hit";
    if (note.move === "switch") {
      stance = flip(stance);
      bar.mode = stance;
      emit({ type: "switch", ...at, target: "tank", stance });
    } else if (note.move === "fill") {
      bar.mode = "fill";
      emit({ type: "fill", ...at, target: "boss" });
    } else if (note.move === "break" && bar.call?.interrupt) {
      bar.broken = true;
      ({ bonus: bar.bonus } = bar.call.interrupt);
      emit({ type: "interrupt", ...at, target: "boss", call: bar.call.id });
    }
    const damage = Math.round(rules.strike * rules.force[bar.mode ?? stance] * bar.bonus);
    hits++;
    streak++;
    if (!practice) {
      bossHp = Math.max(0, bossHp - damage);
    }
    emit({
      type: "hit",
      ...at,
      target: "boss",
      note: note.id,
      step: note.step,
      key: note.key,
      move: note.move,
      grade: note.grade ?? "good",
      offset: note.offset ?? 0,
      damage,
      bonus: bar.bonus,
    });
    feel(note.grade === "perfect" ? rules.flow.perfect : rules.flow.good, bar.index);
    if (!bossHp) {
      finish("won", bar.index);
    }
  }

  function advance(to: number) {
    if (!Number.isFinite(to) || to < now || phase !== "playing") {
      return;
    }
    if (practice) {
      const ends = Math.floor(Math.max(0, to) / BAR) + NEXT_BARS + 1;
      while (bars.length < ends) {
        addBar();
      }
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
    const index = Math.floor(beat / BAR);
    let chosen: { bar: Bar; note: Note; offset: number; move: Move } | undefined;
    for (const bar of [bars[index - 1], bars[index], bars[index + 1]]) {
      for (const note of bar?.notes ?? []) {
        const offset = beat - note.beat;
        if (
          !bar ||
          note.state !== "upcoming" ||
          offset < -windows.early - EPS ||
          offset >= windows.late - EPS
        ) {
          continue;
        }
        const move =
          key === note.key
            ? "strike"
            : inserts(bar, note).find((option) => option.key === key)?.move;
        if (move && (!chosen || Math.abs(offset) < Math.abs(chosen.offset))) {
          chosen = { bar, note, offset, move };
        }
      }
    }
    if (!chosen) {
      emit({
        type: "stray",
        bar: Math.max(0, index),
        actor: "tank",
        target: "tank",
        key,
      });
      return false;
    }
    const { bar, note, offset, move } = chosen;
    const { lateSnaps } = rules;
    const snap =
      offset <= EPS ? 0 : (lateSnaps.find((late) => offset <= late + EPS) ?? lateSnaps.at(-1)!);
    const lands = Math.max(now, note.beat + snap);
    Object.assign(note, {
      state: "locked",
      key,
      move,
      offset,
      grade: Math.abs(offset) <= windows.perfect ? "perfect" : "good",
    });
    if (move === "fill") {
      bar.notes = [note, ...notesFor(bar, "fill").slice(1)];
    }
    const wait =
      move === "break"
        ? (bar.call?.interrupt?.cooldown ?? 0)
        : (rules.inserts.find((insert) => insert.move === move)?.cooldown ?? 0);
    if (wait) {
      readyBar.set(move, bar.index + wait);
    }
    emit({
      type: "armed",
      bar: bar.index,
      actor: "tank",
      target: "boss",
      note: note.id,
      step: note.step,
      key,
      move,
      grade: note.grade ?? "good",
      offset,
      sounds: Math.max(now, note.beat),
      lands,
    });
    schedule(lands, () => resolve(bar, note));
    advance(now);
    return true;
  }

  function viewCall({ index, call, landed, broken }: Bar): CallView | null {
    if (!call) {
      return null;
    }
    const beat = index * BAR + call.step;
    const from = beat - call.lead;
    return {
      id: call.id,
      bar: index,
      actor: call.actor,
      target: call.target,
      answer: call.answer,
      from,
      beat,
      progress: Math.max(0, Math.min(1, (now - from) / call.lead)),
      state: broken ? "broken" : landed ? "landed" : now >= from - EPS ? "winding" : "waiting",
    };
  }

  function view(): View {
    const current = Math.max(0, Math.min(bars.length - 1, Math.floor((now + EPS) / BAR)));
    const shown: Array<BarView> = [];
    let projected = stance;
    for (const bar of bars.slice(Math.max(0, current - 1), current + NEXT_BARS + 1)) {
      const one = bar.notes[0];
      let mode: Mode = bar.mode ?? projected;
      if (one?.state === "locked" && one.move === "switch") {
        projected = flip(stance);
        mode = projected;
      } else if (one?.move === "fill") {
        mode = "fill";
      }
      shown.push({
        index: bar.index,
        start: bar.index * BAR,
        mode,
        call: viewCall(bar),
        bonus: bar.bonus,
        notes: bar.notes.map((note) => {
          const offset = now - note.beat;
          const open =
            phase === "playing" && offset >= -windows.early - EPS && offset < windows.late - EPS;
          return {
            ...note,
            hand: note.key === "q" || note.key === "e" ? "left" : "right",
            options:
              note.state === "upcoming"
                ? inserts(bar, note).map((option) => ({ ...option, ready: open }))
                : [],
          };
        }),
      });
    }
    const threat =
      shown
        .map(({ call }) => call)
        .find(
          (call) =>
            call?.actor === "boss" && call.state !== "waiting" && now <= call.beat + 0.5 + EPS,
        ) ?? null;
    const readiness = (move: Move) => ({
      ready: cooled(move, current),
      readyBar: readyBar.get(move) ?? 0,
    });
    return {
      beat: now,
      phase: phase === "playing" && now < 0 ? "count" : phase,
      bpm,
      beatMs: 60_000 / bpm,
      kit,
      boss,
      density,
      practice,
      bar: current,
      mode: shown.find(({ index }) => index === current)?.mode ?? stance,
      stance,
      bars: shown,
      threat,
      hp: { now: hp, max: rules.hp },
      bossHp: { now: bossHp, max: enemy.hp },
      fill: readiness("fill"),
      interrupt: readiness("break"),
      flow: { level, tier, streak, solo: "none" },
      hits,
      misses,
    };
  }

  const opening = practice ? NEXT_BARS + 1 : rules.setBars;
  while (bars.length < opening) {
    addBar();
  }
  if (!practice) {
    schedule(rules.setBars * BAR, () => finish("lost", rules.setBars - 1));
  }

  return { advance, press, view, events };
}
