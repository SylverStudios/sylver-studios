export const roles = [
  {
    id: "tank",
    name: "Tank",
    cycle: 2.15,
    accent: 0.8,
    phrase: [0, 1, 1, 0],
    hp: 136,
    reserve: 10.2,
    keys: ["Q", "W"],
    moves: ["brace", "interrupt"],
  },
  {
    id: "support",
    name: "Support",
    cycle: 2.65,
    accent: 1.94,
    phrase: [1, 0, 1, 1],
    hp: 108,
    reserve: 8.4,
    keys: ["F", "G"],
    moves: ["repair", "amplify"],
  },
  {
    id: "striker",
    name: "Striker",
    cycle: 2,
    accent: 1.25,
    phrase: [0, 1, 0, 1],
    hp: 108,
    reserve: 5.8,
    keys: ["O", "P"],
    moves: ["burst", "evade"],
  },
];
export const waves = [
  { id: "scout", hp: 190, first: 5, interval: 10.6, pulse: 3 },
  { id: "boss", hp: 1250, first: 1.65, pulse: 2.65 },
];
export const BEAT = 0.5,
  SUB = BEAT / 2,
  S_FLOW = 61,
  STEP = 1 / 60;
export const bossPattern = ["rally", "focus", "cast"];
export const bossWindows = { rally: 4.2, focus: 3.5, cast: 3 };
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const roleIds = roles.map((r) => r.id);
export const isLive = (g) => !g.result && !g.interlude;
export function laneStatus(g, i) {
  const l = g.lanes[i];
  if (l.recovery?.until > g.t) {
    const { start, until } = l.recovery;
    return [l.recovery.kind, clamp((until - g.t) / (until - start), 0, 1)];
  }
  if (!l.wind) {
    return ["ready", 0];
  }
  const { start, end, open, close } = l.wind;
  return [
    g.t >= open && g.t <= close ? "release" : "wind",
    clamp((g.t - start) / (end - start), 0, 1),
  ];
}
const freshLane = (r, i, now) => ({
  hp: r.hp,
  wind: null,
  phrase: 0,
  utility: 0,
  guard: 0,
  lastAction: now,
  recovery: null,
  lastRelease: null,
  lastHit: null,
  botAt: now + 0.7 + i * 0.3,
});
export function createEncounter({ humans = 1, seed = 421 } = {}) {
  let seq = 0,
    rng = seed >>> 0;
  const random = () => (rng = (rng * 1_664_525 + 1_013_904_223) >>> 0) / 4_294_967_296;
  const events = [];
  const wave = () => waves[g.phase];
  const hpSum = () => g.lanes.reduce((sum, l) => sum + l.hp, 0);
  const emit = (type, source, targets, payload) =>
    events.push({ seq: ++seq, type, t: g.t, source, targets: [...targets], ...payload });
  const signal = (id, ...payload) => {
    g.signal = [id, ...payload];
  };
  let crewEngaged = false;
  const g = {
    t: 0,
    phase: 0,
    started: 0,
    hp: waves[0].hp,
    nextCast: waves[0].first,
    nextPulse: waves[0].pulse,
    cast: 0,
    warned: false,
    relay: 0,
    relayUntil: 0,
    botWait: 0,
    interlude: 0,
    result: null,
    flow: 20,
    flowTotal: 0,
    flowTime: 0,
    signal: ["ready"],
    hits: 0,
    interrupts: 0,
    chains: 0,
    drillChains: 0,
    timed: 0,
    basics: 0,
    bossIndex: 0,
    bossNext: 0,
    special: null,
    specialResult: null,
    rallies: 0,
    redirects: 0,
    lanes: roles.map((r, i) => freshLane(r, i, 0)),
  };
  function wind(i) {
    const l = g.lanes[i],
      r = roles[i],
      off = r.phrase[l.phrase++ % r.phrase.length],
      offset = off * SUB;
    const target = g.t + r.accent;
    const grid = Math.round((target - offset) / BEAT) * BEAT + offset;
    const end = g.t + r.cycle,
      open = Math.max(g.t + 0.45, grid - 0.21);
    l.recovery = null;
    l.wind = {
      off,
      start: g.t,
      end,
      open,
      close: Math.min(end - 0.15, Math.max(open + 0.3, grid + 0.21)),
    };
    emit("windup", r.id, [r.id], { end: l.wind.end });
  }
  function damage(amount) {
    const boost = 1 + g.flow * 0.0018;
    const hit = Math.round(amount * boost);
    g.hp = Math.max(0, g.hp - hit);
    return hit;
  }
  function hurt(i, amount) {
    const l = g.lanes[i];
    const hit = Math.min(l.hp, Math.round(amount * (l.guard > g.t ? 0.45 : 1)));
    if (!hit) {
      return 0;
    }
    l.hp -= hit;
    emit("hit", wave().id, [roles[i].id], { damage: hit });
    l.lastHit = { t: g.t, damage: l.lastHit?.t === g.t ? l.lastHit.damage + hit : hit };
    if (l.guard > g.t) {
      contribute(i, i === 0 ? 4 : 6);
    }
    return hit;
  }
  function contribute(i, points) {
    g.lanes[i].lastAction = g.t;
    g.flow = Math.min(100, g.flow + points);
  }
  function respond(kind, i) {
    const event = g.special;
    if (
      !Number.isInteger(i) ||
      i < 0 ||
      i >= humans ||
      !isLive(g) ||
      event?.kind !== kind ||
      g.t >= event.until
    ) {
      return false;
    }
    if (kind === "rally") {
      return checkIn(i);
    }
    if (kind !== "focus" || i !== 0 || event.target === 0) {
      return false;
    }
    event.target = 0;
    signal("taunt", event.original);
    emit("taunt", "tank", ["boss", "tank"], {
      original: roleIds[event.original],
      until: event.until,
    });
    return true;
  }
  function checkIn(i) {
    const event = g.special;
    if (event.checked[i]) {
      return false;
    }
    event.checked[i] = true;
    g.lanes[i].lastAction = g.t;
    emit("rally-check", roleIds[i], [roleIds[i]], { seat: i });
    if (event.checked.every(Boolean)) {
      resolveSpecial();
    }
    return true;
  }
  function resolveSpecial() {
    const event = g.special;
    g.special = null;
    g.bossNext = g.t + 1.35;
    if (event.kind === "rally") {
      const count = event.checked.filter(Boolean).length;
      const heal = [0, 4, 8, 18][count],
        flow = [0, 5, 10, 22][count];
      g.lanes.forEach((l, i) => (l.hp = Math.min(roles[i].hp, l.hp + heal)));
      g.flow = Math.min(100, g.flow + flow);
      if (count === 3) {
        g.rallies++;
      }
      g.specialResult = { kind: event.kind, checked: event.checked, count, heal, flow };
      signal("rally-result", count, heal, flow);
      emit("rally-result", null, count ? roleIds : [], { count, heal, flow });
    } else {
      const redirected = event.target !== event.original;
      const damage = hurt(event.target, event.target === 0 ? 34 : 48);
      if (redirected) {
        g.redirects++;
        contribute(0, 7);
      }
      g.specialResult = { kind: event.kind, target: event.target, redirected, damage };
      signal("focus-result", event.target, redirected, damage);
      emit("focus-result", "boss", [roleIds[event.target]], { redirected, damage });
    }
    if (bossPattern[g.bossIndex % bossPattern.length] === "cast") {
      g.nextCast = g.bossNext;
    }
  }
  function openCast() {
    g.cast = g.t + bossWindows.cast;
    g.nextCast = g.phase === 0 ? g.t + wave().interval : Infinity;
    g.warned = false;
    g.specialResult = null;
    signal("casting");
    emit("cast", wave().id, roleIds, { until: g.cast });
  }
  function bossTurn() {
    if (g.special) {
      if (g.t >= g.special.until) {
        resolveSpecial();
      } else if (g.special.kind === "rally") {
        for (let i = humans; i < roles.length && g.special; i++) {
          if (g.t >= g.special.botAt[i]) {
            checkIn(i);
          }
        }
      }
      return;
    }
    if (g.cast || g.relay || g.t < g.bossNext) {
      return;
    }
    const kind = bossPattern[g.bossIndex % bossPattern.length];
    const round = Math.floor(g.bossIndex++ / bossPattern.length);
    if (kind === "cast") {
      openCast();
      g.bossNext = g.cast + 1.6;
      return;
    }
    g.specialResult = null;
    const until = g.t + bossWindows[kind];
    if (kind === "rally") {
      g.special = {
        kind,
        until,
        checked: [false, false, false],
        botAt: roles.map((_, i) =>
          i < humans ? null : g.t + 0.65 + (i - humans) * 0.6 + random() * 0.34,
        ),
      };
      signal("rally");
      emit("rally", "boss", roleIds, { until });
    } else {
      const target = (round + 1) % roles.length;
      g.special = { kind, until, target, original: target };
      g.nextCast = until + 1.35;
      signal("focus", target);
      emit("focus", "boss", [roleIds[target]], { until });
    }
    g.nextPulse = Math.max(g.nextPulse, until + 0.75);
  }
  function act(i, move, bot = false) {
    if (
      !isLive(g) ||
      !Number.isInteger(i) ||
      i < (bot ? humans : 0) ||
      i >= (bot ? roles.length : humans) ||
      (move !== 0 && move !== 1)
    ) {
      return false;
    }
    const l = g.lanes[i];
    if (move === 1) {
      if (g.t < l.utility) {
        return false;
      }
      if (!bot) {
        crewEngaged = true;
      }
      if (i === 0 && l.wind) {
        const timed = laneStatus(g, i)[0] === "release";
        cutWind(i, "cut");
        if (timed) {
          resolve(i, false, true);
        }
      }
      resolve(i, true);
      if (g.hp <= 0) {
        clearWave();
      }
      return true;
    }
    const [state] = laneStatus(g, i);
    if (!bot && state === "release") {
      land(i, true);
      return true;
    }
    if (!bot && state === "wind") {
      cutWind(i, "whiff");
      emit("whiff", roles[i].id, [roles[i].id], { until: l.recovery.until });
      return true;
    }
    if (state !== "ready") {
      return false;
    }
    if (!bot) {
      crewEngaged = true;
    }
    wind(i);
    return true;
  }
  function cutWind(i, kind) {
    const l = g.lanes[i];
    l.recovery = { kind, start: g.t, until: l.wind.end };
    l.wind = null;
  }
  function land(i, timed = false) {
    resolve(i, false, timed);
    if (g.hp <= 0) {
      clearWave();
    }
  }
  function resolve(i, isUtility, timed = false) {
    const l = g.lanes[i],
      r = roles[i];
    if (isUtility) {
      l.utility = g.t + r.reserve;
    } else {
      l.wind = null;
      l.botAt = g.t + (i === 1 ? 0.6 : 0.9);
      l.lastRelease = { t: g.t, timed };
      g.basics++;
    }
    if (timed) {
      g.timed++;
      contribute(i, 3);
      emit("release", r.id, [r.id]);
    }

    if (i === 0 && !isUtility) {
      l.guard = g.t + 3;
      const hit = damage(timed ? 11 : 15);
      contribute(i, 2);
      emit("brace", r.id, [r.id, wave().id], { damage: hit });
    } else if (i === 0 && isUtility) {
      if (g.cast) {
        g.cast = 0;
        g.relay = 1;
        g.relayUntil = g.t + 3.9;
        g.botWait = g.t + 0.48;
        if (g.phase === 1) {
          g.interrupts++;
        }
        damage(11);
        contribute(i, 11);
        signal("interrupt");
        emit("interrupt", r.id, [wave().id], { until: g.relayUntil });
      } else {
        l.guard = Math.max(l.guard, g.t + 1.65);
        damage(10);
        contribute(i, 1);
        signal("spent");
        emit("interrupt-spent", r.id, [r.id, wave().id]);
      }
    } else if (i === 1 && !isUtility) {
      const before = hpSum();
      const target = g.lanes.reduce(
        (worst, ally, j) =>
          roles[j].hp - ally.hp > roles[worst].hp - g.lanes[worst].hp ? j : worst,
        0,
      );
      g.lanes.forEach(
        (ally, j) =>
          (ally.hp = Math.min(roles[j].hp, ally.hp + (j === target ? (timed ? 31 : 25) : 11))),
      );
      const hit = damage(6);
      if (hpSum() - before >= 9) {
        contribute(i, 6);
      }
      emit("repair", r.id, [roles[target].id, ...roleIds.filter((id) => id !== roles[target].id)], {
        damage: hit,
        heal: hpSum() - before,
      });
    } else if (i === 1) {
      if (g.relay === 1) {
        g.relay = 2;
        g.relayUntil = g.t + 3.25;
        g.botWait = g.t + 0.48;
        contribute(i, 13);
        signal("amplify");
        emit("amplify", r.id, [wave().id], { until: g.relayUntil });
      } else {
        g.lanes.forEach((ally, j) => (ally.hp = Math.min(roles[j].hp, ally.hp + 8)));
        contribute(i, 1);
        signal("no-opening");
        emit("amplify-spent", r.id, roleIds);
      }
    } else if (isUtility) {
      l.guard = g.t + 3.4;
      emit("evade", r.id, [r.id]);
    } else if (g.relay === 2) {
      const hit = damage((g.phase === 0 ? 69 : 118) + (timed ? 5 : 0));
      contribute(i, 32);
      g.relay = 3;
      g.relayUntil = g.t + 2;
      if (g.phase === 0) {
        g.drillChains++;
      } else {
        g.chains++;
      }
      signal("burst", hit);
      emit("burst", r.id, [wave().id], { damage: hit });
    } else {
      const hit = damage(timed ? 21 : 20);
      contribute(i, 4);
      emit("strike", r.id, [wave().id], { damage: hit });
    }
  }

  function clearWave() {
    g.cast = 0;
    g.lanes.forEach((l) => (l.wind = null));
    if (g.phase === 0) {
      g.interlude = g.t + 2.2;
      signal(g.drillChains ? "drill-relay" : "drill-clear");
      emit("drill-clear", wave().id, [], { until: g.interlude });
    } else {
      finish(true);
    }
  }
  function startBoss() {
    g.phase = 1;
    g.started = g.t;
    g.hp = wave().hp;
    g.interlude = 0;
    g.relay = 0;
    g.relayUntil = 0;
    g.bossNext = g.t + wave().first;
    g.nextCast = Infinity;
    g.nextPulse = g.t + 0.95;
    g.flow = 20;
    g.lanes = roles.map((r, i) => freshLane(r, i, g.t));
    signal("boss");
    emit("boss", wave().id, roleIds);
  }
  function averageFlow() {
    return g.flowTime ? Math.round(g.flowTotal / g.flowTime) : 0;
  }
  function finish(won, reason = null) {
    const flow = averageFlow();
    const grade = !won
      ? "—"
      : g.chains >= 2 && g.hits <= 1 && flow >= S_FLOW
        ? "S"
        : g.chains >= 1 && g.hits <= 2
          ? "A"
          : g.hits <= 2
            ? "B"
            : "C";
    g.result = { won, grade, reason, flow };
    emit(won ? "victory" : "defeat", null, []);
  }

  function wantsReserve() {
    return Boolean(
      g.cast || g.relay === 1 || g.relay === 2 || (g.nextCast - g.t < 4.1 && g.nextCast > g.t),
    );
  }
  function bots() {
    if (!crewEngaged) {
      return;
    }
    if (humans === 1 && g.relay === 1 && g.t >= g.botWait) {
      act(1, 1, true);
    }
    if (humans < 3 && !g.lanes[2].wind && g.relay === 2 && g.t >= g.botWait) {
      act(2, 0, true);
    }
    if (
      humans === 1 &&
      !g.lanes[1].wind &&
      g.t >= g.lanes[1].botAt &&
      (!wantsReserve() || hpSum() < 248)
    ) {
      act(1, 0, true);
    }
    if (humans < 3 && !g.lanes[2].wind && g.t >= g.lanes[2].botAt && !wantsReserve()) {
      act(2, 0, true);
    }
    if (humans < 3 && g.cast && g.cast - g.t < 0.75 && g.lanes[0].utility >= g.cast) {
      act(2, 1, true);
    }
  }
  function tick(dt) {
    if (g.result) {
      return;
    }
    g.t += dt;
    if (g.interlude) {
      if (g.t >= g.interlude) {
        startBoss();
      }
      return;
    }
    const tired = g.lanes.filter((l) => g.t - l.lastAction > 7.5).length;
    g.flow = clamp(g.flow - dt * (3.6 + tired * 2.9), 0, 100);
    if (g.phase === 1) {
      g.flowTotal += g.flow * dt;
      g.flowTime += dt;
    }
    if (g.relay && g.t >= g.relayUntil) {
      if (g.relay !== 3) {
        signal(g.relay === 1 ? "expired-support" : "expired-striker");
      }
      g.relay = 0;
    }
    if (g.phase === 1) {
      bossTurn();
    } else if (g.t >= g.nextCast) {
      openCast();
    }
    if (g.cast && g.cast - g.t < 0.9 && !g.warned) {
      g.warned = true;
      emit("cast-warning", wave().id, roleIds, { until: g.cast });
    }
    if (g.cast && g.t >= g.cast) {
      g.cast = 0;
      if (g.phase === 1) {
        g.hits++;
      }
      g.lanes.forEach((_, i) => hurt(i, g.phase === 0 ? 22 : 51));
      signal("impact");
      emit("impact", wave().id, roleIds);
    }
    if (g.t >= g.nextPulse) {
      g.nextPulse = g.t + wave().pulse;
      hurt(0, g.phase === 0 ? 8 : 13);
      hurt(1, g.phase === 0 ? 2 : 4);
      hurt(2, g.phase === 0 ? 2 : 4);
      emit("pulse", wave().id, roleIds);
    }
    const fallen = g.lanes.findIndex((l) => l.hp <= 0);
    if (fallen !== -1) {
      finish(false, { type: "fallen", target: roles[fallen].id });
      return;
    }
    if (g.phase === 1 && g.t - g.started >= 82) {
      finish(false, { type: "timeout" });
      return;
    }
    for (let i = 0; i < roles.length && isLive(g); i++) {
      if (g.lanes[i].wind && g.t >= g.lanes[i].wind.end) {
        land(i);
      }
    }
    if (isLive(g)) {
      bots();
    }
  }

  return {
    tick,
    act,
    respond,
    snapshot: () => structuredClone({ ...g, humans }),
    drain: () => events.splice(0),
  };
}
