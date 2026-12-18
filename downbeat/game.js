import { createSound } from "./audio.js";
import { BEAT_MS, BOSSES, ROLES, createFight } from "./core.mjs";

const $ = (id) => document.getElementById(id);
const canvas = $("arena");
const g = canvas.getContext("2d");
const audio = createSound();
const W = 960;
const H = 540;
const art = window.NightSprites;
const points = {
  tank: { x: 415, y: 450, markX: 415, markY: 274 },
  healer: { x: 170, y: 478, markX: 195, markY: 292 },
  archer: { x: 283, y: 462, markX: 273, markY: 273 },
  boss: { x: 724, y: 415, markX: 643, markY: 239 },
};
const motif = {
  guard: { label: "PARRY", icon: "ward", color: "#ffc87a" },
  heal: { label: "MEND", icon: "heal", color: "#a2ffd0" },
  echo: { label: "ECHO", icon: "echo", color: "#a2ffd0" },
  break: { label: "BREAK", icon: "break", color: "#dfb9ff" },
  weapon: { label: "STRIKE", color: "#f9e4bc" },
};
const graphics = {
  gate: { stage: "foundry", boss: "warden" },
  moth: { stage: "grotto", boss: "moth" },
  tank: ["maul", "blade"],
  healer: ["staff", "censer"],
  archer: ["bow", "crossbow"],
};
let game = null;
let config = {};
let manual = false;
let muted = false;
let generation = 0;
let cursor = 0;
let reactions = [];
let notice = null;
let lateNotice = null;
let finishAt = null;
let liveReady = false;
let pauseAt = null;
let pickup = [];
let pickupTicks = 0;

function clamp(value, low = 0, high = 1) {
  return Math.min(high, Math.max(low, value));
}

function rect(x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), w, h);
}

function line(x, y, xx, yy, color, width = 1) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(xx, yy);
  g.stroke();
}

function shape(path, fill, stroke, width = 1) {
  g.beginPath();
  for (let i = 0; i < path.length; i++) {
    if (i === 0) {
      g.moveTo(...path[i]);
    } else {
      g.lineTo(...path[i]);
    }
  }
  g.closePath();
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.lineWidth = width;
    g.strokeStyle = stroke;
    g.stroke();
  }
}

function oval(x, y, rx, ry, fill, stroke, width = 1) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.lineWidth = width;
    g.strokeStyle = stroke;
    g.stroke();
  }
}

function words(value, x, y, size = 14, color = "#f7ebdf", align = "center", weight = 700) {
  g.font = `${weight} ${size}px ui-monospace, SFMono-Regular, Consolas, monospace`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillText(value, x, y);
}

function drawStageLayer(view, layers) {
  const beat = view.ms / BEAT_MS;
  const options = {
    t: view.ms / 1000,
    beat: beat % 1,
    bar: Math.floor(beat) % 4,
    x: 0,
    y: 0,
    scale: 3,
  };
  for (const layer of layers) {
    art.drawStageLayer(g, graphics[view.boss].stage, layer, options);
  }
}

function weaponSprite(id, loadout) {
  return graphics[id][loadout === "bright" ? 1 : 0];
}

function reactionTarget(event) {
  return event.type === "miss" && (event.kind === "break" || event.kind === "echo")
    ? event.actor
    : event.target;
}

function sprite(id, view) {
  const point = points[id];
  const active = view.cues.find((cue) => (id === "boss" ? cue.kind === "guard" : cue.actor === id));
  const hit = [...reactions]
    .reverse()
    .find(
      (event) => (event.actor === id || reactionTarget(event) === id) && view.ms - event.ms < 270,
    );
  const age = hit ? view.ms - hit.ms : Infinity;
  const attacking = hit?.actor === id && hit.type === "hit";
  const harmed =
    hit && reactionTarget(hit) === id && (hit.type === "miss" || (id === "boss" && hit.damage > 0));
  const load = active ? clamp(1 - (active.dueMs - view.ms) / (BEAT_MS * 0.73)) : 0;
  let pose = attacking
    ? age < 110
      ? "contact"
      : "recover"
    : harmed
      ? "hurt"
      : load > 0.35
        ? "windup"
        : "idle";
  let p =
    pose === "windup"
      ? load
      : pose === "contact"
        ? age / 110
        : pose === "recover"
          ? (age - 110) / 160
          : clamp(age / 270);
  let x = point.x + Math.round((harmed ? 1 : attacking ? -1 : 0) * Math.max(0, 5 - age / 44));
  const y = point.y;
  const beat = view.ms / BEAT_MS;
  const soloFocus = id === "boss" && view.cues.some((cue) => cue.human && cue.fillTotal > 1);
  const common = {
    beat: beat % 1,
    scale: 3,
    shadow: true,
    flash: harmed && !soloFocus ? 0.53 * (1 - clamp(age / 135)) : 0,
  };
  let meta;
  if (id === "boss") {
    const guard = [...reactions]
      .reverse()
      .find((event) => event.kind === "guard" && view.ms - event.ms < 390);
    if (view.phase === "won") {
      pose = "defeat";
      p = clamp((view.ms - (reactions.at(-1)?.ms ?? view.ms)) / 530);
    } else if (guard) {
      const since = view.ms - guard.ms;
      pose = guard.type === "hit" ? "stagger" : since < 155 ? "impact" : "recover";
      p = pose === "impact" ? since / 155 : pose === "recover" ? (since - 155) / 235 : since / 390;
      if (guard.type === "miss") {
        x -= Math.round((1 - clamp(since / 390)) * (view.boss === "moth" ? 48 : 30));
      }
    } else if (active) {
      pose = load > 0.2 ? "windup" : "countin";
      p = load;
    }
    if (pose === "hurt") {
      p = Math.max(soloFocus ? 0.3 : 0.12, p);
    }
    const target = points[active?.target ?? guard?.target ?? "tank"];
    const options = {
      ...common,
      pose,
      p,
      beatIndex: Math.floor(beat),
      count: active ? clamp(4 - Math.floor((active.dueMs - view.ms) / BEAT_MS + 1e-7), 0, 4) : 0,
      aim: { x: clamp((target.x - x) / 200, -1, 1), y: clamp((target.y - y - 45) / 45, -1, 1) },
    };
    const boss = graphics[view.boss].boss;
    art.drawBoss(g, boss, x, y, options);
    meta = art.getMeta("boss", boss, options);
  } else {
    if (view.phase === "won" && age > 270) {
      pose = "cheer";
    }
    if (view.phase === "lost" && age > 270) {
      pose = "down";
    }
    if (active?.armed && active.kind === "guard" && pose === "windup") {
      pose = "guard";
    }
    const action = attacking ? hit.kind : active?.kind;
    const options = {
      ...common,
      pose,
      p,
      action: action && action !== "weapon" && action !== "echo" ? "answer" : "weapon",
      weapon: weaponSprite(id, view.weapon),
    };
    art.drawHero(g, id, x, y, options);
    meta = art.getMeta("hero", id, options);
  }
  return {
    tip: [x + meta.tipX * common.scale, y + meta.tipY * common.scale],
    contact: [x + meta.hitX * common.scale, y + meta.hitY * common.scale],
    body: [x, y + meta.headY * common.scale * 0.6],
  };
}

function openingTicks(x, y, ms) {
  const beat = ms / BEAT_MS;
  const active = Math.min(3, Math.floor(beat));
  for (let i = 0; i < 4; i++) {
    const px = x + (i - 1.5) * 24;
    const current = i === active;
    const lift = current && beat - active < 0.22 ? 3 : 0;
    const py = y - 72 - lift;
    rect(px - 10, py - 9, 20, 18, current ? "#a87855" : "#594453");
    rect(px - 9, py - 8, 18, 16, current ? "#4b3042" : "#1b1429");
    words(String(i + 1), px, py, 12, current ? "#f1cb98" : i < active ? "#b1959a" : "#7c6c87");
  }
}

function arc(cue, view, frames, quiet = false) {
  const info = motif[cue.kind];
  const to = points[cue.target];
  const [ox, oy] = frames[cue.kind === "guard" ? "boss" : cue.actor].tip;
  const icon = info.icon ?? weaponSprite(cue.actor, view.weapon);
  const x = to.markX;
  const y = to.markY;
  const life = clamp((view.ms - cue.bornMs) / Math.max(1, cue.dueMs - cue.bornMs));
  const left = cue.dueMs - view.ms;
  const color = info.color;
  const markColor = cue.human ? color : "#cfbacf";
  const ready = cue.signal === "tap";
  const locked = cue.signal === "locked";
  const opening = cue.kind === "guard" && view.round === 1;
  const high = cue.target === "boss" ? -38 : -21;
  const scale = canvas.clientWidth < 600 ? 1.28 : 1;
  const middleX = (ox + x) / 2;
  const middleY = Math.min(oy, y) + high;
  const along = (t) => [
    (1 - t) ** 2 * ox + 2 * (1 - t) * t * middleX + t ** 2 * x,
    (1 - t) ** 2 * oy + 2 * (1 - t) * t * middleY + t ** 2 * y,
  ];
  g.save();
  g.globalAlpha = quiet ? 0.32 : cue.human ? 1 : 0.6;
  g.strokeStyle = `${markColor}${cue.human ? "83" : "65"}`;
  g.lineWidth = 2;
  g.setLineDash(cue.linked ? [10, 4] : [4, 7]);
  g.beginPath();
  g.moveTo(ox, oy);
  g.quadraticCurveTo(middleX, middleY, x, y);
  g.stroke();
  g.setLineDash([]);
  if (!quiet) {
    const tx = to.x;
    const ty = to.y - (cue.target === "boss" ? 16 : 8);
    oval(tx, ty, 35, 9, null, `${markColor}${ready ? "b5" : "55"}`, 2);
    const sign = Math.sign(x - tx);
    if (sign) {
      line(tx + sign * 34, ty - 2, x + sign * -30, y + 24, `${markColor}80`, 1.5);
    } else {
      line(x, y + 65, tx, ty - 19, `${markColor}75`, 1.5);
    }
  }
  const t = Math.max(0.045, life ** 0.87);
  for (const lag of [0.17, 0.08, 0]) {
    if (t < lag) {
      continue;
    }
    const [px, py] = along(t - lag);
    const [qx, qy] = along(Math.min(1, t - lag + 0.03));
    const a = Math.atan2(qy - py, qx - px);
    const s = lag === 0 ? 9 : 5;
    g.save();
    g.translate(px, py);
    g.rotate(a);
    shape(
      [
        [-s, -s * 0.6],
        [0, 0],
        [-s, s * 0.6],
        [-s * 0.57, 0],
      ],
      `${markColor}${lag === 0 ? "a1" : "68"}`,
    );
    g.restore();
  }

  if (!cue.human && !quiet) {
    if (opening) {
      openingTicks(x, y + 16, view.ms);
    }
    oval(x, y, 22, 22, "#21192b", markColor, 2);
    art.drawGlyph(g, icon, x, y, { scale: 2, state: "idle", t: view.ms / 1000 });
    words(ROLES[cue.actor].name.toUpperCase(), x, y + 33, 12, markColor);
  } else if (!quiet) {
    g.translate(x, y);
    g.scale(scale, scale);
    g.translate(-x, -y);
    const approachRing = left <= 0 ? 38 : 38 + 45 * (1 - life) ** 0.8;
    const ring = ready ? Math.min(approachRing, 47) : approachRing;
    const bright = "#fff1ce";
    oval(x, y, ring, ring, null, ready ? bright : `${markColor}68`, ready ? 4 : 2.2);
    oval(
      x,
      y,
      37,
      37,
      ready ? "#37233a" : "#1b1429",
      ready || locked ? bright : `${markColor}ac`,
      ready ? 3 : 2,
    );
    if (locked) {
      oval(x, y, 31, 31, null, "#f0d6ab", 2);
    }
    if (opening) {
      openingTicks(x, y, view.ms);
    }
    for (const side of [-1, 1]) {
      line(x + side * 44, y, x + side * 49, y, ready ? bright : `${markColor}ac`, 2);
      line(x, y + side * 41, x, y + side * 46, ready ? bright : `${markColor}ac`, 2);
    }
    art.drawGlyph(g, icon, x - 14, y - 1, {
      scale: 2,
      state: ready ? "hot" : "idle",
      t: view.ms / 1000,
    });
    if (locked) {
      rect(x + 4, y - 13, 23, 24, "#d5bb94");
      line(x + 9, y - 1, x + 14, y + 4, "#251c2a", 2.8);
      line(x + 14, y + 4, x + 22, y - 6, "#251c2a", 2.8);
    } else {
      rect(x + 4, y - 13, 23, 24, ready ? bright : `${markColor}a0`);
      if (!ready) {
        rect(x + 6, y - 11, 19, 20, "#23192d");
      }
      words(cue.key.toUpperCase(), x + 15.5, y, scale > 1 ? 22 : 18, ready ? "#201424" : "#f1dfd4");
    }
    const recipient = cue.target === "boss" ? "BOSS" : ROLES[cue.target].name.toUpperCase();
    const action =
      cue.kind === "heal"
        ? `HEAL ${recipient}`
        : cue.target !== cue.actor
          ? `${info.label} ${recipient}`
          : info.label;
    const owner = view.humans === 1 ? "YOU" : ROLES[cue.actor].name.toUpperCase();
    const label = `${owner} · ${action}`;
    if (cue.target === "boss") {
      rect(x + 47, y - 10, label.length * 8 + 12, 20, "#1e172c");
      words(label, x + 54, y, 13, markColor, "left");
    } else {
      rect(x - (label.length * 8 + 16) / 2, y + 42, label.length * 8 + 16, 20, "#1e172c");
      words(label, x, y + 52, 13, markColor);
    }
    const statusWidth = locked ? 58 : 46;
    const statusY = y - 55;
    if (ready) {
      rect(x - statusWidth / 2, statusY, statusWidth, 20, bright);
    } else {
      const ack = notice?.id === cue.id && view.ms - notice.ms < 180;
      rect(x - statusWidth / 2, statusY, statusWidth, 20, locked || ack ? "#d5bb94" : "#62495d");
      rect(x - statusWidth / 2 + 1, statusY + 1, statusWidth - 2, 18, "#21182c");
    }
    words(
      locked ? "LOCKED" : ready ? "TAP" : "WAIT",
      x,
      statusY + 10,
      12,
      ready ? "#211626" : "#dfc9c8",
    );
    if (cue.fillTotal > 1) {
      rect(x + 47, y + 16, 83, 17, "#2a1d34");
      words(`SOLO ${cue.fillIndex}/${cue.fillTotal}`, x + 54, y + 24, 11, markColor, "left");
    }
  }
  g.restore();
}

function sparks(view, frames, focus) {
  for (const event of reactions) {
    const dt = view.ms - event.ms;
    if (dt < 0 || dt > 390) {
      continue;
    }
    const target = reactionTarget(event);
    const point = points[target];
    if (!point || (event.optional && event.type === "miss")) {
      continue;
    }
    const landed = event.type === "hit";
    const color = landed ? motif[event.kind].color : "#ff897f";
    const span = dt / 390;
    g.save();
    g.globalAlpha = (1 - span) ** 0.72 * (focus?.human && dt > 90 ? 0.55 : 1);
    const [bx, by] = frames[target].body;
    if (landed) {
      const effect = { guard: "ward", heal: "heal", echo: "echo", break: "spark", weapon: "spark" }[
        event.kind
      ];
      art.drawFx(g, effect, bx, by + 9, span, { scale: 3 });
      if (event.kind === "break" && span < 0.38) {
        art.drawFx(g, "arrow", bx - 86, by + 5, 1, { scale: 3, dx: 25 });
      }
      if (
        (event.kind === "guard" && focus?.kind === "echo") ||
        (event.kind === "echo" && focus?.kind === "break")
      ) {
        const [xx, yy] = frames[focus.actor].tip;
        const [sx, sy] = frames[event.actor].tip;
        const t = clamp(dt / 210);
        for (const tail of [0, 0.15, 0.29]) {
          const f = t - tail;
          if (f > 0 && f < 1) {
            oval(
              sx + (xx - sx) * f,
              sy + (yy - sy) * f - Math.sin(f * Math.PI) * 32,
              4,
              3,
              "#ffefd0",
            );
          }
        }
      }
    } else {
      art.drawFx(g, "shock", point.x, point.y, span, { scale: 2 });
      if (event.kind === "guard") {
        art.drawFx(g, "dust", ...frames.boss.contact, span, { scale: 2 });
      }
    }
    oval(point.x, point.y - 4, 25 + span * 53, 8 + span * 15, null, color, 3 * (1 - span) + 1);
    if (event.human || !landed) {
      const tag = landed
        ? {
            guard: "PARRIED",
            heal: "RESCUED",
            echo: "ECHOED",
            break: "SHATTERED",
            weapon: "STRIKE",
          }[event.kind]
        : "MISSED";
      const dx = event.kind === "guard" ? -72 : event.kind === "heal" ? 77 : 67;
      words(tag, point.x + dx, point.markY - 29 - span * 25, 14, color, dx < 0 ? "right" : "left");
    }
    g.restore();
  }
}

function displayStatus(view) {
  const compact = canvas.clientWidth < 600;
  rect(0, 0, W, 53, "#181123eb");
  line(0, 52, W, 52, "#a18baf55");
  words("PARTY", 23, 17, compact ? 19 : 12, "#efd6ca", "left");
  for (let i = 0; i < 10; i++) {
    rect(23 + i * 14, 28, 11, 7, "#523543");
    const value = clamp(view.hp / 10 - i);
    if (value) {
      rect(23 + i * 14, 28, 11 * value, 7, "#ffd0a0");
    }
  }
  words(BOSSES[view.boss].name.toUpperCase(), 480, 17, compact ? 23 : 15, "#f6e0d9");
  rect(326, 29, 308, 6, "#53384f");
  rect(326, 29, 308 * (view.bossHp / view.maxBossHp), 6, "#df9caf");
  const beat = Math.floor(view.ms / BEAT_MS);
  for (let i = 0; i < 4; i++) {
    const x = 880 + i * 15;
    const y = 24;
    const s = i === 0 ? 5 : 4;
    shape(
      [
        [x, y - s],
        [x + s, y],
        [x, y + s],
        [x - s, y],
      ],
      beat % 4 === i ? "#ffdb9f" : "#523e5c",
      "#bd9aaf",
      1,
    );
  }
  for (const member of view.players) {
    const { x, y } = points[member.id];
    const role = ROLES[member.id];
    const name = role.name.toUpperCase();
    const short = { tank: "TANK", healer: "HEAL", archer: "ARCH" }[member.id];
    if (member.human) {
      const owner = view.humans === 1 ? "YOU" : `P${member.slot}`;
      const label = compact ? `${owner} ${short}` : `${owner} · ${name}`;
      const size = compact ? 18 : 15;
      const badge = label.length * size * 0.62 + 16;
      rect(x - badge / 2, y + 13, badge, compact ? 28 : 22, "#312135");
      words(label, x, y + (compact ? 27 : 24), size, "#ffdfa8");
      const keyY = Math.min(520, y + (compact ? 48 : 43));
      words(role.keys.join("   ").toUpperCase(), x, keyY, compact ? 19 : 12, role.color);
    } else {
      const size = compact ? 19 : 12;
      const label = compact ? `${short} ALLY` : `${name} · ALLY`;
      const width = label.length * size * 0.62 + 12;
      rect(x - width / 2, y + 14, width, size + 6, "#211c32");
      words(label, x, y + 22, size, "#d0bed1", "center", 600);
    }
  }
  const phraseStart = view.cues.find((cue) => cue.kind === "guard" && view.ms - cue.bornMs < 320);
  if (phraseStart && [4, 9].includes(view.round)) {
    words(view.movement === "answer" ? "II · THE TURN" : "III · CODA", 743, 515, 14, "#ffcd89");
  } else if (view.cues.some((cue) => cue.fillTotal > 1)) {
    words(
      view.weapon === "bright" ? "GLASS · QUICK EIGHTHS" : "IRON · DOTTED EIGHTHS",
      743,
      515,
      13,
      "#ffcd89",
    );
  } else if (view.chain > 0 && view.phase === "playing") {
    const link = ["", "PARRY", "PARRY  ›  ECHO", "PARRY  ›  ECHO  ›  BREAK"][view.chain];
    words(link, 743, 515, 12, "#e7c39e");
  }
}

function render(presentMs = 0) {
  const view = game
    ? game.view()
    : {
        ms: 0,
        boss: $("boss").value,
        weapon: $("weapon").value,
        players: [],
        cues: [],
        phase: "menu",
      };
  if (presentMs > 0) {
    view.ms += presentMs;
  }
  drawStageLayer(view, ["sky", "far", "mid", "floor"]);
  rect(0, 0, W, H, "#110c2629");
  const frames = Object.fromEntries(
    ["boss", "tank", "archer", "healer"].map((id) => [id, sprite(id, view)]),
  );
  drawStageLayer(view, ["front"]);
  if (!game) {
    return;
  }
  if (pauseAt !== null) {
    for (const cue of view.cues) {
      if (cue.signal === "tap") {
        cue.signal = "wait";
      }
    }
  }
  const current = view.cues.find((cue) => !cue.optional) ?? view.cues[0];
  sparks(view, frames, current);
  for (const cue of view.cues) {
    if (cue !== current) {
      arc(cue, view, frames, true);
    }
  }
  if (current) {
    arc(current, view, frames);
  }
  if (lateNotice && view.ms - lateNotice.ms < 425) {
    const point = points[lateNotice.target];
    const x = point.markX + (point.markX > W / 2 ? -88 : 88);
    rect(x - 26, point.markY - 10, 52, 20, "#281b31");
    words("LATE", x, point.markY, 13, "#ffc4a4");
  }
  displayStatus(view);
  if (pauseAt !== null) {
    rect(0, 53, W, H - 53, "#160f2778");
    rect(671, 460, 222, 48, "#1d1528");
    words("REJOINING", 686, 484, 16, "#f4dcc5", "left");
    for (let i = 0; i < 2; i++) {
      const x = 812 + i * 26;
      rect(x, 475, 18, 18, i < pickupTicks ? "#ffce81" : "#66516c");
    }
  }
}

function scheduleCue(cue, floor) {
  if (cue.kind === "guard") {
    const steps = cue.dueMs <= 4 * BEAT_MS + 1 ? 4 : 1;
    for (let i = 0; i < steps; i++) {
      const at = cue.dueMs - (steps === 1 ? 0.5 : 4 - i) * BEAT_MS;
      if (at >= floor) {
        audio.cue("count", at, { step: steps === 1 ? 3 : i, percussive: steps === 4 });
      }
    }
  } else if (cue.kind === "echo") {
    for (const step of [1, 2]) {
      const at = (cue.bornMs ?? cue.ms) + BEAT_MS * step * 0.25;
      if (at >= floor) {
        audio.cue("count", at, { step });
      }
    }
  } else if (cue.fillIndex === 1 && cue.fillTotal > 1 && cue.dueMs - BEAT_MS * 0.5 >= floor) {
    audio.cue("count", cue.dueMs - BEAT_MS * 0.5, { step: 3 });
  }
}

const roleSounds = {
  guard: "tank",
  heal: "healer",
  echo: "healer",
  break: "archer",
  weapon: "archer",
};

function drain() {
  const items = game.eventsFrom(cursor);
  cursor += items.length;
  for (const item of items) {
    if (item.type === "cue" && !manual) {
      scheduleCue(item, game.view().ms - 35);
    } else if (item.type === "input" && item.accepted) {
      if (notice?.actor === item.actor) {
        notice = null;
      }
      if (!manual) {
        audio.cue(roleSounds[item.kind], item.resolveMs, { grade: item.grade });
      }
    } else if (item.type === "input" && item.human && item.reason === "late" && item.target) {
      lateNotice = { ms: item.ms, target: item.target };
    } else if (
      item.type === "input" &&
      item.human &&
      item.id &&
      (item.reason === "early" || item.reason === "rushing")
    ) {
      notice = { ms: item.ms, actor: item.actor, id: item.id };
    } else if (item.type === "hit" || item.type === "miss") {
      reactions.push(item);
      if (!manual && item.type === "miss" && !item.optional) {
        audio.cue("miss", item.ms);
        if (item.kind === "guard") {
          audio.cue("impact", item.ms);
        }
      }
    } else if (item.type === "win" || item.type === "loss") {
      if (!manual) {
        audio.cue(item.type, item.ms);
      }
    }
  }
  if (items.length) {
    reactions = reactions.filter((item) => game.view().ms - item.ms < 700);
  }
}

function tick(now, run) {
  if (run !== generation || !game || manual || document.hidden) {
    return;
  }
  const elapsed = audio.elapsed(now);
  if (pauseAt !== null && elapsed < pauseAt) {
    pickupTicks = pickup.filter((at) => at <= elapsed).length;
    render();
    requestAnimationFrame((time) => tick(time, run));
    return;
  }
  pauseAt = null;
  game.advance(elapsed);
  drain();
  if (game.view().phase === "playing") {
    render();
  } else {
    finishAt ??= now;
    render(now - finishAt);
    if (now - finishAt > 970) {
      audio.stop();
      showSummary();
      return;
    }
  }
  requestAnimationFrame((time) => tick(time, run));
}

function startClock(elapsed = 0, reentry = false) {
  const run = ++generation;
  const unlocked = audio.unlock();
  const timeout = new Promise((resolve) => {
    window.setTimeout(resolve, 200);
  });
  void Promise.race([unlocked, timeout]).then(() => {
    if (run !== generation || !game || document.hidden) {
      return;
    }
    const previouslyScheduled = cursor > 0;
    pickup = audio.start(elapsed, reentry);
    liveReady = true;
    drain();
    if (reentry && previouslyScheduled) {
      for (const cue of game.view().cues) {
        scheduleCue(cue, elapsed + 1e-5);
        if (cue.armed && cue.resolveMs > elapsed) {
          audio.cue(roleSounds[cue.kind], cue.resolveMs, { grade: cue.grade });
        }
      }
    }
    requestAnimationFrame((now) => tick(now, run));
  });
}

function showSummary() {
  const view = game.view();
  const won = view.phase === "won";
  const humans = view.players.filter((player) => player.human);
  const hits = humans.reduce((total, player) => total + player.hits, 0);
  const perfects = humans.reduce((total, player) => total + player.perfects, 0);
  $("summary-kicker").textContent = BOSSES[view.boss].title;
  $("summary-title").textContent = won ? "In time." : "The pulse broke.";
  $("summary-line").textContent =
    `${Math.round(view.ms / 1000)}s · ${hits} landed · ${perfects} perfect · ${view.bestChain}/3 best relay`;
  $("summary").hidden = false;
  $("controls").hidden = true;
  $("retry").focus();
}

function showButtons(view) {
  const container = $("controls");
  const descriptions = { tank: "Parry", healer: "Rescue", archer: "Break" };
  container.replaceChildren();
  for (const player of view.players.filter((member) => member.human)) {
    const row = document.createElement("div");
    row.className = "touch-role";
    ROLES[player.id].keys.forEach((key, i) => {
      const button = document.createElement("button");
      const label =
        i === 0 ? (player.id === "healer" ? "Echo / Strike" : "Strike") : descriptions[player.id];
      const caption = document.createElement("small");
      caption.textContent = label;
      button.type = "button";
      button.setAttribute("aria-label", `${ROLES[player.id].name} ${label} (${key.toUpperCase()})`);
      button.append(key.toUpperCase(), caption);
      button.addEventListener("click", () => playKey(key));
      row.append(button);
    });
    container.append(row);
  }
  container.hidden = false;
}

function startFight(options, test = false) {
  generation++;
  audio.stop();
  manual = test;
  config = { ...options };
  game = createFight(config);
  cursor = 0;
  notice = null;
  lateNotice = null;
  finishAt = null;
  liveReady = false;
  pauseAt = null;
  pickupTicks = 0;
  reactions = [];
  $("menu").hidden = true;
  $("summary").hidden = true;
  $("retreat").hidden = false;
  $("legend").hidden = true;
  showButtons(game.view());
  if (test) {
    drain();
  } else if (document.hidden) {
    pauseAt = 0;
  } else {
    document.querySelector(":focus")?.blur?.();
    startClock();
  }
  render();
}

function showMenu() {
  generation++;
  audio.stop();
  game = null;
  manual = false;
  liveReady = false;
  pauseAt = null;
  reactions = [];
  $("menu").hidden = false;
  $("summary").hidden = true;
  $("retreat").hidden = true;
  $("controls").hidden = true;
  $("legend").hidden = false;
  $("start").focus();
  menuRoster();
  render();
}

function menuRoster() {
  const roles = createFight({ humans: Number($("humans").value), role: $("role").value }).view()
    .players;
  $("role-label").hidden = roles.every((player) => player.human);
  $("legend").replaceChildren(
    ...roles
      .filter((player) => player.human)
      .sort((a, b) => a.slot - b.slot)
      .map((player) => {
        const caption = document.createElement("span");
        const keys = document.createElement("i");
        keys.textContent = ROLES[player.id].keys.join(" ").toUpperCase();
        caption.append(keys, ` ${ROLES[player.id].name}`);
        return caption;
      }),
  );
}

function playKey(key) {
  if (!game || pauseAt !== null || game.view().phase !== "playing") {
    return false;
  }
  if (!manual && (!liveReady || document.hidden)) {
    return false;
  }
  if (!manual) {
    game.advance(audio.elapsed(performance.now()));
  }
  const accepted = game.press(key);
  drain();
  if (manual && game.view().phase !== "playing") {
    render(650);
    showSummary();
  } else {
    render();
  }
  return accepted;
}

$("start").addEventListener("click", () =>
  startFight({
    humans: Number($("humans").value),
    role: $("role").value,
    boss: $("boss").value,
    weapon: $("weapon").value,
    seed: (Date.now() ^ Math.floor(performance.now())) >>> 0,
  }),
);
$("retry").addEventListener("click", () => startFight(config));
$("back").addEventListener("click", showMenu);
$("retreat").addEventListener("click", showMenu);
$("boss").addEventListener("change", render);
$("weapon").addEventListener("change", render);
$("humans").addEventListener("change", menuRoster);
$("role").addEventListener("change", menuRoster);
$("sound").addEventListener("click", () => {
  muted = !muted;
  audio.setMuted(muted);
  if (!muted) {
    audio.unlock();
  }
  $("sound").textContent = muted ? "Sound off" : "Sound on";
  $("sound").setAttribute("aria-pressed", String(!muted));
});

const physical = Object.fromEntries(
  Object.values(ROLES).flatMap((role) => role.keys.map((key) => [`Key${key.toUpperCase()}`, key])),
);
window.addEventListener("keydown", (event) => {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || !game) {
    return;
  }
  if (event.key === "Escape") {
    if (!manual) {
      showMenu();
    }
    return;
  }
  const key = physical[event.code] ?? (event.code ? null : event.key.toLowerCase());
  if (!Object.values(physical).includes(key)) {
    return;
  }
  event.preventDefault();
  playKey(key);
});
window.addEventListener("resize", () => render());
document.addEventListener("visibilitychange", () => {
  if (!game || manual) {
    return;
  }
  if (document.hidden) {
    generation++;
    liveReady = false;
    if (game.view().phase === "playing") {
      pauseAt ??= game.view().ms;
      pickupTicks = 0;
    }
    audio.stop();
  } else if (pauseAt !== null && !liveReady) {
    render();
    startClock(pauseAt, true);
  } else if (game.view().phase !== "playing" && $("summary").hidden) {
    render(650);
    showSummary();
  }
});

window.playtest = {
  reset(options = {}) {
    startFight(options, options.manual === true);
    return game.snapshot();
  },
  step(delta) {
    if (!manual || !game) {
      return game?.snapshot() ?? null;
    }
    if (Number.isFinite(delta) && delta >= 0) {
      game.advance(game.view().ms + delta);
    }
    drain();
    if (game.view().phase !== "playing") {
      render(650);
      if ($("summary").hidden) {
        showSummary();
      }
    } else {
      render();
    }
    return game.snapshot();
  },
  press(key) {
    return playKey(key);
  },
  state() {
    return game?.snapshot() ?? null;
  },
};

menuRoster();
render();
