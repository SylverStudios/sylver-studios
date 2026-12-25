export const BEAT_MS = 60_000 / 116;
export const EARLY_MS = 185;
export const LATE_MS = 180;
export const PERFECT_MS = 70;
const LATE_GRID = BEAT_MS / 4;
const LATE_TAIL = (BEAT_MS * 3) / 8;
export const ROLES = {
  tank: { name: "Tank", keys: ["q", "w"], color: "#f3b75e" },
  healer: { name: "Healer", keys: ["f", "g"], color: "#89e9bb" },
  archer: { name: "Archer", keys: ["o", "p"], color: "#d4a7ff" },
};
export const BOSSES = {
  gate: { name: "The Bellwether", title: "I · THE SUNKEN BELL", hp: 590 },
  moth: { name: "The Velvet Moth", title: "II · THE MIRROR SHAFT", hp: 595 },
};
const IDS = Object.keys(ROLES);
const KEYS = Object.fromEntries(IDS.flatMap((id) => ROLES[id].keys.map((key) => [key, id])));
const MAX_ROUNDS = 22;
const EPS = 1e-7;
const REFOCUS_MS = 350;
const GUESS_RESET = BEAT_MS * 1.25;
const OPENING = [2, 4, 5, "tank"];
const CHARTS = {
  gate: [
    [2, 3.5, 4.75, "tank"],
    [2.5, 3.5, 5, "healer"],
    [2, 3, 4.5, "tank"],
    [2, 4, 5, "archer"],
    [2.5, 4, 5.25, "tank"],
    [2, 4, 5, "healer"],
  ],
  moth: [
    [2.5, 3.5, 4.75],
    [3, 4.5, 5.5],
    [2.5, 4, 5.25],
    [2, 3.5, 4.5],
    [2.5, 3.75, 5.5],
    [3, 4, 5],
  ],
};
const MOVEMENTS = [
  { name: "prepare", from: 1, sequence: [0, 0, 1] },
  { name: "answer", from: 4, sequence: [2, 1, 3, 0, 4] },
  { name: "coda", from: 9, sequence: [5, 3, 2, 4, 1, 3] },
];

export function createFight(options = {}) {
  const seed = Number.isInteger(options.seed) ? options.seed >>> 0 : 42;
  let random = seed;
  function roll() {
    random = (Math.imul(1_664_525, random) + 1_013_904_223) >>> 0;
    return random / 4_294_967_296;
  }

  const humanCount = [1, 2, 3].includes(options.humans) ? options.humans : 1;
  const lead = humanCount < 3 && IDS.includes(options.role) ? options.role : "tank";
  const team = [lead, ...IDS.filter((id) => id !== lead)];
  const boss = Object.hasOwn(BOSSES, options.boss) ? options.boss : "gate";
  const weapon = options.weapon === "bright" ? "bright" : "steady";
  const players = Object.fromEntries(
    IDS.map((id) => [
      id,
      {
        id,
        human: team.indexOf(id) < humanCount,
        slot: team.indexOf(id) < humanCount ? team.indexOf(id) + 1 : null,
        weapon,
        hits: 0,
        misses: 0,
        perfects: 0,
        action: null,
      },
    ]),
  );
  const cadence = Object.fromEntries(
    IDS.map((id) => [id, { last: -Infinity, slips: [], guesses: [], holdMs: 0 }]),
  );
  const expired = {};
  const events = [];
  const queue = [];
  const cues = new Map();
  let serial = 0;
  let ms = 0;
  let phase = "playing";
  let hp = 100;
  let bossHp = BOSSES[boss].hp;
  let chain = 0;
  let bestChain = 0;
  let round = 0;
  let roundBeat = 4;
  let chart = OPENING;
  let streak = 0;
  let phrasePerfect = false;
  let fillPlan = null;

  function movement() {
    return MOVEMENTS[round < 4 ? 0 : round < 9 ? 1 : 2];
  }

  function event(type, fields = {}) {
    const item = { ms, type, ...fields };
    events.push(item);
    return item;
  }

  function schedule(at, action) {
    const item = { at, action };
    const index = queue.findIndex((next) => next.at > at);
    if (index === -1) {
      queue.push(item);
    } else {
      queue.splice(index, 0, item);
    }
  }

  function finish(verdict) {
    phase = verdict;
    cues.clear();
    queue.length = 0;
    event(verdict === "won" ? "win" : "loss", { hp, bossHp, round });
  }

  function shiftHealth(teamDelta, bossDamage) {
    hp = Math.max(0, Math.min(100, hp + teamDelta));
    bossHp = Math.max(0, bossHp - bossDamage);
  }

  function addCue(kind, actor, target, beat, context = {}) {
    const id = ++serial;
    const key = ROLES[actor].keys[kind === "weapon" || kind === "echo" ? 0 : 1];
    const dueMs = beat * BEAT_MS;
    const cue = {
      id,
      kind,
      actor,
      target,
      key,
      dueMs,
      bornMs: ms,
      human: players[actor].human,
      armed: false,
      grade: null,
      resolveMs: null,
      offsetMs: null,
      linked: Boolean(context.linked),
      optional: kind === "weapon",
      fillIndex: context.fillIndex ?? 0,
      fillTotal: context.fillTotal ?? 0,
    };
    cues.set(id, cue);
    event("cue", {
      id,
      actor,
      target,
      key,
      kind,
      dueMs,
      human: cue.human,
      linked: cue.linked,
      fillIndex: cue.fillIndex,
      fillTotal: cue.fillTotal,
    });
    schedule(dueMs + LATE_MS, () => {
      if (cues.has(id) && !cue.armed) {
        resolve(cue, false);
      }
    });
    const trainingRescue =
      kind === "guard" && (round === 5 || round === 11) && humanCount === 1 && lead === "healer";
    if (!cue.human && !trainingRescue) {
      const offset = 28 + roll() * 32;
      schedule(dueMs - offset, () => judge(key, true));
    }
  }

  function nextRound() {
    if (++round > MAX_ROUNDS) {
      event("enemy", { kind: "collapse", target: "party", damage: hp });
      hp = 0;
      finish("lost");
      return;
    }
    chain = 0;
    phrasePerfect = false;
    const { name, from, sequence } = movement();
    chart = round === 1 ? OPENING : CHARTS[boss][sequence[(round - from) % sequence.length]];
    const threatened = chart[3] ?? IDS[Math.floor(roll() * IDS.length)];
    if (round === from) {
      event("movement", { name, round });
    }
    addCue("guard", "tank", threatened, roundBeat);
  }

  function openFill() {
    const { actor, beats, index } = fillPlan;
    addCue("weapon", actor, "boss", beats[index], {
      fillIndex: index + 1,
      fillTotal: beats.length,
    });
  }

  function resolve(cue, success) {
    if (!cues.delete(cue.id)) {
      return;
    }
    const { id, kind, actor, target, key } = cue;
    const player = players[actor];
    const result = {
      id,
      kind,
      actor,
      target,
      key,
      grade: success ? cue.grade : "miss",
      human: cue.human,
      offsetMs: cue.offsetMs,
      dueMs: cue.dueMs,
      linked: cue.linked,
      optional: cue.optional,
    };
    let teamDelta = 0;
    let bossDamage = 0;

    if (success) {
      player.hits++;
      if (cue.grade === "perfect") {
        player.perfects++;
        if (cue.human && !cue.optional) {
          phrasePerfect = true;
        }
      }
      if (kind === "guard") {
        chain = 1;
        bossDamage = 5;
      } else if (kind === "echo") {
        chain = 2;
        teamDelta = 5;
        bossDamage = 6;
      } else if (kind === "heal") {
        teamDelta = 12;
      } else if (kind === "break") {
        chain = cue.linked ? 3 : 0;
        bossDamage = cue.linked ? 22 : 11;
      } else if (weapon === "bright") {
        bossDamage = cue.grade === "perfect" ? 11 : 3;
      } else {
        bossDamage = 7;
      }
      bestChain = Math.max(bestChain, chain);
    } else if (!cue.optional) {
      player.misses++;
      chain = 0;
      const damage =
        round === 1
          ? { guard: 9, echo: 6, heal: 6, break: 8 }
          : { guard: 20, echo: 9, heal: 9, break: 12 };
      teamDelta = -damage[kind];
    }

    player.action = { ms, kind, outcome: success ? "hit" : "miss", target };
    if (!success && cue.human) {
      expired[actor] = cue;
    }
    const initialHp = hp;
    shiftHealth(teamDelta, bossDamage);
    event(success ? "hit" : "miss", { ...result, damage: bossDamage, hpDelta: hp - initialHp });
    if (!success && !cue.optional) {
      event("enemy", {
        id,
        kind,
        actor: "boss",
        target: kind === "break" || kind === "echo" ? actor : target,
        damage: initialHp - hp,
      });
    }
    if (hp <= 0 || bossHp <= 0) {
      finish(hp <= 0 ? "lost" : "won");
      return;
    }

    if (kind === "guard") {
      if (success) {
        addCue("echo", "healer", "boss", roundBeat + chart[0], { linked: true });
      } else {
        addCue("heal", "healer", target, roundBeat + chart[0]);
      }
    } else if (kind === "heal" || kind === "echo") {
      addCue("break", "archer", "boss", roundBeat + chart[1], { linked: chain === 2 });
    } else if (kind === "break") {
      const linked = success && cue.linked;
      streak = linked && phrasePerfect ? streak + 1 : 0;
      if (linked) {
        const rally = streak === 2;
        const actor = team[(round - 1) % humanCount];
        const fillStep = weapon === "bright" ? 0.5 : 0.75;
        const beats = Array.from(
          { length: rally ? 3 : 1 },
          (_, index) => roundBeat + chart[2] + index * fillStep,
        );
        fillPlan = { actor, beats, index: 0 };
        if (rally) {
          event("rally", { actor, weapon, round, count: 3 });
          streak = 0;
        }
        openFill();
      }
      roundBeat += 8;
      const fillTail = fillPlan ? fillPlan.beats.at(-1) * BEAT_MS + LATE_TAIL + 1 : 0;
      schedule(Math.max(ms, fillTail, (roundBeat - 0.85) * BEAT_MS), nextRound);
    } else if (fillPlan && ++fillPlan.index < fillPlan.beats.length) {
      openFill();
    } else {
      fillPlan = null;
    }
  }

  function judge(key, bot = false) {
    if (!Object.hasOwn(KEYS, key) || phase !== "playing") {
      return false;
    }
    const actor = KEYS[key];
    const player = players[actor];
    const actorCues = [...cues.values()].filter((item) => item.actor === actor);
    let cue = actorCues.find((item) => item.key === key) ?? actorCues[0];
    let offset = cue ? ms - cue.dueMs : null;
    let reason =
      player.human === bot
        ? "unassigned"
        : !cue || cue.key !== key
          ? "unmatched"
          : cue.armed
            ? "armed"
            : offset < -EARLY_MS - EPS
              ? "early"
              : offset >= LATE_MS - EPS
                ? "late"
                : null;
    const last = expired[actor];
    if (
      (reason === "unmatched" || reason === "early") &&
      last?.key === key &&
      ms - last.dueMs <= LATE_MS + 110
    ) {
      cue = last;
      offset = ms - last.dueMs;
      reason = "late";
    }
    if (player.human && !bot) {
      const pace = cadence[actor];
      if (pace.holdMs && ms - pace.last >= pace.holdMs) {
        pace.holdMs = 0;
        pace.slips = [];
        pace.guesses = [];
      }
      pace.last = ms;
      if (pace.holdMs) {
        reason = "rushing";
      } else if (reason === "unmatched" || reason === "early") {
        pace.slips = [...pace.slips.filter((time) => ms - time < 700), ms];
        if (reason === "unmatched") {
          pace.guesses = [...pace.guesses.filter((time) => ms - time < BEAT_MS * 3.3), ms];
        }
        if (pace.slips.length >= 3) {
          pace.holdMs = REFOCUS_MS;
          reason = "rushing";
        } else if (reason === "unmatched" && pace.guesses.length >= 3) {
          pace.holdMs = GUESS_RESET;
          reason = "rushing";
        }
      } else if (reason === null) {
        pace.slips = [];
        pace.guesses = [];
      }
    }
    const grade = reason ? null : Math.abs(offset) <= PERFECT_MS + EPS ? "perfect" : "good";
    const resolveMs = reason
      ? null
      : cue.dueMs + (offset <= EPS ? 0 : offset <= LATE_GRID + EPS ? LATE_GRID : LATE_TAIL);
    event("input", {
      key,
      actor,
      target: cue?.target,
      id: cue?.id,
      kind: cue?.kind,
      human: !bot,
      accepted: reason === null,
      reason,
      grade,
      offsetMs: offset,
      resolveMs,
    });
    if (reason) {
      return false;
    }

    cue.armed = true;
    cue.offsetMs = offset;
    cue.grade = grade;
    cue.resolveMs = resolveMs;
    if (cue.resolveMs <= ms + EPS) {
      resolve(cue, true);
    } else {
      schedule(cue.resolveMs, () => resolve(cue, true));
    }
    return true;
  }

  function advance(msFuture) {
    if (!Number.isFinite(msFuture) || msFuture < ms || phase !== "playing") {
      return;
    }
    while (queue.length && queue[0].at <= msFuture + EPS) {
      const item = queue.shift();
      ms = Math.max(ms, item.at);
      item.action();
      if (phase !== "playing") {
        return;
      }
    }
    ms = Math.max(ms, msFuture);
  }

  function signal(cue) {
    if (!cue.human) {
      return "ally";
    }
    if (cue.armed) {
      return "locked";
    }
    const pace = cadence[cue.actor];
    const offset = ms - cue.dueMs;
    const blocked = ms - pace.last < pace.holdMs;
    return !blocked && offset >= -EARLY_MS - EPS && offset < LATE_MS - EPS ? "tap" : "wait";
  }

  function view() {
    return {
      ms,
      beatMs: BEAT_MS,
      phase,
      hp,
      bossHp,
      maxBossHp: BOSSES[boss].hp,
      boss,
      weapon,
      humans: humanCount,
      round,
      movement: movement().name,
      chain,
      bestChain,
      streak,
      players: Object.values(players).map((player) => ({
        ...player,
        action: player.action ? { ...player.action } : null,
      })),
      cues: [...cues.values()].map((cue) => ({ ...cue, signal: signal(cue) })),
    };
  }

  function snapshot() {
    const current = view();
    const observation = current.cues
      .map((cue) => {
        const destination = cue.target === "boss" ? BOSSES[boss].name : ROLES[cue.target].name;
        const detail = cue.human ? `${cue.kind} ${cue.key.toUpperCase()}` : cue.kind;
        const who = cue.human && humanCount === 1 ? "You" : ROLES[cue.actor].name;
        return `${who} · ${detail} at ${destination} · ${cue.signal}`;
      })
      .join(" | ");
    return { ...current, seed, events: events.map((item) => ({ ...item })), observation };
  }

  nextRound();
  return {
    advance,
    press: (key) => typeof key === "string" && judge(key.toLowerCase()),
    view,
    snapshot,
    eventsFrom: (index) => events.slice(index),
  };
}
