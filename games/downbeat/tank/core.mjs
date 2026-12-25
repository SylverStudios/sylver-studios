import { BEAT_MS, EARLY_MS, LATE_MS, PERFECT_MS } from "../core.mjs";

export const BAR_MS = 4 * BEAT_MS;
export const BAR_LIMIT = 16;
const TAIL = (BEAT_MS * 3) / 8;
const EPS = 1e-7;

export const KITS = {
  shield: {
    name: "Sword & Shield",
    style: "FOUNDRY BACKBEAT",
    hands: { q: ["blade", "Sword", "thump"], w: ["ward", "Shield", "rim"] },
    phrase: [
      [0, "q"],
      [1, "w"],
      [2, "q"],
      [3, "w"],
    ],
  },
  mace: {
    name: "Twin Maces",
    style: "TAIKO STUDY",
    hands: { q: ["left", "Left mace", "low"], w: ["right", "Right mace", "high"] },
    phrase: [
      [0, "q"],
      [1, "w"],
      [1.5, "q"],
      [3, "q"],
      [3.5, "w"],
    ],
  },
};

const CALLS = {
  rally: {
    label: "Rally",
    beat: 1,
    cue: "BUFF ×1.5",
    detail: "Mend +6 and strength",
    actor: "healer",
  },
  slam: {
    label: "Slam",
    beat: 2,
    cue: "HEAVY HIT",
    detail: "Brace cuts damage by 75%",
    actor: "boss",
  },
  charge: {
    label: "Charge",
    beat: 1,
    cue: "CHARGE",
    detail: "Break to stop the hit",
    actor: "boss",
  },
  break: {
    label: "Opening",
    beat: 3,
    cue: "BREAK ×1.75",
    detail: "Archer opens the boss",
    actor: "archer",
  },
};

function callChart(seed, boss) {
  let state = seed >>> 0;
  function roll(n) {
    state = (Math.imul(1_664_525, state) + 1_013_904_223) >>> 0;
    return Math.floor((state / 4_294_967_296) * n);
  }
  const calls = ["rally"];
  while (calls.length < BAR_LIMIT) {
    const verse =
      boss === "moth"
        ? ["charge", "break", "slam", "charge", "rally"]
        : ["slam", "charge", "rally", "break", "slam"];
    for (let i = verse.length - 1; i > 0; i--) {
      const j = roll(i + 1);
      [verse[i], verse[j]] = [verse[j], verse[i]];
    }
    calls.push(...verse);
  }
  return calls.slice(0, BAR_LIMIT);
}

export function createTankRun({ kit = "shield", boss = "gate", seed = 42, practice = false } = {}) {
  const plans = (practice ? ["practice"] : callChart(seed, boss)).map((kind, index) => ({
    index,
    kind,
    call: CALLS[kind],
    stance: null,
    empowered: null,
    landed: false,
    interrupted: false,
    notes: KITS[kit].phrase.map(([beat, key]) => ({
      beat,
      key,
      at: index * BAR_MS + beat * BEAT_MS,
      status: "upcoming",
      accepted: null,
    })),
  }));
  const queue = [];
  const events = [];
  const maxBossHp = boss === "moth" ? 400 : 420;
  let t = -BAR_MS;
  let hp = 100;
  let bossHp = maxBossHp;
  let phase = "playing";
  let nextInterruptBar = 0;
  let hits = 0;
  let misses = 0;
  let guesses = [];
  let holdUntil = -Infinity;

  function emit(type, fields = {}) {
    events.push({ type, at: t, ...fields });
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

  function damageParty(bar) {
    if (bar.interrupted) {
      return;
    }
    const base = bar.kind === "charge" ? 25 : boss === "moth" ? 30 : 32;
    const damage = bar.stance === "brace" ? Math.ceil(base / 4) : base;
    hp = Math.max(0, hp - damage);
    emit("impact", { damage, blocked: base - damage, beat: bar.call.beat, bar: bar.index });
    if (!hp) {
      finish("lost");
    }
  }

  function resolve(bar, note) {
    note.status = "hit";
    const { key, move, offset } = note.accepted;
    if (move === "press" || move === "brace") {
      bar.stance = move;
    }
    if (move === "interrupt") {
      bar.interrupted = true;
      bar.empowered = "break";
      nextInterruptBar = bar.index + 2;
    }
    const base = move === "brace" ? 0 : move === "interrupt" ? 5 : 6;
    const damage = Math.round(
      base *
        (bar.stance === "press" ? 2 : 1) *
        (bar.empowered === "rally" ? 1.5 : bar.empowered === "break" ? 1.75 : 1),
    );
    hits++;
    if (!practice) {
      bossHp = Math.max(0, bossHp - damage);
    }
    emit("hit", {
      key,
      move,
      damage,
      beat: note.beat,
      bar: bar.index,
      grade: Math.abs(offset) <= PERFECT_MS ? "perfect" : "good",
    });
    if (!bossHp) {
      finish("won");
    }
  }

  function scheduleBar(bar) {
    if (bar.call) {
      const at = bar.index * BAR_MS + bar.call.beat * BEAT_MS;
      schedule(at, () => {
        bar.landed = true;
        if (bar.kind === "rally" || bar.kind === "break") {
          bar.empowered = bar.kind;
          if (bar.kind === "rally") {
            hp = Math.min(100, hp + 6);
          }
          emit(bar.kind, { beat: bar.call.beat, bar: bar.index });
        } else {
          emit("threat", { bar: bar.index, beat: bar.call.beat });
        }
      });
      if (bar.call.actor === "boss") {
        schedule(at + TAIL + 0.001, () => damageParty(bar));
      }
    }
    for (const note of bar.notes) {
      schedule(note.at + LATE_MS, () => {
        if (note.status !== "upcoming") {
          return;
        }
        note.status = "miss";
        misses++;
        emit("miss", { beat: note.beat, bar: bar.index });
      });
    }
  }
  plans.forEach(scheduleBar);
  if (!practice) {
    schedule(BAR_LIMIT * BAR_MS, () => finish("lost"));
  }

  function advance(to) {
    if (to < t || phase !== "playing") {
      return;
    }
    while (queue[0]?.at <= to + EPS && phase === "playing") {
      const item = queue.shift();
      t = item.at;
      item.action();
    }
    if (phase === "playing") {
      t = to;
    }
    if (practice) {
      const nextIndex = Math.max(0, Math.floor((t + EARLY_MS) / BAR_MS)) + 1;
      while (plans.at(-1).index < nextIndex) {
        const index = plans.at(-1).index + 1;
        const bar = {
          index,
          kind: "practice",
          stance: null,
          empowered: null,
          notes: KITS[kit].phrase.map(([beat, key]) => ({
            beat,
            key,
            at: index * BAR_MS + beat * BEAT_MS,
            status: "upcoming",
            accepted: null,
          })),
        };
        plans.push(bar);
        scheduleBar(bar);
      }
    }
  }

  function canInterrupt(bar) {
    return bar?.kind === "charge" && bar.index >= nextInterruptBar;
  }

  function moveFor(bar, note, key) {
    if (note.beat === 0) {
      return key === "w" ? "brace" : "press";
    }
    if (note.key === key) {
      return "strike";
    }
    if (key === "q" && note.beat === 1 && canInterrupt(bar)) {
      return "interrupt";
    }
    return null;
  }

  function press(key, at = t) {
    if (key !== "q" && key !== "w") {
      return false;
    }
    advance(at);
    if (phase !== "playing" || t < -EARLY_MS || t < holdUntil) {
      return false;
    }
    const index = Math.floor(t / BAR_MS);
    let target;
    for (const bar of [plans[index], plans[index + 1]]) {
      for (const note of bar?.notes ?? []) {
        const offset = t - note.at;
        if (note.status !== "upcoming" || offset < -EARLY_MS - EPS || offset >= LATE_MS - EPS) {
          continue;
        }
        const move = moveFor(bar, note, key);
        if (move && (!target || Math.abs(offset) < Math.abs(target.offset))) {
          target = { bar, note, offset, move };
        }
      }
    }
    if (!target) {
      guesses = guesses.filter((stamp) => t - stamp < BEAT_MS * 1.25);
      guesses.push(t);
      if (guesses.length >= 3) {
        holdUntil = t + 350;
        guesses = [];
        emit("wait");
      }
      return false;
    }
    guesses = [];
    const { bar, note, offset, move } = target;
    note.status = "locked";
    const sixteenth = BEAT_MS / 4;
    const snap = Math.min(TAIL, Math.ceil(offset / sixteenth) * sixteenth);
    const resolveAt = note.at + (offset <= 0 ? 0 : Math.max(offset, snap));
    note.accepted = { key, move, offset, resolveAt };
    emit("armed", { key, move, resolveAt });
    schedule(resolveAt, () => resolve(bar, note));
    advance(t);
    return true;
  }

  function view() {
    const index = Math.max(0, Math.floor(t / BAR_MS));
    return {
      t,
      phase,
      hp,
      bossHp,
      maxBossHp,
      hits,
      misses,
      bar: plans[Math.min(index, plans.at(-1).index)],
      next: plans[index + 1],
      cooldown: Math.max(0, nextInterruptBar - index),
      hold: t < holdUntil,
    };
  }

  return { advance, press, view, events, canInterrupt };
}
