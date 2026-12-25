import { KITS } from "../core.mjs";
import { rollingAudio } from "./audio.js";
import { FILLS, flip, rollingRun } from "./core.mjs";

const $ = (id) => document.getElementById(id);
const g = $("scene").getContext("2d");
const art = window.NightSprites;
const sound = rollingAudio();
const arenas = {
  gate: ["The Bellwether", "I · THE SUNKEN BELL", "foundry", "warden"],
  moth: ["The Velvet Moth", "II · THE MIRROR SHAFT", "grotto", "moth"],
};
const glyphs = {
  blade: "M3 15l3-3m-2-2 4 4m-1-3 2-5 7-4-3 7-5 3",
  ward: "M4 3h10v6c0 3-3 5-5 6-2-1-5-3-5-6zM9 6v5m-2-3h4",
  left: "M5 3h6l3 3-3 3H5L2 6zm3 6v6",
  right: "M11 2l4 4-4 4-4-4zm-2 6-6 6m1-3 3 3",
  switch: "M3 6h11m-4-4 4 4-4 4m5 2H4m4-4-4 4 4 4",
  fill: "M10 2 4 10h5l-1 6 6-8H9z",
};
const labels = { attack: "Attack", brace: "Brace", fill: "Fill" };
let kit = "shield";
let boss = "gate";
let tempo = 80;
let rehearsal = false;
let muted = false;
let run;
let chart;
let token = 0;
let live = false;
let paused = null;
let eventCursor = 0;
let musicCursor = 0;
let reactions = {};
let beatWidth = 0;

function html(id, text) {
  const node = $(id);
  if (node._content !== text) {
    node._content = text;
    node.innerHTML = text;
  }
}

function words(id, text) {
  const node = $(id);
  if (node.textContent !== text) {
    node.textContent = text;
  }
}

function glyph(key) {
  const shape = key === "e" ? "switch" : key === "r" ? "fill" : KITS[kit].hands[key][0];
  return `<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="square" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[shape]}"/></svg>`;
}

function keyMark(key) {
  return `${glyph(key)}<kbd>${key.toUpperCase()}</kbd>`;
}

function timeWindow(note, time, meter) {
  return time >= note.at - meter.early && time < note.at + meter.late;
}

function panel(engine, bar, view, t) {
  const mode = engine.projectedMode(bar.index);
  const alternate = engine.available(bar.index, "break") && !bar.interrupted;
  const pulses = Array.from(
    { length: 4 },
    (_, i) =>
      `<div class="pulse${bar.notes.some((note) => Math.floor(note.step) === i) ? "" : " rest"}"><b>${i + 1}</b><em>&amp;</em>${bar.notes.some((note) => Math.floor(note.step) === i) ? "" : "<span>—</span>"}</div>`,
  ).join("");
  const marks = bar.notes
    .map((note) => {
      const key = note.input?.key ?? note.key;
      const ready =
        run && paused === null && note.status === "upcoming" && timeWindow(note, t, view.meter);
      return `<span class="note ${note.status}${ready ? " ready" : ""}" data-step="${note.step}" data-key="${key}" style="--step:${note.step}" aria-label="${key.toUpperCase()} at ${note.step + 1}">${keyMark(key)}</span>`;
    })
    .join("");
  const regular = bar.notes.find((note) => note.step === 1);
  const canShowBreak = alternate && regular?.status === "upcoming";
  const breakReady = canShowBreak && run && paused === null && timeWindow(regular, t, view.meter);
  const insert = canShowBreak
    ? `<span class="note alt${breakReady ? " ready" : ""}" data-key="q" style="--step:1"><b>Q</b> Break</span>`
    : "";
  const call = bar.call
    ? `<span class="event-mark ${bar.call.source}${bar.landed ? " landed" : ""}" style="--step:${bar.call.beat}" title="${bar.call.title} on beat ${bar.call.beat + 1}">${bar.interrupted ? "BROKEN" : bar.call.badge}</span>`
    : "";
  return `<div class="bar" data-bar="${bar.index + 1}" data-mode="${mode}"><div class="bar-head mono">BAR ${String(bar.index + 1).padStart(2, "0")} <span>· ${labels[mode]}</span></div><div class="pulses">${pulses}</div>${marks}${insert}${call}</div>`;
}

function optionCards(engine, view, clock) {
  const current = view.bars[view.index];
  const currentOne = current.notes[0];
  const target = clock < currentOne.at + view.meter.late ? current : view.bars[view.index + 1];
  const note = target?.notes[0];
  const index = target?.index;
  const key = note?.input?.key;
  const targetStance = key === "e" && note.status === "hit" ? view.stance : flip(view.stance);
  const downbeat = index === undefined ? "Set ending" : `Bar ${index + 1} · beat 1`;
  const cooling = index !== undefined && index < view.fillReady && key !== "r";
  const ready =
    run && paused === null && note?.status === "upcoming" && timeWindow(note, clock, view.meter);
  const preview = Array.from({ length: 4 }, (_, beat) => {
    const notes = FILLS[kit]
      .filter(([step]) => Math.floor(step) === beat)
      .map(
        ([step, hand]) =>
          `<i data-key="${hand}">${hand.toUpperCase()}${step % 1 ? "&amp;" : ""}</i>`,
      )
      .join("");
    return `<span class="mini-beat" title="Beat ${beat + 1}">${notes || "—"}</span>`;
  }).join("");
  const eArmed = key === "e";
  const rArmed = key === "r";
  const eTip = `${downbeat}${eArmed ? " · chosen" : targetStance === "brace" ? " · 75% cover" : " · ×2"}`;
  const rTip = cooling
    ? `Ready bar ${view.fillReady + 1}`
    : rArmed
      ? "Chosen · returns after bar"
      : downbeat;
  return `<button class="optional${eArmed ? " armed" : ready ? " ready" : ""}" data-key="e" type="button" aria-label="E: ${labels[targetStance]} on ${downbeat}"><kbd>E</kbd><span>Switch to ${labels[targetStance]}<span>${eTip}</span></span></button>
  <button class="optional${rArmed ? " armed" : ready && !cooling ? " ready" : ""}" data-key="r" type="button" aria-disabled="${cooling}" aria-label="R: one-bar fill, ${rTip}"><kbd>R</kbd><span>One-bar fill · ×3<span class="pattern">${preview}</span><span>${rTip}</span></span></button>`;
}

function layoutLane() {
  beatWidth = $("lane").clientWidth / 8.78;
  $("strip").style.setProperty("--bar-width", `${beatWidth * 4}px`);
}

function renderScore(engine, view, clock) {
  const { meter } = view;
  const position = Math.max(-0.27, clock / meter.beat);
  const start = Math.max(0, view.index - 1);
  const mode = view.bars[view.index].mode ?? view.stance;
  const count = run && clock < 0;
  const countBeat = Math.max(1, Math.min(4, Math.floor((clock + meter.bar) / meter.beat) + 1));
  const previous = view.bars[view.index - 1];
  const returned =
    previous?.mode === "fill" && mode !== "fill" && clock < view.index * meter.bar + meter.beat;
  words(
    "score-meta",
    `${run && rehearsal ? "REHEARSAL" : "ROLLING SCORE"} / 4⁄4 / ${meter.bpm} BPM`,
  );
  words(
    "score-title",
    paused !== null ? "Two pickup ticks" : count ? `Count in · ${countBeat}` : "Play at the line",
  );
  const description =
    mode === "fill"
      ? `×3 · then ${labels[view.stance]}`
      : returned
        ? "Returned from fill"
        : mode === "attack"
          ? "×2 strikes"
          : "75% cover";
  html(
    "mode-display",
    `<strong class="${mode}">${labels[mode]}</strong><span>${description}</span>`,
  );
  html(
    "strip",
    view.bars
      .slice(start, start + 4)
      .map((bar) => panel(engine, bar, view, clock))
      .join(""),
  );
  $("strip").style.transform = `translate3d(${(start * 4 - position) * beatWidth}px,0,0)`;
  html("options", optionCards(engine, view, clock));
}

function scene(view, t) {
  const bar = view.bars[view.index];
  const [, , stage, bossSprite] = arenas[boss];
  const beat = view.meter.beat;
  const pulse = (((t / beat) % 1) + 1) % 1;
  const common = { scale: 3.15, beat: pulse, shadow: true };
  const age = (event) => (event ? (t - event.at) / beat : Infinity);
  const recent = (event, duration) => age(event) >= 0 && age(event) < duration;
  const strike = reactions.hit;
  const hit = recent(strike, 0.39);
  const guide =
    rehearsal &&
    run &&
    !hit &&
    bar.notes.findLast((note) => t >= note.at && t < note.at + beat * 0.29);
  const hand = hit ? strike.key : guide?.key;
  const guarding = bar.mode === "brace";
  const soon = run && bar.notes.find((note) => note.at >= t && note.at < t + beat * 0.31);
  const heal = recent(reactions.rally, 0.8);
  const aim = recent(reactions.opening, 0.8);
  const contact =
    bar.call?.source === "boss" ? bar.index * view.meter.bar + bar.call.beat * beat : Infinity;
  const winding = run && t >= 0 && t < contact && t > contact - beat * 1.1;
  const impact =
    !bar.interrupted && (recent(reactions.slam, 0.52) || recent(reactions.charge, 0.52));
  const guardOrHit =
    view.phase === "lost"
      ? "down"
      : view.phase === "won"
        ? "cheer"
        : hit || guide
          ? "contact"
          : soon
            ? "windup"
            : guarding
              ? "guard"
              : "idle";
  const cast = { ...common, pose: "contact", action: "answer", p: 0.65 };
  g.save();
  g.scale(1, 2 / 3);
  art.drawStage(g, stage, { t: t / 1000, beat: pulse, bar: Math.floor(t / beat) % 4, scale: 3 });
  g.restore();
  art.drawHero(g, "healer", 152, 302, heal ? cast : common);
  art.drawHero(g, "archer", 267, 291, aim ? cast : common);
  art.drawHero(g, "tank", 416, 294, {
    ...common,
    scale: 3.5,
    pose: guardOrHit,
    weapon: kit === "mace" ? "twin" : "blade",
    action: (hand ?? soon?.key) === "w" ? "answer" : "weapon",
    p: hit
      ? age(strike) / 0.39
      : guide
        ? (t - guide.at) / (beat * 0.29)
        : soon
          ? 1 - (soon.at - t) / (beat * 0.31)
          : 0,
  });
  art.drawBoss(g, bossSprite, 725, 280, {
    ...common,
    scale: 3.55,
    aim: { x: -1, y: 0 },
    beatIndex: Math.floor(t / beat),
    pose:
      view.phase === "won"
        ? "defeat"
        : winding
          ? "windup"
          : impact
            ? "impact"
            : bar.bonus > 1.5
              ? "stagger"
              : hit
                ? "hurt"
                : "idle",
    p: winding ? 1 - (contact - t) / (beat * 1.1) : impact ? pulse / 0.52 : 0.65,
  });
  if (guarding && run) {
    g.strokeStyle = "#a6efd3a8";
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(416, 269, 61, 49, 0, -0.8, 1.3);
    g.stroke();
  }
  if (hand) {
    g.fillStyle = hand === "w" ? "#ddc1ff" : hand === "q" ? "#ffd58c" : "#a8f5d9";
    const x = hand === "w" ? 374 : 465;
    const y = hand === "w" ? 245 : 266;
    for (let i = 0; i < 5; i++) {
      g.fillRect(x + (i - 2) * 13, y - i * 9, 4, 4);
    }
  }
  const count = run && t < 0;
  const hitDamage = recent(reactions.impact, 0.62);
  const label =
    paused !== null
      ? "Pickup · listen for two ticks"
      : count
        ? "Listen. Your first Q is on one."
        : winding
          ? `${bar.call.title} coming on ${bar.call.beat + 1}`
          : hitDamage
            ? reactions.impact.covered
              ? `Covered · −${reactions.impact.damage} HP`
              : `Boss hit · −${reactions.impact.damage} HP`
            : hit && strike.move === "break"
              ? "Broken · ×1.75 damage"
              : heal
                ? "Cantor rally · ×1.5 damage"
                : aim
                  ? "Archer opening · ×1.75 damage"
                  : "";
  words("stage-event", label);
  $("stage-event").hidden = !label;
  $("party").value = view.hp;
  $("enemy").value = (view.bossHp / view.maxBoss) * 100;
}

function voice(input) {
  if (input.move === "switch" || input.move === "fill") {
    sound.accent(input.at);
  } else {
    sound.hand(kit, input.key, input.at);
    if (input.move === "break") {
      sound.cue("tank", input.at);
    }
  }
}

function drain() {
  for (; eventCursor < run.events.length; eventCursor++) {
    const event = run.events[eventCursor];
    reactions[event.type] = event;
    if (event.type === "armed") {
      voice(event);
    } else if (event.type === "rally" || event.type === "opening" || event.type === "impact") {
      sound.cue({ rally: "healer", opening: "archer", impact: "impact" }[event.type], event.at);
    } else if (event.type === "won" || event.type === "lost") {
      sound.cue(event.type === "won" ? "win" : "loss", event.at);
    }
  }
}

function pump(view, t) {
  const half = view.meter.beat / 2;
  while (musicCursor * half <= t + 120) {
    const eighth = musicCursor++;
    const at = eighth * half;
    const i = Math.floor(eighth / 8);
    const bar = view.bars[i];
    if (!bar || at < t - 35) {
      continue;
    }
    sound.backing(run.projectedMode(i), eighth % 8, at);
    if (eighth % 8 === 0 && view.bars[i - 1]?.mode === "fill") {
      sound.accent(at);
    }
    if (rehearsal) {
      const note = bar.notes.find((entry) => entry.step * 2 === eighth % 8);
      if (note && note.status === "upcoming") {
        sound.hand(kit, note.key, at, 0.46);
      }
    }
  }
}

function frame(now, generation) {
  if (!run || generation !== token) {
    return;
  }
  const clock = sound.time(now);
  if (paused !== null && clock >= paused) {
    paused = null;
  }
  if (paused === null) {
    run.advance(clock);
    drain();
    pump(run.view(), clock);
  }
  const view = run.view();
  renderScore(run, view, view.t);
  scene(view, view.t);
  if (view.phase === "playing") {
    requestAnimationFrame((time) => frame(time, generation));
  } else {
    live = false;
    $("finish").hidden = false;
    words("result", view.phase === "won" ? "Boss down." : "Set ended.");
    words("result-stats", `${view.hits} played · ${view.misses} missed · ${view.hp}% party health`);
    $("again").focus({ preventScroll: true });
    setTimeout(() => {
      if (generation === token) {
        sound.stop();
      }
    }, 1350);
  }
}

function picked() {
  run = null;
  token++;
  live = false;
  paused = null;
  reactions = {};
  sound.stop();
  const [name, title] = arenas[boss];
  words("boss-name", name);
  words("arena-title", title);
  words("kit-style", KITS[kit].style);
  words("arena-tempo", `${tempo} BPM · 4/4`);
  words("stage-event", "");
  $("field").classList.add("setup");
  $("setup").hidden = false;
  $("back").hidden = true;
  $("finish").hidden = true;
  $("shield").setAttribute("aria-pressed", String(kit === "shield"));
  $("mace").setAttribute("aria-pressed", String(kit === "mace"));
  html(
    "hands",
    Object.entries(KITS[kit].hands)
      .map(
        ([key, [, name]]) =>
          `<button type="button" class="hand" data-key="${key}"><span class="hand-glyph" data-key="${key}">${keyMark(key)}</span>${name}</button>`,
      )
      .join(""),
  );
  chart = rollingRun({ kit, boss, tempo });
  layoutLane();
  renderScore(chart, chart.view(), 0);
  scene(chart.view(), 0);
}

async function start(practice) {
  sound.stop();
  const generation = ++token;
  rehearsal = practice;
  run = rollingRun({
    kit,
    boss,
    tempo,
    practice,
    seed: Math.floor(Math.random() * 0x1_00_00_00_00),
  });
  eventCursor = 0;
  musicCursor = 0;
  reactions = {};
  paused = null;
  $("field").classList.remove("setup");
  $("setup").hidden = true;
  $("back").hidden = false;
  $("finish").hidden = true;
  $("back").focus({ preventScroll: true });
  const view = run.view();
  renderScore(run, view, -view.meter.bar);
  await sound.unlock();
  if (generation !== token) {
    return;
  }
  sound.start(view.meter, -view.meter.bar);
  for (let i = 0; i < 4; i++) {
    sound.cue("count", -view.meter.bar + i * view.meter.beat, { step: i, percussive: true });
  }
  live = true;
  if (document.hidden) {
    silence();
  } else {
    requestAnimationFrame((time) => frame(time, generation));
  }
}

function press(key) {
  if (run && live && paused === null && !document.hidden) {
    run.press(key, sound.time(performance.now()));
    drain();
  }
}

function silence() {
  if (run && live) {
    token++;
    paused = run.view().t;
    live = false;
    sound.stop();
  }
}

$("shield").onclick = () => {
  kit = "shield";
  picked();
};
$("mace").onclick = () => {
  kit = "mace";
  picked();
};
$("boss").onchange = () => {
  boss = $("boss").value;
  picked();
};
$("tempo").onchange = () => {
  tempo = Number($("tempo").value);
  picked();
};
$("start").onclick = () => start(false);
$("practice").onclick = () => start(true);
$("back").onclick = () => {
  picked();
  $("start").focus({ preventScroll: true });
};
$("again").onclick = () => start(rehearsal);
$("sound").onclick = () => {
  muted = !muted;
  sound.mute(muted);
  $("sound").setAttribute("aria-pressed", String(!muted));
  words("sound", muted ? "Sound off" : "Sound on");
};
$("sheet").addEventListener("pointerdown", (event) => {
  const button = event.target.closest("button[data-key]");
  if (button && event.button === 0) {
    press(button.dataset.key);
  }
});
$("sheet").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-key]");
  if (button && event.detail === 0) {
    press(button.dataset.key);
  }
});
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && run) {
    picked();
    $("start").focus({ preventScroll: true });
    return;
  }
  const key = event.key.toLowerCase();
  if (
    !run ||
    event.repeat ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    !["q", "w", "e", "r"].includes(key)
  ) {
    return;
  }
  event.preventDefault();
  press(key);
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    silence();
  } else if (paused !== null && run?.view().phase === "playing") {
    const view = run.view();
    const generation = ++token;
    sound.start(view.meter, paused, true);
    musicCursor = Math.max(0, Math.ceil((paused * 2) / view.meter.beat - 1e-7));
    for (const bar of view.bars.slice(view.index, view.index + 2)) {
      for (const note of bar.notes.filter((entry) => entry.status === "locked")) {
        voice(note.input);
      }
    }
    live = true;
    requestAnimationFrame((time) => frame(time, generation));
  }
});
new ResizeObserver(() => {
  layoutLane();
  const engine = run ?? chart;
  const view = engine.view();
  renderScore(engine, view, run ? view.t : 0);
}).observe($("lane"));
picked();
