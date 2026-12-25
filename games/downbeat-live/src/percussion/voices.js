// Drum voices rendered from physical-ish models into Float32Arrays. No samples, no DOM, no AudioContext.
// A strike is a short contact force driving a bank of decaying resonators: harder hits shorten the
// contact (brighter) and raise head tension (pitch glide). Round robins move the strike point.

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a, b, t) => a + (b - a) * t;
const seconds = (sr, s) => new Float32Array(Math.ceil(sr * s));

// Circular membrane modes: [order m, zero of J_m].
const MEMBRANE = [
  [0, 2.4048], [1, 3.8317], [2, 5.1356], [0, 5.5201], [3, 6.3802], [1, 7.0156],
  [4, 7.5883], [2, 8.4172], [0, 8.6537], [5, 8.7715], [3, 9.761], [1, 10.1735],
];

function bessel(m, x) {
  let sum = 0;
  for (let i = 0; i < 48; i++) {
    const a = ((i + 0.5) * Math.PI) / 48;
    sum += Math.cos(m * a - x * Math.sin(a));
  }
  return sum / 48;
}

// at = strike distance from the centre, 0 centre to 1 rim.
function membrane(f0, at, ring, falloff = 1.1, count = 12) {
  return MEMBRANE.slice(0, count).map(([m, z]) => {
    const ratio = z / 2.4048;
    return [f0 * ratio, Math.abs(bessel(m, z * at)) / Math.sqrt(ratio), ring / ratio ** falloff];
  });
}

// No two strokes meet the head alike: the contact time wanders by a quarter from take to take.
function contact(sr, ms, rough, rand) {
  const n = Math.max(3, Math.round((sr * ms * (0.78 + 0.5 * rand())) / 1000));
  const force = new Float32Array(n);
  let area = 0;
  for (let i = 0; i < n; i++) {
    const shape = Math.sin((Math.PI * (i + 0.5)) / n);
    force[i] = shape * shape * (1 + rough * (rand() * 2 - 1));
    area += force[i];
  }
  for (let i = 0; i < n; i++) force[i] /= area;
  return force;
}

// modes: [hz, gain, t60 seconds]
function ring(out, sr, force, modes, level = 1, glide = 0, glideTau = 0.03) {
  const top = sr * 0.46;
  for (const [hz, gain, t60] of modes) {
    if (hz >= top || gain * level < 1e-5) continue;
    const decay = 10 ** (-3 / (t60 * sr));
    const n = Math.min(out.length, Math.ceil(t60 * sr * 1.35));
    let re = 0;
    let im = 0;
    let c = 0;
    let s = 0;
    const settled = glide ? glideTau * sr * 8 : 1;
    for (let i = 0; i < n; i++) {
      if (i < settled && i % 16 === 0) {
        const w = (2 * Math.PI * hz * (1 + glide * Math.exp(-i / (glideTau * sr)))) / sr;
        c = Math.cos(w) * decay;
        s = Math.sin(w) * decay;
      }
      if (i < force.length) re += force[i] * gain * level;
      const next = re * c - im * s;
      im = re * s + im * c;
      re = next;
      out[i] += im;
    }
  }
}

function biquad(data, sr, type, hz, q = 0.707) {
  const w = (2 * Math.PI * Math.min(hz, sr * 0.45)) / sr;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  let b0;
  let b1;
  let b2;
  if (type === "lp") [b0, b1, b2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
  else if (type === "hp") [b0, b1, b2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  else [b0, b1, b2] = [alpha, 0, -alpha];
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < data.length; i++) {
    const x = data[i];
    const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * cos * y1 - (1 - alpha) * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    data[i] = y;
  }
  return data;
}

function hiss(out, sr, rand, { level, t60, lo, hi, attack = 0.0004, delay = 0 }) {
  level *= 0.72 + 0.56 * rand();
  const n = Math.min(out.length, Math.ceil(sr * (t60 * 1.3 + attack + delay)));
  const data = new Float32Array(n);
  const from = Math.floor(delay * sr);
  for (let i = from; i < n; i++) {
    const t = (i - from) / sr;
    data[i] = (rand() * 2 - 1) * Math.min(1, t / attack) * 10 ** ((-3 * t) / t60);
  }
  if (lo) biquad(data, sr, "hp", lo);
  if (hi) biquad(data, sr, "lp", hi);
  for (let i = 0; i < n; i++) out[i] += data[i] * level;
}

// Metal: dense inharmonic partials, brighter ones die sooner.
function metal(rand, { from, to, count, t60, tilt = 0.4, falloff = 0.5 }) {
  return Array.from({ length: count }, (_, i) => {
    const hz = from * (to / from) ** ((i + rand() * 0.9) / count);
    return [hz, (0.5 + rand() * 0.5) * (from / hz) ** tilt, t60 * (from / hz) ** falloff * (0.7 + rand() * 0.6)];
  });
}

function finish(out, sr, { drive = 0, peak = 1, fade = 0.012 }) {
  biquad(out, sr, "hp", 22);
  let max = 0;
  for (const x of out) max = Math.max(max, Math.abs(x));
  if (drive && max) {
    const k = drive / max;
    const norm = 1 / Math.tanh(drive);
    for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * k) * norm;
    max = 1;
  }
  const scale = max ? peak / max : 0;
  const tail = Math.floor(fade * sr);
  for (let i = 0; i < out.length; i++) {
    const left = out.length - 1 - i;
    out[i] *= scale * (left < tail ? left / tail : 1);
  }
  return out;
}

// Each voice: (sr, vel 0..1, rand) => Float32Array | [left, right], peak normalised to its own level.
const kick = (heavy) => (sr, vel, rand) => {
  const out = seconds(sr, heavy ? 0.62 : 0.46);
  const f0 = (heavy ? 46 : 54) * (1 + (rand() - 0.5) * 0.02);
  const at = 0.08 + rand() * 0.28;
  ring(out, sr, contact(sr, lerp(4.2, 2.1, vel), 0.2, rand), membrane(f0, at, heavy ? 0.66 : 0.44, 1.25), 1, lerp(0.35, 1.05, vel), 0.022);
  const steel = [1870, 2930, 4210, 5630, 7350].map((f) => [f * (1 + (rand() - 0.5) * 0.03), 0.5 + rand() * 0.5, 0.05 + 0.09 * vel]);
  ring(out, sr, contact(sr, 0.35, 0.8, rand), steel, 0.07 * vel ** 1.5);
  // Knock: without it a phone speaker, which drops everything under about 350 Hz, plays no drum at all.
  ring(out, sr, contact(sr, 1.1, 0.3, rand), [[437, 1, 0.09], [688, 0.8, 0.07], [1130, 0.6, 0.05]].map(([f, g, d]) => [f * (1 + (rand() - 0.5) * 0.03), g, d]), lerp(0.2, 0.3, vel));
  hiss(out, sr, rand, { level: lerp(0.16, 0.36, vel), t60: 0.03, lo: 900, hi: 5200 });
  hiss(out, sr, rand, { level: lerp(0.05, 0.16, vel), t60: 0.09, lo: 170, hi: 620 });
  return finish(out, sr, { drive: lerp(0.9, 2.1, vel) });
};

const snare = (sr, vel, rand) => {
  const out = seconds(sr, 0.5);
  const tune = 1 + (rand() - 0.5) * 0.025;
  ring(out, sr, contact(sr, lerp(2.4, 1, vel), 0.3, rand), membrane(192 * tune, 0.2 + rand() * 0.25, 0.2, 0.9), 1, 0.22 * vel, 0.012);
  const boss = [538, 1127, 1786, 2694, 3820].map((f, i) => [f * tune, 1 / (i + 1) ** 0.6, 0.34 / (i + 1) ** 0.5]);
  ring(out, sr, contact(sr, 0.5, 0.5, rand), boss, 0.2 * vel ** 2);
  hiss(out, sr, rand, { level: lerp(0.42, 0.62, vel), t60: lerp(0.11, 0.25, vel), lo: lerp(1500, 1050, vel), hi: lerp(5200, 9800, vel), attack: 0.0011 });
  hiss(out, sr, rand, { level: 0.75 * vel ** 1.4, t60: 0.014, lo: 1800, hi: 12000 });
  return finish(out, sr, { drive: lerp(0.4, 1.7, vel) });
};

const guard = (sr, vel, rand) => {
  const out = seconds(sr, 0.95);
  const tune = 1 + (rand() - 0.5) * 0.02;
  ring(out, sr, contact(sr, lerp(3.4, 1.9, vel), 0.25, rand), membrane(118 * tune, 0.18 + rand() * 0.2, 0.42, 1), 1, 0.3 * vel, 0.02);
  const plate = [311, 498, 742, 1093, 1541, 2204, 3170].map((f, i) => [f * tune * (1 + (rand() - 0.5) * 0.006), 1 / (i + 1) ** 0.55, 0.85 / (i + 1) ** 0.45]);
  ring(out, sr, contact(sr, 0.8, 0.5, rand), plate, 0.24 * (0.35 + vel * 0.65));
  hiss(out, sr, rand, { level: 0.34 * vel, t60: 0.06, lo: 700, hi: 5200 });
  return finish(out, sr, { drive: lerp(0.6, 1.8, vel) });
};

const tom = (f0, length) => (sr, vel, rand) => {
  const out = seconds(sr, length);
  ring(out, sr, contact(sr, lerp(3.6, 1.7, vel), 0.25, rand), membrane(f0 * (1 + (rand() - 0.5) * 0.015), 0.12 + rand() * 0.38, length * 0.8, 1.05), 1, lerp(0.12, 0.42, vel), 0.035);
  hiss(out, sr, rand, { level: lerp(0.1, 0.42, vel), t60: 0.022, lo: 1200, hi: 6500 });
  return finish(out, sr, { drive: lerp(0.7, 1.7, vel) });
};

const stereo = (voice) => (sr, vel, rand, midi) => [voice(sr, vel, rand, midi), voice(sr, vel, rand, midi)];

function swellIn(data, sr, attack) {
  for (let i = 0; i < data.length; i++) data[i] *= 1 - Math.exp(-i / (attack * sr));
  return data;
}

// A real crash is staged: stick, a 700-1000 Hz bloom over 10-20 ms, then 3-5 kHz shimmer that outlives it.
const crash = stereo((sr, vel, rand) => {
  const out = seconds(sr, 2.6);
  const bloom = new Float32Array(out.length);
  const shimmer = new Float32Array(out.length);
  ring(bloom, sr, contact(sr, 0.5, 0.6, rand), metal(rand, { from: 330, to: 2400, count: 20, t60: 1.5, tilt: 0.2, falloff: 0.3 }), 1);
  ring(shimmer, sr, contact(sr, 0.2, 0.6, rand), metal(rand, { from: 2500, to: 12500, count: 28, t60: 2.8, tilt: 0.3, falloff: 0.35 }), 1);
  hiss(shimmer, sr, rand, { level: 0.7, t60: 1.7, lo: 2800, hi: 9500 });
  swellIn(bloom, sr, 0.009);
  swellIn(shimmer, sr, 0.03);
  for (let i = 0; i < out.length; i++) out[i] = bloom[i] * 0.7 + shimmer[i] * 0.8;
  hiss(out, sr, rand, { level: 1.1 * vel, t60: 0.07, lo: 1300, hi: 11000 });
  return finish(out, sr, { drive: 0.9, fade: 0.25 });
});

const hat = (t60, length) => (sr, vel, rand) => {
  const out = seconds(sr, length);
  ring(out, sr, contact(sr, 0.12, 0.6, rand), metal(rand, { from: 3300, to: 14500, count: 18, t60, tilt: -0.2, falloff: 0.3 }), 1);
  hiss(out, sr, rand, { level: 0.5, t60: t60 * 0.8, lo: lerp(8200, 6400, vel) });
  biquad(out, sr, "hp", 5200);
  return finish(out, sr, {});
};

const sticks = (sr, vel, rand) => {
  const out = seconds(sr, 0.12);
  ring(out, sr, contact(sr, 0.5, 0.3, rand), [[1180, 1, 0.07], [2470, 0.8, 0.05], [3890, 0.5, 0.035]].map(([f, g, d]) => [f * (1 + (rand() - 0.5) * 0.04), g, d]), 1);
  hiss(out, sr, rand, { level: 0.1, t60: 0.012, lo: 2500 });
  return finish(out, sr, {});
};

// Taiko. don = centre of the head, ka = the wooden rim. ko = a lighter centre stroke from the other hand.
const nagado = (f0, length, atBase, maxDrive) => (sr, vel, rand) => {
  const out = seconds(sr, length);
  const tune = 1 + (rand() - 0.5) * 0.018;
  const at = atBase + rand() * 0.26;
  const force = contact(sr, lerp(5.6, 2.5, vel), 0.22, rand);
  ring(out, sr, force, membrane(f0 * tune, at, length * 0.82, 0.95), 1, lerp(0.06, 0.3, vel), 0.045);
  // The far head couples through the air inside and splits the lowest mode in two.
  ring(out, sr, force, [[f0 * tune * 1.17, 0.42, length * 0.6]], 1, lerp(0.06, 0.3, vel), 0.045);
  const shell = [212, 347, 561, 884, 1310].map((f, i) => [f * tune, 1 / (i + 1) ** 0.6, 0.17 / (i + 1) ** 0.4]);
  ring(out, sr, contact(sr, 1.2, 0.3, rand), shell, 0.5 * lerp(0.8, 1, vel));
  hiss(out, sr, rand, { level: lerp(0.14, 0.42, vel), t60: 0.022, lo: 1100, hi: 5400 });
  hiss(out, sr, rand, { level: lerp(0.06, 0.17, vel), t60: 0.13, lo: 210, hi: 900 });
  return finish(out, sr, { drive: lerp(0.8, maxDrive, vel), fade: 0.05 });
};

const ka = (sr, vel, rand) => {
  const out = seconds(sr, 0.26);
  const tune = 1 + (rand() - 0.5) * 0.05;
  const wood = [[742, 1, 0.1], [1213, 0.9, 0.085], [1874, 0.75, 0.065], [2690, 0.5, 0.05], [3905, 0.4, 0.036], [5480, 0.25, 0.025]];
  ring(out, sr, contact(sr, lerp(0.95, 0.42, vel), 0.35, rand), wood.map(([f, g, d]) => [f * tune * (1 + (rand() - 0.5) * 0.02), g * (0.75 + rand() * 0.5), d]), 1);
  ring(out, sr, contact(sr, 3, 0.2, rand), membrane(96, 0.93, 0.3, 1, 7), 0.35);
  hiss(out, sr, rand, { level: 0.16 * vel, t60: 0.01, lo: 2600 });
  return finish(out, sr, { drive: lerp(0.4, 1.3, vel) });
};

const shime = (sr, vel, rand) => {
  const out = seconds(sr, 0.24);
  ring(out, sr, contact(sr, lerp(1.5, 0.7, vel), 0.3, rand), membrane(408 * (1 + (rand() - 0.5) * 0.02), 0.15 + rand() * 0.25, 0.17, 0.7), 1, 0.08 * vel, 0.01);
  hiss(out, sr, rand, { level: 0.25 * vel, t60: 0.014, lo: 2400 });
  biquad(out, sr, "hp", 320);
  return finish(out, sr, { drive: 0.8 });
};

const kane = (sr, vel, rand) => {
  const out = seconds(sr, 0.42);
  ring(out, sr, contact(sr, 0.25, 0.4, rand), [[2093, 1, 0.34], [2811, 0.6, 0.28], [4307, 0.7, 0.22], [6122, 0.45, 0.15], [8240, 0.3, 0.1]].map(([f, g, d]) => [f * (1 + (rand() - 0.5) * 0.004), g, d * lerp(0.4, 1.1, vel)]), 1);
  return finish(out, sr, { fade: 0.05 });
};

const shout = stereo((sr, vel, rand) => {
  const out = seconds(sr, 0.42);
  const n = out.length;
  const src = new Float32Array(n);
  for (const base of [128, 151, 173, 229]) {
    let phase = rand();
    const late = Math.floor(rand() * 0.018 * sr);
    const f = base * (0.97 + rand() * 0.06);
    for (let i = late; i < n; i++) {
      const t = (i - late) / sr;
      phase += (f * (1 + 0.16 * Math.exp(-((t - 0.05) ** 2) / 0.003) - t * 0.5) * (1 + 0.012 * (rand() - 0.5))) / sr;
      const env = Math.min(1, t / 0.018) * Math.exp(-Math.max(0, t - 0.09) / 0.06);
      src[i] += ((phase % 1) * 2 - 1 + 0.35 * (rand() * 2 - 1)) * env;
    }
  }
  for (const [f, q, g] of [[760, 7, 1], [1180, 8, 0.75], [2550, 9, 0.28], [3400, 9, 0.14]]) {
    const band = biquad(src.slice(), sr, "bp", f, q);
    for (let i = 0; i < n; i++) out[i] += band[i] * g;
  }
  hiss(out, sr, rand, { level: 0.05, t60: 0.05, lo: 1500, hi: 5000 });
  return finish(out, sr, { drive: 1.1, fade: 0.05 });
});

// The bell of the first boss: hum, prime, tierce, quint, nominal and up.
const bell = (sr, vel, rand) => {
  const out = seconds(sr, 3);
  const partials = [[0.5, 0.7, 3.4], [1, 0.8, 2.6], [1.19, 0.75, 2.2], [1.5, 0.35, 1.6], [2, 1, 1.6], [2.52, 0.4, 0.9], [2.98, 0.5, 0.8], [4.1, 0.35, 0.45], [5.4, 0.2, 0.3]];
  ring(out, sr, contact(sr, 0.9, 0.2, rand), partials.map(([r, g, d]) => [220 * r, g, d]), 1);
  return finish(out, sr, { fade: 0.4 });
};

const arrow = (sr, vel, rand) => {
  const n = Math.ceil(sr * 0.22);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (rand() * 2 - 1) * Math.sin((Math.PI * i) / n) ** 3;
  biquad(out, sr, "bp", 2600, 1.4);
  return finish(out, sr, {});
};

const wash = stereo((sr, vel, rand) => {
  const n = Math.ceil(sr * 2);
  const cross = Math.ceil(sr * 0.25);
  const raw = new Float32Array(n + cross);
  const partials = metal(rand, { from: 420, to: 12500, count: 30, t60: 400, tilt: 0.15, falloff: 0 });
  ring(raw, sr, contact(sr, 0.3, 0.6, rand), partials.map(([f, g]) => [f, g, 400]), 1);
  for (let i = 0; i < raw.length; i++) raw[i] += (rand() * 2 - 1) * 2.2;
  const out = raw.slice(0, n);
  for (let i = 0; i < cross; i++) {
    const t = i / cross;
    out[i] = raw[i] * Math.sqrt(t) + raw[n + i] * Math.sqrt(1 - t);
  }
  let max = 0;
  for (const x of out) max = Math.max(max, Math.abs(x));
  return out.map((x) => x / max);
});

const impact = stereo((sr, vel, rand) => {
  const out = seconds(sr, 2.2);
  ring(out, sr, contact(sr, 4, 0.3, rand), membrane(41, 0.2 + rand() * 0.1, 1.7, 1.05), 1, 0.55, 0.05);
  hiss(out, sr, rand, { level: 0.5, t60: 0.05, lo: 500, hi: 4200 });
  hiss(out, sr, rand, { level: 0.18, t60: 0.5, lo: 90, hi: 520 });
  return finish(out, sr, { drive: 2.4, fade: 0.2 });
});

// A closed pad: the hand is flat on the head, so it stops dead.
const thud = (sr, vel, rand) => {
  const out = seconds(sr, 0.14);
  ring(out, sr, contact(sr, 5, 0.3, rand), membrane(118, 0.3 + rand() * 0.2, 0.075, 0.6, 7), 1);
  hiss(out, sr, rand, { level: 0.2, t60: 0.03, lo: 200, hi: 1100 });
  biquad(out, sr, "lp", 1300);
  return finish(out, sr, { drive: 0.7, fade: 0.03 });
};

// Pitched voices take a midi note.
const hzOf = (midi) => 440 * 2 ** ((midi - 69) / 12);

const pluck = (sr, vel, rand, midi) => {
  const hz = hzOf(midi);
  const out = seconds(sr, 1.1);
  const period = sr / hz;
  const size = Math.floor(period - 0.5);
  const frac = period - 0.5 - size;
  const line = new Float32Array(size + 1);
  for (let i = 0; i < line.length; i++) line[i] = rand() * 2 - 1;
  biquad(line, sr, "lp", lerp(2600, 7000, vel));
  const damp = 10 ** (-3 / (hz * 1.5));
  let p = 0;
  let last = 0;
  for (let i = 0; i < out.length; i++) {
    const a = line[p];
    const b = line[(p + 1) % line.length];
    const x = a + (b - a) * frac;
    line[p] = damp * (0.5 * x + 0.5 * last);
    last = x;
    out[i] = x;
    p = (p + 1) % line.length;
  }
  hiss(out, sr, rand, { level: 0.12, t60: 0.02, lo: 2500, hi: 8000 });
  return finish(out, sr, { fade: 0.15 });
};

const chime = (sr, vel, rand, midi) => {
  const hz = hzOf(midi);
  const out = seconds(sr, 1.7);
  ring(out, sr, contact(sr, 1.6, 0.1, rand), [[hz, 1, 0.95], [hz * 1.003, 0.5, 0.8], [hz * 2.76, 0.5, 0.35], [hz * 4.1, 0.3, 0.16], [hz * 5.4, 0.3, 0.09]], 1);
  hiss(out, sr, rand, { level: 0.12, t60: 0.02, lo: 1800, hi: 7000 });
  return finish(out, sr, { fade: 0.3 });
};

const bass = (sr, vel, rand, midi) => {
  const hz = hzOf(midi);
  // Bowed, not plucked: it swells in under the player's stroke instead of doubling it.
  const out = seconds(sr, 3.2);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const w = 2 * Math.PI * hz * t;
    out[i] = Math.min(1, t / 0.11) * Math.exp(-t / 1.6) * (Math.sin(w) + 0.5 * Math.sin(2 * w + 0.4) + 0.28 * Math.sin(3 * w) + 0.12 * Math.sin(5 * w));
  }
  return finish(out, sr, { drive: 1.4, fade: 0.3 });
};

const choir = (sr, vel, rand, midi) => {
  const hz = hzOf(midi);
  const out = seconds(sr, 3.6);
  for (let v = 0; v < 3; v++) {
    const f = hz * (1 + (rand() - 0.5) * 0.007);
    for (let h = 1; h < 7; h++) {
      const formant = Math.exp(-(((f * h - 620) / 520) ** 2)) + 0.25;
      const phase = rand() * 6.283;
      const c = Math.cos((2 * Math.PI * f * h) / sr);
      const s = Math.sin((2 * Math.PI * f * h) / sr);
      let re = (Math.cos(phase) * formant) / h;
      let im = (Math.sin(phase) * formant) / h;
      for (let i = 0; i < out.length; i++) {
        const next = re * c - im * s;
        im = re * s + im * c;
        re = next;
        out[i] += im;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] *= Math.min(1, i / (sr * 0.35)) * Math.min(1, (3.6 - i / sr) / 1.4);
  return finish(out, sr, { fade: 0.2 });
};

// layers = velocities rendered, takes = round robins per layer
export const VOICES = {
  sword: { render: kick(false), layers: [0.35, 0.75, 1], takes: 4 },
  heavy: { render: kick(true), layers: [0.5, 1], takes: 4 },
  shield: { render: snare, layers: [0.3, 0.75, 1], takes: 4 },
  guard: { render: guard, layers: [0.35, 0.75, 1], takes: 4 },
  tomHigh: { render: tom(168, 0.4), layers: [0.7, 1], takes: 4 },
  tomMid: { render: tom(124, 0.5), layers: [0.7, 1], takes: 4 },
  tomFloor: { render: tom(83, 0.62), layers: [0.7, 1], takes: 4 },
  crash: { render: crash, layers: [1], takes: 2 },
  hat: { render: hat(0.055, 0.1), layers: [0.4, 0.8], takes: 4 },
  hatOpen: { render: hat(0.42, 0.5), layers: [0.8], takes: 2 },
  thud: { render: thud, layers: [0.6], takes: 3 },
  sticks: { render: sticks, layers: [0.8], takes: 3 },
  don: { render: nagado(96, 1.05, 0.08, 2), layers: [0.35, 0.75, 1], takes: 4 },
  ko: { render: nagado(103, 0.85, 0.24, 1.7), layers: [0.35, 0.75, 1], takes: 4 },
  ka: { render: ka, layers: [0.35, 0.75, 1], takes: 4 },
  odaiko: { render: nagado(47, 1.9, 0.12, 1.9), layers: [0.5, 1], takes: 3 },
  shime: { render: shime, layers: [0.35, 0.8], takes: 4 },
  kane: { render: kane, layers: [0.35, 0.9], takes: 3 },
  shout: { render: shout, layers: [1], takes: 3 },
  wash: { render: wash, layers: [1], takes: 1 },
  impact: { render: impact, layers: [1], takes: 2 },
  pluck: { render: pluck, layers: [0.7], takes: 2, pitched: true },
  chime: { render: chime, layers: [0.7], takes: 1, pitched: true, rate: 24000 },
  bass: { render: bass, layers: [0.8], takes: 1, pitched: true, rate: 16000 },
  choir: { render: choir, layers: [0.7], takes: 1, pitched: true, rate: 16000 },
  bell: { render: bell, layers: [1], takes: 1, rate: 24000 },
  arrow: { render: arrow, layers: [1], takes: 2 },
};

export function renderVoice(name, sr, layer = 0, take = 0, midi = 0) {
  const spec = VOICES[name];
  let hash = 2166136261;
  for (const ch of name + "/" + layer + "/" + take + "/" + midi) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  const data = spec.render(sr, spec.layers[layer], rng(hash), midi);
  return Array.isArray(data) ? data : [data];
}

export function renderRoom(sr, { length, bright, predelay }) {
  return [1, 2].map((channel) => {
    const rand = rng(9173 * channel);
    const out = seconds(sr, length + predelay);
    const from = Math.floor(predelay * sr);
    hiss(out, sr, rand, { level: 0.5, t60: length * 0.95, lo: 140, hi: 900, attack: 0.012, delay: predelay });
    hiss(out, sr, rand, { level: 0.42, t60: length * 0.6, lo: 900, hi: 3600, attack: 0.008, delay: predelay });
    hiss(out, sr, rand, { level: 0.3 * bright, t60: length * 0.3, lo: 3600, attack: 0.004, delay: predelay });
    for (let i = 0; i < 9; i++) out[Math.floor(from + (0.002 + rand() * 0.055) * sr)] += (rand() * 2 - 1) * 1.6;
    return out;
  });
}
