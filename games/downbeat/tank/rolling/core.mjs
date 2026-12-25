import { EARLY_MS, LATE_MS, PERFECT_MS, BEAT_MS } from "../../core.mjs";
import { KITS } from "../core.mjs";

export const TEMPOS = [80, 96, 116];
export const SET_LENGTH = 16;
export const FILLS = {
  shield: [
    [0, "r"],
    [1, "w"],
    [2.5, "q"],
    [3, "w"],
  ],
  mace: [
    [0, "r"],
    [1, "w"],
    [1.5, "q"],
    [3, "w"],
    [3.5, "q"],
  ],
};
export const CALLS = {
  rally: { title: "Rally", badge: "BUFF", beat: 1, source: "healer" },
  slam: { title: "Slam", badge: "SLAM", beat: 2, source: "boss" },
  charge: { title: "Charge", badge: "CHARGE", beat: 1, source: "boss" },
  opening: { title: "Opening", badge: "EXPOSED", beat: 3, source: "archer" },
};

const EPS = 1e-7;

export function flip(stance) {
  return stance === "attack" ? "brace" : "attack";
}

export function grid(tempo = 80) {
  const bpm = TEMPOS.includes(tempo) ? tempo : 80;
  const beat = 60_000 / bpm;
  return {
    bpm,
    beat,
    bar: beat * 4,
    early: (EARLY_MS * beat) / BEAT_MS,
    late: (LATE_MS * beat) / BEAT_MS,
    perfect: (PERFECT_MS * beat) / BEAT_MS,
  };
}

function sequence(seed, boss) {
  let state = seed >>> 0;
  const pool =
    boss === "moth"
      ? ["charge", "opening", "slam", "charge", "rally"]
      : ["slam", "charge", "rally", "opening", "slam"];
  const calls = ["rally", "opening"];
  while (calls.length < SET_LENGTH) {
    const verse = [...pool];
    for (let i = verse.length - 1; i > 0; i--) {
      state = (Math.imul(1_664_525, state) + 1_013_904_223) >>> 0;
      const other = Math.floor((state / 4_294_967_296) * (i + 1));
      [verse[i], verse[other]] = [verse[other], verse[i]];
    }
    calls.push(...verse);
  }
  return calls.slice(0, SET_LENGTH);
}

export function rollingRun({
  kit = "shield",
  tempo = 80,
  boss = "gate",
  seed = 42,
  practice = false,
} = {}) {
  const meter = grid(tempo);
  const events = [];
  const bars = [];
  const queue = [];
  const maxBoss = boss === "moth" ? 460 : 480;
  const calls = practice ? [] : sequence(seed, boss);
  let t = -meter.bar;
  let hp = 100;
  let bossHp = maxBoss;
  let phase = "playing";
  let stance = "attack";
  let fillReady = 0;
  let breakReady = 0;
  let hits = 0;
  let misses = 0;

  function emit(type, detail = {}) {
    events.push({ type, at: t, ...detail });
  }

  function schedule(at, action) {
    const i = queue.findIndex((item) => item.at > at + EPS);
    if (i < 0) {
      queue.push({ at, action });
    } else {
      queue.splice(i, 0, { at, action });
    }
  }

  function finish(result) {
    phase = result;
    emit(result);
  }

  function addNote(bar, step, key) {
    const note = {
      step,
      key,
      at: bar.index * meter.bar + step * meter.beat,
      status: "upcoming",
      input: null,
    };
    schedule(note.at + meter.late, () => {
      if (note.status === "upcoming" && bar.notes.includes(note)) {
        note.status = "miss";
        misses++;
        emit("miss", { index: bar.index, step });
      }
    });
    return note;
  }

  function addBar(index) {
    const kind = calls[index];
    const bar = {
      index,
      kind,
      call: CALLS[kind],
      notes: [],
      mode: null,
      bonus: 1,
      landed: false,
      interrupted: false,
    };
    bars.push(bar);
    schedule(index * meter.bar, () => {
      bar.mode = stance;
      emit("bar", { index, mode: stance });
    });
    if (bar.call) {
      const at = index * meter.bar + bar.call.beat * meter.beat;
      schedule(at, () => {
        bar.landed = true;
        emit(kind, { index, step: bar.call.beat });
        if (kind === "rally") {
          bar.bonus = 1.5;
          hp = Math.min(100, hp + 6);
        } else if (kind === "opening") {
          bar.bonus = 1.75;
        }
      });
      if (bar.call.source === "boss") {
        schedule(at + (meter.beat * 3) / 8 + 0.001, () => {
          if (bar.interrupted) {
            return;
          }
          const base = kind === "charge" ? 25 : 32;
          const damage = bar.mode === "brace" ? Math.ceil(base / 4) : base;
          hp = Math.max(0, hp - damage);
          emit("impact", { index, damage, covered: base - damage });
          if (!hp) {
            finish("lost");
          }
        });
      }
    }
    bar.notes = KITS[kit].phrase.map(([step, key]) => addNote(bar, step, key));
  }

  function available(index, move) {
    const bar = bars[index];
    if (!bar) {
      return false;
    }
    if (move === "fill") {
      return index >= fillReady;
    }
    return move === "switch" || (move === "break" && bar.kind === "charge" && index >= breakReady);
  }

  function changePhrase(bar, one) {
    bar.notes = [one, ...FILLS[kit].slice(1).map(([step, key]) => addNote(bar, step, key))];
  }

  function resolve(bar, note) {
    const { key, move, offset } = note.input;
    note.status = "hit";
    if (move === "switch") {
      stance = flip(stance);
      bar.mode = stance;
      emit("switch", { index: bar.index, mode: stance });
    } else if (move === "fill") {
      bar.mode = "fill";
      fillReady = bar.index + 3;
      emit("fill", { index: bar.index });
    } else if (move === "break") {
      bar.interrupted = true;
      bar.bonus = 1.75;
      breakReady = bar.index + 2;
    }
    const force = bar.mode === "fill" ? 3 : bar.mode === "attack" ? 2 : 1;
    const damage = Math.round(6 * force * bar.bonus);
    hits++;
    if (!practice) {
      bossHp = Math.max(0, bossHp - damage);
    }
    emit("hit", {
      index: bar.index,
      step: note.step,
      key,
      move,
      damage,
      exact: Math.abs(offset) <= meter.perfect,
    });
    if (!bossHp) {
      finish("won");
    }
  }

  function advance(to) {
    if (!Number.isFinite(to) || to < t || phase !== "playing") {
      return;
    }
    if (practice) {
      const ends = Math.floor(Math.max(0, to) / meter.bar) + 3;
      while (bars.length < ends) {
        addBar(bars.length);
      }
    }
    while (queue[0]?.at <= to + EPS && phase === "playing") {
      const item = queue.shift();
      t = item.at;
      item.action();
    }
    if (phase === "playing") {
      t = to;
    }
  }

  function press(key, time) {
    advance(time);
    if (phase !== "playing") {
      return false;
    }
    const index = Math.floor(t / meter.bar);
    let chosen;
    for (const bar of [bars[index], bars[index + 1]]) {
      for (const note of bar?.notes ?? []) {
        const offset = t - note.at;
        if (
          note.status !== "upcoming" ||
          offset < -meter.early - EPS ||
          offset >= meter.late - EPS
        ) {
          continue;
        }
        const move =
          key === note.key
            ? "strike"
            : note.step === 0 && key === "e"
              ? "switch"
              : note.step === 0 && key === "r" && available(bar.index, "fill")
                ? "fill"
                : note.step === 1 && key === "q" && available(bar.index, "break")
                  ? "break"
                  : null;
        if (move && (!chosen || Math.abs(offset) < Math.abs(chosen.offset))) {
          chosen = { bar, note, offset, move };
        }
      }
    }
    if (!chosen) {
      return false;
    }
    const { bar, note, offset, move } = chosen;
    const at =
      note.at +
      (offset <= EPS ? 0 : offset <= meter.beat / 4 + EPS ? meter.beat / 4 : (meter.beat * 3) / 8);
    note.status = "locked";
    note.input = { key, move, offset, at };
    if (move === "fill") {
      changePhrase(bar, note);
    }
    schedule(at, () => resolve(bar, note));
    emit("armed", note.input);
    advance(t);
    return true;
  }

  function projectedMode(index) {
    if (bars[index]?.mode === "fill" || bars[index]?.notes[0].input?.move === "fill") {
      return "fill";
    }
    return bars[index]?.notes[0].status === "locked" &&
      bars[index]?.notes[0].input.move === "switch"
      ? flip(stance)
      : (bars[index]?.mode ?? stance);
  }

  for (let i = 0; i < (practice ? 3 : SET_LENGTH); i++) {
    addBar(i);
  }
  if (!practice) {
    schedule(SET_LENGTH * meter.bar, () => finish("lost"));
  }

  function view() {
    const index = Math.max(0, Math.min(bars.length - 1, Math.floor(t / meter.bar)));
    return {
      t,
      index,
      bars,
      meter,
      phase,
      stance,
      fillReady,
      breakReady,
      hp,
      bossHp,
      maxBoss,
      hits,
      misses,
    };
  }

  return { advance, press, view, events, available, projectedMode };
}
