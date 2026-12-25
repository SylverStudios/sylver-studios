import { BACKING, FORMS, HOME, PARTS, PART_FILLS } from "./charts.js";
import { VOICES, renderRoom, renderVoice, rng } from "./voices.js";

const EPS = 1e-6;
const ROOMS = {
  shield: { length: 0.7, bright: 1, predelay: 0.004, lead: 0.2, band: 0.16 },
  mace: { length: 1.7, bright: 0.6, predelay: 0.012, lead: 0.3, band: 0.24 },
};
const LEAD = {
  sword: 0.98, heavy: 1, shield: 0.84, guard: 0.9, tomHigh: 0.78, tomMid: 0.86, tomFloor: 0.98,
  don: 0.9, ko: 0.84, ka: 0.8,
};
// Loudness at grid digit 9.
const BAND = { hat: 0.17, hatOpen: 0.13, bass: 0.3, shime: 0.2, kane: 0.1, shout: 0.26, crash: 0.16, odaiko: 0.3 };
const PARTNER = { archer: { voice: "pluck", level: 0.48, pan: 0.5 }, healer: { voice: "chime", level: 0.37, pan: -0.5 } };
// The band grows with the team's flow, on top of the layers it adds.
const SWELL = [0.68, 0.84, 1, 1.18];
const SIDE = { hat: 0.32, hatOpen: 0.32, shime: 0.3, kane: -0.3 };
const COMMON = ["crash", "sticks", "thud", "wash", "impact", "odaiko", "arrow", "bell"];
const KIT_VOICES = {
  shield: ["sword", "shield", "heavy", "guard", "tomHigh", "tomMid", "tomFloor", "hat", "hatOpen", "shout"],
  mace: ["don", "ko", "ka", "shime", "kane", "shout", "guard"],
};
const CHORDS = [HOME, ...FORMS[24].flatMap((phrase) => phrase.chords)];
const TUNES = [...new Set(CHORDS.flatMap((c) => c.tune))];
const PITCHES = { bass: [...new Set(CHORDS.map((c) => c.root))], choir: [...new Set(CHORDS.flatMap((c) => c.pad))], pluck: TUNES, chime: TUNES };

const rendered = new Map();

function roomData(kit, sampleRate) {
  const id = `room/${kit}/${sampleRate}`;
  if (!rendered.has(id)) rendered.set(id, renderRoom(sampleRate, ROOMS[kit]));
  return rendered.get(id);
}

function data(name, sampleRate, layer, take, midi) {
  const rate = VOICES[name].rate ?? sampleRate;
  const id = [name, rate, layer, take, midi].join("/");
  if (!rendered.has(id)) rendered.set(id, { rate, channels: renderVoice(name, rate, layer, take, midi) });
  return rendered.get(id);
}

function parts(kit) {
  const list = [];
  for (const name of [...KIT_VOICES[kit], ...COMMON]) {
    const spec = VOICES[name];
    for (let layer = 0; layer < spec.layers.length; layer++)
      for (let take = 0; take < spec.takes; take++) list.push([name, layer, take, 0]);
  }
  for (const name of Object.keys(PITCHES)) {
    for (const midi of PITCHES[name])
      for (let take = 0; take < VOICES[name].takes; take++) list.push([name, 0, take, midi]);
  }
  return list;
}

/** Optional: render sounds a few at a time from a loading screen. Yields progress 0..1. */
export function* prepare(kit, sampleRate) {
  const list = parts(kit);
  for (let i = 0; i < list.length; i++) {
    const [name, layer, take, midi] = list[i];
    data(name, sampleRate, layer, take, midi);
    yield (i + 1) / (list.length + 1);
  }
  roomData(kit, sampleRate);
  yield 1;
}

export function createPercussion({ context: ctx, destination, kit, boss, bpm, seed }) {
  const room = ROOMS[kit];
  const beatSeconds = 60 / bpm;
  const buffers = new Map();
  let rand = rng(seed ^ 0x5bd1e995);
  let turns = {};
  let live = new Set();
  let swells = new Map();
  let bus;
  let tier = 0;
  let partnerHits = new Set();
  let used = false;

  const output = ctx.createWaveShaper();
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = ((i / (curve.length - 1)) * 2 - 1) * 2;
    const a = Math.abs(x);
    curve[i] = Math.sign(x) * (a < 0.34 ? a : 0.34 + 0.15 * Math.tanh((a - 0.34) / 0.15));
  }
  output.curve = curve;
  output.connect(destination);

  function buffer(name, layer, take, midi) {
    const id = [name, layer, take, midi].join("/");
    if (!buffers.has(id)) {
      const { rate, channels } = data(name, ctx.sampleRate, layer, take, midi);
      const made = ctx.createBuffer(channels.length, channels[0].length, rate);
      channels.forEach((samples, i) => made.copyToChannel(samples, i));
      buffers.set(id, made);
    }
    return buffers.get(id);
  }
  for (const part of parts(kit)) buffer(...part);

  const [roomL, roomR] = roomData(kit, ctx.sampleRate);
  const roomBuffer = ctx.createBuffer(2, roomL.length, ctx.sampleRate);
  roomBuffer.copyToChannel(roomL, 0);
  roomBuffer.copyToChannel(roomR, 1);

  function gain(value, to) {
    const node = ctx.createGain();
    node.gain.value = value;
    if (to) node.connect(to);
    return node;
  }

  function buildBus() {
    const trim = gain(0.25, output);
    const reverb = ctx.createConvolver();
    reverb.buffer = roomBuffer;
    reverb.connect(gain(0.5, trim)).gain.value = 0.5;
    const hole = ctx.createBiquadFilter();
    hole.type = "lowpass";
    hole.frequency.value = 18000;
    hole.Q.value = 0.3;
    hole.connect(trim);
    const duck = gain(1, hole);
    const lead = gain(1, trim);
    const band = gain(1, trim);
    const foe = gain(1, trim);
    lead.connect(gain(room.lead, reverb));
    duck.connect(gain(room.band, reverb));
    band.connect(gain(room.lead, reverb));
    foe.connect(gain(0.3, reverb));
    return { trim, reverb, hole, duck, lead, band, foe };
  }

  function play(to, name, at, level, { vel = 1, pan = 0, midi = 0, rate = 1, stopAt = 0 } = {}) {
    used = true;
    const spec = VOICES[name];
    let layer = 0;
    while (layer < spec.layers.length - 1 && vel > (spec.layers[layer] + spec.layers[layer + 1]) / 2) layer++;
    const turnId = name + layer;
    const turn = turns[turnId] ?? Math.floor(rand() * spec.takes);
    turns[turnId] = (turn + 1 + (spec.takes > 2 && rand() < 0.3 ? 1 : 0)) % spec.takes;
    const source = ctx.createBufferSource();
    source.buffer = buffer(name, layer, turn, midi);
    source.playbackRate.value = rate;
    const amp = gain(level, null);
    let tail = amp;
    if (pan) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      amp.connect(panner);
      tail = panner;
    }
    tail.connect(to);
    source.connect(amp);
    const start = Math.max(ctx.currentTime, at);
    source.start(start);
    const voice = { source, amp, start };
    live.add(voice);
    source.onended = () => {
      live.delete(voice);
      tail.disconnect();
    };
    if (stopAt) fade(voice, stopAt, 0.05);
    return voice;
  }

  function fade(voice, at, seconds) {
    const from = Math.max(ctx.currentTime, at);
    voice.amp.gain.setTargetAtTime(0, from, seconds / 4);
    voice.source.stop(from + seconds * 1.6);
  }

  const ringing = {};

  function strike(voice, vel, at) {
    // Crossed maces catch the blow: rim and head together.
    if (voice === "block") {
      strike("ko", vel, at);
      play(bus.lead, "ka", at, LEAD.ka * vel, { vel, pan: 0.2, rate: 0.82 });
      return;
    }
    const right = voice === "ko" || voice === "ka" || voice === "shield" || voice === "guard" || voice === "tomFloor";
    const old = ringing[voice];
    if (old && live.has(old) && at > old.start) fade(old, at, 0.09);
    const weight = 0.16 + 0.84 * vel ** 1.35;
    const lift = 1 + tier * 0.05;
    ringing[voice] = play(bus.lead, voice, at, LEAD[voice] * weight * lift, {
      vel,
      pan: right ? 0.16 : -0.12,
      rate: 1 + (rand() - 0.5) * 0.008,
    });
    if (tier === 3 && vel > 0.9 && (voice === "don" || voice === "sword" || voice === "heavy"))
      play(bus.lead, "odaiko", at, 0.2, { vel: 0.5 });
    const dip = bus.duck.gain;
    dip.setTargetAtTime(1 - 0.45 * vel, at, 0.004);
    dip.setTargetAtTime(1, at + 0.08, 0.06);
  }

  function place(view, bar) {
    return { phrase: FORMS[view.form][bar.phrase], inPhrase: bar.step4, ends: bar.step4 === 4 };
  }
  const chordOf = (view, bar) => {
    const { phrase, inPhrase, ends } = place(view, bar);
    return ends ? HOME : phrase.chords[inPhrase];
  };
  const barAt = (view, beat) => view.bars.find((b) => beat >= b.start - EPS && beat < b.start + 4 - EPS);

  function backing(beat, at, view) {
    const bar = barAt(view, beat);
    if (!bar) return;
    if (bar.step4 === 4) {
      if (beat === bar.start) finale(at);
      return;
    }
    const { phrase, inPhrase } = place(view, bar);
    const slot = Math.round((beat - bar.start) * 4);
    const chord = chordOf(view, bar);
    const layers = Math.min(phrase.layers, tier);
    const mode = bar.mode;
    if (slot === 0 && layers >= 1 && mode !== "solo") {
      for (const midi of chord.pad)
        play(bus.duck, "choir", at, (mode === "guard" ? 0.052 : 0.042) * SWELL[layers], { midi, stopAt: at + beatSeconds * 4 });
    }
    const winding = [...swells.values()].some((s) => !s.cut && beat >= s.call.from && beat < s.call.beat);
    for (const layer of BACKING[kit][mode]) {
      const digit = Number(layer.grid[slot]) || 0;
      if (!digit || layers < (layer.tier ?? 0) || (layer.bar ?? inPhrase) !== inPhrase) continue;
      if (layer.voice === "shout" && winding) continue;
      const vel = digit / 9;
      const options = { vel, pan: SIDE[layer.voice] };
      if (layer.voice === "bass") Object.assign(options, { midi: chord.root, stopAt: at + beatSeconds * (mode === "guard" ? 3.6 : 1.8) });
      if (layer.voice === "crash") options.rate = 1.2;
      play(bus.duck, layer.voice, at, BAND[layer.voice] * vel * SWELL[layers], options);
    }
  }

  function finale(at) {
    play(bus.duck, "bass", at, 0.3, { midi: HOME.root });
    for (const midi of HOME.pad) play(bus.duck, "choir", at, 0.07, { midi });
    play(bus.duck, "crash", at, 0.34);
    play(bus.duck, "odaiko", at, 0.4);
  }

  function partner(who, note, bar, view, at) {
    const id = note.id == null ? null : `${who}/${bar.index}/${note.id}`;
    if (id !== null) {
      if (partnerHits.has(id)) return;
      partnerHits.add(id);
    }
    const { voice, level, pan } = PARTNER[who];
    const chord = chordOf(view, bar);
    const light = bar.types?.[who] === "solo" ? 1.35 : 1;
    const accent = note.accent ?? 0.8;
    const tone = note.tone ?? 0;
    play(bus.band, voice, at, level * light * (0.2 + 0.8 * accent), { vel: accent, midi: chord.tune[tone % 4], pan });
  }

  function swell(call, from, when) {
    const begin = Math.max(ctx.currentTime, when(Math.max(from, call.from)));
    const land = when(call.beat);
    const length = call.beat - call.from;
    const breath = Math.min(0.2, length * 0.12) * beatSeconds;
    const stop = land - breath;
    const voices = [];
    const amp = gain(0.0001, bus.foe);
    let gate = null;
    if (stop > begin + 0.03) {
      const source = ctx.createBufferSource();
      source.buffer = buffer("wash", 0, 0, 0);
      source.loop = true;
      source.playbackRate.value = boss === "moth" ? 1.25 : 0.85;
      const tone = ctx.createBiquadFilter();
      tone.type = "lowpass";
      const done = (begin - when(call.from)) / (land - when(call.from));
      tone.frequency.setValueAtTime(500 * 18 ** done, begin);
      tone.frequency.exponentialRampToValueAtTime(9000, stop);
      const points = new Float32Array(33);
      for (let i = 0; i < 33; i++) points[i] = 0.42 * (done + (1 - done) * (i / 32)) ** 2.6;
      amp.gain.setValueCurveAtTime(points, begin, stop - begin);
      amp.gain.setTargetAtTime(0, stop + 0.001, 0.008);
      gate = gain(1, bus.foe);
      amp.disconnect();
      amp.connect(gate);
      source.connect(tone).connect(amp);
      source.start(begin);
      source.stop(stop + 0.08);
      const voice = { source, amp, start: begin };
      live.add(voice);
      source.onended = () => {
        live.delete(voice);
        gate.disconnect();
      };
      voices.push(voice);
    }
    return { call, voices, amp, gate };
  }

  // On-grid roll under the swell: quarters, then eighths, then sixteenths.
  function roll(entry, beat, at) {
    const left = entry.call.beat - beat;
    const every = left > 2 ? 1 : left > 1 ? 0.5 : 0.25;
    const phase = left / every;
    if (left < 0.3 || Math.abs(phase - Math.round(phase)) > EPS) return;
    const span = entry.call.beat - entry.call.from;
    const vel = 0.25 + 0.75 * (1 - left / span) ** 1.5;
    entry.voices.push(play(bus.foe, "odaiko", at, 0.3 * vel, { vel: vel * 0.7, rate: 1.12, pan: 0.3, stopAt: at + 0.35 }));
  }

  function silence(entry, at, seconds = 0.03) {
    if (!entry || entry.cut) return;
    entry.cut = true;
    for (const voice of entry.voices) {
      if (!live.has(voice)) continue;
      if (voice.amp === entry.amp) {
        entry.gate.gain.setTargetAtTime(0, at, 0.008);
        voice.source.stop(at + 0.06);
      } else fade(voice, at, seconds);
    }
  }

  function land(entry, at) {
    entry.landed = true;
    entry.voices.push(play(bus.foe, "impact", at, 0.62));
    entry.voices.push(play(bus.foe, "crash", at, 0.4, { rate: boss === "moth" ? 1.12 : 0.9 }));
    if (boss === "gate") entry.voices.push(play(bus.foe, "bell", at, 0.2, { pan: 0.25 }));
    if (entry.blocked) silence(entry, at + 0.06, 0.16);
  }

  function ward(at, chord) {
    chord.tune.forEach((midi, i) => play(bus.band, "chime", at + i * 0.03, 0.2, { midi, pan: -0.45 }));
    for (const midi of chord.pad) play(bus.band, "choir", at, 0.07, { midi, rate: 2, pan: -0.2 });
  }

  function pump({ from, to, when, view }) {
    if (view.phase === "won" || view.phase === "lost") return;
    for (const call of [view.phrase.crash, view.next?.crash, view.crash]) {
      if (!call || call.last || call.state === "blocked" || call.state === "hit" || swells.has(call.beat)) continue;
      if (call.from < to - EPS && call.beat >= from - EPS) swells.set(call.beat, swell(call, from, when));
    }
    for (let tick = Math.ceil(from * 4 - EPS); tick / 4 < to - EPS; tick++) {
      const beat = tick / 4;
      const at = when(beat);
      if (beat < 0) {
        if (beat >= -4 && tick % 4 === 0) {
          const n = beat + 4;
          play(bus.lead, kit === "mace" ? "ka" : "sticks", at, 0.34 + n * 0.07, { vel: 0.6 + n * 0.12, pan: n % 2 ? 0.15 : -0.15 });
        }
      } else {
        if (tick % 4 === 0) tier = view.flow.tier;
        backing(beat, at, view);
      }
      for (const entry of swells.values()) {
        if (entry.cut || beat < entry.call.from - EPS) continue;
        if (Math.abs(beat - entry.call.beat) < EPS) land(entry, at);
        else if (beat < entry.call.beat) roll(entry, beat, at);
      }
      for (const bar of view.bars) {
        for (const who of ["archer", "healer"]) {
          for (const note of bar.parts?.[who] ?? [])
            if (note.plan === "hit" && Math.abs(note.beat - beat) < EPS) partner(who, note, bar, view, at);
        }
      }
    }
    for (const [id, entry] of swells) {
      if (!entry.cut && !entry.landed && entry.call.beat >= from - EPS && entry.call.beat < to - EPS) land(entry, when(entry.call.beat));
      if (entry.call.beat < from - 4) swells.delete(id);
    }
  }

  function armed(event, at, view) {
    if (event.actor === "archer" || event.actor === "healer") {
      const own = view.bars.find((b) => b.index === event.bar);
      const note = own?.parts?.[event.actor]?.find((n) => n.id === event.note);
      if (own && note?.plan == null) partner(event.actor, note ?? { id: event.note, step: event.step }, own, view, at);
      return;
    }
    const bar = view.bars.find((b) => b.index === event.bar);
    const note = bar?.notes.find((n) => n.id === event.note);
    let voice = event.voice;
    let accent = note?.accent ?? 0.85;
    if (!Object.hasOwn(LEAD, voice) && voice !== "block") return;
    const perfect = event.grade === "perfect";
    strike(voice, Math.min(1, accent * (perfect ? 1 : 0.88)), at);
  }

  let drones = [];

  /**
   * While guard is down a low fifth sounds under the band and lets go with the thumb, so a hold is
   * something you hear. The maces, crossed and ringing, sit a little higher than the shield.
   */
  function guard(held, at) {
    for (const drone of drones) fade(drone, at, 0.12);
    drones = [];
    if (!held) return;
    const rate = kit === "mace" ? 0.6 : 0.5;
    const stopAt = at + beatSeconds * 4;
    drones = [
      play(bus.lead, "choir", at, 0.16, { midi: HOME.pad[0], rate, stopAt }),
      play(bus.lead, "choir", at, 0.09, { midi: HOME.pad[0], rate: rate * 1.5, stopAt }),
    ];
  }

  function miss(at) {
    const cutoff = bus.hole.frequency;
    cutoff.setTargetAtTime(700, at, 0.012);
    cutoff.setTargetAtTime(18000, at + beatSeconds * 0.4, 0.05);
  }

  function event(e, at, view) {
    if (e.type === "armed") armed(e, at, view);
    else if (e.type === "miss" && e.actor === "tank") miss(at);
    else if (e.type === "stray" && e.actor === "tank") play(bus.lead, "thud", at, 0.42, { pan: e.key === "guard" ? -0.12 : 0.16, rate: e.key === "guard" ? 1 : 1.25 });
    else if (e.type === "block") {
      const entry = swells.get(e.bar * 4);
      if (entry) {
        entry.blocked = true;
        if (entry.landed) silence(entry, at + 0.025, 0.11);
      }
      play(bus.lead, e.actor === "healer" ? "bell" : "guard", at, 0.66, { rate: e.actor === "healer" ? 1.7 : 1.26, pan: e.actor === "healer" ? -0.3 : 0.2 });
    } else if (e.type === "reeling") {
      // A crash he can no longer throw goes quiet, even one already scheduled for this beat.
      for (const entry of swells.values()) {
        if (entry.call.beat >= e.beat - EPS && entry.call.beat !== view.crash?.beat) silence(entry, at, 0.08);
      }
      play(bus.foe, "impact", at, 0.5, { rate: 0.7 });
    } else if (e.type === "ward") {
      const bar = view.bars.find((b) => b.index === e.bar);
      ward(at, bar ? chordOf(view, bar) : HOME);
    } else if (e.type === "guard") {
      guard(e.held, at);
    } else if (e.type === "clean") {
      play(bus.band, "crash", at, e.combo === "solo" ? 0.3 : 0.2);
      play(bus.band, "odaiko", at, e.combo === "solo" ? 0.4 : 0.26);
    } else if (e.type === "stack" && e.why === "earned") {
      play(bus.lead, "bell", at, 0.2, { rate: 1 + e.now * 0.26 });
    } else if (e.type === "impact") {
      if (e.damage > 0) play(bus.foe, "impact", at, 0.7, { rate: 1.3 });
    } else if (e.type === "flow" && e.up) {
      play(bus.duck, kit === "mace" ? "kane" : "hatOpen", at, 0.12);
    } else if (e.type === "solo" && e.state === "ready") {
      play(bus.duck, "shout", at, 0.3);
    } else if (e.type === "lost") {
      if (e.why === "fell") play(bus.foe, "impact", at, 0.5, { rate: 0.8 });
      for (const midi of HOME.pad) play(bus.duck, "choir", at, 0.07, { midi, rate: 0.5 });
    }
  }

  function stop() {
    if (!used) return;
    used = false;
    const now = ctx.currentTime;
    const old = bus;
    old.trim.gain.setTargetAtTime(0, now, 0.003);
    for (const voice of live) voice.source.stop(now + 0.018);
    // A silent source outlives the fade, then drops the old graph without a timer.
    const last = ctx.createConstantSource();
    last.offset.value = 0;
    last.connect(old.trim);
    last.onended = () => old.trim.disconnect();
    last.start(now);
    last.stop(now + 0.025);
    live = new Set();
    for (const name of Object.keys(ringing)) delete ringing[name];
    bus = buildBus();
  }

  function start(beat) {
    stop();
    rand = rng((seed ^ 0x5bd1e995) + Math.round(beat * 4));
    turns = {};
    swells = new Map();
    partnerHits = new Set();
    drones = [];
    tier = 0;
  }

  function audition(key, at) {
    const voices = kit === "mace" ? { guard: "block", light: "don", heavy: "ko" } : { guard: "guard", light: "sword", heavy: "heavy" };
    strike(voices[key], 1, at);
  }

  function tick(at, n, of) {
    play(bus.lead, "sticks", at, 0.55, { vel: 0.8, rate: n === of - 1 ? 1.12 : 1 });
  }

  bus = buildBus();

  return {
    start,
    pump,
    event,
    audition,
    tick,
    stop,
    destroy() {
      stop();
      bus.trim.disconnect();
      output.disconnect();
      buffers.clear();
    },
    /** For tests: sources started and not yet ended. */
    get voices() {
      return live.size;
    },
  };
}
