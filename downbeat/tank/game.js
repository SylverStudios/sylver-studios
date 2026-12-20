import { BEAT_MS, EARLY_MS, LATE_MS } from "../core.mjs";
import { tankAudio } from "./audio.js";
import { BAR_MS, KITS, createTankRun } from "./core.mjs";

const $ = (id) => document.getElementById(id);
const canvas = $("scene");
const g = canvas.getContext("2d");
const art = window.NightSprites;
const audio = tankAudio();
const encounters = {
  gate: {
    title: "I · THE SUNKEN BELL",
    name: "The Bellwether",
    stage: "foundry",
    sprite: "warden",
  },
  moth: {
    title: "II · THE MIRROR SHAFT",
    name: "The Velvet Moth",
    stage: "grotto",
    sprite: "moth",
  },
};
const glyphs = {
  blade: "M3 15l3-3m-2-2 4 4m-1-3 2-5 7-4-3 7-5 3",
  ward: "M4 3h10v6c0 3-3 5-5 6-2-1-5-3-5-6zM9 6v5m-2-3h4",
  left: "M5 3h6l3 3-3 3H5L2 6zm3 6v6",
  right: "M11 2l4 4-4 4-4-4zm-2 6-6 6m1-3 3 3",
};
const sides = { q: "#ffce81", w: "#dbc0ff" };
let kit = "shield";
let boss = "gate";
let muted = false;
let run;
let preview;
let practice = false;
let token = 0;
let ready = false;
let paused = null;
let eventCursor = 0;
let guideCursor = 0;
let reactions = {};
let lastScore;
let lastLive;
let lastArena;

function icon(name) {
  return `<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[name]}"/></svg>`;
}

function setHtml(id, markup) {
  const element = $(id);
  if (element._markup === markup) {
    return;
  }
  element._markup = markup;
  element.innerHTML = markup;
}

function setText(id, text) {
  const element = $(id);
  if (element.textContent !== String(text)) {
    element.textContent = text;
  }
}

function mark(key, text, style = "", data = "") {
  const [glyph, hand] = KITS[kit].hands[key];
  return `<span class="mark ${style}" data-key="${key}" ${data} title="${text ? `${text} · ` : ""}${hand}">${icon(glyph)}<kbd>${key.toUpperCase()}</kbd>${text ? `<span>${text}</span>` : ""}</span>`;
}

function moment(bar, beat) {
  return bar.call?.beat === beat
    ? `<span class="moment ${bar.call.actor}${bar.landed ? " landed" : ""}">${bar.interrupted ? "BROKEN ×1.75" : bar.call.cue}</span>`
    : "";
}

function recommendation(engine, bar) {
  if (bar.kind === "slam") {
    return "W Brace is safer";
  }
  if (bar.kind === "charge") {
    return engine.canInterrupt(bar) ? "Q Break replaces W on 2" : "Break cooling · W Brace";
  }
  if (bar.kind === "rally" || bar.kind === "break") {
    return "Q Press on 1 stacks damage";
  }
  return "Q Press or W Brace";
}

function upcoming(engine, bar, prior, clock, holding) {
  if (!bar) {
    return `<div class="next-index">FINAL BAR <span>Finish the phrase.</span></div>`;
  }
  const one = bar.notes[0];
  const opening = (key, title) => {
    const status =
      one.accepted?.key === key
        ? "locked"
        : one.accepted
          ? "skipped"
          : !holding && clock >= one.at - EARLY_MS
            ? "ready"
            : "";
    return mark(key, title, `choice ${status}`);
  };
  const conditional = engine.canInterrupt(prior) && !prior.landed && engine.canInterrupt(bar);
  const labels = Array.from({ length: 4 }, (_, i) => {
    const notes = bar.notes.filter((note) => Math.floor(note.beat) === i);
    const notesHtml =
      i === 0
        ? opening("q", "Press") + opening("w", "Brace")
        : notes.map((note) => mark(note.key, note.beat % 1 ? "&amp;" : "")).join("");
    const replacement = engine.canInterrupt(bar) && i === 1 ? mark("q", "Break", "alt") : "";
    return `<div class="next-beat"><b>${i + 1}</b>${notesHtml || `<span class="rest">—</span>`}${replacement}${moment(bar, i)}</div>`;
  }).join("");
  return `<div class="next-index">NEXT · BAR ${bar.index + 1}<span>${conditional ? "Break if you save it this bar" : recommendation(engine, bar)}</span></div><div class="next-beats">${labels}</div>`;
}

function noteData(step, move) {
  return `data-note="${step}" data-move="${move}"`;
}

function chart(engine, bar) {
  return Array.from({ length: 4 }, (_, beat) => {
    const note = bar.notes.find((entry) => entry.beat === beat);
    const off = bar.notes.find((entry) => entry.beat === beat + 0.5);
    const start =
      beat === 0
        ? [
            mark("q", "Press", "choice", noteData(0, "press")),
            mark("w", "Brace", "choice", noteData(0, "brace")),
          ]
        : [
            note
              ? mark(note.key, "", "", noteData(beat, "strike"))
              : `<span class="rest">REST</span>`,
            beat === 1 && bar.kind === "charge"
              ? mark(
                  "q",
                  engine.canInterrupt(bar) || bar.interrupted ? "Break" : "Cooling",
                  `alt${engine.canInterrupt(bar) || bar.interrupted ? "" : " cooling"}`,
                  noteData(beat, "interrupt"),
                )
              : "",
          ];
    const tail =
      beat === 0
        ? start[1]
        : off
          ? mark(off.key, "", "", noteData(beat + 0.5, "strike"))
          : `<span class="rest" aria-label="Offbeat rest">—</span>`;
    return `<div class="beat" data-beat="${beat}"><div class="beat-head"><b>${beat + 1}</b><span>${beat === 0 ? "CHOOSE" : "BEAT"}</span>${beat > 0 ? `<span class="and">&amp;</span>` : ""}</div><div class="notes"><div class="at">${beat === 0 ? start[0] : start.join("")}</div><div class="at off">${tail}</div></div><div>${moment(bar, beat)}</div></div>`;
  }).join("");
}

function updateScore(view, clock = view.t) {
  const engine = run ?? preview;
  const { bar, next } = view;
  const count = Boolean(run) && clock < 0;
  const active = run && !count && view.phase === "playing";
  const beat = Math.max(0, (clock - bar.index * BAR_MS) / BEAT_MS);
  const current = Math.floor(beat);
  const prep = Math.max(1, Math.min(4, Math.floor((clock + BAR_MS) / BEAT_MS) + 1));
  setText(
    "score-kicker",
    !run
      ? "THE TANK SCORE"
      : practice
        ? "REHEARSAL · PLAY ALONG"
        : `THE TANK SCORE · BAR ${String(bar.index + 1).padStart(2, "0")}`,
  );
  setText(
    "score-title",
    !run
      ? "Read the groove"
      : paused !== null
        ? "Picking up…"
        : count
          ? `Count in · ${prep}`
          : bar.stance === "brace"
            ? "Brace · 75% cover"
            : bar.stance === "press"
              ? "Press · ×2 strikes"
              : "Beat 1 sets your stance",
  );
  const callText = !run
    ? `<strong>One choice each bar</strong>Q Press doubles damage · W Brace cuts incoming damage by 75%`
    : practice
      ? `<strong>Listen or play along</strong>Guide plays Q on 1. You can choose either.`
      : `<strong>${bar.call.label} on ${bar.call.beat + 1} · ${recommendation(engine, bar)}</strong>${bar.call.detail}${bar.interrupted ? " · cancelled" : ""}`;
  setHtml("story", callText);
  const scoreKey = `${kit}/${bar.index}/${bar.kind}/${engine.canInterrupt(bar)}/${bar.interrupted}/${bar.landed}`;
  if (lastScore !== scoreKey) {
    setHtml("bar", chart(engine, bar));
    lastScore = scoreKey;
    lastLive = null;
  }
  setHtml(
    "next",
    run
      ? upcoming(engine, next, bar, clock, view.hold || paused !== null)
      : `<div class="next-index">READ LEFT TO RIGHT<span>Play solid notes on the beat or &amp;</span></div><div class="next-index">ON THE ONE<span>Pick Q or W, not both. Miss it? Keep playing the bar.</span></div>`,
  );
  $("needle").hidden = !active || paused !== null;
  if (active) {
    $("needle").style.left = `${Math.min(99.8, beat * 25)}%`;
  }
  const liveKey = [
    active ? current : -1,
    view.hold,
    paused !== null,
    ...bar.notes.map((note) =>
      [
        note.status,
        note.accepted?.move,
        clock >= note.at - EARLY_MS && clock < note.at + LATE_MS,
      ].join(":"),
    ),
  ].join("/");
  if (liveKey !== lastLive) {
    lastLive = liveKey;
    for (const cell of $("bar").children) {
      cell.classList.toggle("current", active && Number(cell.dataset.beat) === current);
    }
    for (const element of $("bar").querySelectorAll("[data-note]")) {
      const note = bar.notes.find((entry) => entry.beat === Number(element.dataset.note));
      const chosen = note.accepted?.move === element.dataset.move;
      element.classList.toggle("hit", note.status === "hit" && chosen);
      element.classList.toggle("locked", note.status === "locked" && chosen);
      element.classList.toggle("skipped", Boolean(note.accepted) && !chosen);
      element.classList.toggle(
        "miss",
        note.status === "miss" && element.dataset.move !== "interrupt",
      );
      element.classList.toggle(
        "ready",
        Boolean(run) &&
          paused === null &&
          !view.hold &&
          note.status === "upcoming" &&
          !element.classList.contains("cooling") &&
          clock >= note.at - EARLY_MS &&
          clock < note.at + LATE_MS,
      );
    }
  }
  setText(
    "timing",
    view.hold
      ? "Wait for the next light."
      : "Play solid notes, including & · dashed Break replaces W on 2.",
  );
}

function hpDisplay(id, ratio) {
  const element = $(id);
  const value = Math.round(ratio * 100);
  element.firstElementChild.style.width = `${value}%`;
  element.setAttribute("aria-valuenow", value);
}

function scene(view, clock) {
  const { bar, phase } = view;
  const frame = encounters[boss];
  const t = run ? clock : 0;
  const beat = (((t / BEAT_MS) % 4) + 4) % 4;
  const pulse = beat % 1;
  const count = run && clock < 0;
  const age = (event) => (event ? clock - event.at : Infinity);
  const recent = (event, ms) => age(event) >= 0 && age(event) < ms;
  const threatAt =
    bar.call?.actor === "boss" ? bar.index * BAR_MS + bar.call.beat * BEAT_MS : Infinity;
  const windup =
    Boolean(run) && !count && !bar.interrupted && clock >= threatAt - BEAT_MS && clock < threatAt;
  const planned =
    run && phase === "playing"
      ? [...bar.notes, ...(view.next?.notes.slice(0, 1) ?? [])].find(
          (note) => note.at >= clock && note.at - clock < 220 && note.status !== "miss",
        )
      : null;
  const guide =
    practice && run && phase === "playing"
      ? bar.notes.findLast((note) => note.at <= clock && clock - note.at < 165)
      : null;
  const hit = recent(reactions.tank, 205)
    ? reactions.tank
    : guide
      ? { at: guide.at, key: guide.key, move: "guide" }
      : null;
  const hand = hit?.key ?? planned?.accepted?.key ?? planned?.key;
  const guarding = bar.stance === "brace";
  const progress = hit ? age(hit) / 205 : planned ? 1 - (planned.at - clock) / 220 : 0;
  const transform = { t: t / 1000, beat: pulse, bar: Math.floor(beat), x: 0, y: 0, scale: 3 };

  g.save();
  g.scale(1, 2 / 3);
  art.drawStage(g, frame.stage, transform);
  g.restore();
  const common = { beat: pulse, scale: 3.15, shadow: true };
  const healer = recent(reactions.healer, 470);
  const archer = recent(reactions.archer, 390);
  art.drawHero(g, "healer", 158, 303, {
    ...common,
    pose: healer ? "contact" : "idle",
    action: "answer",
    p: healer ? age(reactions.healer) / 470 : 0,
  });
  art.drawHero(g, "archer", 268, 291, {
    ...common,
    pose: archer ? "contact" : "idle",
    action: "answer",
    p: archer ? age(reactions.archer) / 390 : 0,
  });
  const tankPose =
    phase === "won"
      ? "cheer"
      : phase === "lost"
        ? "down"
        : hit
          ? progress < 0.52
            ? "contact"
            : "recover"
          : planned
            ? "windup"
            : guarding
              ? "guard"
              : "idle";
  art.drawHero(g, "tank", 415, 295, {
    ...common,
    pose: tankPose,
    p: hit ? (progress < 0.52 ? progress / 0.52 : (progress - 0.52) / 0.48) : progress,
    action: hand === "w" ? "answer" : "weapon",
    weapon: kit === "mace" ? "twin" : "blade",
    scale: 3.5,
  });

  const bossHurt = recent(reactions.boss, 170);
  const bossImpact = !bar.interrupted && recent(reactions.swing, 310);
  const broken = bar.empowered === "break";
  art.drawBoss(g, frame.sprite, 725, 273, {
    ...common,
    pose:
      phase === "won"
        ? "defeat"
        : bossImpact
          ? "impact"
          : windup
            ? "windup"
            : broken
              ? "stagger"
              : bossHurt
                ? "hurt"
                : "idle",
    p:
      phase === "won"
        ? 0.7
        : bossImpact
          ? age(reactions.swing) / 310
          : windup
            ? 1 - (threatAt - clock) / BEAT_MS
            : broken
              ? pulse
              : bossHurt
                ? age(reactions.boss) / 170
                : 0,
    beatIndex: Math.floor(beat),
    aim: { x: -1, y: 0 },
    scale: 3.7,
  });

  if (guarding && run) {
    g.strokeStyle = "#ffd498b8";
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(415, 269, 62, 50, 0, -0.75, 1.3);
    g.stroke();
  }
  if (hit && progress < 0.67) {
    const x = hand === "q" ? 461 : 386;
    const y = hand === "q" ? 263 : 237;
    g.globalAlpha = 1 - progress;
    g.fillStyle = sides[hand];
    for (let i = 0; i < 5; i++) {
      g.fillRect(x + (hand === "q" ? 1 : -1) * (i + 3) * progress * 12, y + (i - 2) * 10, 6, 4);
    }
    g.globalAlpha = 1;
  }
  let callout = "";
  if (paused !== null) {
    callout = "Listen for the two pickup ticks";
  } else if (count) {
    callout = practice
      ? "Listen for the guide. Tap along when ready."
      : "Read beat 1. Q Press or W Brace.";
  } else if (windup) {
    callout = `Windup · ${bar.call.label} on ${bar.call.beat + 1}`;
  } else if (recent(reactions.impact, 470)) {
    const event = reactions.impact;
    callout = event.blocked
      ? `Brace absorbed ${event.blocked} · −${event.damage} HP`
      : `Boss hit · −${event.damage} HP`;
  } else if (hit?.move === "interrupt") {
    callout = "Interrupted · boss exposed";
  } else if (bossImpact) {
    callout = `Contact · beat ${reactions.swing.beat + 1}`;
  } else if (healer) {
    callout = "Cantor’s rally · ×1.5 strikes";
  } else if (archer) {
    callout = "Archer’s break · ×1.75 strikes";
  } else if (recent(reactions.miss, 300)) {
    callout = "Missed one · keep the beat";
  }
  if (lastArena !== callout) {
    setText("reaction", callout);
    $("reaction").hidden = !callout;
    lastArena = callout;
  }
  hpDisplay("party-health", view.hp / 100);
  hpDisplay("boss-health", view.bossHp / view.maxBossHp);
}

function drain() {
  for (; eventCursor < run.events.length; eventCursor++) {
    const event = run.events[eventCursor];
    switch (event.type) {
      case "armed":
        voice(event);
        break;
      case "hit":
        reactions.tank = event;
        if (event.damage) {
          reactions.boss = event;
        }
        break;
      case "miss":
        reactions.miss = event;
        break;
      case "impact":
        reactions.impact = event;
        audio.cue("impact", event.at);
        break;
      case "threat":
        reactions.swing = event;
        break;
      case "rally":
        reactions.healer = event;
        audio.cue("healer", event.at);
        break;
      case "break":
        reactions.archer = event;
        audio.cue("archer", event.at);
        break;
      case "won":
      case "lost":
        audio.cue(event.type === "won" ? "win" : "loss", event.at);
        break;
    }
  }
}

function voice({ key, move, resolveAt }) {
  audio.percussion(kit, key, resolveAt);
  if (move === "interrupt") {
    audio.cue("tank", resolveAt);
  }
}

function playGuide(clock) {
  if (!practice || clock < -160) {
    return;
  }
  const pattern = KITS[kit].phrase;
  for (;;) {
    const [beat, key] = pattern[guideCursor % pattern.length];
    const at = (Math.floor(guideCursor / pattern.length) * 4 + beat) * BEAT_MS;
    if (at > clock + 135) {
      break;
    }
    if (at >= clock - 24) {
      audio.percussion(kit, key, at, 0.48);
    }
    guideCursor++;
  }
}

function frame(now, generation) {
  if (!run || generation !== token) {
    return;
  }
  const clock = audio.time(now);
  if (paused !== null && clock >= paused) {
    paused = null;
    lastLive = null;
  }
  if (paused === null) {
    run.advance(clock);
    drain();
    playGuide(clock);
  }
  const view = run.view();
  const visual = paused ?? view.t;
  updateScore(view, visual);
  scene(view, visual);
  if (view.phase === "playing") {
    requestAnimationFrame((time) => frame(time, generation));
  } else {
    ready = false;
    setText("result-title", view.phase === "won" ? "Boss down." : "Set ended.");
    setText(
      "result-score",
      `${view.hits} played · ${view.misses} missed · ${view.hp}% party health`,
    );
    $("finish").hidden = false;
    $("again").focus();
    setTimeout(() => {
      if (generation === token) {
        audio.stop();
      }
    }, 1050);
  }
}

function setup() {
  token++;
  audio.stop();
  run = null;
  ready = false;
  paused = null;
  reactions = {};
  preview = createTankRun({ kit, boss, practice: true });
  preview.advance(-BAR_MS);
  $("field").classList.add("setup");
  $("setup").hidden = false;
  $("back").hidden = true;
  $("finish").hidden = true;
  $("shield").setAttribute("aria-pressed", kit === "shield");
  $("mace").setAttribute("aria-pressed", kit === "mace");
  setText("act", encounters[boss].title);
  setText("boss-name", encounters[boss].name);
  setHtml("stage-mode", `<i></i> ${KITS[kit].style}`);
  setHtml(
    "hands",
    Object.entries(KITS[kit].hands)
      .map(
        ([key, [glyph, label]]) =>
          `<button type="button" class="hand" data-key="${key}" aria-label="${key.toUpperCase()} · ${label}">${icon(glyph)}<kbd>${key.toUpperCase()}</kbd> ${label}</button>`,
      )
      .join(""),
  );
  updateScore(preview.view());
  scene(preview.view(), 0);
}

async function start(rehearse) {
  const generation = ++token;
  practice = rehearse;
  audio.stop();
  run = createTankRun({ kit, boss, seed: Math.floor(Math.random() * 0x1_00_00_00_00), practice });
  ready = false;
  eventCursor = 0;
  guideCursor = 0;
  paused = null;
  reactions = {};
  $("field").classList.remove("setup");
  $("setup").hidden = true;
  $("back").hidden = false;
  $("finish").hidden = true;
  $("back").focus({ preventScroll: true });
  await audio.unlock();
  if (generation !== token) {
    return;
  }
  audio.start(-BAR_MS);
  for (let i = 0; i < 4; i++) {
    audio.cue("count", -BAR_MS + i * BEAT_MS, { step: i, percussive: true });
  }
  ready = true;
  if (document.hidden) {
    suspend();
  } else {
    requestAnimationFrame((time) => frame(time, generation));
  }
}

function suspend() {
  if (!run || !ready) {
    return;
  }
  token++;
  paused = run.view().t;
  audio.stop();
  ready = false;
}

function press(key) {
  if (!run) {
    const generation = token;
    void audio.unlock().then(() => {
      if (generation !== token) {
        return;
      }
      audio.start(-BAR_MS);
      audio.percussion(kit, key, -BAR_MS);
      setTimeout(() => {
        if (generation === token && !run) {
          audio.stop();
        }
      }, 450);
    });
  } else if (ready && paused === null && !document.hidden) {
    run.press(key, audio.time(performance.now()));
    drain();
  }
}

$("shield").onclick = () => {
  kit = "shield";
  setup();
};
$("mace").onclick = () => {
  kit = "mace";
  setup();
};
$("boss").onchange = () => {
  boss = $("boss").value;
  setup();
};
$("start").onclick = () => start(false);
$("practice").onclick = () => start(true);
$("again").onclick = () => start(practice);
$("back").onclick = () => {
  setup();
  $("start").focus({ preventScroll: true });
};
$("sound").onclick = () => {
  muted = !muted;
  audio.mute(muted);
  $("sound").setAttribute("aria-pressed", String(!muted));
  setText("sound", muted ? "Sound off" : "Sound on");
};
$("hands").addEventListener("click", (event) => {
  const pad = event.target.closest("button");
  if (event.detail === 0 && pad) {
    press(pad.dataset.key);
  }
});
$("hands").addEventListener("pointerdown", (event) => {
  const pad = event.target.closest("button");
  if (event.button === 0 && pad) {
    press(pad.dataset.key);
  }
});
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && run) {
    setup();
    $("start").focus({ preventScroll: true });
    return;
  }
  const key = event.code === "KeyQ" ? "q" : event.code === "KeyW" ? "w" : event.key.toLowerCase();
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || !["q", "w"].includes(key)) {
    return;
  }
  if (event.target instanceof HTMLSelectElement && !run) {
    return;
  }
  event.preventDefault();
  press(key);
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (paused !== null && ready) {
      token++;
      ready = false;
      audio.stop();
    } else {
      suspend();
    }
  } else if (paused !== null && run?.view().phase === "playing") {
    const generation = ++token;
    audio.start(paused, true);
    const { bar, next } = run.view();
    for (const note of [...bar.notes, ...(next?.notes ?? [])]) {
      if (note.status === "locked") {
        voice(note.accepted);
      }
    }
    ready = true;
    requestAnimationFrame((time) => frame(time, generation));
  }
});
$("shield").insertAdjacentHTML("afterbegin", icon("ward"));
$("mace").insertAdjacentHTML("afterbegin", icon("left"));
setup();
