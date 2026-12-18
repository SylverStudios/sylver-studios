import {
  BAR,
  BEAT,
  CONTACT_WINDOW,
  STEP,
  SUB,
  S_FLOW,
  beatAt,
  bossPattern,
  bossWindows,
  clamp,
  createEncounter,
  isLive,
  laneStatus,
  roleIds,
  roles,
  waves,
} from "./core.js";

const embedded = (id) => JSON.parse(document.getElementById(id).textContent);
const skins = embedded("skins");
const previewFixture = embedded("preview-fixture");

const moveTips = {
  brace: "4 beats · +1 damage each",
  interrupt: "Instant · 10s cooldown",
  repair: "2 late beats · +3 heal each",
  amplify: "Instant · 8s cooldown",
  burst: "2 spaced beats · +2 damage each",
  evade: "Instant · 6s cooldown",
};
const seatShapes = ["square", "triangle", "circle"];
const flashMarks = ["◆", "✚", "▲"];
const RIG_ROT = { tank: [0, -112], support: [0, -38], striker: [0, 0] };
const floorWidth = 700;
const ringRadii = [154, 223, 292];
const stations = [
  { ring: 0, cardinal: 1 },
  { ring: 2, cardinal: 2 },
  { ring: 2, cardinal: 0 },
];
function project(radius, angle) {
  const a = angle - (41 * Math.PI) / 180;
  return [radius * Math.cos(a), radius * Math.sin(a) * 0.53];
}
function floorArc(radius, from, to) {
  return `M${project(radius, from).join(" ")} A${radius} ${radius * 0.53} 0 0 1 ${project(radius, to).join(" ")}`;
}

function rig(role, family) {
  const sci = family === "scifi";
  const metal = sci ? "#9fb7c4" : "#cfc6b8",
    dark = sci ? "#26323c" : "#3a2f2a",
    skinTone = "#e2b892";
  const head = sci
    ? `<rect x="43" y="31" width="14" height="13" rx="4" fill="${metal}"/><rect x="45" y="35" width="10" height="3" rx="1.5" class="glow"/>`
    : `<circle cx="50" cy="38" r="6" fill="${skinTone}"/>`;
  const legs = `<path d="M45 70 L42 84 M55 70 L58 84" stroke="${dark}" stroke-width="5" stroke-linecap="round"/>`;
  if (role === "tank") {
    return `${legs}
    <path d="M39 47 Q50 40 61 47 L58 71 L41 71Z" fill="${metal}" stroke="${dark}"/>
    ${
      sci
        ? `<path d="M41 46 49 44 58 47 58 65 51 71 42 66Z" fill="${dark}"/><path d="m44 52 7-3 4 2v9l-5 4-6-3z" class="tint"/>
           <path d="m42 38 2-7 8-3 6 5-1 10-12 2z" fill="${metal}" stroke="${dark}"/><path d="m42 37 5-3" class="blade" stroke-width="1.7"/>`
        : `<path d="M41 46 Q49 49 57 44 L60 75 Q49 71 39 78Z" class="tint" stroke="${dark}"/><path d="M46 50 Q45 62 43 71M53 50 L55 69" stroke="${dark}" opacity=".6"/>
           <path d="M42 38Q43 26 54 29L59 35 57 43 47 46 41 41Z" fill="${metal}" stroke="${dark}"/><path d="M42 37 50 34 55 33M49 34 53 44" stroke="${dark}" opacity=".7"/>`
    }
    <path d="M41 50 L35 60" stroke="${metal}" stroke-width="5" stroke-linecap="round"/>
    ${sci ? `<path d="M27 53 L33 49 L39 53 V62 L33 66 L27 62Z" class="tint" stroke="${metal}" stroke-width="1.4"/>` : `<path d="M27 52 H40 V62 Q33.5 71 27 62Z" class="tint" stroke="${metal}" stroke-width="1.4"/>`}
    <g class="arm"><path d="M59 50 L67 57" stroke="${metal}" stroke-width="5" stroke-linecap="round"/><circle cx="67.5" cy="57.5" r="2.6" fill="${skinTone}"/>
      <path d="M64.5 54 L71 61" stroke="${dark}" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M68 57 L86 41" class="${sci ? "glow blade" : "blade"}" stroke-width="${sci ? 3.6 : 3}" stroke-linecap="round"/>
      <path class="flash" d="M88 32 L93 38.5 L88 45 L83 38.5Z"/></g>`;
  }
  if (role === "support") {
    return `${legs}
    <path d="M40 48 Q50 43 60 48 L64 76 H36Z" class="tint"/><path d="M47 49 H53 V76 H47Z" fill="${dark}" opacity=".45"/>
    ${sci ? head : `<circle cx="50" cy="39" r="6" fill="${skinTone}"/><path d="M42 41 Q50 23 58 41 L56 45 Q50 33 44 45Z" class="tint" stroke="${dark}" stroke-width=".8"/>`}
    <g class="arm"><path d="M41 51 L33 58" stroke="${sci ? metal : "currentColor"}" stroke-width="4.5" stroke-linecap="round"/><circle cx="32.5" cy="58.5" r="2.4" fill="${skinTone}"/></g>
    <path d="M60 51 L65 60" stroke="${sci ? metal : "currentColor"}" stroke-width="4.5" stroke-linecap="round"/>
    ${sci ? `<path d="M66 82 L66 37 M62.5 37 H69.5" stroke="${metal}" stroke-width="2.6" stroke-linecap="round"/>` : `<path d="M65 83 Q67 60 66 36" stroke="#8a6a46" stroke-width="2.6" fill="none" stroke-linecap="round"/>`}
    <circle cx="65.5" cy="60.5" r="2.4" fill="${skinTone}"/>
    <g class="motes"><circle cx="48" cy="22" r="1.5" class="glow"/><circle cx="83" cy="27" r="1.5" class="glow"/><circle cx="78" cy="44" r="1.3" class="glow"/></g>
    <g class="orb">${sci ? '<path d="M66 23 L72 26.5 V33.5 L66 37 L60 33.5 V26.5Z" class="glow"/>' : '<circle cx="66" cy="30" r="6.5" class="glow"/>'}</g>
    <path class="flash" d="M64 21 H68 V28 H75 V32 H68 V39 H64 V32 H57 V28 H64Z"/>`;
  }
  return `${legs}
    <path d="M41 48 Q50 44 59 48 L58 72 H42Z" class="tint"/><path d="M42 49 L58 66" stroke="${dark}" stroke-width="2"/>
    ${sci ? head : `<circle cx="50" cy="38" r="6" fill="${skinTone}"/><path d="M43 37 Q50 27 57 36 L60 33" stroke="${dark}" stroke-width="3.4" fill="none" stroke-linecap="round"/>`}
    <path d="M40 50 L34 58" stroke="${dark}" stroke-width="4" stroke-linecap="round"/>
    <path d="M58 50 L70 49" stroke="${dark}" stroke-width="4" stroke-linecap="round"/>
    ${sci ? `<path d="M71 26 L77 34 L76 48 L77 62 L71 70" stroke="${metal}" stroke-width="2.8" fill="none" stroke-linejoin="round"/>` : `<path d="M70 26 Q84 48 70 70" stroke="#8a6a46" stroke-width="2.8" fill="none" stroke-linecap="round"/>`}
    <circle cx="71" cy="48.5" r="2.5" fill="${skinTone}"/>
    <polyline class="${sci ? "string glow-line" : "string"}" points="70,26 70,48 70,70" fill="none"/>
    <g class="draw"><path d="M70 48 H91" stroke="${dark}" stroke-width="1.6"/><path d="M90 45 L95 48 L90 51Z" fill="${metal}"/><circle cx="70" cy="48" r="2.4" fill="${skinTone}"/>
      <path class="flash" d="M93 39 L99 49 H87Z"/></g>`;
}

const ui = {};
for (const el of document.querySelectorAll("[id]")) {
  ui[el.id] = el;
}
const floor = ui.floor;
const ringMarkup = ringRadii.map((r, ring) => {
  const n = ring + 1;
  return `<ellipse class="track-bed" rx="${r}" ry="${r * 0.53}"/>
    <ellipse class="floor-ring" data-ring="${n}" rx="${r}" ry="${r * 0.53}"/>
    <path class="beat-trace" data-wave="${ring}" hidden/>
    ${Array.from({ length: 4 }, (_, cardinal) => {
      const a = (cardinal * Math.PI) / 2;
      const [x, y] = project(r, a);
      const seat = stations.findIndex((s) => s.ring === ring && s.cardinal === cardinal);
      return `${
        seat < 0
          ? ""
          : `<path class="seat-arc ${roles[seat].id}" data-arc="${seat}" d="${floorArc(r, a - 0.21, a + 0.21)}"/>
        <path class="beat-approach ${roles[seat].id}" data-approach="${seat}" hidden/>`
      }
        <g class="station ${seat < 0 ? "" : roles[seat].id}" data-ring="${n}" data-cardinal="${cardinal}" ${seat < 0 ? "" : `data-occupant="${seat}"`} transform="translate(${x} ${y})">
          ${seat < 0 ? "" : '<ellipse class="station-contact" rx="32" ry="15"/>'}
          <path d="M-20 0 0-11 20 0 0 11Z"/><path d="M-9 0 0-5 9 0 0 5Z"/>
        </g>`;
    }).join("")}`;
});
floor.innerHTML = `<defs>
    <linearGradient id="floor-stone" x2="0" y2="1">
      <stop class="stone-far"/><stop class="stone-near" offset="1"/>
    </linearGradient>
    <linearGradient id="floor-cut">
      <stop stop-color="#08090d"/><stop class="stone-edge" offset=".55"/><stop stop-color="#08090d" offset="1"/>
    </linearGradient>
  </defs>
  <ellipse class="plinth-shadow" cy="19" rx="332" ry="174"/>
  <path class="plinth-cut" d="M-331 0 A331 175.43 0 0 0 331 0v14 A331 175.43 0 0 1-331 14Z"/>
  <ellipse class="plinth-top" rx="331" ry="175.43"/>
  <ellipse class="plinth-rim" rx="315" ry="166.95"/>
  ${Array.from({ length: 40 }, (_, i) => {
    const a = (i * Math.PI) / 20;
    return `<path class="floor-notch" d="M${project(i % 5 === 0 ? 303 : 310, a).join(" ")} L${project(319, a).join(" ")}"/>`;
  }).join("")}
  ${Array.from({ length: 4 }, (_, i) => {
    const a = (i * Math.PI) / 2;
    return `<path class="floor-spoke" d="M${project(62, a).join(" ")} L${project(309, a).join(" ")}"/>`;
  }).join("")}
  <ellipse class="enemy-pad" rx="60" ry="31.8"/>
  <ellipse class="enemy-pad-inner" rx="49" ry="25.97"/>
  ${ringMarkup.join("")}`;
const floorRings = [...floor.querySelectorAll(".floor-ring")];
const beatTraces = [...floor.querySelectorAll(".beat-trace")];
const actionVisuals = stations.map((_, i) => ({
  arc: floor.querySelector(`[data-arc="${i}"]`),
  pad: floor.querySelector(`[data-occupant="${i}"]`),
  approach: floor.querySelector(`[data-approach="${i}"]`),
  until: 0,
  bonusUntil: 0,
}));
const meterBeats = [...ui.beat.querySelectorAll("i")];
const checkKeys = ["A", "H", "L"];
const defaultTactics = { rally: "Rally Check", focus: "Focused Strike" };
const checkButtons = roles.map((role, i) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `check ${role.id}`;
  const label = document.createElement("b"),
    state = document.createElement("small");
  label.textContent = role.name;
  button.append(label, state);
  button.addEventListener("click", () => bossCommand("rally", i));
  ui.checks.append(button);
  return { button, state };
});
const focusLine = ui["focus-path"].querySelector("line");
const units = roles.map((role, i) => {
  const el = document.createElement("div");
  const { ring, cardinal } = stations[i];
  const [x, y] = project(ringRadii[ring], (cardinal * Math.PI) / 2);
  el.style.setProperty("--seat-x", `${50 + (x / floorWidth) * 100}%`);
  el.style.setProperty("--seat-y", `${(y / floorWidth) * 100}cqw`);
  el.className = `unit ${role.id}`;
  el.dataset.seat = seatShapes[i];
  el.innerHTML = `<div class="rig"><svg class="body" viewBox="0 0 100 100" aria-hidden="true">
      <circle class="track" cx="50" cy="50" r="46" pathLength="100"/>
      <circle class="progress" cx="50" cy="50" r="46" pathLength="100"/><g class="fighter"></g></svg>
      <span class="cue" aria-hidden="true"></span><span class="unit-hit" aria-hidden="true" hidden></span><span class="deal" aria-hidden="true" hidden></span></div>
    <div class="vitals"><div class="unit-head"><b class="seat-tag"><i aria-hidden="true"></i><span></span></b><span>${role.name}</span></div>
      <span class="unit-hp"></span><div class="bar" aria-hidden="true"><i></i></div><span class="util"></span>
      <div class="phrase" aria-hidden="true" hidden>${role.contacts.map(() => "<i></i>").join("")}</div></div>`;
  ui.party.append(el);
  const q = (sel) => el.querySelector(sel);
  return {
    el,
    body: q(".body"),
    fighter: q(".fighter"),
    badge: q(".seat-tag span"),
    hit: q(".unit-hit"),
    deal: q(".deal"),
    cue: q(".cue"),
    hp: q(".unit-hp"),
    bar: q(".bar"),
    util: q(".util"),
    progress: q(".progress"),
    phrase: q(".phrase"),
    family: null,
  };
});
const deals = roles.map(() => null);
const contactNotes = [392, 523.25, 659.25];
const seatAudio = roles.map(() => ({ start: null, lastBeat: -1, voices: new Set() }));
const barrages = [false, true].map((heavy) => {
  const el = document.createElement("div");
  const heavyMark = `data-heavy="${heavy}"`;
  el.innerHTML = `<svg class="shot-trail" ${heavyMark}><line/><line/><line/></svg>${`<i class="shot" ${heavyMark} hidden></i>`.repeat(3)}`;
  ui.firefield.append(el);
  return {
    el,
    pellets: [...el.querySelectorAll(".shot")],
    lines: [...el.querySelectorAll("line")],
    heavy,
  };
});
const cards = roles.map((role, index) => {
  const el = document.createElement("article");
  el.className = `lane ${role.id}`;
  el.dataset.seat = seatShapes[index];
  el.innerHTML = `<div class="lane-head"><b class="seat-tag"><i aria-hidden="true"></i><span></span></b><h3>${role.name}</h3></div>
    <div class="actions">${role.moves.map((_, move) => `<button type="button" class="act"><kbd>${role.keys[move]}</kbd><span><strong></strong><small>${moveTips[role.moves[move]]}</small></span></button>`).join("")}</div>
    <button type="button" class="act response" hidden><kbd></kbd><span><strong></strong><small></small></span></button>
    <p class="how"></p>`;
  ui.lanes.append(el);
  const buttons = [...el.querySelectorAll(".actions .act")];
  const response = el.querySelector(".response");
  response.addEventListener("click", () => bossCommand(response.dataset.kind, index));
  buttons.forEach((button, move) =>
    button.addEventListener("click", () => {
      unlock();
      command(index, move);
    }),
  );
  return {
    el,
    badge: el.querySelector(".seat-tag span"),
    how: el.querySelector(".how"),
    buttons,
    response,
  };
});
const steps = [...document.querySelectorAll("[data-step]")];
const modes = [...document.querySelectorAll("[data-humans]")];
const held = new Set();
const NOTE_LOOKAHEAD = 0.085;
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
let g,
  fight,
  skin,
  reel,
  replayAt = 0,
  seen = 0,
  flash = null,
  humans = 1,
  soundOn = true,
  musicOn = true,
  audio,
  volume,
  groove,
  grooveCursor = null,
  clickCursor = null,
  audioClock = null,
  last = 0,
  accum = 0;
const sounding = new Set(),
  clicking = new Set(),
  effects = new Set();
const text = (el, value) => {
  if (el.textContent !== value) {
    el.textContent = value;
  }
};
const attr = (el, key, value) => {
  if (el.getAttribute(key) !== value) {
    el.setAttribute(key, value);
  }
};
const data = (el, key, value) => {
  value = String(value);
  if (el.dataset[key] !== value) {
    el.dataset[key] = value;
  }
};
const bar = (el, value) => el.style.setProperty("--value", clamp(value, 0, 1).toFixed(3));
const secs = (n) => `${Math.max(0, n).toFixed(1)}s`;
const wave = () => waves[g.phase];
const enemy = () => skin.enemies[wave().id];
const moveName = (id) => skin.moves[id];
const tacticName = (id) => skin.tactics?.[id] ?? defaultTactics[id];

function unlock() {
  if (!soundOn) {
    return;
  }
  try {
    if (!audio) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) {
        return;
      }
      audio = new Audio();
      volume = audio.createGain();
      volume.gain.value = 0.65;
      volume.connect(audio.destination);
      groove = audio.createGain();
      groove.gain.value = 0.24;
      groove.connect(volume);
    }
    if (audio.state === "suspended") {
      audio.resume().catch(() => {});
    }
  } catch {
    audio = null;
  }
}
function tone(notes, type = "sine", at, voices = effects) {
  if (!soundOn || audio?.state !== "running") {
    return;
  }
  const now = at ?? audio.currentTime;
  notes.forEach(([freq, offset, length, amp = 0.12]) => {
    const o = audio.createOscillator(),
      v = audio.createGain();
    const start = Math.max(audio.currentTime, now + offset);
    o.type = type;
    o.frequency.setValueAtTime(Array.isArray(freq) ? freq[0] : freq, start);
    if (Array.isArray(freq)) {
      o.frequency.exponentialRampToValueAtTime(freq[1], start + length * 0.75);
    }
    v.gain.setValueAtTime(0.001, start);
    v.gain.exponentialRampToValueAtTime(amp, start + Math.min(0.012, length / 3));
    v.gain.exponentialRampToValueAtTime(0.001, start + length);
    voices.add(o);
    o.addEventListener("ended", () => voices.delete(o), { once: true });
    o.connect(v);
    v.connect(voices === sounding ? groove : volume);
    o.start(start);
    o.stop(start + length + 0.01);
  });
}
function stopVoices(voices) {
  for (const voice of voices) {
    voice.stop();
  }
  voices.clear();
}
function stopGroove() {
  stopVoices(sounding);
  grooveCursor = null;
}
function pauseSound() {
  stopGroove();
  stopClicks();
  seatAudio.forEach(resetSeatAudio);
  stopVoices(effects);
  audioClock = null;
}
function stopClicks() {
  stopVoices(clicking);
  clickCursor = null;
}
function resetSeatAudio(seat) {
  stopVoices(seat.voices);
  seat.start = null;
  seat.lastBeat = -1;
}
function syncContacts(time, now) {
  seatAudio.forEach((seat, i) => {
    const { wind } = g.lanes[i];
    if (seat.start !== (wind?.start ?? null)) {
      resetSeatAudio(seat);
      seat.start = wind?.start ?? null;
    }
    if (!wind) {
      return;
    }
    for (const { beat } of wind.contacts) {
      const at = beat * BEAT;
      if (
        beat > seat.lastBeat &&
        at < wind.end &&
        at >= time - 0.022 &&
        at <= time + NOTE_LOOKAHEAD
      ) {
        seat.lastBeat = beat;
        tone(
          [[contactNotes[i], 0, 0.075, 0.055]],
          "sine",
          now + Math.max(0, at - time),
          seat.voices,
        );
      }
    }
  });
}
function beatRunning() {
  return !g.result && (!reel || replayAt < reel.length - 1) && !ui.guide.open && !document.hidden;
}
function syncSound(time) {
  if (!beatRunning() || !soundOn || audio?.state !== "running") {
    return;
  }
  const now = audio.currentTime;
  const wall = performance.now();
  if (audioClock?.time !== now) {
    audioClock = { time: now, since: wall, stalled: false };
  } else if (wall - audioClock.since > NOTE_LOOKAHEAD * 1000) {
    if (!audioClock.stalled) {
      stopGroove();
      stopClicks();
      seatAudio.forEach(resetSeatAudio);
      audioClock.stalled = true;
    }
    return;
  }
  const next = Math.ceil((time - 1e-7) / BEAT);
  clickCursor = Math.max(clickCursor ?? next, next);
  while (clickCursor * BEAT <= time + NOTE_LOOKAHEAD) {
    const beat = clickCursor++;
    const at = now + Math.max(0, beat * BEAT - time);
    const down = beat % BAR === 0;
    tone(
      [[[down ? 1240 : 930, down ? 360 : 520], 0, down ? 0.055 : 0.033, 0.1]],
      "triangle",
      at,
      clicking,
    );
  }
  syncContacts(time, now);
  if (musicOn) {
    syncGroove(time, now);
  }
}
function syncGroove(time, now) {
  const earliest = Math.ceil((time - 0.025) / SUB);
  grooveCursor = Math.max(grooveCursor ?? earliest, earliest);
  while (grooveCursor * SUB <= time + NOTE_LOOKAHEAD) {
    const step = grooveCursor++;
    const at = now + Math.max(0, step * SUB - time);
    const part = step % 16,
      off = part % 2;
    tone([[off ? 1350 : 970, 0, 0.038, off ? 0.075 : 0.14]], "triangle", at, sounding);
    if (part === 0 || part === 4 || part === 8 || part === 12) {
      const root = [98, 82.4, 110, 87.3][Math.floor(step / 16) % 4];
      tone(
        [
          [[79, 38], 0, 0.17, 0.43],
          [root / 2, 0.015, 0.29, 0.25],
        ],
        "sine",
        at,
        sounding,
      );
      if (part === 0) {
        tone(
          [
            [root * 2, 0.004, 0.52, 0.11],
            [root * 2.5, 0.013, 0.47, 0.07],
            [root * 3, 0.023, 0.42, 0.069],
          ],
          "sine",
          at,
          sounding,
        );
      }
    }
    if (part === 2 || part === 6 || part === 10 || part === 14) {
      tone(
        [
          [[215, 104], 0, 0.099, 0.23],
          [6800, 0.004, 0.03, 0.04],
        ],
        "triangle",
        at,
        sounding,
      );
    }
  }
}
function pop(message, color) {
  if (reduced.matches) {
    return;
  }
  ui.arena.querySelector(".pop")?.remove();
  const el = document.createElement("span");
  el.className = "pop";
  el.textContent = message;
  el.setAttribute("aria-hidden", "true");
  el.style.setProperty("--pop", color);
  ui.arena.append(el);
  el.addEventListener("animationend", () => el.remove(), { once: true });
}

const cues = {
  miss: [[[125, 0, 0.12, 0.08]], "triangle"],
  early: [
    [
      [680, 0, 0.08, 0.07],
      [1020, 0.045, 0.09, 0.07],
    ],
  ],
  brace: [[[165, 0, 0.09, 0.1]], "triangle"],
  interrupt: [
    [
      [280, 0, 0.11],
      [440, 0.065, 0.13],
    ],
    "triangle",
  ],
  "interrupt-spent": [[[145, 0, 0.1, 0.08]], "triangle"],
  repair: [
    [
      [410, 0, 0.095, 0.08],
      [520, 0.045, 0.1, 0.05],
    ],
  ],
  amplify: [
    [
      [392, 0, 0.15],
      [587, 0.075, 0.18],
      [784, 0.15, 0.2],
    ],
  ],
  "amplify-spent": [[[330, 0, 0.14, 0.09]]],
  evade: [[[240, 0, 0.12, 0.08]]],
  burst: [
    [
      [98, 0, 0.23, 0.2],
      [294, 0, 0.16],
      [440, 0.08, 0.2],
      [659, 0.16, 0.29],
      [880, 0.24, 0.32],
    ],
    "triangle",
  ],
  strike: [[[198, 0, 0.1, 0.09]], "triangle"],
  "drill-clear": [
    [
      [440, 0, 0.13],
      [660, 0.12, 0.22],
    ],
  ],
  victory: [
    [
      [392, 0, 0.22],
      [523, 0.12, 0.24],
      [659, 0.24, 0.3],
      [784, 0.36, 0.43],
    ],
    "triangle",
  ],
  defeat: [
    [
      [250, 0, 0.24],
      [163, 0.17, 0.28],
      [98, 0.36, 0.4],
    ],
    "triangle",
  ],
  cast: [
    [
      [196, 0, 0.16],
      [155, 0.22, 0.21],
    ],
    "triangle",
  ],
  "cast-warning": [
    [
      [220, 0, 0.1, 0.09],
      [220, 0.18, 0.1, 0.09],
      [220, 0.36, 0.1, 0.09],
    ],
    "triangle",
  ],
  impact: [
    [
      [75, 0, 0.25, 0.2],
      [56, 0.09, 0.3, 0.16],
    ],
    "triangle",
  ],
  rally: [
    [
      [523, 0, 0.13],
      [660, 0.1, 0.16],
    ],
  ],
  "rally-check": [[[480, 0, 0.13, 0.045]]],
  windup: [[[262, 0, 0.05, 0.035]]],
  focus: [
    [
      [160, 0, 0.15],
      [130, 0.17, 0.22],
    ],
    "triangle",
  ],
  taunt: [
    [
      [250, 0, 0.16],
      [420, 0.07, 0.13],
    ],
    "triangle",
  ],
  "focus-result": [[[86, 0, 0.24, 0.18]], "triangle"],
  pulse: [[[[112, 62], 0, 0.08, 0.1]], "triangle"],
};

const floorActions = new Set([
  "windup",
  "brace",
  "repair",
  "strike",
  "burst",
  "interrupt",
  "interrupt-spent",
  "amplify",
  "amplify-spent",
  "evade",
  "rally-check",
  "taunt",
]);
function present(events) {
  for (const event of events) {
    if (event.seq <= seen) {
      continue;
    }
    seen = event.seq;
    const source = roleIds.indexOf(event.source);
    if (source >= 0 && floorActions.has(event.type)) {
      actionVisuals[source].until = event.t + 0.22;
    }
    if (event.type === "beat-hit") {
      actionVisuals[source].bonusUntil = event.t + 0.24;
      tone([[contactNotes[source] * 2, 0, 0.085, 0.05]]);
    }
    if (event.type === "interrupt" || event.type === "interrupt-spent") {
      resetSeatAudio(seatAudio[0]);
    }
    const dealt = {
      brace: (e) => `⚔ ${e.damage}`,
      strike: (e) => `➶ ${e.damage}`,
      burst: (e) => `➶ ${e.damage}`,
      repair: (e) => `✚ ${e.heal}`,
    }[event.type];
    if (dealt && source >= 0) {
      const timed = event.bonus > 0;
      deals[source] = {
        t: event.t,
        until: event.t + 0.9,
        text: `${timed ? "✦ " : ""}${dealt(event)}`,
        timed,
      };
    }
    if (event.type === "victory" || event.type === "defeat") {
      stopGroove();
      stopClicks();
      seatAudio.forEach(resetSeatAudio);
      showResult();
      ui.result.hidden = false;
      ui.again.focus({ preventScroll: true });
    }
    const cue = cues[event.type];
    if (cue) {
      tone(cue[0], skin.sound?.[event.type] ?? cue[1]);
    }
    if (event.type === "rally-result" && event.count === 3) {
      tone([
        [440, 0, 0.19],
        [660, 0.08, 0.2],
        [880, 0.16, 0.25],
      ]);
    }
    const flair = {
      interrupt: ["cut", "INTERRUPTED", "var(--support)"],
      amplify: ["amp", "AMPLIFIED", "var(--support)"],
      burst: ["burst", `RELAY COMPLETE / ${event.damage}`, "var(--striker)"],
      impact: ["danger", skin.enemies[event.source]?.cast.toUpperCase(), "var(--danger)"],
      "rally-result": event.count === 3 ? ["amp", "TEAM RALLIED", "var(--support)"] : null,
      "focus-result":
        event.type === "focus-result"
          ? [
              "danger",
              focusResult(
                roles.findIndex((r) => r.id === event.targets[0]),
                event.redirected,
                event.damage,
              ),
              "var(--danger)",
            ]
          : null,
    }[event.type];
    if (!flair || reduced.matches) {
      continue;
    }
    flash = { kind: flair[0], until: event.t + 0.28 };
    pop(flair[1], flair[2]);
  }
}

function rallyResult(count, heal, flow) {
  return count
    ? `${count}/3 · Up to +${heal} HP each · +${flow} Flow`
    : "0/3 · No bonus. Keep fighting.";
}
function focusResult(target, redirected, damage) {
  return `${redirected ? "Intercepted · " : ""}${roles[target].name} took ${damage}`;
}
function signalText(id, ...payload) {
  const [amount, second, third] = payload;
  switch (id) {
    case "ready":
      return "Save W for the cast.";
    case "interrupt":
      return `Interrupted. Support: ${moveName("amplify")}.`;
    case "spent":
      return `${moveName("interrupt")} spent out of cast. It won’t expose the target.`;
    case "amplify":
      return `Amplified. Striker: ${moveName("burst")}.`;
    case "no-opening":
      return `${moveName("amplify")} repaired the crew, but there was no opening to amplify.`;
    case "burst":
      return `RELAY COMPLETE · Amplified ${moveName("burst")} hit for ${amount}.`;
    case "drill-relay":
      return `Drill clear. Use that relay again against ${skin.enemies.boss.name}.`;
    case "drill-clear":
      return `Drill clear. Try the complete relay against ${skin.enemies.boss.name}.`;
    case "boss":
      return `Boss incoming. Watch for ${tacticName("rally")}.`;
    case "rally":
      return `${tacticName("rally")}. Check your own role box before time runs out.`;
    case "rally-result":
      return `${tacticName("rally")}: ${rallyResult(amount, second, third)}`;
    case "focus":
      return `${tacticName("focus")}: ${roles[amount].name} targeted. ${amount ? "Tank can Taunt with E." : "No Taunt needed."}`;
    case "taunt":
      return `Taunted. Tank will take the hit for ${roles[amount].name}.`;
    case "focus-result":
      return `${tacticName("focus")}: ${focusResult(amount, second, third)}.`;
    case "expired-support":
      return "Opening closed before Support amplified.";
    case "expired-striker":
      return "Opening closed before Striker cashed in.";
    case "casting":
      return "Casting. Tank, interrupt with W.";
    case "impact":
      return `Cast hit. ${moveName("repair")} the crew.`;
  }
}

function showResult() {
  const { won, grade, reason, flow } = g.result;
  const relays = `${g.chains} full boss ${g.chains === 1 ? "relay" : "relays"}`;
  const failure =
    reason?.type === "fallen"
      ? `${roles.find((r) => r.id === reason.target).name} lost all HP.`
      : reason?.type === "timeout"
        ? `${skin.enemies.boss.name} held out for 82 seconds.`
        : null;
  text(ui.grade, grade);
  text(ui["result-title"], won ? skin.victory : "Crew down");
  ui.reasons.replaceChildren(
    ...[
      failure || `${relays} · S needs 2`,
      ...(failure ? [relays] : []),
      `${g.interrupts} boss ${g.interrupts === 1 ? "interrupt" : "interrupts"} · ${g.hits} ${skin.enemies.boss.cast} landed · S allows 1`,
      `${flow}% average boss flow · S needs ${S_FLOW}%`,
      `${g.rallies} full rallies · ${g.redirects} strikes intercepted`,
      `${g.basics} basic attacks landed · ${g.timed} beat-boosted`,
    ].map((line) => Object.assign(document.createElement("li"), { textContent: line })),
  );
}

const chain = ["interrupt", "amplify", "burst"];
function clearCosmetics() {
  flash = null;
  actionVisuals.forEach((action) => {
    action.until = 0;
    action.bonusUntil = 0;
  });
  deals.fill(null);
  ui.arena.querySelector(".pop")?.remove();
}
function setSkin(next) {
  skin = next;
  ui.skin.value = skin.id;
  const root = document.documentElement;
  root.dataset.motion = skin.motion;
  for (const [key, value] of Object.entries(skin.palette)) {
    root.style.setProperty(`--${key}`, value);
  }
  document.title = `${skin.title} · Trio relay`;
  text(ui["game-title"], skin.title);
  text(ui["guide-chain"], chain.map(moveName).join(" → "));
  text(ui["guide-rally"], `${tacticName("rally")}:`);
  text(ui["guide-focus"], `${tacticName("focus")}:`);
  steps.forEach((step, i) =>
    text(
      step.querySelector("small"),
      `${moveName(chain[i])} · ${roles[i].name} [${roles[i].keys[i === 2 ? 0 : 1]}]`,
    ),
  );
  roles.forEach((role, i) => {
    const family = skin.rig ?? "fantasy";
    if (units[i].family !== family) {
      units[i].fighter.innerHTML = rig(role.id, family);
      units[i].family = family;
      units[i].el.dataset.rig = family;
    }
    text(cards[i].how, howTo(i));
    cards[i].buttons.forEach((button, j) => {
      const name = moveName(role.moves[j]);
      text(button.querySelector("strong"), name);
      button.setAttribute("aria-label", `${role.name}: ${name} (${role.keys[j]})`);
    });
  });
  clearCosmetics();
  if (g?.result) {
    showResult();
  }
  if (g) {
    render();
  }
}

function recordPreview({ humans, frames, inputs, seed }) {
  const run = createEncounter({ humans, seed });
  let next = 0;
  return Array.from({ length: frames + 1 }, (_, frame) => {
    if (frame) {
      run.tick(STEP);
    }
    while (inputs[next]?.[0] === frame) {
      const [, seat, action] = inputs[next++];
      if (typeof action === "number") {
        run.act(seat, action);
      } else {
        run.respond(action, seat);
      }
    }
    return { state: run.snapshot(), events: run.drain() };
  });
}

function reset(seed = Math.floor(Math.random() * 4_294_967_296)) {
  last = 0;
  accum = 0;
  seen = 0;
  replayAt = 0;
  pauseSound();
  clearCosmetics();
  if (!reel) {
    fight = createEncounter({ humans, seed });
  }
  g = reel ? reel[0].state : fight.snapshot();
  modes.forEach((mode, i) => {
    mode.disabled = Boolean(reel);
    mode.setAttribute("aria-pressed", String(i + 1 === g.humans));
  });
  text(ui.preview, reel ? "Leave preview" : "Watch preview");
  ui["preview-state"].hidden = !reel;
  text(ui["preview-state"], reel ? "Recorded preview · combat inputs off" : "");
  if (reel) {
    present(reel[0].events);
  }
  render();
}

function advance() {
  if (reel) {
    if (replayAt >= reel.length - 1) {
      return;
    }
    const frame = reel[++replayAt];
    g = frame.state;
    present(frame.events);
    if (replayAt === reel.length - 1) {
      stopGroove();
      stopClicks();
      seatAudio.forEach(resetSeatAudio);
      text(ui["preview-state"], "Preview complete · press Retry to replay");
    }
    return;
  }
  if (g.result) {
    return;
  }
  fight.tick(STEP);
  g = fight.snapshot();
  present(fight.drain());
}

function command(i, move) {
  if (reel || i >= humans || !isLive(g) || ui.guide.open || document.hidden) {
    return;
  }
  fight.act(i, move);
  g = fight.snapshot();
  present(fight.drain());
  render();
}
function bossCommand(kind, i) {
  if (reel || ui.guide.open || document.hidden || !fight.respond(kind, i)) {
    return;
  }
  unlock();
  g = fight.snapshot();
  present(fight.drain());
  render();
}

function howTo(i) {
  const [basic, utility] = roles[i].moves.map(moveName),
    key = roles[i].keys[0];
  return (
    [
      `Tap ${key}: ${basic} lands after two seconds. Retap at your station’s four ${flashMarks[0]} lights for +1 damage each.`,
      `Tap ${key}: ${basic} gathers and resolves on its own. Each of two late lights adds +3 healing to the most hurt ally.`,
      `Tap ${key}: ${basic} draws and looses on its own. Each of two spaced lights adds +2 damage, including during a relay.`,
    ][i] +
    (i === 0
      ? ` ${utility} cancels the swing to interrupt; the next swing still waits for the original deadline.`
      : ` ${utility} is instant, even mid-windup.`)
  );
}
function renderEnemyTell() {
  const event = g.special;
  const kind = isLive(g) ? (event?.kind ?? (g.cast ? "cast" : null)) : null;
  data(ui["enemy-scope"], "tell", kind ?? "");
  ui["enemy-tell"].hidden = !kind;
  if (!kind) {
    return;
  }
  const left = (event?.until ?? g.cast) - g.t;
  const cooldown = g.lanes[0].utility - g.t;
  const label = kind === "cast" ? enemy().cast : tacticName(kind);
  const prompt =
    kind === "rally"
      ? `WARD · Check in ${event.checked.filter(Boolean).length}/3`
      : kind === "focus"
        ? `${roles[event.target].name} targeted${event.target === 0 ? "" : " · Taunt [E]"}`
        : cooldown > 0
          ? `INTERRUPT · [W] cools in ${secs(cooldown)}`
          : `INTERRUPT · ${moveName("interrupt")} [W]`;
  data(ui["enemy-tell"], "kind", kind);
  text(ui["tell-mark"], { rally: "◇", focus: "◎", cast: "!" }[kind]);
  text(ui["tell-title"], label);
  text(ui["tell-prompt"], prompt);
  text(ui["tell-time"], secs(left));
  bar(ui["tell-meter"], left / bossWindows[kind]);
}
function renderAttack() {
  const live = isLive(g);
  const focus = live && g.special?.kind === "focus" ? g.special : null;
  const cast = g.cast ? g.cast - g.t : Infinity;
  const pulse = g.nextPulse - g.t;
  const windup = live && (pulse <= 0.6 || g.cast);
  const visible = live && (pulse <= 0.6 || cast <= 0.54);
  ui["focus-path"].toggleAttribute("hidden", !focus);
  ui.windup.hidden = !windup;
  barrages.forEach(
    ({ el, heavy }) => (el.hidden = !visible || (heavy ? cast > 0.54 : pulse > 0.6)),
  );
  if (!focus && !windup && !visible) {
    return;
  }
  const field = ui.firefield.getBoundingClientRect();
  const point = (el, height) => {
    const rect = el.getBoundingClientRect();
    return [rect.left + rect.width / 2 - field.left, rect.top + rect.height * height - field.top];
  };
  const [sx, sy] = point(ui.portrait, 0.53);
  const targets = units.map(({ body }) => point(body, 0.53));
  if (focus) {
    const [x, y] = targets[focus.target];
    for (const [key, value] of Object.entries({
      x1: sx,
      y1: sy,
      x2: x,
      y2: y,
    })) {
      focusLine.setAttribute(key, value);
    }
    data(ui["focus-path"], "redirected", focus.target !== focus.original);
  }
  const p = g.cast ? clamp(1 - cast / 3, 0, 1) : clamp(1 - pulse / 0.6, 0, 1);
  ui.windup.style.left = `${sx}px`;
  ui.windup.style.top = `${sy}px`;
  ui.windup.style.setProperty("--size", (0.6 + p * 0.8).toFixed(2));
  ui.windup.style.setProperty("--alpha", (0.27 + p * 0.65).toFixed(2));
  barrages.forEach(({ el, pellets, lines, heavy }) => {
    const due = heavy ? cast : pulse,
      launch = heavy ? 0.45 : 0.28;
    if (el.hidden) {
      return;
    }
    const travel = clamp(1 - due / launch, 0, 1);
    pellets.forEach((shot, i) => {
      const [x, y] = targets[i],
        line = lines[i];
      for (const [key, value] of Object.entries({ x1: sx, y1: sy, x2: x, y2: y })) {
        line.setAttribute(key, value);
      }
      shot.hidden = due > launch;
      if (shot.hidden) {
        return;
      }
      shot.style.setProperty("--size", String(heavy ? 1.75 : i === 0 ? 1.06 : 0.55));
      shot.style.setProperty("--x", `${sx + (x - sx) * travel}px`);
      shot.style.setProperty("--y", `${sy + (y - sy) * travel}px`);
    });
  });
}
function renderMechanic() {
  ui.mechanic.hidden = g.phase === 0 || !isLive(g);
  const event = g.special || g.specialResult;
  const active = g.special?.kind;
  const next = bossPattern[g.bossIndex % bossPattern.length];
  data(ui.mechanic, "active", active || "");
  text(ui["mechanic-title"], event ? tacticName(event.kind) : "Boss tactics");
  text(ui["mechanic-time"], active ? secs(event.until - g.t) : "");
  let note =
    g.cast || g.relay ? "Follow the handoff." : `Next: ${tacticName(next) ?? enemy().cast}`;
  if (active === "rally") {
    note = reel
      ? "Recorded check-ins."
      : g.humans === 1
        ? "Click your box or use Tab + Enter."
        : "Click your box or use its role key.";
  } else if (active === "focus") {
    note =
      event.target !== event.original
        ? `Tank intercepts for ${roles[event.original].name}.`
        : `Target: ${roles[event.target].name}.${event.target === 0 ? " No Taunt needed." : " Tank can redirect."}`;
  } else if (g.specialResult) {
    note =
      event.kind === "rally"
        ? rallyResult(event.count, event.heal, event.flow)
        : focusResult(event.target, event.redirected, event.damage);
  }
  text(ui["mechanic-note"], note);
  ui["mechanic-meter"].hidden = !active;
  if (active) {
    bar(ui["mechanic-meter"], (event.until - g.t) / bossWindows[active]);
  }
  ui.checks.hidden = event?.kind !== "rally";
  checkButtons.forEach(({ button, state }, i) => {
    const human = i < g.humans,
      done = event?.checked?.[i] ?? false;
    data(button, "state", done ? "done" : active === "rally" ? "pending" : "miss");
    button.disabled = Boolean(reel) || !human || ui.checks.hidden;
    attr(button, "aria-disabled", String(Boolean(reel) || active !== "rally" || done || !human));
    attr(button, "aria-pressed", String(done));
    if (human) {
      attr(button, "aria-keyshortcuts", checkKeys[i]);
    } else {
      button.removeAttribute("aria-keyshortcuts");
    }
    text(
      state,
      done
        ? "✓ Checked"
        : active !== "rally"
          ? "Missed"
          : !human
            ? "Bot…"
            : reel
              ? "Replay"
              : `P${i + 1} · ${checkKeys[i]}`,
    );
  });
  ui.taunt.hidden = active !== "focus";
  attr(
    ui.taunt,
    "aria-disabled",
    String(Boolean(reel) || active !== "focus" || event.target === 0),
  );
  text(
    ui.taunt,
    active === "focus" && event.target === 0
      ? event.original === 0
        ? "Tank targeted · No Taunt needed"
        : "✓ Taunted · Tank intercepts"
      : "Taunt [E] · Tank",
  );
}
function renderRhythm() {
  const time = g.t + accum;
  const beat = beatAt(time);
  const phase = clamp(time / BEAT - beat, 0, 1);
  const turning = beatRunning() && !reduced.matches;
  const count = beat % BAR;
  data(ui.beat, "count", count + 1);
  data(ui.beat, "pulse", turning && phase < 0.18);
  meterBeats.forEach((pip, i) => data(pip, "current", i === count));
  floor.style.setProperty("--breath", turning ? String((1 - phase) ** 3) : "0");
  beatTraces.forEach((trace, i) => {
    trace.toggleAttribute("hidden", !turning);
    if (turning) {
      const a = ((count + phase) / BAR) * Math.PI * 2 - 1.57 + i * 0.16;
      attr(trace, "d", floorArc(ringRadii[i], a - 0.58, a));
    }
  });
  actionVisuals.forEach(({ approach, pad, bonusUntil }, i) => {
    const { wind } = g.lanes[i];
    const next = wind?.contacts.find(({ beat, mark }) => mark === 0 && beat * BEAT >= time);
    const remaining = next ? next.beat * BEAT - time : Infinity;
    const visible = turning && isLive(g) && remaining < 0.36;
    approach.toggleAttribute("hidden", !visible);
    if (visible) {
      const { ring, cardinal } = stations[i];
      const lead = (cardinal * Math.PI) / 2 - (remaining / 0.36) * 1.12;
      attr(approach, "d", floorArc(ringRadii[ring], lead - 0.22, lead));
    }
    const contact = isLive(g) && laneStatus(g, i)[0] === "contact";
    const bonus = isLive(g) && Boolean(wind) && g.t < bonusUntil;
    data(pad, "contact", contact);
    data(pad, "peak", contact && phase < 0.18);
    data(pad, "bonus", bonus);
    data(units[i].el, "bonus", bonus);
  });
}
function render() {
  renderEnemyTell();
  data(ui.arena, "phase", g.phase);
  data(ui.arena, "cast", Boolean(g.cast));
  data(ui.arena, "flash", !reduced.matches && flash && g.t < flash.until ? flash.kind : "");
  renderRhythm();
  const lit = actionVisuals.map(({ arc, pad, until }, i) => {
    const active = !g.result && g.t < until;
    data(arc, "lit", active);
    data(pad, "lit", active);
    data(units[i].el, "floorAction", active);
    return active;
  });
  floorRings.forEach((ring, r) => {
    data(
      ring,
      "lit",
      stations.some(({ ring }, i) => ring === r && lit[i]),
    );
  });
  text(ui["phase-label"], g.phase === 0 ? "01 / Drill" : "02 / Boss");
  text(ui["enemy-name"], enemy().name);
  if (ui.portrait.getAttribute("src") !== enemy().portrait) {
    ui.portrait.src = enemy().portrait;
  }
  const t = Math.floor(g.t);
  text(
    ui.clock,
    `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`,
  );
  text(ui["enemy-hp-label"], `${Math.ceil(g.hp)} / ${wave().hp}`);
  bar(ui["enemy-hp"], g.hp / wave().hp);
  data(ui.cast, "hot", Boolean(g.cast));
  const castTitle = g.result
    ? "Channel closed"
    : g.interlude
      ? "Drill clear"
      : g.cast
        ? `${enemy().cast.toUpperCase()} CASTING`
        : g.relay === 1
          ? "INTERRUPTED · EXPOSED"
          : g.relay === 2
            ? "OPENING AMPLIFIED"
            : g.relay === 3
              ? "RELAY COMPLETE"
              : "Next cast";
  const castTip = g.result
    ? ""
    : g.interlude
      ? `Boss in ${secs(g.interlude - g.t)}`
      : g.cast
        ? `Interrupt · ${secs(g.cast - g.t)}`
        : g.relay === 1
          ? `${moveName("amplify")} · ${secs(g.relayUntil - g.t)}`
          : g.relay === 2
            ? `${moveName("burst")} · ${secs(g.relayUntil - g.t)}`
            : g.relay === 3
              ? "Burst confirmed"
              : Number.isFinite(g.nextCast)
                ? secs(g.nextCast - g.t)
                : "After boss tactics";
  const tactic = isLive(g) ? g.special : null;
  data(ui.cast, "tactic", tactic?.kind ?? "");
  const tacticPrompt =
    tactic?.kind === "focus" ? `${roles[tactic.target].name} targeted` : "Check in";
  text(ui["cast-name"], tactic ? tacticName(tactic.kind) : castTitle);
  text(ui["cast-tip"], tactic ? `${tacticPrompt} · ${secs(tactic.until - g.t)}` : castTip);
  ui["cast-meter"].hidden = !g.cast;
  bar(ui["cast-meter"], (g.cast - g.t) / 3);
  text(ui["flow-value"], `${Math.round(g.flow)}%`);
  attr(ui["flow-gauge"], "aria-valuenow", String(Math.round(g.flow)));
  bar(ui["flow-gauge"], g.flow / 100);
  const quiet = roles.filter((_, i) => g.t - g.lanes[i].lastAction > 7.5);
  text(
    ui["flow-note"],
    g.result
      ? "Boss average in debrief."
      : g.interlude
        ? "Health restored for the boss."
        : quiet.length
          ? `Fading · ${quiet.map((r) => r.name).join(", ")} quiet`
          : `+${Math.round(g.flow * 0.18)}% damage`,
  );
  text(ui.signal, signalText(...g.signal));
  renderMechanic();
  steps.forEach((step, i) => {
    const active = isLive(g) && (i === 0 ? g.cast > 0 : g.relay === i);
    const done = g.relay > i;
    const label = active
      ? (i >= g.humans ? "BOT · " : "") + (i === 0 ? secs(g.cast - g.t) : secs(g.relayUntil - g.t))
      : done
        ? "DONE"
        : i === 0
          ? "SAVE"
          : "WAIT";
    data(step, "state", active ? "next" : done ? "done" : "wait");
    text(step.lastElementChild, label);
  });
  data(ui.lanes, "humans", g.humans);
  ui.lanes.style.setProperty("--humans", g.humans);
  units.forEach((unit, i) => {
    const l = g.lanes[i],
      r = roles[i],
      human = i < g.humans;
    const hit = Boolean(l.lastHit && g.t < l.lastHit.t + 0.42),
      guard = g.t < l.guard;
    data(unit.el, "human", human);
    data(unit.el, "hit", hit);
    data(unit.el, "guard", guard);
    const targeted = isLive(g) && g.special?.kind === "focus" && g.special.target === i;
    data(unit.el, "target", targeted);
    data(unit.el, "intercept", targeted && g.special.original !== i);
    text(unit.badge, human ? (reel ? "REPLAY" : g.humans === 1 ? "YOU" : `P${i + 1}`) : "BOT");
    text(unit.hp, `HP ${l.hp} / ${r.hp}`);
    bar(unit.bar, l.hp / r.hp);
    unit.hit.hidden = !hit;
    if (hit) {
      text(unit.hit, `−${l.lastHit.damage}`);
    }
    const deal = deals[i] && g.t < deals[i].until && g.t >= deals[i].t ? deals[i] : null;
    unit.deal.hidden = !deal;
    if (deal) {
      text(unit.deal, deal.text);
      data(unit.deal, "timed", deal.timed);
    }
    const live = isLive(g);
    const [s, raw] = laneStatus(g, i);
    const stage = !live || s === "ready" ? "idle" : s;
    const winding = stage === "wind" || stage === "contact";
    const p = !winding ? 0 : reduced.matches ? (raw < 0.34 ? 0.33 : raw < 0.67 ? 0.66 : 1) : raw;
    const struck =
      l.lastRelease && g.t - l.lastRelease.t < 0.32
        ? l.lastRelease.timed
          ? "quick"
          : "strike"
        : "";
    data(unit.el, "stage", stage);
    data(unit.el, "act", struck);
    unit.el.style.setProperty("--p", p.toFixed(3));
    const [rest, full] = RIG_ROT[r.id];
    unit.el.style.setProperty("--arm", `${(rest + (full - rest) * p).toFixed(1)}deg`);
    if (r.id === "striker") {
      const pull = (70 - 15 * p).toFixed(1);
      attr(unit.fighter.querySelector(".string"), "points", `70,26 ${pull},48 70,70`);
    }
    const phrase = live && l.wind?.contacts.length;
    unit.phrase.hidden = !phrase;
    if (phrase) {
      for (const [index, { beat, mark }] of l.wind.contacts.entries()) {
        data(
          unit.phrase.children[index],
          "mark",
          mark === 1 ? "hit" : mark === -1 || beat * BEAT < g.t - CONTACT_WINDOW ? "past" : "next",
        );
      }
    }
    unit.progress.style.setProperty(
      "stroke-dasharray",
      `${(100 * (stage === "idle" ? 0 : raw)).toFixed(2)} 100`,
    );
    text(
      unit.cue,
      unit.el.dataset.bonus === "true"
        ? `+${r.potency} ${i === 1 ? "HEAL" : "DMG"}`
        : stage === "contact"
          ? `${flashMarks[i]} ${r.keys[0]}`
          : stage === "cut"
            ? "‖ RECOVER"
            : "",
    );
    const cooldown = l.utility - g.t;
    text(unit.util, live && cooldown > 0 ? `${r.keys[1]} ${secs(cooldown)}` : "");
  });
  renderAttack();
  cards.forEach((card, i) => {
    const l = g.lanes[i],
      human = i < g.humans;
    card.el.hidden = !human;
    if (!human) {
      return;
    }
    const live = isLive(g),
      recovering = l.recovery?.until > g.t;
    const event = live ? g.special : null;
    const response = card.response;
    const kind =
      event?.kind === "rally"
        ? "rally"
        : event?.kind === "focus" && i === 0 && event.target !== 0
          ? "focus"
          : null;
    response.hidden = !kind;
    if (kind) {
      const key = kind === "rally" ? checkKeys[i] : "E";
      const done = kind === "rally" && event.checked[i];
      data(response, "kind", kind);
      data(response, "prime", !reel && !done);
      attr(response, "aria-disabled", String(Boolean(reel) || done));
      attr(response, "aria-keyshortcuts", key);
      text(response.querySelector("kbd"), key);
      text(response.querySelector("strong"), kind === "rally" ? "Ward check-in" : "Taunt");
      text(
        response.querySelector("small"),
        done
          ? "✓ Checked"
          : reel
            ? "Replay"
            : kind === "rally"
              ? "Confirm your seat"
              : "Take the hit for your ally",
      );
    }
    text(card.badge, reel ? "REPLAY" : g.humans === 1 ? "YOU" : `P${i + 1}`);
    card.buttons.forEach((button, move) => {
      const reserve = move === 1 && l.utility > g.t;
      const locked = move === 0 && recovering;
      const disabled = Boolean(reel) || !live || reserve || locked;
      const prime =
        !disabled &&
        ((i === 0 && move === 1 && g.cast) ||
          (i === 1 && move === 1 && g.relay === 1) ||
          (i === 2 && move === 0 && g.relay === 2));
      attr(button, "aria-disabled", String(disabled));
      data(button, "prime", Boolean(prime));
      text(
        button.querySelector("small"),
        locked && live
          ? `Recover · ${secs(l.recovery.until - g.t)}`
          : i === 0 && move === 1 && live && g.cast
            ? reserve
              ? `Interrupt · cooldown ${secs(l.utility - g.t)}`
              : "Interrupt now"
            : moveTips[roles[i].moves[move]],
      );
    });
  });
  ui.result.hidden = !g.result;
}
function loop(now) {
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  if (!ui.guide.open && !document.hidden) {
    accum += dt;
    while (accum >= STEP) {
      advance();
      accum -= STEP;
    }
    syncSound(g.t + accum);
    render();
  }
  requestAnimationFrame(loop);
}
const keymap = new Map(roles.flatMap((r, i) => r.keys.map((key, j) => [`Key${key}`, [i, j]])));
const bossKeys = new Map(checkKeys.map((key, i) => [`Key${key}`, i]));
ui.taunt.addEventListener("click", () => bossCommand("focus", 0));
window.addEventListener("keydown", (e) => {
  if (e.repeat && (e.key === "Enter" || e.key === " ") && e.target.closest?.("button")) {
    e.preventDefault();
    return;
  }
  if (e.altKey || e.metaKey || e.ctrlKey || ui.guide.open) {
    return;
  }
  const move = keymap.get(e.code);
  const check = bossKeys.get(e.code);
  if (!move && check === undefined && !["KeyR", "KeyM", "KeyE"].includes(e.code)) {
    return;
  }

  e.preventDefault();
  if (e.repeat || held.has(e.code)) {
    return;
  }
  held.add(e.code);
  if (e.code === "KeyM") {
    toggleSound();
    return;
  }
  if (e.code === "KeyE") {
    bossCommand("focus", 0);
    return;
  }
  if (check !== undefined) {
    bossCommand("rally", check);
    return;
  }
  unlock();
  if (e.code === "KeyR") {
    reset();
    return;
  }
  command(...move);
});
window.addEventListener("keyup", (e) => held.delete(e.code));
window.addEventListener("blur", () => held.clear());
ui["guide-open"].addEventListener("click", () => {
  unlock();
  pauseSound();
  ui.guide.showModal();
  render();
  ui["guide-close"].focus();
});
ui["guide-close"].addEventListener("click", () => ui.guide.close());
ui.guide.addEventListener("close", () => {
  last = 0;
  ui["guide-open"].focus();
});
document.addEventListener("visibilitychange", () => {
  last = 0;
  if (document.hidden) {
    pauseSound();
    data(ui.beat, "pulse", false);
  }
});
function toggleSound() {
  soundOn = !soundOn;
  if (volume) {
    volume.gain.value = soundOn ? 0.65 : 0;
  }
  if (soundOn) {
    unlock();
  } else {
    pauseSound();
  }
  text(ui.sound, soundOn ? "Mute" : "Unmute");
  ui.sound.setAttribute("aria-pressed", String(!soundOn));
}
ui.sound.addEventListener("click", toggleSound);
ui.music.addEventListener("click", () => {
  unlock();
  musicOn = !musicOn;
  ui.music.setAttribute("aria-pressed", String(musicOn));
  if (!musicOn) {
    stopGroove();
  }
});
[ui.retry, ui.again].forEach((button) =>
  button.addEventListener("click", () => {
    unlock();
    reset();
    ui.retry.focus({ preventScroll: true });
  }),
);
modes.forEach((mode, i) =>
  mode.addEventListener("click", () => {
    unlock();
    if (!reel && humans !== i + 1) {
      humans = i + 1;
      reset();
    }
  }),
);
ui.skin.replaceChildren(...skins.map((pack) => new Option(pack.label, pack.id)));
ui.skin.addEventListener("change", () => {
  unlock();
  setSkin(skins.find((pack) => pack.id === ui.skin.value));
});
ui.preview.addEventListener("click", () => {
  unlock();
  reel = reel ? null : recordPreview(previewFixture);
  reset();
});
reduced.addEventListener("change", () => {
  if (reduced.matches) {
    clearCosmetics();
  }
  render();
});
setSkin(skins.find((s) => s.id === "fantasy"));
reset();
requestAnimationFrame(loop);
